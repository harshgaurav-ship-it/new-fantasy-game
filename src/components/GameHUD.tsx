import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Navigation, Users, X } from 'lucide-react';
import { getClassDef } from '../game/classes';
import { PARTY_CALLOUTS } from '../game/coopRules';
import { BOSS_DEFS, ZONE_CONNECTIONS, ZONE_LIST, ZONES } from '../game/worldData';
import { MOUNT_DEFS, PET_DEFS } from '../game/phase5Data';
import type { ChatMessage, HUDSnapshot } from '../game/types';

interface GameHUDProps {
  hud: HUDSnapshot;
  chatMessages: ChatMessage[];
  compassRef: React.RefObject<HTMLDivElement | null>;
  chatInputRef: React.RefObject<HTMLInputElement | null>;
  mobileChatOpen: boolean;
  onCloseMobileChat: () => void;
  onSave: () => void;
  onToggleMusic: () => void;
  onToggleSFX: () => void;
  onOpenPause: () => void;
  onOpenMap: () => void;
  onToggleMount: () => void;
  onOpenCoop: () => void;
  onOpenGuildBoard: () => void;
  onWarpToHost: () => void;
  onSendChat: (text: string) => void;
  onSendCallout: (callout: string) => void;
  onSkipIntro: () => void;
}

function worldToMiniMap(wx: number, wz: number): { x: number; y: number } {
  const x = ((wx + 245) / 490) * 204 + 6;
  const y = ((wz + 148) / 326) * 108 + 6;
  return { x: Math.max(8, Math.min(208, x)), y: Math.max(8, Math.min(112, y)) };
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  chatMessages,
  compassRef,
  chatInputRef,
  mobileChatOpen,
  onCloseMobileChat,
  onSave,
  onToggleMusic,
  onToggleSFX,
  onOpenPause,
  onOpenMap,
  onToggleMount,
  onOpenCoop,
  onOpenGuildBoard,
  onWarpToHost,
  onSendChat,
  onSendCallout,
  onSkipIntro,
}) => {
  const isTouch = hud.settings.touchControlsActive;
  const [chatDraft, setChatDraft] = useState('');
  const [ghostHpPct, setGhostHpPct] = useState(100);
  const [partyCollapsed, setPartyCollapsed] = useState(isTouch);
  const [roomCopied, setRoomCopied] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPartyCollapsed(isTouch);
  }, [isTouch]);

  const hpPct = Math.max(0, Math.min(100, (hud.stats.hp / Math.max(1, hud.stats.maxHp)) * 100));
  const stamPct = Math.max(0, Math.min(100, (hud.stats.stamina / Math.max(1, hud.stats.maxStamina)) * 100));
  const manaPct = hud.stats.usesMana
    ? Math.max(0, Math.min(100, (hud.stats.mana / Math.max(1, hud.stats.maxMana)) * 100))
    : 0;
  const xpPct = Math.max(0, Math.min(100, (hud.stats.xp / Math.max(1, hud.stats.xpToNext)) * 100));
  const classDef = getClassDef(hud.stats.playerClass);
  const isMeleeComboClass =
    hud.stats.playerClass === 'swordsman' || hud.stats.playerClass === 'tank';

  useEffect(() => {
    if (hpPct >= ghostHpPct) {
      setGhostHpPct(hpPct);
      return;
    }
    const timer = window.setTimeout(() => setGhostHpPct(hpPct), 320);
    return () => window.clearTimeout(timer);
  }, [hpPct, ghostHpPct]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [chatMessages, mobileChatOpen]);

  if (hud.phase === 'TITLE') return null;

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (chatDraft.trim()) {
      onSendChat(chatDraft);
      setChatDraft('');
    }
    chatInputRef.current?.blur();
  };

  const partyEntries = Object.entries(hud.party.players);

  return (
    <>
      {/* Damage & Low-HP Peripheral Vignette */}
      <div
        className="fixed inset-0 pointer-events-none z-10 transition-opacity duration-150"
        style={{
          background:
            'radial-gradient(circle at center, transparent 52%, rgba(205, 28, 36, 0.65) 100%)',
          opacity: Math.max(hud.damageVignette, hud.lowHpPulse ? 0.35 : 0),
        }}
      />

      {/* Teleport Flash Overlay */}
      {hud.teleport.opacity > 0.005 && (
        <div
          className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center px-8"
          style={{
            opacity: hud.teleport.opacity,
            background:
              'radial-gradient(circle at center, #ffffff 0%, #d8f3ff 45%, #88c9ff 100%)',
          }}
        >
          {hud.teleport.text && (
            <p className="max-w-xl text-center text-xl sm:text-2xl font-display font-semibold text-[#16243a]">
              {hud.teleport.text}
            </p>
          )}
        </div>
      )}

      {/* Main Pointer-Pass-Through HUD Wrapper */}
      <div className="fixed inset-0 pointer-events-none z-20 select-none">
        {/* TOP-LEFT: Location, Compact Mobile Vitals, Tracked Quest, Co-op Party */}
        <div
          className={`absolute flex flex-col gap-1.5 ${isTouch ? 'w-[158px] sm:w-[216px]' : 'top-3.5 left-4 w-[256px] gap-2'}`}
          style={
            isTouch
              ? {
                  top: 'max(8px, env(safe-area-inset-top))',
                  left: 'max(8px, env(safe-area-inset-left))',
                }
              : undefined
          }
        >
          <div
            className={`rounded-lg border border-[#e5c16b]/30 shadow-[0_6px_20px_rgba(0,0,0,0.45)] ${
              isTouch ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'
            }`}
            style={{ background: 'rgba(11, 15, 25, 0.86)' }}
          >
            <div className={`font-display font-bold tracking-wider uppercase text-[#f0cf82] truncate ${isTouch ? 'text-xs' : 'text-sm'}`}>
              {hud.locationName}
            </div>
            {!isTouch && <div className="mt-0.5 text-xs text-[#cfd8ea] font-mono-num">{hud.timeDisplay}</div>}
            {hud.fantasyHudVisible && (
              <div className={`${isTouch ? 'mt-0.5' : 'mt-1.5 pt-1.5 border-t border-white/10'} flex items-center justify-between text-[10px] font-mono-num text-[#b8c8e4]`}>
                <span>Realms {hud.world.discoveredZones.length}/8</span>
                <span className="text-[#f0cf82] font-bold">
                  Seals {hud.world.realmSeals.length}/6
                </span>
              </div>
            )}
          </div>

          {/* Compact Top-Left Mobile Hero Vitals (keeps bottom-left clear for Virtual Joystick) */}
          {isTouch && hud.fantasyHudVisible && (
            <div
              data-testid="mobile-vitals-strip"
              className="rounded-lg border border-[#e5c16b]/35 px-2.5 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.48)]"
              style={{ background: 'rgba(11, 15, 25, 0.88)' }}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] mb-1">
                <span className="font-mono-num font-bold text-[#f0cf82]">
                  Lv.{hud.stats.level}{' '}
                  <span style={{ color: classDef.accentHex }}>{classDef.shortName}</span>
                </span>
                <span className="font-mono-num text-white font-bold">
                  {hud.stats.hp}/{hud.stats.maxHp}
                </span>
              </div>
              <div className="relative h-2 rounded-xs bg-white/10 overflow-hidden mb-1">
                <div
                  className="absolute inset-y-0 left-0 bg-[#f6b85c]/80 transition-[width] duration-300"
                  style={{ width: `${ghostHpPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-[#d9383a] transition-[width] duration-100"
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <div className="h-1.5 rounded-xs bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#36b87c] transition-[width] duration-75"
                  style={{ width: `${stamPct}%` }}
                />
              </div>
              {hud.stats.usesMana && (
                <div className="h-1.5 rounded-xs bg-white/10 overflow-hidden mt-1" data-testid="hud-mana-bar">
                  <div
                    className="h-full bg-[#4d9cff] transition-[width] duration-75"
                    style={{ width: `${manaPct}%` }}
                  />
                </div>
              )}
              {hud.combat.empoweredTimer > 0 && (
                <div className="mt-1 text-[9px] font-mono-num font-bold text-[#ffe8a3] uppercase tracking-wider">
                  Counter Ready +35%
                </div>
              )}
            </div>
          )}

          <div
            className={`rounded-lg border border-[#e5c16b]/25 shadow-[0_6px_20px_rgba(0,0,0,0.42)] ${
              isTouch ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'
            }`}
            style={{ background: 'rgba(11, 15, 25, 0.84)' }}
          >
            {hud.simpleObjective ? (
              <>
                <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.16em] text-[#e5c16b]">
                  Objective
                </div>
                <div className="text-[11px] sm:text-xs font-bold text-white mt-0.5 truncate">{hud.simpleObjective.title}</div>
                <p className="text-[10px] sm:text-xs text-[#c7d6ec] mt-0.5 line-clamp-2">{hud.simpleObjective.text}</p>
              </>
            ) : hud.trackedQuest ? (
              <>
                <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.16em] text-[#e5c16b] truncate">
                  {hud.trackedQuest.type}
                </div>
                <div className="text-[11px] sm:text-xs font-bold text-white mt-0.5 truncate">{hud.trackedQuest.title}</div>
                <ul className="mt-1 flex flex-col gap-0.5 text-[10px] sm:text-[11px] text-[#c7d6ec]">
                  {(isTouch
                    ? hud.trackedQuest.objectives.filter((o) => !o.done).slice(0, 1)
                    : hud.trackedQuest.objectives
                  ).map((o) => (
                    <li
                      key={o.id}
                      className={`${o.done ? 'text-[#7ee3a2] line-through opacity-80' : ''} ${isTouch ? 'truncate' : ''}`}
                    >
                      {o.done ? '✓ ' : '• '}
                      {o.text}
                      {o.target > 1 ? ` (${o.current}/${o.target})` : ''}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>

          {(hud.party.connected || hud.party.companions.length > 0) && (
            <div
              data-ui-interactive="true"
              data-testid="party-roster-hud"
              className="pointer-events-auto rounded-lg border border-[#72d4ff]/45 px-3 py-2 shadow-[0_6px_20px_rgba(0,0,0,0.48)]"
              style={{ background: 'rgba(10, 16, 28, 0.90)' }}
            >
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setPartyCollapsed((v) => !v);
                  }}
                  className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8ad8ff] hover:text-white cursor-pointer"
                >
                  <Users className="w-3 h-3 shrink-0" />
                  <span>
                    {hud.party.connected
                      ? `Party ${hud.party.playerCount}/${hud.party.maxPlayers}`
                      : `AI Party (${hud.party.companions.length}/${hud.party.maxAllowedCompanions})`}
                  </span>
                  {partyCollapsed ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronUp className="w-3 h-3" />
                  )}
                </button>

                <div className="flex items-center gap-1">
                  {hud.party.connected && hud.party.roomCode && (
                    <button
                      type="button"
                      tabIndex={-1}
                      title="Copy Room Code"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        try {
                          navigator.clipboard?.writeText(hud.party.roomCode);
                        } catch {
                          // ignore clipboard restriction
                        }
                        setRoomCopied(true);
                        window.setTimeout(() => setRoomCopied(false), 1400);
                      }}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-[9px] font-mono-num text-[#d7e8ff] cursor-pointer"
                    >
                      {roomCopied ? (
                        <Check className="w-2.5 h-2.5 text-[#7ee3a2]" />
                      ) : (
                        <Copy className="w-2.5 h-2.5 text-[#f0cf82]" />
                      )}
                      {hud.party.roomCode}
                    </button>
                  )}
                </div>
              </div>

              {!partyCollapsed && (
                <>
                  <ul className="mt-1.5 max-h-[138px] overflow-y-auto custom-scroll flex flex-col gap-1.5 pr-0.5">
                    {hud.party.connected &&
                      partyEntries.map(([uid, p]) => {
                        const cls = getClassDef(p.playerClass);
                        const memberHpPct = Math.max(
                          0,
                          Math.min(100, (p.hp / Math.max(1, p.maxHp || 100)) * 100),
                        );
                        return (
                          <li key={uid} className="text-[11px]">
                            <div className="flex items-center justify-between gap-1 text-[#e6f2ff]">
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="inline-block w-2 h-2 rounded-full shrink-0"
                                  style={{ background: p.downed ? '#ff5555' : cls.accentHex }}
                                />
                                <span className="truncate font-semibold">
                                  {p.isHost ? '★ ' : ''}
                                  {p.name}
                                  {uid === hud.party.localUid ? ' (You)' : ''}
                                </span>
                              </span>
                              <span className="text-[9px] text-[#9eb8db] shrink-0 font-mono-num">
                                {p.downed ? 'DOWNED' : cls.shortName}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <div className="flex-1 h-1.5 rounded-xs bg-white/10 overflow-hidden">
                                <div
                                  className="h-full transition-[width] duration-150"
                                  style={{
                                    width: `${memberHpPct}%`,
                                    background: p.downed ? '#ef4444' : '#34d399',
                                  }}
                                />
                              </div>
                              <span className="text-[9px] text-[#a7bad8] truncate max-w-[82px]">
                                {p.zoneName || 'Village'}
                              </span>
                            </div>
                          </li>
                        );
                      })}

                    {hud.party.companions.map((comp) => {
                      const cls = getClassDef(comp.playerClass);
                      const compHpPct = Math.max(
                        0,
                        Math.min(100, (comp.hp / Math.max(1, comp.maxHp)) * 100),
                      );
                      return (
                        <li key={comp.id} className="text-[11px]">
                          <div className="flex items-center justify-between gap-1 text-[#e6f2ff]">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="inline-block w-2 h-2 rounded-xs shrink-0"
                                style={{ background: comp.downed ? '#f59e0b' : cls.accentHex }}
                              />
                              <span className="truncate font-semibold text-[#c5ffe0]">
                                [AI] {comp.name}
                              </span>
                            </span>
                            <span className="text-[9px] text-[#95d6b8] shrink-0 font-mono-num">
                              {comp.downed ? 'RECOVER' : cls.shortName}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <div className="flex-1 h-1.5 rounded-xs bg-white/10 overflow-hidden">
                              <div
                                className="h-full transition-[width] duration-150"
                                style={{
                                  width: `${compHpPct}%`,
                                  background: comp.downed ? '#f59e0b' : cls.accentHex,
                                }}
                              />
                            </div>
                            <span className="text-[9px] text-[#a7bad8] font-mono-num">
                              {comp.hp}/{comp.maxHp}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-2 pt-1.5 border-t border-white/10 flex items-center gap-1.5">
                    {hud.party.canWarpToHost && (
                      <button
                        type="button"
                        tabIndex={-1}
                        data-testid="hud-warp-to-host"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onWarpToHost();
                        }}
                        className="flex-1 py-1 px-2 rounded bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Navigation className="w-3 h-3 shrink-0" />
                        Teleport to Host
                      </button>
                    )}
                    {!hud.party.connected && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onOpenGuildBoard();
                        }}
                        className="flex-1 py-1 px-2 rounded bg-[#1a2235] hover:bg-[#24304a] border border-[#e5c16b]/35 text-[#f3e6c4] text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Manage Companions
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* TOP-CENTER: Compass Ribbon (Desktop) & Boss Health Bar */}
        {hud.fantasyHudVisible && !isTouch && (
          <div
            className="absolute top-3.5 left-1/2 -translate-x-1/2 w-[332px] h-8 rounded-lg border border-[#e5c16b]/35 overflow-hidden shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
            style={{ background: 'rgba(11, 15, 25, 0.86)' }}
          >
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-2 bg-[#f0cf82] z-10" />
            <div ref={compassRef} className="relative w-full h-full" />
          </div>
        )}

        {hud.boss.visible && (
          <div
            data-testid="boss-health-bar"
            className={`absolute ${isTouch ? 'top-14' : 'top-14'} left-1/2 -translate-x-1/2 w-[min(520px,calc(100%-32px))] rounded-lg border px-3 sm:px-4 py-2 sm:py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.65)] ${
              hud.boss.phase >= 2 ? 'border-[#d65cff]/80' : 'border-[#ff5c5c]/65'
            }`}
            style={{ background: 'rgba(19, 10, 18, 0.93)' }}
          >
            <div className="flex justify-between items-baseline gap-2 mb-1">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-xs sm:text-sm font-bold tracking-wider uppercase text-[#ffb199]">
                    {hud.boss.name}
                  </span>
                  <span className="text-[10px] font-mono-num font-bold text-[#f0cf82]">
                    LV.{hud.boss.level}
                  </span>
                  {hud.boss.phase >= 2 && (
                    <span className="px-1.5 py-0.5 rounded-xs bg-[#a824d8]/35 border border-[#e08aff]/70 text-[9px] font-bold uppercase tracking-wider text-[#f3c6ff]">
                      Phase 2 · Enraged
                    </span>
                  )}
                </div>
                <div className="text-[10px] tracking-wide text-[#c9b4c9] truncate">
                  {hud.boss.title}
                </div>
              </div>
              <span className="font-mono-num text-xs font-bold text-[#ffd6cc] shrink-0">
                {hud.boss.hp} / {hud.boss.maxHp}
              </span>
            </div>
            <div className="h-2.5 rounded-sm bg-white/10 overflow-hidden">
              <div
                className="h-full transition-[width] duration-100"
                style={{
                  width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%`,
                  background:
                    hud.boss.phase >= 2
                      ? 'linear-gradient(90deg, #8b1fd1 0%, #e03c7e 100%)'
                      : 'linear-gradient(90deg, #b82530 0%, #ef5344 100%)',
                }}
              />
            </div>
          </div>
        )}

        {/* TOP-RIGHT: Desktop Utility Toolbar, Minimap & Collapsible Controls (hidden when Touch Controls active) */}
        {!isTouch && (
        <div className="absolute top-3.5 right-4 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 pointer-events-auto" data-ui-interactive="true">
            {hud.fantasyHudVisible && (
              <>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="desktop-btn-mount"
                  aria-label={hud.mounts.mounted ? 'Dismount [H]' : 'Summon Mount [H]'}
                  title="Summon / Dismount Mount [H]"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMount();
                  }}
                  className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    hud.mounts.mounted
                      ? 'border-[#ffd86b] text-[#ffe99e] bg-[#36260e]/92'
                      : 'border-[#e5c16b]/35 text-[#f3e6c4] hover:bg-[#232d45]'
                  }`}
                  style={hud.mounts.mounted ? undefined : { background: 'rgba(11, 15, 25, 0.88)' }}
                >
                  {hud.mounts.mounted ? 'Riding [H]' : 'Mount [H]'}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="desktop-btn-map"
                  aria-label="Fast-Travel World Map"
                  title="Fast-Travel Map [M]"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenMap();
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-[#62e8ff]/45 text-xs font-semibold text-[#d7f7ff] hover:bg-[#192b40] transition-colors whitespace-nowrap cursor-pointer"
                  style={{ background: 'rgba(11, 15, 25, 0.88)' }}
                >
                  Map [M]
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Quick Save"
                  title="Quick Save [F5]"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSave();
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-[#e5c16b]/35 text-xs font-semibold text-[#f3e6c4] hover:bg-[#232d45] transition-colors whitespace-nowrap cursor-pointer"
                  style={{ background: 'rgba(11, 15, 25, 0.88)' }}
                >
                  Save
                </button>
              </>
            )}

            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.audio.musicEnabled ? 'Mute Music' : 'Enable Music'}
              title="Toggle Music"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMusic();
              }}
              className="px-2.5 py-1.5 rounded-md border border-[#e5c16b]/35 text-xs font-semibold text-[#f3e6c4] hover:bg-[#232d45] transition-colors whitespace-nowrap cursor-pointer"
              style={{ background: 'rgba(11, 15, 25, 0.88)' }}
            >
              Music {hud.audio.musicEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.audio.sfxEnabled ? 'Mute SFX' : 'Enable SFX'}
              title="Toggle SFX"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSFX();
              }}
              className="px-2.5 py-1.5 rounded-md border border-[#e5c16b]/35 text-xs font-semibold text-[#f3e6c4] hover:bg-[#232d45] transition-colors whitespace-nowrap cursor-pointer"
              style={{ background: 'rgba(11, 15, 25, 0.88)' }}
            >
              SFX {hud.audio.sfxEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Menu"
              title="Menu [P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenPause();
              }}
              className="px-2.5 py-1.5 rounded-md border border-[#e5c16b]/45 text-xs font-bold text-[#f0cf82] hover:bg-[#232d45] transition-colors whitespace-nowrap cursor-pointer"
              style={{ background: 'rgba(11, 15, 25, 0.88)' }}
            >
              Menu [P]
            </button>
          </div>

          {/* Compact 8-Realm Mini-Map (clickable to open full World Map) */}
          {hud.fantasyHudVisible && (
            <button
              type="button"
              tabIndex={-1}
              data-ui-interactive="true"
              data-testid="minimap-button"
              aria-label="Open Eight Realms World Map"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenMap();
              }}
              className="pointer-events-auto w-[224px] rounded-lg border border-[#e5c16b]/35 p-2 text-left hover:border-[#f0cf82]/70 transition-colors cursor-pointer shadow-[0_6px_18px_rgba(0,0,0,0.48)]"
              style={{ background: 'rgba(10, 14, 24, 0.88)' }}
            >
              <div className="flex items-center justify-between text-[10px] mb-1">
                <span className="font-display font-bold uppercase tracking-wider text-[#f0cf82]">
                  Eight Realms
                </span>
                <span className="font-mono-num text-[#8be8ff]">
                  [M] Travel {hud.world.unlockedWaystones.length}/8
                </span>
              </div>
              <svg viewBox="0 0 216 120" className="w-full h-[112px] block rounded bg-[#0c111d] border border-white/8">
                {/* Road connections between the 8 zones */}
                {ZONE_CONNECTIONS.map(([aId, bId]) => {
                  const za = ZONES[aId];
                  const zb = ZONES[bId];
                  const pa = worldToMiniMap(za.center.x, za.center.z);
                  const pb = worldToMiniMap(zb.center.x, zb.center.z);
                  return (
                    <line
                      key={`${aId}-${bId}`}
                      x1={pa.x}
                      y1={pa.y}
                      x2={pb.x}
                      y2={pb.y}
                      stroke="#6d7c99"
                      strokeWidth="1.6"
                      strokeDasharray="3 2"
                      opacity="0.7"
                    />
                  );
                })}
                {/* 8 Zone nodes */}
                {ZONE_LIST.map((z) => {
                  const pt = worldToMiniMap(z.center.x, z.center.z);
                  const discovered = hud.world.discoveredZones.includes(z.id);
                  const waystoneOpen = hud.world.unlockedWaystones.includes(z.id);
                  const isCurrent = hud.world.currentZoneId === z.id;
                  const bossDef = z.bossId ? BOSS_DEFS[z.bossId] : null;
                  const bossSlain = bossDef ? hud.world.defeatedBosses.includes(bossDef.id) : false;
                  return (
                    <g key={z.id}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isCurrent ? 6.5 : 5}
                        fill={discovered ? z.mapColor : '#2a3347'}
                        stroke={isCurrent ? '#fff4cf' : bossSlain ? '#7ee3a2' : '#0b0e17'}
                        strokeWidth={isCurrent ? 1.8 : 1.1}
                        opacity={discovered ? 0.95 : 0.6}
                      />
                      {waystoneOpen && (
                        <rect
                          x={pt.x - 7.5}
                          y={pt.y - 5.5}
                          width={3.6}
                          height={3.6}
                          transform={`rotate(45 ${pt.x - 5.7} ${pt.y - 3.7})`}
                          fill="#62e8ff"
                          stroke="#0b0e17"
                          strokeWidth="0.6"
                        />
                      )}
                      {bossDef && (
                        <circle
                          cx={pt.x + 5.2}
                          cy={pt.y - 4.2}
                          r={2.2}
                          fill={bossSlain ? '#7ee3a2' : '#ff5555'}
                          stroke="#0b0e17"
                          strokeWidth="0.7"
                        />
                      )}
                      <text
                        x={pt.x}
                        y={z.id === 'dragon' ? pt.y - 8.5 : pt.y + 11.5}
                        textAnchor="middle"
                        fill={isCurrent ? '#fff4cf' : discovered ? '#dce6f7' : '#7b8aa6'}
                        style={{ fontSize: '6.8px', fontWeight: isCurrent ? 700 : 600 }}
                      >
                        {z.id === 'village'
                          ? 'Hub'
                          : z.id === 'elf'
                            ? 'Elves'
                            : z.id === 'fairy'
                              ? 'Fairies'
                              : z.id === 'dwarf'
                                ? 'Dwarves'
                                : z.id === 'giant'
                                  ? 'Giants'
                                  : z.id === 'demon'
                                    ? 'Demons'
                                    : z.id === 'demihuman'
                                      ? 'Steppes'
                                      : 'Dragon'}
                      </text>
                    </g>
                  );
                })}
                {/* Remote Teammate Markers on Mini-Map */}
                {hud.party.connected &&
                  partyEntries
                    .filter(([uid]) => uid !== hud.party.localUid)
                    .map(([uid, p]) => {
                      const tp = worldToMiniMap(p.x, p.z);
                      return (
                        <circle
                          key={`mm-${uid}`}
                          cx={tp.x}
                          cy={tp.y}
                          r={3.2}
                          fill={p.downed ? '#ff5555' : '#68d5ff'}
                          stroke="#090c14"
                          strokeWidth="0.9"
                        />
                      );
                    })}
                {/* Live Player Marker */}
                {(() => {
                  const pp = worldToMiniMap(hud.world.playerX, hud.world.playerZ);
                  const deg = (Math.atan2(Math.sin(hud.world.playerYaw), -Math.cos(hud.world.playerYaw)) * 180) / Math.PI;
                  return (
                    <g transform={`translate(${pp.x}, ${pp.y}) rotate(${deg})`}>
                      <polygon points="0,-5 3.6,3.8 0,1.8 -3.6,3.8" fill="#ffe680" stroke="#090c14" strokeWidth="0.9" />
                    </g>
                  );
                })()}
              </svg>
            </button>
          )}

          {!hud.controlsCollapsed && (
            <div
              className="rounded-lg border border-white/12 px-3 py-2 text-[11px] leading-relaxed text-[#cfd8ea]"
              style={{ background: 'rgba(11, 15, 25, 0.78)' }}
            >
              <div>
                <span className="text-[#f0cf82] font-mono-num font-bold">WASD</span> Move ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">Space</span> Jump ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">Shift</span> Sprint
              </div>
              <div>
                <span className="text-[#f0cf82] font-mono-num font-bold">LMB/F</span>{' '}
                {classDef.hudHints.light} ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">Hold LMB/R</span>{' '}
                {classDef.hudHints.heavy}
              </div>
              <div>
                <span className="text-[#f0cf82] font-mono-num font-bold">RMB</span>{' '}
                {classDef.hudHints.defense} ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">Alt/C/2xWASD</span> Dodge
              </div>
              <div>
                <span className="text-[#f0cf82] font-mono-num font-bold">V/MMB</span> Lock-On ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">E</span> Interact/Revive ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">Q</span> Potion
              </div>
              <div>
                <span className="text-[#f0cf82] font-mono-num font-bold">H</span> Mount ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">M</span> Fast-Travel ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">I/J/O</span> Bag/Quest/Co-op
              </div>
              <div>
                <span className="text-[#f0cf82] font-mono-num font-bold">T/Enter</span> Chat ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">Y</span> Time ·{' '}
                <span className="text-[#f0cf82] font-mono-num font-bold">G</span> Hide
              </div>
            </div>
          )}
        </div>
        )}

        {/* BOTTOM-LEFT: Desktop Combat Stance Strip + Hero Vitals (hidden when Touch Controls active) */}
        {hud.fantasyHudVisible && !isTouch && (
          <div className="absolute bottom-4 left-4 w-[292px] flex flex-col gap-2">
            {/* Compact Combat Stance Strip (Combo/Class, Block/Aim/Ward, Heavy Charge, Dodge Readiness) */}
            <div
              className={`rounded-lg border px-3 py-2 shadow-[0_6px_18px_rgba(0,0,0,0.48)] transition-colors ${
                hud.combat.parryWindowActive
                  ? 'border-[#ffe18c]/85'
                  : hud.combat.isAiming
                    ? 'border-[#68d99a]/80'
                    : hud.combat.isBlocking
                      ? 'border-[#72d4ff]/70'
                      : hud.combat.chargeProgress > 0.01
                        ? 'border-[#ffae42]/80'
                        : 'border-[#e5c16b]/30'
              }`}
              style={{ background: 'rgba(11, 15, 25, 0.88)' }}
            >
              <div className="flex items-center justify-between gap-2">
                {isMeleeComboClass ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] uppercase tracking-[0.14em] text-[#9eb0cf] font-semibold">
                      Combo
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3].map((step) => {
                        const active = hud.combat.comboStep >= step;
                        const isFinisher = step === 3 && active;
                        return (
                          <span
                            key={step}
                            className={`inline-block h-2 w-4 rounded-xs border transition-colors ${
                              isFinisher
                                ? 'bg-[#f6c85e] border-[#fff0b8]'
                                : active
                                  ? 'bg-[#e5b14c] border-[#f6dc93]'
                                  : 'bg-white/10 border-white/15'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] uppercase tracking-[0.14em] text-[#9eb0cf] font-semibold">
                      Stance
                    </span>
                    <span
                      className="text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: classDef.accentHex }}
                    >
                      {classDef.shortName}
                    </span>
                  </div>
                )}
                <span
                  className={`text-[11px] font-semibold truncate max-w-[140px] ${
                    hud.combat.parryWindowActive
                      ? 'text-[#ffe696]'
                      : hud.combat.isAiming
                        ? 'text-[#7eeea9]'
                        : hud.combat.isBlocking
                          ? 'text-[#8ad8ff]'
                          : hud.combat.chargeProgress > 0.01
                            ? 'text-[#ffc96b]'
                            : 'text-[#f3e6c4]'
                  }`}
                >
                  {hud.combat.parryWindowActive
                    ? hud.stats.playerClass === 'wizard'
                      ? 'Ward Parry'
                      : hud.stats.playerClass === 'tank'
                        ? 'Shield Bash'
                        : 'Parry Window'
                    : hud.combat.isAiming
                      ? 'Focused Aim'
                      : hud.combat.isBlocking
                        ? hud.stats.playerClass === 'wizard'
                          ? 'Arcane Ward'
                          : hud.stats.playerClass === 'tank'
                            ? 'Fortress Guard'
                            : 'Blocking'
                        : hud.combat.chargeProgress > 0.01
                          ? hud.stats.playerClass === 'archer'
                            ? 'Drawing Volley'
                            : hud.stats.playerClass === 'wizard'
                              ? 'Channeling Nova'
                              : hud.stats.playerClass === 'tank'
                                ? 'Charging Slam'
                                : 'Charging Cleave'
                          : hud.combat.isDodging
                            ? 'Dodge Roll'
                            : hud.combat.activeAttackLabel ??
                              (hud.combat.lockTarget ? 'Locked On' : 'Ready')}
                </span>
              </div>

              {hud.combat.chargeProgress > 0.01 && (
                <div className="mt-1.5 flex items-center gap-2 text-[10px]">
                  <span className="uppercase tracking-wider text-[#ffd47a] font-bold whitespace-nowrap">
                    Charge
                  </span>
                  <div className="flex-1 h-1.5 rounded-xs bg-white/10 overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{
                        width: `${Math.round(hud.combat.chargeProgress * 100)}%`,
                        background:
                          hud.combat.chargeProgress >= 0.95 ? '#fff3c4' : '#f6ad42',
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
                <div className="flex items-center gap-1.5 flex-1">
                  <span className="font-mono-num font-bold text-[#f0cf82]">[Alt/C]</span>
                  <span className="uppercase tracking-wider text-[#b6c5df]">Dodge</span>
                  <div className="flex-1 h-1.5 rounded-xs bg-white/10 overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{
                        width: `${Math.round((1 - hud.combat.dodgeCooldownPct) * 100)}%`,
                        background:
                          hud.combat.dodgeCooldownPct <= 0.01 ? '#6cd4ff' : '#4a6b8c',
                      }}
                    />
                  </div>
                </div>

                {hud.combat.empoweredTimer > 0 ? (
                  <span className="px-1.5 py-0.5 rounded-xs bg-[#e5b14c]/25 border border-[#f6dc93]/70 text-[#ffe8a3] font-mono-num font-bold whitespace-nowrap">
                    COUNTER +35%
                  </span>
                ) : (
                  <span className="text-[#9eb0cf] font-mono-num whitespace-nowrap">
                    [RMB] {classDef.hudHints.defense}
                  </span>
                )}
              </div>
            </div>

            <div
              className="rounded-lg border border-[#e5c16b]/35 px-3.5 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
              style={{ background: 'rgba(11, 15, 25, 0.90)' }}
            >
              <div className="flex items-baseline justify-between mb-1.5 gap-2">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[10px] uppercase tracking-[0.14em] text-[#9eb0cf] font-semibold">
                    Lv.
                  </span>
                  <span className="font-mono-num text-xl font-bold text-[#f0cf82] leading-none">
                    {hud.stats.level}
                  </span>
                  <span
                    className="text-xs font-bold tracking-wide truncate"
                    style={{ color: classDef.accentHex }}
                  >
                    {classDef.shortName}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#d4e1f7] shrink-0">
                  <span className="whitespace-nowrap">
                    {hud.stats.weaponId === 'iron_sword'
                      ? hud.stats.playerClass === 'archer'
                        ? 'Recurve Bow'
                        : hud.stats.playerClass === 'wizard'
                          ? 'Arcane Staff'
                          : hud.stats.playerClass === 'tank'
                            ? 'Heavy Warhammer'
                            : hud.stats.weaponName
                      : hud.stats.weaponName}
                  </span>
                </div>
              </div>

              {hud.titles.activeTitleName && (
                <div
                  data-testid="hud-active-title"
                  className="mb-2 text-[11px] font-bold tracking-wide truncate"
                  style={{ color: hud.titles.activeTitleColor }}
                >
                  « {hud.titles.activeTitleName} »
                </div>
              )}

              {/* HP Bar with delayed trailing ghost bar */}
              <div className="mb-1.5">
                <div className="flex justify-between text-[11px] mb-0.5">
                  <span className="uppercase tracking-wider text-[#cfd8ea] font-semibold">HP</span>
                  <span className="font-mono-num text-white font-bold">
                    {hud.stats.hp} / {hud.stats.maxHp}
                  </span>
                </div>
                <div className="relative h-2.5 rounded-sm bg-white/10 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#f6b85c]/80 transition-[width] duration-300"
                    style={{ width: `${ghostHpPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-[#d9383a] transition-[width] duration-100"
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>

              {/* Stamina Bar */}
              <div className="mb-1.5">
                <div className="flex justify-between text-[11px] mb-0.5">
                  <span className="uppercase tracking-wider text-[#cfd8ea] font-semibold">
                    Stamina
                  </span>
                  <span className="font-mono-num text-[#a6f0c6]">
                    {hud.stats.stamina} / {hud.stats.maxStamina}
                  </span>
                </div>
                <div className="h-2 rounded-sm bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#36b87c] transition-[width] duration-75"
                    style={{ width: `${stamPct}%` }}
                  />
                </div>
              </div>

              {/* Wizard Mana Bar */}
              {hud.stats.usesMana && (
                <div className="mb-1.5" data-testid="hud-mana-bar">
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="uppercase tracking-wider text-[#9ecaff] font-semibold">
                      Mana
                    </span>
                    <span className="font-mono-num text-[#b8dcff] font-bold">
                      {hud.stats.mana} / {hud.stats.maxMana}
                    </span>
                  </div>
                  <div className="h-2 rounded-sm bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#4d9cff] transition-[width] duration-75"
                      style={{ width: `${manaPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* XP Bar */}
              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="uppercase tracking-wider text-[#9db0cf]">XP</span>
                  <span className="font-mono-num text-[#b8d4ff]">
                    {hud.stats.xp} / {hud.stats.xpToNext}
                  </span>
                </div>
                <div className="h-1.5 rounded-sm bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#5c8dff] transition-[width] duration-150"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>

              {/* Potions & Gold Footer */}
              <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-xs text-[#f0cf82]">
                <span className="flex items-center gap-1.5 font-mono-num">
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
                    <path
                      d="M9 3h6v2l-1 1v3l4.5 6.5A3 3 0 0116 20H8a3 3 0 01-2.5-4.5L10 9V6L9 5V3z"
                      fill="#e24b53"
                      stroke="#090b12"
                      strokeWidth="1.2"
                    />
                  </svg>
                  [Q] Potions: {hud.stats.potions}
                </span>
                <span className="font-mono-num font-bold">{hud.stats.gold}g</span>
              </div>

              {/* Active Mount & Loot Pet Strip */}
              <div className="mt-1.5 pt-1.5 border-t border-white/8 flex items-center justify-between gap-2 text-[10px]">
                <span
                  className={`truncate font-semibold ${hud.mounts.mounted ? 'text-[#ffe680]' : 'text-[#a6b8d8]'}`}
                >
                  [H] {MOUNT_DEFS[hud.mounts.equippedMountId].name}
                  {hud.mounts.mounted ? ' · Riding' : ''}
                </span>
                <span className="truncate font-semibold text-[#7ee8ff] shrink-0">
                  {hud.pets.equippedPetId ? PET_DEFS[hud.pets.equippedPetId].perkLabel : 'No Pet'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Co-op & Adventure Chat (Bottom-Right on Desktop, Top-Center Drawer when toggled on Mobile) */}
        {hud.fantasyHudVisible && (!isTouch || mobileChatOpen) && (
          <div
            data-ui-interactive="true"
            data-testid="party-chat-box"
            className={
              isTouch
                ? 'fixed left-1/2 -translate-x-1/2 z-40 w-[min(350px,92vw)] rounded-xl border border-[#7dd3fc]/45 p-2.5 pointer-events-auto shadow-[0_12px_36px_rgba(0,0,0,0.72)]'
                : 'absolute bottom-4 right-4 w-[298px] rounded-lg border border-white/15 p-2.5 pointer-events-auto shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
            }
            style={{
              background: isTouch ? 'rgba(10, 15, 27, 0.96)' : 'rgba(11, 15, 25, 0.86)',
              ...(isTouch ? { top: 'max(60px, calc(env(safe-area-inset-top) + 56px))' } : {}),
            }}
          >
            {isTouch && (
              <div className="flex items-center justify-between mb-1.5 pb-1 border-b border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8ad8ff]">
                  Party Chat &amp; Callouts
                </span>
                <button
                  type="button"
                  data-testid="close-mobile-chat"
                  onClick={onCloseMobileChat}
                  aria-label="Close Party Chat"
                  className="min-w-[32px] min-h-[32px] rounded-md bg-white/8 text-[#dce6f8] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {/* Quick Callout Pings */}
            <div className="grid grid-cols-4 gap-1 mb-1.5">
              {PARTY_CALLOUTS.map((callout) => (
                <button
                  key={callout}
                  type="button"
                  tabIndex={-1}
                  data-testid={`callout-${callout.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSendCallout(callout);
                  }}
                  className="px-1 py-1 rounded bg-white/7 hover:bg-[#dfb152]/25 border border-white/12 hover:border-[#e5c16b]/55 text-[9.5px] font-semibold text-[#e6ecf7] hover:text-[#fff5d6] cursor-pointer truncate"
                  title={`Send quick ping: ${callout}`}
                >
                  {callout}
                </button>
              ))}
            </div>

            <div className="h-[82px] overflow-y-auto custom-scroll flex flex-col gap-1 text-[11px] leading-snug mb-2 pr-1">
              {chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={m.sys ? 'text-[#f0cf82] italic' : 'text-[#e2eaf8] break-words'}
                >
                  {m.sys ? (
                    m.text
                  ) : (
                    <>
                      <span className="font-bold text-[#8ad8ff]">{m.sender}: </span>
                      {m.text}
                    </>
                  )}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={submitChat} className="flex gap-1.5">
              <label className="sr-only" htmlFor="hud-chat-input">
                Chat message
              </label>
              <input
                id="hud-chat-input"
                ref={chatInputRef}
                type="text"
                maxLength={120}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Press Enter or T to chat..."
                className="flex-1 px-2.5 py-1.5 rounded bg-white/8 border border-white/15 text-xs text-white placeholder-[#8fa0bf] focus:outline-none focus:border-[#e5c16b]"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Send
              </button>
            </form>
          </div>
        )}

        {/* Target Lock-On Screen-Projected Reticle */}
        {hud.fantasyHudVisible && hud.combat.lockTarget && hud.combat.lockTarget.visible && (
          <div
            className="fixed pointer-events-none z-20 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
            style={{
              left: `${hud.combat.lockTarget.screenX}px`,
              top: `${hud.combat.lockTarget.screenY}px`,
            }}
          >
            <svg viewBox="0 0 48 48" className="w-11 h-11 drop-shadow-[0_0_8px_rgba(246,200,94,0.85)]" aria-hidden="true">
              <polygon
                points="24,4 44,24 24,44 4,24"
                fill="none"
                stroke="#f6d67a"
                strokeWidth="2.2"
              />
              <polygon
                points="24,15 33,24 24,33 15,24"
                fill="none"
                stroke="#ff7854"
                strokeWidth="1.6"
              />
              <circle cx="24" cy="24" r="2.4" fill="#fff4d1" />
            </svg>
            <div
              className="mt-0.5 px-2 py-0.5 rounded-xs border border-[#f6d67a]/55 text-[10px] font-bold tracking-wider uppercase text-[#fff1c7] whitespace-nowrap"
              style={{ background: 'rgba(11, 15, 25, 0.86)' }}
            >
              {hud.combat.lockTarget.name} · Lv.{hud.combat.lockTarget.level}
            </div>
          </div>
        )}

        {/* Archer Precision Aim Reticle */}
        {hud.fantasyHudVisible && hud.combat.isAiming && (
          <div
            data-testid="archer-aim-reticle"
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-20"
          >
            <svg
              viewBox="0 0 64 64"
              className="w-12 h-12 drop-shadow-[0_0_8px_rgba(104,217,154,0.75)]"
              aria-hidden="true"
            >
              <circle
                cx="32"
                cy="32"
                r="14"
                fill="none"
                stroke="#68d99a"
                strokeWidth="1.6"
                strokeDasharray="10 6"
              />
              <line x1="32" y1="6" x2="32" y2="17" stroke="#e8fff1" strokeWidth="1.8" />
              <line x1="32" y1="47" x2="32" y2="58" stroke="#e8fff1" strokeWidth="1.8" />
              <line x1="6" y1="32" x2="17" y2="32" stroke="#e8fff1" strokeWidth="1.8" />
              <line x1="47" y1="32" x2="58" y2="32" stroke="#e8fff1" strokeWidth="1.8" />
              <circle cx="32" cy="32" r="2.2" fill="#f6dc93" />
            </svg>
          </div>
        )}

        {/* Center Crosshair when Pointer Locked */}
        {hud.pointerLocked && !hud.combat.isAiming && (
          <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/80 shadow-[0_0_6px_#000]" />
        )}

        {/* Pointer Lock Hint (Desktop only) */}
        {!isTouch && !hud.pointerLocked && hud.canLockPointer && !hud.boss.visible && (
          <div
            data-testid="desktop-pointer-hint"
            className="absolute top-14 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-md border border-[#e5c16b]/30 text-xs text-[#f0cf82] whitespace-nowrap"
            style={{ background: 'rgba(11, 15, 25, 0.84)' }}
          >
            LMB/F {classDef.hudHints.light} · Hold LMB/R {classDef.hudHints.heavy} · RMB{' '}
            {classDef.hudHints.defense} · Alt/C Dodge · V/MMB Lock-On
          </div>
        )}

        {/* Toast Notification */}
        {hud.toast && !hud.storyBeat && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 rounded-lg border border-[#e5c16b]/70 text-center shadow-[0_10px_28px_rgba(0,0,0,0.6)] ${
              isTouch
                ? hud.boss.visible
                  ? 'top-24 px-3.5 py-1.5'
                  : 'top-14 px-3.5 py-1.5'
                : hud.boss.visible
                  ? 'top-32 px-5 py-2'
                  : 'top-24 px-5 py-2'
            }`}
            style={{ background: 'rgba(18, 24, 38, 0.94)' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#f0cf82]">
              {hud.toast.tag}
            </div>
            <div className={`${isTouch ? 'text-xs' : 'text-sm'} font-semibold text-white`}>{hud.toast.msg}</div>
          </div>
        )}

        {/* Story-Beat Milestone Banner (takes priority over zone banner, never collides with Boss Bar) */}
        {hud.storyBeat && !hud.boss.visible && (
          <div
            data-testid="story-beat-banner"
            className="fixed top-[20%] left-1/2 -translate-x-1/2 w-[min(540px,calc(100%-48px))] rounded-xl border border-[#e5c16b]/70 px-6 py-3.5 text-center pointer-events-none shadow-[0_14px_40px_rgba(0,0,0,0.75)]"
            style={{ background: 'rgba(13, 17, 29, 0.94)' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#f0cf82]">
              {hud.storyBeat.actLabel}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.08em] uppercase text-[#fff5d6] mt-0.5">
              {hud.storyBeat.title}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#cfdcf2]">{hud.storyBeat.subtitle}</p>
          </div>
        )}

        {/* Zone Arrival Banner (never collides with active Boss Health Bar or Story-Beat Banner) */}
        {hud.zoneBanner && !hud.boss.visible && !hud.storyBeat && (
          <div className={`fixed left-1/2 -translate-x-1/2 text-center pointer-events-none ${isTouch ? 'top-[18%]' : 'top-[23%]'}`}>
            <h2 className={`font-display font-bold tracking-[0.14em] uppercase text-[#fff5d6] world-label-shadow ${isTouch ? 'text-2xl sm:text-4xl' : 'text-3xl sm:text-5xl'}`}>
              {hud.zoneBanner.title}
            </h2>
            <p className="mt-1 text-[11px] sm:text-sm font-semibold tracking-[0.2em] uppercase text-[#f0cf82] world-label-shadow">
              {hud.zoneBanner.subtitle}
            </p>
          </div>
        )}

        {/* Host Disconnected Alert Banner */}
        {hud.fantasyHudVisible && hud.party.hostDisconnected && (
          <div
            data-ui-interactive="true"
            className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 rounded-lg border border-[#ef4444]/70 px-4 py-2 flex items-center gap-3 shadow-[0_10px_28px_rgba(0,0,0,0.65)]"
            style={{ background: 'rgba(34, 12, 16, 0.94)' }}
          >
            <span className="text-xs font-semibold text-[#fecaca]">
              Host Disconnected — switched to solo play.
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenCoop();
              }}
              className="px-2.5 py-1 rounded bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-[11px] font-bold cursor-pointer whitespace-nowrap"
            >
              Co-op [O]
            </button>
          </div>
        )}

        {/* Co-op Downed State Overlay */}
        {hud.fantasyHudVisible && hud.downed.active && (
          <div
            data-testid="downed-overlay"
            className="absolute bottom-36 left-1/2 -translate-x-1/2 w-[min(430px,calc(100%-32px))] rounded-xl border border-[#f59e0b]/80 px-5 py-3.5 text-center shadow-[0_14px_40px_rgba(0,0,0,0.78)]"
            style={{ background: 'rgba(24, 12, 14, 0.94)' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#fde047]">
              Downed · Rescue Beacon Active
            </div>
            <div className="font-display text-lg font-bold text-[#fff4d6] mt-0.5">
              Waiting for Teammate ({Math.ceil(hud.downed.timer)}s)
            </div>
            <p className="text-xs text-[#e5d0c8] mt-1">
              A teammate can approach your golden beacon and hold <span className="font-mono-num font-bold text-[#fde047]">[E]</span> to revive you at 40% HP.
            </p>
            {hud.downed.reviveProgress > 0.01 ? (
              <div className="mt-2.5">
                <div className="text-[11px] font-bold text-[#86efac] mb-1">
                  Being Revived… {Math.round(hud.downed.reviveProgress * 100)}%
                </div>
                <div className="h-2 rounded-sm bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#34d399] transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.downed.reviveProgress * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-2.5 h-1.5 rounded-sm bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#f59e0b] transition-[width] duration-100"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.downed.timer / Math.max(1, hud.downed.maxTimer)) * 100))}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Active Reviving Teammate Progress Bar */}
        {hud.fantasyHudVisible && hud.revivingTarget && (
          <div
            data-testid="reviving-progress"
            className="absolute bottom-40 left-1/2 -translate-x-1/2 w-[280px] rounded-lg border border-[#34d399]/75 px-4 py-2.5 text-center shadow-[0_10px_28px_rgba(0,0,0,0.68)]"
            style={{ background: 'rgba(10, 22, 18, 0.94)' }}
          >
            <div className="text-xs font-bold text-[#86efac] mb-1">
              Reviving {hud.revivingTarget.name}… {Math.round(hud.revivingTarget.progress * 100)}%
            </div>
            <div className="h-2 rounded-sm bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#34d399] transition-[width] duration-75"
                style={{ width: `${Math.round(hud.revivingTarget.progress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Desktop Interact Prompt (Touch Controls renders interactive contextual button instead) */}
        {!isTouch && hud.interactPrompt && (
          <div
            className="absolute bottom-28 left-1/2 -translate-x-1/2 rounded-lg border border-[#e5c16b]/75 px-4 py-2 text-sm font-semibold text-[#fff6db] whitespace-nowrap shadow-[0_6px_20px_rgba(0,0,0,0.65)]"
            style={{ background: 'rgba(11, 16, 28, 0.92)' }}
          >
            <span className="font-mono-num text-[#f0cf82] mr-2">[E]</span>
            {hud.interactPrompt}
          </div>
        )}

        {/* Caption Bar */}
        {hud.caption && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 rounded-lg border border-[#e5c16b]/30 px-3.5 py-1.5 text-center text-xs sm:text-sm text-[#eef2fb] ${
              isTouch
                ? 'bottom-[244px] sm:bottom-3 max-w-[min(320px,88vw)] sm:max-w-[min(310px,46vw)]'
                : 'bottom-6 max-w-[500px]'
            }`}
            style={{ background: 'rgba(10, 14, 24, 0.90)' }}
          >
            {hud.caption}
          </div>
        )}

        {/* Bedroom Intro Skip Button */}
        {hud.skipHintVisible && (
          <button
            type="button"
            tabIndex={-1}
            data-ui-interactive="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onSkipIntro();
            }}
            className={`pointer-events-auto absolute min-h-[44px] px-4 py-2 rounded-lg border border-[#e5c16b]/45 text-xs font-semibold text-[#f3e6c4] hover:bg-[#232d45] cursor-pointer ${
              isTouch ? 'right-4 bottom-4' : 'bottom-4 right-4'
            }`}
            style={{ background: 'rgba(11, 15, 25, 0.88)' }}
          >
            {isTouch ? 'Skip Intro' : 'Skip Intro [Tab]'}
          </button>
        )}
      </div>
    </>
  );
};
