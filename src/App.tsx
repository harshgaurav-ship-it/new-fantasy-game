import { useCallback, useEffect, useRef, useState } from 'react';
import { ActiveModal, GameEngine } from './game/engine';
import { SaveManager } from './game/saveManager';
import { TitleScreen } from './components/TitleScreen';
import { GameHUD } from './components/GameHUD';
import { TouchControls } from './components/TouchControls';
import { Modals } from './components/Modals';
import { ClassSelectModal } from './components/ClassSelectModal';
import type { ChatMessage, DialogueState, HUDSnapshot } from './game/types';

function createInitialSnapshot(): HUDSnapshot {
  return {
    phase: 'TITLE',
    fantasyHudVisible: false,
    locationName: 'Elderbrook Village',
    timeDisplay: '09:00 AM · Morning',
    simpleObjective: null,
    trackedQuest: null,
    pointerLocked: false,
    canLockPointer: false,
    interactPrompt: null,
    skipHintVisible: false,
    controlsCollapsed: false,
    stats: {
      level: 1,
      xp: 0,
      xpToNext: 80,
      hp: 100,
      maxHp: 100,
      stamina: 100,
      maxStamina: 100,
      mana: 0,
      maxMana: 0,
      usesMana: false,
      playerClass: 'swordsman',
      className: 'Swordsman',
      attackPower: 18,
      defense: 2,
      gold: 25,
      potions: 3,
      weaponName: 'Iron Shortsword',
      armorName: "Traveler's Hoodie",
      weaponAtk: 10,
      armorDef: 1,
      armorHpBonus: 0,
      weaponId: 'iron_sword',
      armorId: 'hoodie',
      inventory: [
        { itemId: 'iron_sword', qty: 1 },
        { itemId: 'hoodie', qty: 1 },
        { itemId: 'health_potion', qty: 3 },
      ],
    },
    boss: {
      visible: false,
      id: 'boss_malakor',
      name: 'MALAKOR, CORRUPTED WYRM',
      title: 'Corrupted Dragon of the Summit',
      level: 8,
      hp: 680,
      maxHp: 680,
      phase: 1,
    },
    world: {
      currentZoneId: 'village',
      discoveredZones: ['village'],
      unlockedWaystones: ['village'],
      defeatedBosses: [],
      realmSeals: [],
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
    },
    mounts: {
      mounted: false,
      equippedMountId: 'warhorse',
      unlockedMounts: ['warhorse'],
    },
    pets: {
      equippedPetId: 'blue_slime',
      unlockedPets: ['blue_slime'],
    },
    party: {
      connected: false,
      mode: 'peerjs',
      status: 'idle',
      statusDetail: 'Online WebRTC (PeerJS)',
      roomCode: '',
      isHost: false,
      localUid: '',
      playerName: 'Hero-101',
      modeShort: 'Online Co-op (2–10P · WebRTC)',
      modeDesc: '',
      maxPlayers: 10,
      playerCount: 1,
      hostDisconnected: false,
      canWarpToHost: false,
      players: {},
      companions: [],
      maxAllowedCompanions: 3,
    },
    audio: {
      musicEnabled: true,
      sfxEnabled: true,
    },
    toast: null,
    caption: null,
    zoneBanner: null,
    storyBeat: null,
    titles: {
      activeTitleId: null,
      activeTitleName: null,
      activeTitleColor: '#f0cf82',
      unlockedTitles: [],
    },
    teleport: { opacity: 0, text: '' },
    damageVignette: 0,
    lowHpPulse: false,
    downed: {
      active: false,
      timer: 0,
      maxTimer: 20,
      reviveProgress: 0,
    },
    revivingTarget: null,
    saveMeta: SaveManager.getMeta(),
    runSummary: null,
    enemiesSlain: 0,
    questsMap: {},
    trackedQuestId: 'main_summoning',
    combat: {
      comboStep: 0,
      activeAttackLabel: null,
      dodgeCooldownPct: 0,
      isDodging: false,
      isBlocking: false,
      isAiming: false,
      parryWindowActive: false,
      chargeProgress: 0,
      empoweredTimer: 0,
      lockTarget: null,
    },
    settings: {
      touchMode: 'auto',
      touchSensitivity: 1.0,
      graphicsQuality: 'high',
      touchControlsActive: false,
      isMobileDevice: false,
    },
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const worldOverlaysRef = useRef<HTMLDivElement | null>(null);
  const compassTrackRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<HUDSnapshot>(() => createInitialSnapshot());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    const overlaysEl = worldOverlaysRef.current;
    if (!mountEl || !overlaysEl) return;

    const engine = new GameEngine(mountEl, overlaysEl, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onChatUpdate: (msgs) => setChatMessages(msgs),
      onModalChange: (modal, dlg) => {
        setActiveModal(modal);
        setDialogue(dlg);
        if (modal !== 'none') setMobileChatOpen(false);
      },
      onFocusChat: () => {
        setMobileChatOpen(true);
        window.setTimeout(() => chatInputRef.current?.focus(), 0);
      },
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Re-attach compass track DOM node whenever fantasy HUD mounts/unmounts
  useEffect(() => {
    if (hud.fantasyHudVisible && !hud.settings.touchControlsActive && compassTrackRef.current) {
      engineRef.current?.attachCompassTrack(compassTrackRef.current);
    }
  }, [hud.fantasyHudVisible, hud.settings.touchControlsActive]);

  const handleTouchMove = useCallback((mx: number, mz: number, sprint: boolean) => {
    engineRef.current?.setVirtualMove(mx, mz, sprint);
  }, []);
  const handleTouchLook = useCallback((dx: number, dy: number) => {
    engineRef.current?.addTouchLook(dx, dy);
  }, []);
  const handleTouchAttack = useCallback((held: boolean) => {
    engineRef.current?.setTouchAttack(held);
  }, []);
  const handleTouchBlock = useCallback((held: boolean) => {
    engineRef.current?.setTouchBlock(held);
  }, []);
  const handleTouchDodge = useCallback(() => {
    engineRef.current?.triggerTouchDodge();
  }, []);
  const handleTouchJump = useCallback(() => {
    engineRef.current?.triggerTouchJump();
  }, []);
  const handleTouchLockOn = useCallback(() => {
    engineRef.current?.triggerTouchLockOn();
  }, []);
  const handleTouchInteract = useCallback((held: boolean) => {
    engineRef.current?.setTouchInteract(held);
  }, []);

  const showTouchOverlay =
    hud.settings.touchControlsActive &&
    activeModal === 'none' &&
    (hud.phase === 'FANTASY_PLAY' || hud.phase === 'BEDROOM_MORNING' || hud.phase === 'BEDROOM_NIGHT');

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#090b12]">
      {/* Isolated WebGL Canvas Container (never re-rendered on HUD changes) */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* 3D Projected World Overlays (Enemy HP bars, Damage Popups, Remote Player Tags) */}
      <div ref={worldOverlaysRef} className="fixed inset-0 z-10 pointer-events-none overflow-hidden" />

      {/* Title Screen */}
      <TitleScreen
        hud={hud}
        onContinue={() => engineRef.current?.loadSavedGame()}
        onNewStory={() => engineRef.current?.startNewStory()}
        onSetCoopMode={(mode) => engineRef.current?.setCoopMode(mode)}
        onHostRoom={(room, name, mode) =>
          engineRef.current?.connectCoop(room, name, true, true, mode) ?? Promise.resolve(null)
        }
        onJoinRoom={(room, name, mode) =>
          engineRef.current?.connectCoop(room, name, false, true, mode) ?? Promise.resolve(null)
        }
        onToggleMusic={() => engineRef.current?.toggleMusic()}
        onToggleSFX={() => engineRef.current?.toggleSFX()}
        onSetGraphicsQuality={(q) => engineRef.current?.setGraphicsQuality(q)}
      />

      {/* Active Gameplay HUD */}
      <GameHUD
        hud={hud}
        chatMessages={chatMessages}
        compassRef={compassTrackRef}
        chatInputRef={chatInputRef}
        mobileChatOpen={mobileChatOpen}
        onCloseMobileChat={() => setMobileChatOpen(false)}
        onSave={() => engineRef.current?.saveGame(false)}
        onToggleMusic={() => engineRef.current?.toggleMusic()}
        onToggleSFX={() => engineRef.current?.toggleSFX()}
        onOpenPause={() => engineRef.current?.openPauseMenu()}
        onOpenMap={() => engineRef.current?.openModal('map')}
        onToggleMount={() => engineRef.current?.toggleMount()}
        onOpenCoop={() => engineRef.current?.openModal('mp')}
        onOpenGuildBoard={() => engineRef.current?.openModal('guild_board')}
        onWarpToHost={() => engineRef.current?.warpToHost()}
        onSendChat={(text) => engineRef.current?.sendChat(text)}
        onSendCallout={(callout) => engineRef.current?.sendQuickCallout(callout)}
        onSkipIntro={() => engineRef.current?.skipBedroomIntro()}
      />

      {/* Ergonomic Multi-Touch Mobile Gameplay Controls */}
      {showTouchOverlay && (
        <TouchControls
          hud={hud}
          chatOpen={mobileChatOpen}
          onMove={handleTouchMove}
          onCameraLook={handleTouchLook}
          onAttackChange={handleTouchAttack}
          onBlockChange={handleTouchBlock}
          onDodge={handleTouchDodge}
          onJump={handleTouchJump}
          onLockOn={handleTouchLockOn}
          onInteractChange={handleTouchInteract}
          onQuickPotion={() => engineRef.current?.useQuickPotion()}
          onOpenInventory={() => engineRef.current?.openModal('inventory')}
          onOpenQuests={() => engineRef.current?.openModal('questlog')}
          onToggleChat={() => setMobileChatOpen((v) => !v)}
          onToggleMount={() => engineRef.current?.toggleMount()}
          onOpenMap={() => engineRef.current?.openModal('map')}
          onQuickSave={() => engineRef.current?.saveGame(false)}
          onOpenPause={() => engineRef.current?.openPauseMenu()}
        />
      )}

      {/* Interactive Modals (Dialogue, Quests, Inventory, Co-op, Guild Board, Pause, Victory/Defeat) */}
      <Modals
        hud={hud}
        activeModal={activeModal}
        dialogue={dialogue}
        onCloseModal={() => engineRef.current?.closeAllModals()}
        onTrackQuest={(id) => engineRef.current?.trackQuest(id)}
        onSelectTitle={(id) => engineRef.current?.setActiveTitle(id)}
        onUseItem={(id) => engineRef.current?.useInventoryItem(id)}
        onFastTravel={(zoneId) => engineRef.current?.fastTravelToWaystone(zoneId)}
        onToggleMount={() => engineRef.current?.toggleMount()}
        onEquipMount={(id) => engineRef.current?.equipMount(id)}
        onEquipPet={(id) => engineRef.current?.equipPet(id)}
        onSetCoopMode={(mode) => engineRef.current?.setCoopMode(mode)}
        onHostRoom={(room, name, mode) =>
          engineRef.current?.connectCoop(room, name, true, false, mode) ?? Promise.resolve(null)
        }
        onJoinRoom={(room, name, mode) =>
          engineRef.current?.connectCoop(room, name, false, false, mode) ?? Promise.resolve(null)
        }
        onLeaveRoom={() => engineRef.current?.disconnectCoop()}
        onWarpToHost={() => engineRef.current?.warpToHost()}
        onRecruitCompanion={(id) => engineRef.current?.recruitCompanion(id)}
        onDismissCompanion={(id) => engineRef.current?.dismissCompanion(id)}
        onOpenGuildBoard={() => engineRef.current?.openModal('guild_board')}
        onResume={() => engineRef.current?.resumeFromPause()}
        onSave={() => engineRef.current?.saveGame(false)}
        onLoad={() => engineRef.current?.loadSavedGame()}
        onOpenCoop={() => engineRef.current?.openModal('mp')}
        onOpenMap={() => engineRef.current?.openModal('map')}
        onToggleMusic={() => engineRef.current?.toggleMusic()}
        onToggleSFX={() => engineRef.current?.toggleSFX()}
        onSetTouchMode={(m) => engineRef.current?.setTouchMode(m)}
        onSetTouchSensitivity={(v) => engineRef.current?.setTouchSensitivity(v)}
        onSetGraphicsQuality={(q) => engineRef.current?.setGraphicsQuality(q)}
        onReturnTitle={() => engineRef.current?.returnToTitle()}
        onContinueVictory={() => engineRef.current?.continueAfterVictory()}
        onNewStory={() => engineRef.current?.startNewStory()}
        onRespawn={() => engineRef.current?.respawnAtElderbrook()}
      />

      {/* Starter Class Selection Modal (Spawn Summoning Circle & Elderbrook Class Shrine) */}
      {activeModal === 'class_select' && (
        <ClassSelectModal
          currentClass={hud.stats.playerClass}
          required={engineRef.current?.isClassSelectRequired() ?? false}
          touchControlsActive={hud.settings.touchControlsActive}
          onSelectClass={(cls) => engineRef.current?.selectPlayerClass(cls)}
          onClose={() => engineRef.current?.closeAllModals()}
        />
      )}
    </main>
  );
}
