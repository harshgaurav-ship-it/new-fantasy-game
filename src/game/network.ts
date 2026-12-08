import Peer, { type DataConnection } from 'peerjs';
import { derivePeerRoomId, MAX_PARTY_PLAYERS, sanitizeRoomCode } from './coopRules';
import type {
  CoopConnectionStatus,
  CoopTransportMode,
  EnemyNetSnapshot,
  NetPlayerState,
  QuestDef,
  RemoteProjectileEvent,
} from './types';

export interface RealmSealSyncPayload {
  realmSeals: string[];
  defeatedBosses: string[];
}

export interface NetworkCallbacks {
  getLocalPlayerState: (uid: string, name: string, isHost: boolean) => NetPlayerState;
  onPlayersChanged: (players: Record<string, NetPlayerState>) => void;
  onStatusChanged: (status: CoopConnectionStatus, detail: string) => void;
  onChatMessage: (sender: string, text: string, sys: boolean) => void;
  onRemoteQuests: (state: Record<string, QuestDef>) => void;
  onRemoteEnemies: (state: Record<string, EnemyNetSnapshot>) => void;
  onRemoteHitOnEnemy: (enemyId: string, dmg: number, isCrit: boolean) => void;
  onRemoteProjectile: (evt: RemoteProjectileEvent) => void;
  onRemoteRealmSeals: (payload: RealmSealSyncPayload) => void;
  onReviveProgress: (targetUid: string, progress: number, reviverName: string) => void;
  onReviveComplete: (targetUid: string, reviverName: string) => void;
  getQuestSnapshot: () => Record<string, QuestDef>;
  getEnemySnapshot: () => Record<string, EnemyNetSnapshot>;
  getRealmSealSnapshot: () => RealmSealSyncPayload;
}

type NetMsg =
  | { type: 'hello'; sender: string; data: NetPlayerState }
  | { type: 'player_state'; sender: string; data: NetPlayerState }
  | { type: 'players_roster'; sender: string; players: Record<string, NetPlayerState> }
  | { type: 'player_leave'; sender: string }
  | { type: 'chat'; sender: string; name: string; text: string; sys: boolean }
  | { type: 'quests'; sender: string; state: Record<string, QuestDef> }
  | { type: 'enemies'; sender: string; state: Record<string, EnemyNetSnapshot> }
  | { type: 'realm_seals'; sender: string; payload: RealmSealSyncPayload }
  | { type: 'hit'; sender: string; enemyId: string; dmg: number; isCrit: boolean }
  | { type: 'projectile'; sender: string; evt: RemoteProjectileEvent }
  | { type: 'revive_progress'; sender: string; targetUid: string; progress: number; reviverName: string }
  | { type: 'revive_complete'; sender: string; targetUid: string; reviverName: string }
  | { type: 'request_sync'; sender: string }
  | { type: 'room_full'; sender: string }
  | {
      type: 'room_state';
      sender: string;
      players: Record<string, NetPlayerState>;
      quests: Record<string, QuestDef>;
      enemies: Record<string, EnemyNetSnapshot>;
      seals: RealmSealSyncPayload;
    };

export class NetworkManager {
  private cb: NetworkCallbacks;
  connected = false;
  isHost = false;
  mode: CoopTransportMode = 'peerjs';
  status: CoopConnectionStatus = 'idle';
  statusDetail = 'Ready to connect';
  hostDisconnected = false;
  roomCode = '';
  uid: string;
  playerName: string;
  players: Record<string, NetPlayerState> = {};

  private lastSyncSent = 0;
  private lastEnemySyncSent = 0;
  private channel: BroadcastChannel | null = null;
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();
  private connToUid = new Map<string, string>();
  private beforeUnloadHandler: (() => void) | null = null;

  constructor(callbacks: NetworkCallbacks) {
    this.cb = callbacks;
    this.uid = 'p_' + Math.random().toString(36).slice(2, 9);
    this.playerName = 'Hero-' + Math.floor(100 + Math.random() * 899);
  }

  setMode(mode: CoopTransportMode): void {
    if (this.connected) return;
    this.mode = mode;
    this.hostDisconnected = false;
    this.setStatus('idle', mode === 'peerjs' ? 'Online WebRTC (PeerJS)' : 'Local Multi-Tab Ready');
  }

  private setStatus(status: CoopConnectionStatus, detail: string): void {
    this.status = status;
    this.statusDetail = detail;
    this.cb.onStatusChanged(status, detail);
  }

  getPlayerCount(): number {
    if (!this.connected) return 1;
    return Math.max(1, Object.keys(this.players).length);
  }

  getHumanTeammatesCount(): number {
    if (!this.connected) return 0;
    return Math.max(0, Object.keys(this.players).filter((id) => id !== this.uid).length);
  }

  getHostPlayer(): NetPlayerState | null {
    if (!this.connected) return null;
    for (const p of Object.values(this.players)) {
      if (p.isHost) return p;
    }
    return null;
  }

  getShortMode(): string {
    return this.mode === 'peerjs'
      ? 'Online 2–10P Co-op (PeerJS WebRTC)'
      : 'Local Multi-Tab Co-op (2–10 Tabs)';
  }

  getModeDescription(): string {
    return this.mode === 'peerjs'
      ? 'Serverless WebRTC Peer-to-Peer co-op for 2–10 players across devices. Host creates a room code; up to 9 friends join with that same code!'
      : 'Instant offline fallback: open this app in 2–10 browser tabs, Host a room in Tab 1, and Join with the same Room Code in other tabs.';
  }

  async connect(
    roomCode: string,
    playerName: string,
    asHost: boolean,
    mode: CoopTransportMode = this.mode,
  ): Promise<void> {
    this.disconnect(false);
    const cleanedRoom = sanitizeRoomCode(roomCode);
    if (!cleanedRoom) {
      throw new Error('Please enter a valid Room Code.');
    }
    const cleanedName = playerName.trim().slice(0, 16);
    if (!cleanedName) {
      throw new Error('Please enter a Hero Name.');
    }

    this.mode = mode;
    this.roomCode = cleanedRoom;
    this.playerName = cleanedName;
    this.isHost = asHost;
    this.hostDisconnected = false;
    this.players = {};
    this.setStatus('connecting', asHost ? `Opening room ${cleanedRoom}...` : `Joining ${cleanedRoom}...`);

    if (mode === 'local') {
      this.connectLocal(asHost);
      return;
    }

    await this.connectPeerJS(asHost);
  }

  private connectLocal(asHost: boolean): void {
    if (typeof BroadcastChannel === 'undefined') {
      this.setStatus('error', 'BroadcastChannel unavailable');
      throw new Error('BroadcastChannel is not supported in this browser.');
    }

    this.channel = new BroadcastChannel(`aethelgaard_coop_${this.roomCode}`);
    this.connected = true;
    this.players[this.uid] = this.cb.getLocalPlayerState(this.uid, this.playerName, this.isHost);
    this.setStatus('connected', `Local Room ${this.roomCode} (${this.getPlayerCount()}/${MAX_PARTY_PLAYERS})`);
    this.cb.onPlayersChanged({ ...this.players });

    this.channel.onmessage = ({ data: msg }: MessageEvent<NetMsg>) => {
      if (!msg || msg.sender === this.uid) return;
      this.handleIncomingMessage(msg);
    };

    this.beforeUnloadHandler = () => {
      this.channel?.postMessage({ type: 'player_leave', sender: this.uid } satisfies NetMsg);
    };
    window.addEventListener('beforeunload', this.beforeUnloadHandler);

    this.sendRaw({ type: 'hello', sender: this.uid, data: this.players[this.uid] });
    this.sendRaw({ type: 'request_sync', sender: this.uid });
    this.sendChat(`${this.playerName} ${asHost ? 'hosted' : 'joined'} local room ${this.roomCode}.`, true);
  }

  private connectPeerJS(asHost: boolean): Promise<void> {
    const peerRoomId = derivePeerRoomId(this.roomCode);

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (errMsg: string) => {
        if (settled) return;
        settled = true;
        this.disconnect(false);
        this.setStatus('error', errMsg);
        reject(new Error(errMsg));
      };

      const timeout = window.setTimeout(() => {
        fail(
          asHost
            ? 'PeerJS signaling timed out. Check your internet or switch to Local Multi-Tab.'
            : `Could not reach Host "${this.roomCode}". Verify the Room Code or switch to Local Multi-Tab.`,
        );
      }, 11000);

      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        resolve();
      };

      let peer: Peer;
      try {
        peer = asHost
          ? new Peer(peerRoomId, { debug: 0 })
          : new Peer({ debug: 0 });
      } catch {
        window.clearTimeout(timeout);
        fail('Failed to initialize WebRTC PeerJS client.');
        return;
      }

      this.peer = peer;

      peer.on('error', (err) => {
        const errType = (err as { type?: string })?.type || '';
        if (!settled) {
          window.clearTimeout(timeout);
          if (errType === 'unavailable-id') {
            fail(`Room "${this.roomCode}" is already hosted. Join it or pick another code.`);
          } else if (errType === 'peer-unavailable') {
            fail(`Room "${this.roomCode}" was not found online. Ask the Host to open it first.`);
          } else {
            fail(`Online connection failed (${errType || 'network'}). Try Local Multi-Tab fallback.`);
          }
          return;
        }
        // Runtime disconnect while connected
        if (!this.isHost && this.connected) {
          this.handleHostLost();
        }
      });

      peer.on('open', () => {
        if (asHost) {
          this.connected = true;
          this.players[this.uid] = this.cb.getLocalPlayerState(this.uid, this.playerName, true);
          this.setStatus('connected', `Online Host · ${this.roomCode} (1/${MAX_PARTY_PLAYERS})`);
          this.cb.onPlayersChanged({ ...this.players });

          peer.on('connection', (conn) => this.handleHostIncomingConnection(conn));

          this.beforeUnloadHandler = () => {
            this.broadcastFromHost({ type: 'player_leave', sender: this.uid });
            this.peer?.destroy();
          };
          window.addEventListener('beforeunload', this.beforeUnloadHandler);

          this.sendChat(`${this.playerName} hosted Online room ${this.roomCode} (PeerJS 2–10P).`, true);
          finish();
        } else {
          const conn = peer.connect(peerRoomId, { reliable: true });
          this.hostConn = conn;

          conn.on('open', () => {
            this.connected = true;
            this.players[this.uid] = this.cb.getLocalPlayerState(this.uid, this.playerName, false);
            this.setStatus('connected', `Connected to ${this.roomCode}`);
            this.cb.onPlayersChanged({ ...this.players });

            conn.send({
              type: 'hello',
              sender: this.uid,
              data: this.players[this.uid],
            } satisfies NetMsg);

            this.beforeUnloadHandler = () => {
              if (conn.open) {
                conn.send({ type: 'player_leave', sender: this.uid } satisfies NetMsg);
              }
              this.peer?.destroy();
            };
            window.addEventListener('beforeunload', this.beforeUnloadHandler);

            this.sendChat(`${this.playerName} joined Online room ${this.roomCode}.`, true);
            finish();
          });

          conn.on('data', (raw) => {
            const msg = raw as NetMsg;
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'room_full') {
              fail(`Room "${this.roomCode}" is full (${MAX_PARTY_PLAYERS}/${MAX_PARTY_PLAYERS} players).`);
              return;
            }
            if (msg.sender === this.uid) return;
            this.handleIncomingMessage(msg);
          });

          conn.on('close', () => {
            if (!settled) {
              fail(`Connection to Host "${this.roomCode}" closed.`);
            } else if (this.connected) {
              this.handleHostLost();
            }
          });

          conn.on('error', () => {
            if (!settled) {
              fail(`Could not open WebRTC data channel to "${this.roomCode}".`);
            } else if (this.connected) {
              this.handleHostLost();
            }
          });
        }
      });
    });
  }

  private handleHostIncomingConnection(conn: DataConnection): void {
    const currentGuests = this.guestConns.size;
    if (currentGuests >= MAX_PARTY_PLAYERS - 1) {
      conn.on('open', () => {
        conn.send({ type: 'room_full', sender: this.uid } satisfies NetMsg);
        window.setTimeout(() => conn.close(), 200);
      });
      return;
    }

    const connKey = conn.peer;
    this.guestConns.set(connKey, conn);

    conn.on('data', (raw) => {
      const msg = raw as NetMsg;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'hello' || msg.type === 'player_state') {
        this.connToUid.set(connKey, msg.sender);
      }

      // Host processes incoming message AND relays to all other guests (Star Topology)
      this.handleIncomingMessage(msg, connKey);

      if (msg.type === 'hello') {
        // Send full authoritative room state to the newly joined guest
        if (conn.open) {
          conn.send({
            type: 'room_state',
            sender: this.uid,
            players: { ...this.players },
            quests: this.cb.getQuestSnapshot(),
            enemies: this.cb.getEnemySnapshot(),
            seals: this.cb.getRealmSealSnapshot(),
          } satisfies NetMsg);
        }
        // Broadcast updated player arrival to everyone else
        this.broadcastFromHost({ type: 'player_state', sender: msg.sender, data: msg.data }, connKey);
      } else if (
        msg.type === 'player_state' ||
        msg.type === 'player_leave' ||
        msg.type === 'chat' ||
        msg.type === 'quests' ||
        msg.type === 'projectile' ||
        msg.type === 'realm_seals' ||
        msg.type === 'revive_progress' ||
        msg.type === 'revive_complete'
      ) {
        this.broadcastFromHost(msg, connKey);
      }
    });

    const cleanupGuest = () => {
      this.guestConns.delete(connKey);
      const departedUid = this.connToUid.get(connKey);
      this.connToUid.delete(connKey);
      if (departedUid && this.players[departedUid]) {
        const departedName = this.players[departedUid].name;
        delete this.players[departedUid];
        this.broadcastFromHost({ type: 'player_leave', sender: departedUid });
        this.updateConnectedStatusLabel();
        this.cb.onPlayersChanged({ ...this.players });
        this.sendChat(`${departedName} left the party.`, true);
      }
    };

    conn.on('close', cleanupGuest);
    conn.on('error', cleanupGuest);
  }

  private handleHostLost(): void {
    const prevRoom = this.roomCode;
    this.disconnect(false);
    this.hostDisconnected = true;
    this.setStatus('host_disconnected', `Host disconnected from ${prevRoom}`);
    this.cb.onChatMessage('System', `Host disconnected from room ${prevRoom}. Returned to solo play.`, true);
  }

  private updateConnectedStatusLabel(): void {
    if (!this.connected) return;
    const count = this.getPlayerCount();
    const prefix = this.mode === 'peerjs' ? 'Online' : 'Local';
    const role = this.isHost ? 'Host' : 'Joined';
    this.setStatus('connected', `${prefix} ${role} · ${this.roomCode} (${count}/${MAX_PARTY_PLAYERS})`);
  }

  private handleIncomingMessage(msg: NetMsg, _fromConnKey?: string): void {
    if (msg.type === 'hello' || msg.type === 'player_state') {
      if (!this.players[msg.sender] && Object.keys(this.players).length >= MAX_PARTY_PLAYERS) return;
      const isNew = !this.players[msg.sender];
      this.players[msg.sender] = { ...msg.data, lastSeen: Date.now() };
      if (isNew) {
        this.updateConnectedStatusLabel();
      }
      this.cb.onPlayersChanged({ ...this.players });
    } else if (msg.type === 'players_roster') {
      for (const [id, st] of Object.entries(msg.players)) {
        if (id === this.uid) continue;
        this.players[id] = { ...st, lastSeen: Date.now() };
      }
      this.updateConnectedStatusLabel();
      this.cb.onPlayersChanged({ ...this.players });
    } else if (msg.type === 'room_state' && !this.isHost) {
      for (const [id, st] of Object.entries(msg.players)) {
        if (id === this.uid) continue;
        this.players[id] = { ...st, lastSeen: Date.now() };
      }
      this.updateConnectedStatusLabel();
      this.cb.onPlayersChanged({ ...this.players });
      this.cb.onRemoteQuests(msg.quests);
      this.cb.onRemoteEnemies(msg.enemies);
      this.cb.onRemoteRealmSeals(msg.seals);
    } else if (msg.type === 'player_leave') {
      const wasHost = this.players[msg.sender]?.isHost;
      if (this.players[msg.sender]) {
        delete this.players[msg.sender];
        this.updateConnectedStatusLabel();
        this.cb.onPlayersChanged({ ...this.players });
      }
      if (wasHost && !this.isHost && this.mode === 'local') {
        this.handleHostLost();
      }
    } else if (msg.type === 'chat') {
      this.cb.onChatMessage(msg.name, msg.text, msg.sys);
    } else if (msg.type === 'quests') {
      this.cb.onRemoteQuests(msg.state);
    } else if (msg.type === 'enemies' && !this.isHost) {
      this.cb.onRemoteEnemies(msg.state);
    } else if (msg.type === 'realm_seals') {
      this.cb.onRemoteRealmSeals(msg.payload);
    } else if (msg.type === 'hit' && this.isHost) {
      this.cb.onRemoteHitOnEnemy(msg.enemyId, msg.dmg, msg.isCrit);
    } else if (msg.type === 'projectile') {
      this.cb.onRemoteProjectile(msg.evt);
    } else if (msg.type === 'revive_progress') {
      this.cb.onReviveProgress(msg.targetUid, msg.progress, msg.reviverName);
    } else if (msg.type === 'revive_complete') {
      this.cb.onReviveComplete(msg.targetUid, msg.reviverName);
    } else if (msg.type === 'request_sync' && this.isHost) {
      this.broadcastQuests(this.cb.getQuestSnapshot());
      this.broadcastEnemies(this.cb.getEnemySnapshot(), true);
      this.broadcastRealmSeals(this.cb.getRealmSealSnapshot());
    }
  }

  private broadcastFromHost(msg: NetMsg, excludeConnKey?: string): void {
    for (const [key, conn] of this.guestConns.entries()) {
      if (key === excludeConnKey) continue;
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // ignore transient send errors on closing channel
        }
      }
    }
  }

  private sendRaw(msg: NetMsg): void {
    if (!this.connected) return;
    if (this.mode === 'local') {
      this.channel?.postMessage(msg);
      return;
    }
    if (this.isHost) {
      this.broadcastFromHost(msg);
    } else if (this.hostConn && this.hostConn.open) {
      try {
        this.hostConn.send(msg);
      } catch {
        // ignore transient send error
      }
    }
  }

  disconnect(updateStatus = true): void {
    if (this.beforeUnloadHandler) {
      window.removeEventListener('beforeunload', this.beforeUnloadHandler);
      this.beforeUnloadHandler = null;
    }
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'player_leave', sender: this.uid } satisfies NetMsg);
        this.channel.close();
      } catch {
        // ignore
      }
      this.channel = null;
    }
    if (this.hostConn) {
      try {
        if (this.hostConn.open) {
          this.hostConn.send({ type: 'player_leave', sender: this.uid } satisfies NetMsg);
        }
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    for (const conn of this.guestConns.values()) {
      try {
        if (conn.open) {
          conn.send({ type: 'player_leave', sender: this.uid } satisfies NetMsg);
        }
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConns.clear();
    this.connToUid.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.connected = false;
    this.isHost = false;
    this.players = {};
    if (updateStatus) {
      this.hostDisconnected = false;
      this.setStatus('idle', 'Disconnected');
    }
    this.cb.onPlayersChanged({});
  }

  sendPlayerState(state: NetPlayerState): void {
    if (!this.connected) return;
    const now = performance.now();
    // ~18 Hz compact state snapshot for smooth 10-player interpolation at 60 FPS
    if (now - this.lastSyncSent < 55) return;
    this.lastSyncSent = now;
    this.players[this.uid] = state;
    this.sendRaw({
      type: 'player_state',
      sender: this.uid,
      data: state,
    });

    // Prune stale local BroadcastChannel tabs (PeerJS cleans up via connection 'close')
    if (this.mode === 'local') {
      const cutoff = Date.now() - 4500;
      let pruned = false;
      for (const [id, p] of Object.entries(this.players)) {
        if (id !== this.uid && p.lastSeen && p.lastSeen < cutoff) {
          delete this.players[id];
          pruned = true;
        }
      }
      if (pruned) {
        this.updateConnectedStatusLabel();
        this.cb.onPlayersChanged({ ...this.players });
      }
    }
  }

  broadcastQuests(state: Record<string, QuestDef>): void {
    if (!this.connected) return;
    this.sendRaw({ type: 'quests', sender: this.uid, state });
  }

  broadcastRealmSeals(payload: RealmSealSyncPayload): void {
    if (!this.connected) return;
    this.sendRaw({ type: 'realm_seals', sender: this.uid, payload });
  }

  broadcastEnemies(state: Record<string, EnemyNetSnapshot>, force = false): void {
    if (!this.connected || !this.isHost) return;
    const now = performance.now();
    if (!force && now - this.lastEnemySyncSent < 95) return;
    this.lastEnemySyncSent = now;
    this.sendRaw({ type: 'enemies', sender: this.uid, state });
  }

  sendEnemyHit(enemyId: string, dmg: number, isCrit: boolean): void {
    if (!this.connected || this.isHost) return;
    this.sendRaw({
      type: 'hit',
      sender: this.uid,
      enemyId,
      dmg,
      isCrit,
    });
  }

  broadcastProjectile(evt: RemoteProjectileEvent): void {
    if (!this.connected) return;
    this.sendRaw({
      type: 'projectile',
      sender: this.uid,
      evt,
    });
  }

  sendReviveProgress(targetUid: string, progress: number): void {
    if (!this.connected) return;
    this.sendRaw({
      type: 'revive_progress',
      sender: this.uid,
      targetUid,
      progress,
      reviverName: this.playerName,
    });
  }

  sendReviveComplete(targetUid: string): void {
    if (!this.connected) return;
    this.sendRaw({
      type: 'revive_complete',
      sender: this.uid,
      targetUid,
      reviverName: this.playerName,
    });
  }

  sendChat(text: string, sys = false): void {
    const clean = text.trim();
    if (!clean) return;
    const sender = sys ? 'System' : this.playerName;
    this.cb.onChatMessage(sender, clean, sys);
    if (this.connected) {
      this.sendRaw({
        type: 'chat',
        sender: this.uid,
        name: sender,
        text: clean,
        sys,
      });
    }
  }
}
