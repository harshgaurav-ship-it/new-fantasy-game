import React, { useState } from 'react';
import { Check, Copy, Globe, Layers, Lock, Navigation, Shield, Sparkles, Sword, Target, Users } from 'lucide-react';
import {
  BOSS_DEFS,
  ITEM_DB,
  RARITY_HEX,
  TITLE_DB,
  WING_BOSS_IDS,
  ZONE_CONNECTIONS,
  ZONE_LIST,
  ZONES,
} from '../game/worldData';
import { getClassDef } from '../game/classes';
import { COMPANION_ROSTER, sanitizeRoomCode } from '../game/coopRules';
import {
  GRAPHICS_PRESET_LIST,
  GRAPHICS_PRESETS,
  type GraphicsQuality,
  type TouchControlsMode,
} from '../game/mobileSettings';
import {
  MOUNT_DEFS,
  MOUNT_LIST,
  PET_DEFS,
  PET_LIST,
  WAYSTONE_DEFS,
  type MountId,
  type PetId,
} from '../game/phase5Data';
import type { ActiveModal } from '../game/engine';
import type { CoopTransportMode, DialogueState, HUDSnapshot, ZoneId } from '../game/types';

interface ModalsProps {
  hud: HUDSnapshot;
  activeModal: ActiveModal;
  dialogue: DialogueState | null;
  onCloseModal: () => void;
  onTrackQuest: (questId: string) => void;
  onSelectTitle: (titleId: string | null) => void;
  onUseItem: (itemId: string) => void;
  onFastTravel: (zoneId: ZoneId) => void;
  onToggleMount: () => void;
  onEquipMount: (mountId: MountId) => void;
  onEquipPet: (petId: PetId | null) => void;
  onSetCoopMode: (mode: CoopTransportMode) => void;
  onHostRoom: (room: string, name: string, mode: CoopTransportMode) => Promise<string | null>;
  onJoinRoom: (room: string, name: string, mode: CoopTransportMode) => Promise<string | null>;
  onLeaveRoom: () => void;
  onWarpToHost: () => void;
  onRecruitCompanion: (companionId: string) => void;
  onDismissCompanion: (companionId: string) => void;
  onOpenGuildBoard: () => void;
  onResume: () => void;
  onSave: () => void;
  onLoad: () => void;
  onOpenCoop: () => void;
  onOpenMap: () => void;
  onToggleMusic: () => void;
  onToggleSFX: () => void;
  onSetTouchMode: (mode: TouchControlsMode) => void;
  onSetTouchSensitivity: (val: number) => void;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
  onReturnTitle: () => void;
  onContinueVictory: () => void;
  onNewStory: () => void;
  onRespawn: () => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

const PortraitGlyph: React.FC<{ icon?: string }> = ({ icon }) => {
  switch (icon) {
    case 'sage':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M18 4l5 10h-10l5-10z" fill="#f0cf82" />
          <circle cx="18" cy="18" r="5" fill="#7ee8ff" />
          <path d="M10 30c1.5-5 14.5-5 16 0" stroke="#e5c16b" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'elf':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M18 5c7 4 10 11 6 19-3 5-6 7-6 7s-3-2-6-7c-4-8-1-15 6-19z" fill="#6ee7b7" />
          <path d="M18 9v18" stroke="#0f382a" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'fairy':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <ellipse cx="12" cy="16" rx="7" ry="4.5" transform="rotate(-24 12 16)" fill="#a5f3fc" opacity="0.88" />
          <ellipse cx="24" cy="16" rx="7" ry="4.5" transform="rotate(24 24 16)" fill="#f5d0fe" opacity="0.88" />
          <polygon points="18,7 20.5,14 27,16.5 20.5,19 18,26 15.5,19 9,16.5 15.5,14" fill="#fff3b0" />
        </svg>
      );
    case 'dwarf':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <rect x="8" y="9" width="20" height="8" rx="2" fill="#f0c259" />
          <rect x="16" y="17" width="4" height="13" rx="1.5" fill="#d4b28c" />
          <path d="M12 13h12" stroke="#5c3614" strokeWidth="2" />
        </svg>
      );
    case 'giant':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <polygon points="6,29 15,10 22,20 26,14 31,29" fill="#c7dcf2" />
          <polygon points="15,10 19,16 11,16" fill="#ffffff" />
        </svg>
      );
    case 'demon':
    case 'imp':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M11 16c-3-4-2-9 2-10-1 3 0 6 3 7" fill="#ff7a8a" />
          <path d="M25 16c3-4 2-9-2-10 1 3 0 6-3 7" fill="#ff7a8a" />
          <circle cx="18" cy="21" r="7.5" fill="#ef476f" />
          <circle cx="15" cy="20" r="1.5" fill="#fff4c4" />
          <circle cx="21" cy="20" r="1.5" fill="#fff4c4" />
        </svg>
      );
    case 'beast':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <polygon points="9,15 11,6 16,13" fill="#f5c06b" />
          <polygon points="27,15 25,6 20,13" fill="#f5c06b" />
          <polygon points="18,29 9,16 18,12 27,16" fill="#e69d52" />
          <circle cx="14.5" cy="18" r="1.5" fill="#181210" />
          <circle cx="21.5" cy="18" r="1.5" fill="#181210" />
        </svg>
      );
    case 'dragon':
    case 'kobold':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M6 20c3-7 8-11 12-11s9 4 12 11l-6-2-6 9-6-9-6 2z" fill="#f6c85e" />
          <circle cx="15" cy="17" r="1.5" fill="#301808" />
          <circle cx="21" cy="17" r="1.5" fill="#301808" />
        </svg>
      );
    case 'merchant':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <circle cx="18" cy="18" r="10" fill="#f2c95c" />
          <circle cx="18" cy="18" r="7" fill="none" stroke="#6e4b12" strokeWidth="2" />
          <text x="18" y="22" textAnchor="middle" fill="#4f3208" style={{ fontSize: '12px', fontWeight: 800 }}>
            G
          </text>
        </svg>
      );
    case 'barber':
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <path d="M8 26l18-16M8 10l18 16" stroke="#8be4ff" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="10" cy="25" r="3" fill="none" stroke="#f0cf82" strokeWidth="2" />
          <circle cx="10" cy="11" r="3" fill="none" stroke="#f0cf82" strokeWidth="2" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
          <circle cx="18" cy="13" r="5.5" fill="#f5d4a6" />
          <path d="M8 29c1.5-6 18.5-6 20 0" fill="#e5c16b" />
        </svg>
      );
  }
};

export const Modals: React.FC<ModalsProps> = ({
  hud,
  activeModal,
  dialogue,
  onCloseModal,
  onTrackQuest,
  onSelectTitle,
  onUseItem,
  onFastTravel,
  onToggleMount,
  onEquipMount,
  onEquipPet,
  onSetCoopMode,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onWarpToHost,
  onRecruitCompanion,
  onDismissCompanion,
  onOpenGuildBoard,
  onResume,
  onSave,
  onLoad,
  onOpenCoop,
  onOpenMap,
  onToggleMusic,
  onToggleSFX,
  onSetTouchMode,
  onSetTouchSensitivity,
  onSetGraphicsQuality,
  onReturnTitle,
  onContinueVictory,
  onNewStory,
  onRespawn,
}) => {
  const [journalTab, setJournalTab] = useState<'main' | 'side' | 'titles'>('main');
  const [inventoryTab, setInventoryTab] = useState<'gear' | 'mounts'>('gear');
  const [selectedQuestId, setSelectedQuestId] = useState<string>('main_summoning');
  const [mpName, setMpName] = useState<string>(hud.party.playerName || 'Hero-101');
  const [mpRoom, setMpRoom] = useState<string>(hud.party.roomCode || 'AETHEL-1');
  const [mpMode, setMpMode] = useState<CoopTransportMode>(hud.party.mode || 'peerjs');
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpConnecting, setMpConnecting] = useState(false);
  const [mpCopied, setMpCopied] = useState(false);

  // =========================================================================
  // VICTORY / DEFEAT OUTCOME MODAL
  // =========================================================================
  if ((hud.phase === 'VICTORY' || hud.phase === 'DEFEAT') && hud.runSummary) {
    const isWin = hud.runSummary.outcome === 'victory';
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-5"
        style={{ background: 'rgba(5, 8, 15, 0.82)' }}
      >
        <div
          className="w-full max-w-[500px] rounded-xl border border-[#e5c16b]/55 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
          style={{ background: 'rgba(13, 17, 29, 0.97)' }}
        >
          <div className="text-center mb-5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#f0cf82]">
              {isWin ? 'The Eight Realms Stand United' : 'Fallen in Battle'}
            </p>
            <h2 className="font-display text-3xl font-bold text-[#fff5d6] mt-1">
              {isWin ? 'Hero of Aethelgaard' : 'Defeated'}
            </h2>
            {isWin ? (
              <p className="text-sm text-[#cfdcf0] mt-2 leading-relaxed">
                Malakor&apos;s Miasma of Mistrust has shattered forever! Elves, Fairies, Dwarves, Giants, Demons, and Beastfolk celebrate your legend—and you earned the Title{' '}
                <span className="text-[#ffe28a] font-bold">« Hero of Aethelgaard »</span>.
              </p>
            ) : (
              hud.runSummary.cause && (
                <p className="text-sm text-[#c8d4eb] mt-2">
                  Slain by <span className="text-[#ff9c8f] font-semibold">{hud.runSummary.cause}</span>.
                </p>
              )
            )}
          </div>

          <div className="grid grid-cols-4 gap-2.5 mb-5">
            <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#9db0cf]">Level</div>
              <div className="font-mono-num text-xl font-bold text-[#f0cf82] mt-0.5">
                {hud.runSummary.level}
              </div>
            </div>
            <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#9db0cf]">Seals</div>
              <div className="font-mono-num text-xl font-bold text-[#8be4ff] mt-0.5">
                {hud.world.realmSeals.length}/6
              </div>
            </div>
            <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#9db0cf]">Quests</div>
              <div className="font-mono-num text-xl font-bold text-[#7ee3a2] mt-0.5">
                {hud.runSummary.questsCompleted}/{hud.runSummary.totalQuests}
              </div>
            </div>
            <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#9db0cf]">Titles</div>
              <div className="font-mono-num text-xl font-bold text-[#f4b3ff] mt-0.5">
                {hud.titles.unlockedTitles.length}
              </div>
            </div>
          </div>

          <div className="flex justify-between text-xs text-[#b5c4de] mb-5 px-1 font-mono-num">
            <span>Foes Slain: {hud.runSummary.enemiesSlain}</span>
            <span>Gold: {hud.runSummary.gold}g</span>
            <span>Time: {formatDuration(hud.runSummary.playTimeSeconds)}</span>
          </div>

          <div className="flex flex-col gap-2.5">
            {isWin ? (
              <>
                <button
                  type="button"
                  data-start="true"
                  onClick={onContinueVictory}
                  className="w-full py-3 rounded-lg bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-sm font-bold uppercase tracking-wider cursor-pointer"
                >
                  Keep Exploring Aethelgaard
                </button>
                <button
                  type="button"
                  onClick={onNewStory}
                  className="w-full py-2.5 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-[#e5c16b]/40 text-[#f3e6c4] text-sm font-semibold cursor-pointer"
                >
                  Play New Story
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-start="true"
                  onClick={onRespawn}
                  className="w-full py-3 rounded-lg bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-sm font-bold uppercase tracking-wider cursor-pointer"
                >
                  Revive at Elderbrook
                </button>
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="w-full py-2.5 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-white/20 text-[#d7e1f2] text-sm font-semibold cursor-pointer"
                >
                  Return to Main Menu
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activeModal === 'none') return null;

  // =========================================================================
  // EXPRESSIVE NPC DIALOGUE MODAL (WITH PORTRAIT CREST & STORY TAG)
  // =========================================================================
  if (activeModal === 'dialogue' && dialogue) {
    return (
      <div
        data-ui-interactive="true"
        data-testid="dialogue-modal"
        className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:p-5 safe-area-pad"
        style={{
          background: 'linear-gradient(to top, rgba(4, 7, 14, 0.86) 0%, transparent 64%)',
        }}
      >
        <div
          className="w-full max-w-[760px] max-h-[90dvh] overflow-y-auto custom-scroll rounded-xl border border-[#e5c16b]/55 p-4 sm:p-5 shadow-[0_18px_48px_rgba(0,0,0,0.78)]"
          style={{ background: 'rgba(13, 17, 29, 0.97)' }}
        >
          <div className="flex items-start gap-4 mb-3.5">
            {/* Character Portrait Crest */}
            <div
              className="w-14 h-14 rounded-lg border border-[#e5c16b]/60 shrink-0 flex items-center justify-center shadow-[inset_0_0_14px_rgba(0,0,0,0.45)]"
              style={{ background: dialogue.portraitBg || 'linear-gradient(135deg, #2b4c7e, #182742)' }}
            >
              <PortraitGlyph icon={dialogue.portraitIcon} />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-lg font-bold text-[#fff5d6]">
                    {dialogue.npcName}
                  </span>
                  {dialogue.storyTag && (
                    <span className="px-2 py-0.5 rounded bg-[#e5c16b]/18 border border-[#e5c16b]/45 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f6dc93]">
                      {dialogue.storyTag}
                    </span>
                  )}
                </div>
                <span className="text-xs text-[#93a1bc] font-mono-num">[1–4] Select · [ESC] Close</span>
              </div>
              <div className="text-xs text-[#e5c16b] mt-0.5">
                {dialogue.npcRace} · {dialogue.npcTitle}
              </div>
            </div>
          </div>

          <p className="text-[15px] leading-relaxed text-[#e9effa] mb-4 pl-1">{dialogue.body}</p>

          <div className="flex flex-col gap-2">
            {dialogue.choices.map((c, idx) => (
              <button
                key={idx}
                type="button"
                onClick={c.onSelect}
                className={`w-full text-left px-4 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
                  c.highlight
                    ? 'bg-[#e5c16b]/15 hover:bg-[#e5c16b]/28 border border-[#e5c16b]/60 text-[#fff3ce] font-semibold'
                    : 'bg-white/6 hover:bg-white/14 border border-white/15 text-[#eef1f8]'
                }`}
              >
                <span className="font-mono-num text-[#f0cf82] mr-2">{idx + 1}.</span>
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // UPGRADED TABBED QUEST JOURNAL & TITLES MODAL [J]
  // =========================================================================
  if (activeModal === 'questlog') {
    const allQuests = Object.values(hud.questsMap);
    const mainQuests = allQuests.filter((q) => q.type === 'Main Story');
    const sideQuests = allQuests.filter((q) => q.type === 'Side Quest');
    const activeSideCount = sideQuests.filter((q) => q.status === 'active').length;
    const completedSideCount = sideQuests.filter((q) => q.status === 'completed').length;

    const currentList = journalTab === 'main' ? mainQuests : sideQuests;
    const activeSel =
      currentList.find((q) => q.id === selectedQuestId) ||
      currentList.find((q) => q.status === 'active') ||
      currentList[0] ||
      null;
    const isTracked = activeSel ? hud.trackedQuestId === activeSel.id : false;

    const allTitles = Object.values(TITLE_DB);

    return (
      <div
        data-ui-interactive="true"
        data-testid="quest-journal-modal"
        className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 safe-area-pad"
        style={{ background: 'rgba(6, 9, 16, 0.8)' }}
      >
        <div
          className="w-full max-w-[880px] max-h-[92dvh] rounded-xl border border-[#e5c16b]/50 flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.78)]"
          style={{ background: 'rgba(13, 17, 29, 0.98)' }}
        >
          <div className="px-5 py-3.5 border-b border-white/12 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-4 flex-wrap">
              <h3 className="font-display text-lg font-bold tracking-wider uppercase text-[#f0cf82]">
                Quest Journal
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="tab-main-story"
                  onClick={() => {
                    setJournalTab('main');
                    setSelectedQuestId('main_summoning');
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer border transition-colors ${
                    journalTab === 'main'
                      ? 'bg-[#e5c16b]/20 border-[#e5c16b]/65 text-[#fff4d1]'
                      : 'bg-white/5 border-white/10 text-[#a5b5d4] hover:bg-white/10'
                  }`}
                >
                  Main Story ({mainQuests.filter((q) => q.status === 'completed').length}/{mainQuests.length})
                </button>
                <button
                  type="button"
                  data-testid="tab-side-quests"
                  onClick={() => {
                    setJournalTab('side');
                    const firstSide =
                      sideQuests.find((q) => q.status === 'active') ||
                      sideQuests.find((q) => q.status === 'completed') ||
                      sideQuests[0];
                    if (firstSide) setSelectedQuestId(firstSide.id);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer border transition-colors ${
                    journalTab === 'side'
                      ? 'bg-[#60c6ff]/20 border-[#60c6ff]/65 text-[#dcf4ff]'
                      : 'bg-white/5 border-white/10 text-[#a5b5d4] hover:bg-white/10'
                  }`}
                >
                  Side Quests ({completedSideCount}/{sideQuests.length}
                  {activeSideCount > 0 ? ` · ${activeSideCount} Active` : ''})
                </button>
                <button
                  type="button"
                  data-testid="tab-titles"
                  onClick={() => setJournalTab('titles')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer border transition-colors ${
                    journalTab === 'titles'
                      ? 'bg-[#d896ff]/20 border-[#d896ff]/65 text-[#f6e3ff]'
                      : 'bg-white/5 border-white/10 text-[#a5b5d4] hover:bg-white/10'
                  }`}
                >
                  Titles ({hud.titles.unlockedTitles.length}/{allTitles.length})
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseModal}
              className="px-3 py-1 rounded-md border border-white/20 bg-white/8 hover:bg-white/15 text-xs text-[#e6ecf7] cursor-pointer"
            >
              Close [J]
            </button>
          </div>

          {journalTab === 'titles' ? (
            <div className="p-5 overflow-y-auto custom-scroll flex flex-col gap-4">
              <div className="flex items-center justify-between flex-wrap gap-2 rounded-lg bg-white/4 border border-[#e5c16b]/25 px-4 py-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#9fb2d4]">
                    Active HUD Title
                  </div>
                  <div
                    className="text-base font-bold mt-0.5"
                    style={{ color: hud.titles.activeTitleName ? hud.titles.activeTitleColor : '#94a3b8' }}
                  >
                    {hud.titles.activeTitleName ? `« ${hud.titles.activeTitleName} »` : 'No Title Equipped'}
                  </div>
                </div>
                {hud.titles.activeTitleId && (
                  <button
                    type="button"
                    onClick={() => onSelectTitle(null)}
                    className="px-3 py-1.5 rounded-md border border-white/20 bg-white/8 hover:bg-white/15 text-xs font-semibold text-[#dce5f5] cursor-pointer"
                  >
                    Hide Title
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {allTitles.map((t) => {
                  const unlocked = hud.titles.unlockedTitles.includes(t.id);
                  const equipped = hud.titles.activeTitleId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={!unlocked}
                      data-testid={`title-card-${t.id}`}
                      onClick={() => onSelectTitle(equipped ? null : t.id)}
                      className={`text-left p-3 rounded-lg border transition-colors ${
                        equipped
                          ? 'bg-[#e5c16b]/18 border-[#e5c16b]/75 cursor-pointer'
                          : unlocked
                            ? 'bg-white/5 border-white/15 hover:bg-white/10 cursor-pointer'
                            : 'bg-white/2 border-white/8 opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-xs font-bold inline-flex items-center gap-1.5"
                          style={{ color: unlocked ? t.colorHex : '#8b99b3' }}
                        >
                          {unlocked ? (
                            `« ${t.name} »`
                          ) : (
                            <>
                              <Lock className="w-3 h-3 shrink-0 text-[#7d8ca8]" />
                              <span>{t.name}</span>
                            </>
                          )}
                        </span>
                        {equipped && (
                          <span className="text-[10px] font-bold uppercase text-[#ffe48a]">Active</span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#aebed9] mt-1">{t.source}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-[295px_1fr] flex-1 min-h-0 overflow-y-auto md:overflow-hidden custom-scroll">
              <div className="border-b md:border-b-0 md:border-r border-white/10 p-3 sm:p-3.5 md:overflow-y-auto custom-scroll flex flex-col gap-2 max-h-[210px] md:max-h-none overflow-y-auto">
                {currentList.map((q) => {
                  const zName = q.zoneId ? ZONES[q.zoneId]?.name : null;
                  const statusColor =
                    q.status === 'completed'
                      ? 'text-[#7ee3a2]'
                      : q.status === 'active'
                        ? 'text-[#f0cf82]'
                        : 'text-[#8ea1c4]';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuestId(q.id)}
                      className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        activeSel?.id === q.id
                          ? 'bg-[#e5c16b]/15 border-[#e5c16b]/60'
                          : 'bg-white/4 border-white/10 hover:bg-white/8'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#fff6dc] flex items-center justify-between gap-1.5">
                        <span className="truncate">
                          {hud.trackedQuestId === q.id && q.status === 'active' ? '★ ' : ''}
                          {q.title}
                        </span>
                        <span className={`text-[10px] font-bold uppercase shrink-0 ${statusColor}`}>
                          {q.status === 'completed' ? '✓' : q.status === 'active' ? 'Active' : 'Open'}
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-[#9cb0d4] gap-2">
                        <span className="truncate">
                          {(q.giver || 'Elder Rowan').replace(/\s*\([^)]*\)\s*$/, '')}
                        </span>
                        {zName && <span className="shrink-0 text-[#86b4e6]">{zName}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="p-5 overflow-y-auto custom-scroll">
                {activeSel ? (
                  <>
                    <div className="flex items-center gap-2 flex-wrap text-xs font-semibold uppercase tracking-[0.14em] text-[#f0cf82] mb-1">
                      <span>{activeSel.type}</span>
                      <span>·</span>
                      <span className="capitalize">{activeSel.status}</span>
                      {activeSel.zoneId && (
                        <>
                          <span>·</span>
                          <span className="text-[#8ad8ff]">{ZONES[activeSel.zoneId]?.name}</span>
                        </>
                      )}
                    </div>
                    <h4 className="font-display text-2xl font-bold text-white mb-1">
                      {activeSel.title}
                    </h4>
                    {activeSel.subtitle && (
                      <div className="text-xs font-semibold text-[#b8c8e6] mb-2.5">
                        {activeSel.subtitle}
                      </div>
                    )}
                    <p className="text-sm leading-relaxed text-[#cfd8ea] mb-4">
                      {activeSel.description}
                    </p>

                    {activeSel.status === 'available' && (
                      <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-[#60c6ff]/10 border border-[#60c6ff]/35 text-xs text-[#cceeff]">
                        Speak with{' '}
                        <span className="font-bold text-white">
                          {(activeSel.giver || 'the quest giver').replace(/\s*\([^)]*\)\s*$/, '')}
                        </span>{' '}
                        in{' '}
                        <span className="font-bold text-[#f0cf82]">
                          {activeSel.zoneId ? ZONES[activeSel.zoneId]?.name : 'Aethelgaard'}
                        </span>{' '}
                        to begin this quest!
                      </div>
                    )}

                    <ul className="flex flex-col gap-2 mb-4">
                      {activeSel.objectives.map((o) => (
                        <li
                          key={o.id}
                          className={`px-3 py-2 rounded-lg bg-white/5 text-sm ${
                            o.done ? 'text-[#7ee3a2]' : 'text-[#e6ecf7]'
                          }`}
                        >
                          {o.done ? '✓ ' : '○ '}
                          {o.text}
                          {o.target > 1 ? ` (${o.current}/${o.target})` : ''}
                        </li>
                      ))}
                    </ul>

                    {(activeSel.rewardSummary || activeSel.titleRewardId) && (
                      <div className="mb-5 rounded-lg bg-white/4 border border-[#e5c16b]/25 px-3.5 py-2.5 text-xs">
                        <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#f0cf82] mb-1">
                          Rewards
                        </div>
                        {activeSel.rewardSummary && (
                          <div className="text-[#e6ecf7]">{activeSel.rewardSummary}</div>
                        )}
                        {activeSel.titleRewardId && TITLE_DB[activeSel.titleRewardId] && (
                          <div className="mt-1">
                            Title:{' '}
                            <span
                              className="font-bold"
                              style={{ color: TITLE_DB[activeSel.titleRewardId].colorHex }}
                            >
                              « {TITLE_DB[activeSel.titleRewardId].name} »
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={activeSel.status !== 'active' || isTracked}
                      onClick={() => onTrackQuest(activeSel.id)}
                      className="px-4 py-2 rounded-lg bg-[#dfb152] hover:bg-[#ecc26a] disabled:opacity-45 text-[#141008] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:cursor-default"
                    >
                      {activeSel.status === 'completed'
                        ? 'Completed'
                        : activeSel.status === 'available'
                          ? 'Visit Quest Giver to Start'
                          : isTracked
                            ? 'Tracked on Compass'
                            : 'Track on Compass'}
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // INVENTORY, EQUIPMENT, MOUNTS & LOOT PETS MODAL
  // =========================================================================
  if (activeModal === 'inventory') {
    const activeMountDef = MOUNT_DEFS[hud.mounts.equippedMountId];
    const activePetDef = hud.pets.equippedPetId ? PET_DEFS[hud.pets.equippedPetId] : null;
    return (
      <div
        data-ui-interactive="true"
        data-testid="inventory-modal"
        className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 safe-area-pad"
        style={{ background: 'rgba(6, 9, 16, 0.78)' }}
      >
        <div
          className="w-full max-w-[880px] max-h-[92dvh] rounded-xl border border-[#e5c16b]/45 flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
          style={{ background: 'rgba(13, 17, 29, 0.98)' }}
        >
          <div className="px-4 sm:px-5 py-3 border-b border-white/12 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h3 className="font-display text-base sm:text-lg font-bold tracking-wider uppercase text-[#f0cf82]">
                Hero Satchel
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="inv-tab-gear"
                  onClick={() => setInventoryTab('gear')}
                  className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                    inventoryTab === 'gear'
                      ? 'bg-[#dfb152] border-[#f6dc93] text-[#141008]'
                      : 'bg-white/6 border-white/15 text-[#d4e0f5] hover:bg-white/12'
                  }`}
                >
                  Gear &amp; Bag
                </button>
                <button
                  type="button"
                  data-testid="inv-tab-mounts"
                  onClick={() => setInventoryTab('mounts')}
                  className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                    inventoryTab === 'mounts'
                      ? 'bg-[#dfb152] border-[#f6dc93] text-[#141008]'
                      : 'bg-white/6 border-white/15 text-[#d4e0f5] hover:bg-white/12'
                  }`}
                >
                  Mounts &amp; Pets ({hud.mounts.unlockedMounts.length + hud.pets.unlockedPets.length}/8)
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseModal}
              className="min-h-[40px] px-3 py-1.5 rounded-md border border-white/20 bg-white/8 hover:bg-white/15 text-xs text-[#e6ecf7] cursor-pointer"
            >
              Close [I]
            </button>
          </div>

          {inventoryTab === 'gear' ? (
            <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] flex-1 min-h-0 overflow-y-auto md:overflow-hidden custom-scroll">
              <div className="border-b md:border-b-0 md:border-r border-white/10 p-4 md:overflow-y-auto custom-scroll flex flex-col gap-3">
                <div className="rounded-lg bg-white/4 border border-white/10 p-3 text-xs leading-7 font-mono-num">
                  <div className="flex justify-between">
                    <span className="text-[#b5c4de]">Class</span>
                    <span
                      className="font-bold"
                      style={{ color: getClassDef(hud.stats.playerClass).accentHex }}
                    >
                      {hud.stats.className}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#b5c4de]">Level</span>
                    <span className="font-bold text-[#f0cf82]">{hud.stats.level}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#b5c4de]">XP</span>
                    <span className="font-bold text-[#f0cf82]">
                      {hud.stats.xp}/{hud.stats.xpToNext}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#b5c4de]">HP</span>
                    <span className="font-bold text-[#f0cf82]">
                      {hud.stats.hp}/{hud.stats.maxHp}
                    </span>
                  </div>
                  {hud.stats.usesMana && (
                    <div className="flex justify-between">
                      <span className="text-[#b5c4de]">Mana</span>
                      <span className="font-bold text-[#78b8ff]">
                        {hud.stats.mana}/{hud.stats.maxMana}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[#b5c4de]">Attack</span>
                    <span className="font-bold text-[#f0cf82]">{hud.stats.attackPower}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#b5c4de]">Defense</span>
                    <span className="font-bold text-[#f0cf82]">{hud.stats.defense}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#b5c4de]">Gold</span>
                    <span className="font-bold text-[#f0cf82]">{hud.stats.gold}g</span>
                  </div>
                </div>

                <div className="rounded-lg bg-white/4 border border-white/10 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#9fb2d4]">Equipped Weapon</div>
                  <div className="text-sm font-bold text-[#fff4d4] mt-0.5">{hud.stats.weaponName}</div>
                  <div className="text-xs text-[#7ee3a2] font-mono-num">+{hud.stats.weaponAtk} ATK</div>
                </div>

                <div className="rounded-lg bg-white/4 border border-white/10 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#9fb2d4]">Equipped Armor</div>
                  <div className="text-sm font-bold text-[#fff4d4] mt-0.5">{hud.stats.armorName}</div>
                  <div className="text-xs text-[#7ee3a2] font-mono-num">
                    +{hud.stats.armorDef} DEF · +{hud.stats.armorHpBonus} HP
                  </div>
                </div>
              </div>

              <div className="p-4 overflow-y-auto custom-scroll grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
                {hud.stats.inventory.map((entry) => {
                  const def = ITEM_DB[entry.itemId];
                  if (!def) return null;
                  const equipped = hud.stats.weaponId === def.id || hud.stats.armorId === def.id;
                  const hex = RARITY_HEX[def.rarity];
                  return (
                    <div
                      key={def.id}
                      className="rounded-lg bg-white/5 p-3 flex flex-col justify-between gap-2.5 border"
                      style={{ borderColor: `${hex}66` }}
                    >
                      <div>
                        <div
                          className="flex justify-between items-baseline text-sm font-bold"
                          style={{ color: hex }}
                        >
                          <span>{def.name}</span>
                          <span className="font-mono-num text-xs">x{entry.qty}</span>
                        </div>
                        <p className="text-xs text-[#c2cfe6] mt-1">{def.desc}</p>
                      </div>
                      {def.type !== 'trophy' && (
                        <button
                          type="button"
                          disabled={equipped}
                          onClick={() => onUseItem(def.id)}
                          className="self-start px-3 py-1 rounded-md border border-[#e5c16b]/55 bg-[#e5c16b]/15 hover:bg-[#e5c16b]/28 text-xs font-semibold text-[#fff3d1] cursor-pointer disabled:opacity-45 disabled:cursor-default"
                        >
                          {equipped ? 'Equipped' : def.type === 'consumable' ? 'Use' : 'Equip'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              data-testid="mounts-pets-panel"
              className="flex-1 min-h-0 overflow-y-auto custom-scroll p-4 flex flex-col gap-5"
            >
              {/* Active Loadout Strip */}
              <div className="rounded-lg bg-white/4 border border-[#e5c16b]/30 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#9fb2d4]">Active Mount [H]</div>
                    <div className="font-bold text-sm" style={{ color: activeMountDef.accentHex }}>
                      {activeMountDef.name}
                      {hud.mounts.mounted ? ' · Riding' : ''}
                    </div>
                  </div>
                  <div className="h-7 w-px bg-white/10 hidden sm:block" />
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#9fb2d4]">Active Loot Pet</div>
                    <div className="font-bold text-sm" style={{ color: activePetDef?.accentHex ?? '#9fb2d4' }}>
                      {activePetDef ? `${activePetDef.name} (${activePetDef.perkLabel})` : 'None Equipped'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="inv-toggle-mount-btn"
                  onClick={() => {
                    onCloseModal();
                    onToggleMount();
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  {hud.mounts.mounted ? 'Dismount [H]' : 'Summon Mount [H]'}
                </button>
              </div>

              {/* Summonable 3D Mounts Section */}
              <div>
                <div className="flex items-baseline justify-between mb-2.5">
                  <h4 className="font-display text-sm font-bold uppercase tracking-wider text-[#f0cf82]">
                    Summonable 3D Mounts ({hud.mounts.unlockedMounts.length}/4)
                  </h4>
                  <span className="text-[11px] text-[#a5b7d6]">
                    Press [H] anytime to ride · Attacking auto-dismounts instantly
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {MOUNT_LIST.map((m) => {
                    const unlocked = hud.mounts.unlockedMounts.includes(m.id);
                    const equipped = hud.mounts.equippedMountId === m.id;
                    return (
                      <div
                        key={m.id}
                        className={`rounded-lg p-3 border flex flex-col justify-between gap-2.5 ${
                          equipped
                            ? 'bg-[#e5c16b]/12 border-[#f0cf82]/75'
                            : unlocked
                              ? 'bg-white/5 border-white/15'
                              : 'bg-white/3 border-white/8 opacity-72'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="inline-block w-3 h-3 rounded-full shrink-0 border border-white/30"
                                style={{ background: m.accentHex }}
                              />
                              <span className="font-bold text-sm text-[#fff5dc] truncate">{m.name}</span>
                            </div>
                            <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/8 text-[#f0cf82] shrink-0">
                              {Math.round(m.speedMult * 100)}% SPD
                            </span>
                          </div>
                          <div className="text-[11px] text-[#9fb2d4] mt-0.5">{m.subtitle}</div>
                          <p className="text-xs text-[#c7d5ec] mt-1.5 leading-relaxed">{m.desc}</p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/8">
                          {unlocked ? (
                            <button
                              type="button"
                              data-testid={`equip-mount-${m.id}`}
                              disabled={equipped}
                              onClick={() => onEquipMount(m.id)}
                              className="min-h-[34px] px-3 py-1 rounded-md border border-[#e5c16b]/55 bg-[#e5c16b]/16 hover:bg-[#e5c16b]/30 text-xs font-bold text-[#fff3d1] cursor-pointer disabled:opacity-50 disabled:cursor-default"
                            >
                              {equipped ? 'Equipped' : 'Equip Mount'}
                            </button>
                          ) : (
                            <span className="flex items-center gap-1.5 text-[11px] text-[#a2b3d1]">
                              <Lock className="w-3.5 h-3.5 text-[#f0cf82] shrink-0" />
                              {m.unlockHint}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Loyal Isekai Loot Pets Section */}
              <div>
                <div className="flex items-baseline justify-between mb-2.5">
                  <h4 className="font-display text-sm font-bold uppercase tracking-wider text-[#7ee8ff]">
                    Auto-Collecting Loot Pets ({hud.pets.unlockedPets.length}/4)
                  </h4>
                  <span className="text-[11px] text-[#a5b7d6]">
                    Zips to dropped gold, potions &amp; loot orbs automatically
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PET_LIST.map((p) => {
                    const unlocked = hud.pets.unlockedPets.includes(p.id);
                    const equipped = hud.pets.equippedPetId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`rounded-lg p-3 border flex flex-col justify-between gap-2.5 ${
                          equipped
                            ? 'bg-[#56d4ff]/12 border-[#7ee8ff]/75'
                            : unlocked
                              ? 'bg-white/5 border-white/15'
                              : 'bg-white/3 border-white/8 opacity-72'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="inline-block w-3 h-3 rounded-full shrink-0 border border-white/30"
                                style={{ background: p.accentHex }}
                              />
                              <span className="font-bold text-sm text-[#eef7ff] truncate">{p.name}</span>
                            </div>
                            <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#56d4ff]/15 border border-[#7ee8ff]/40 text-[#9ceeff] shrink-0">
                              {p.perkLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#9fb2d4] mt-0.5">
                            {p.subtitle} · {p.pickupRadius}m Auto-Loot
                          </div>
                          <p className="text-xs text-[#c7d5ec] mt-1.5 leading-relaxed">{p.desc}</p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/8">
                          {unlocked ? (
                            <button
                              type="button"
                              data-testid={`equip-pet-${p.id}`}
                              onClick={() => onEquipPet(equipped ? null : p.id)}
                              className={`min-h-[34px] px-3 py-1 rounded-md border text-xs font-bold cursor-pointer ${
                                equipped
                                  ? 'border-white/25 bg-white/10 hover:bg-white/18 text-[#dbe7fa]'
                                  : 'border-[#7ee8ff]/60 bg-[#56d4ff]/16 hover:bg-[#56d4ff]/30 text-[#e0f8ff]'
                              }`}
                            >
                              {equipped ? 'Stow Pet' : 'Equip Pet'}
                            </button>
                          ) : (
                            <span className="flex items-center gap-1.5 text-[11px] text-[#a2b3d1]">
                              <Lock className="w-3.5 h-3.5 text-[#7ee8ff] shrink-0" />
                              {p.unlockHint}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // MERCENARY GUILD BOARD — AI PARTY COMPANIONS MODAL
  // =========================================================================
  if (activeModal === 'guild_board') {
    const activeIds = new Set(hud.party.companions.map((c) => c.id));
    const maxSlots = hud.party.maxAllowedCompanions;

    const renderClassIcon = (cls: string) => {
      if (cls === 'tank') return <Shield className="w-4 h-4 text-[#f5b95b]" />;
      if (cls === 'archer') return <Target className="w-4 h-4 text-[#68d99a]" />;
      if (cls === 'wizard') return <Sparkles className="w-4 h-4 text-[#7ab8ff]" />;
      return <Sword className="w-4 h-4 text-[#f0cf82]" />;
    };

    return (
      <div
        data-ui-interactive="true"
        data-testid="guild-board-modal"
        className="fixed inset-0 z-40 flex items-center justify-center p-5"
        style={{ background: 'rgba(6, 9, 16, 0.80)' }}
      >
        <div
          className="w-full max-w-[780px] max-h-[86vh] rounded-xl border border-[#e5c16b]/50 flex flex-col overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
          style={{ background: 'rgba(13, 17, 29, 0.98)' }}
        >
          <div className="px-5 py-3.5 border-b border-white/12 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold tracking-wider uppercase text-[#f0cf82]">
                Mercenary Guild Board — AI Companions
              </h3>
              <p className="text-xs text-[#a5b7d6] mt-0.5">
                Active Companions:{' '}
                <span className="font-mono-num font-bold text-[#86efac]">
                  {hud.party.companions.length} / {maxSlots}
                </span>
                {' · '}AI allies follow in formation, use class skills, dodge boss slams, and step aside automatically when more players join.
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseModal}
              className="px-3 py-1 rounded-md border border-white/20 bg-white/8 hover:bg-white/15 text-xs text-[#e6ecf7] cursor-pointer whitespace-nowrap"
            >
              Close [ESC]
            </button>
          </div>

          <div className="p-5 overflow-y-auto custom-scroll grid grid-cols-1 sm:grid-cols-2 gap-4">
            {COMPANION_ROSTER.map((template) => {
              const clsDef = getClassDef(template.playerClass);
              const recruited = activeIds.has(template.id);
              const slotsFull = !recruited && hud.party.companions.length >= maxSlots;
              return (
                <div
                  key={template.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    recruited
                      ? 'border-[#34d399]/65 bg-[#34d399]/8'
                      : 'border-white/12 bg-white/4'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-[#161e30] border border-white/12 flex items-center justify-center shrink-0">
                          {renderClassIcon(template.playerClass)}
                        </div>
                        <div>
                          <div className="font-display text-base font-bold text-[#fff5d6]">
                            {template.name}
                          </div>
                          <div
                            className="text-[11px] font-semibold"
                            style={{ color: clsDef.accentHex }}
                          >
                            {template.title} · {clsDef.shortName}
                          </div>
                        </div>
                      </div>
                      {recruited && (
                        <span className="px-2 py-0.5 rounded bg-[#34d399]/20 border border-[#34d399]/50 text-[10px] font-bold uppercase tracking-wider text-[#86efac]">
                          In Party
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#c7d6ec] mt-2.5 leading-relaxed">
                      {template.abilitySummary}
                    </p>

                    <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-col gap-1 text-[11px]">
                      <div className="text-[#f0cf82] font-semibold">
                        Role: <span className="text-[#e6ecf7] font-normal">{template.roleSummary}</span>
                      </div>
                      <div className="flex gap-3 font-mono-num text-[#9eb2d4] mt-0.5">
                        <span>+{template.maxHpBonus} HP</span>
                        <span>ATK ×{template.atkMult.toFixed(2)}</span>
                        <span>
                          {template.playerClass === 'wizard'
                            ? 'Range 12m'
                            : template.playerClass === 'archer'
                              ? 'Range 11m'
                              : 'Melee'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    {recruited ? (
                      <button
                        type="button"
                        data-testid={`dismiss-${template.id}`}
                        onClick={() => onDismissCompanion(template.id)}
                        className="w-full py-2 rounded-lg bg-[#381b22] hover:bg-[#4e222c] border border-[#ef4444]/45 text-xs font-bold uppercase tracking-wider text-[#fecaca] cursor-pointer"
                      >
                        Dismiss Companion
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid={`recruit-${template.id}`}
                        disabled={slotsFull}
                        onClick={() => onRecruitCompanion(template.id)}
                        className="w-full py-2 rounded-lg bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {slotsFull ? `Party Cap Full (${maxSlots})` : `Recruit ${template.name}`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CO-OP MULTIPLAYER MODAL (2–10P ONLINE PEERJS + LOCAL MULTI-TAB)
  // =========================================================================
  if (activeModal === 'mp') {
    const partyEntries = Object.entries(hud.party.players);

    const handleModeSwitch = (nextMode: CoopTransportMode) => {
      setMpMode(nextMode);
      setMpError(null);
      onSetCoopMode(nextMode);
    };

    const handleCopyRoom = async () => {
      const clean = sanitizeRoomCode(mpRoom);
      setMpRoom(clean);
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(clean);
        }
      } catch {
        // ignore sandbox clipboard errors
      }
      setMpCopied(true);
      window.setTimeout(() => setMpCopied(false), 1500);
    };

    const handleConnect = async (asHost: boolean) => {
      setMpError(null);
      const cleanRoom = sanitizeRoomCode(mpRoom);
      setMpRoom(cleanRoom);
      setMpConnecting(true);
      const err = asHost
        ? await onHostRoom(cleanRoom, mpName, mpMode)
        : await onJoinRoom(cleanRoom, mpName, mpMode);
      setMpConnecting(false);
      if (err) setMpError(err);
    };

    return (
      <div
        data-ui-interactive="true"
        data-testid="coop-modal"
        className="fixed inset-0 z-40 flex items-center justify-center p-5"
        style={{ background: 'rgba(6, 9, 16, 0.78)' }}
      >
        <div
          className="w-full max-w-[540px] max-h-[88vh] rounded-xl border border-[#e5c16b]/45 flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
          style={{ background: 'rgba(13, 17, 29, 0.98)' }}
        >
          <div className="px-5 py-3.5 border-b border-white/12 flex items-center justify-between">
            <h3 className="font-display text-lg font-bold tracking-wider uppercase text-[#f0cf82]">
              Co-op Multiplayer (2–10P)
            </h3>
            <button
              type="button"
              onClick={onCloseModal}
              className="px-3 py-1 rounded-md border border-white/20 bg-white/8 hover:bg-white/15 text-xs text-[#e6ecf7] cursor-pointer"
            >
              Close [M]
            </button>
          </div>

          <div className="p-5 overflow-y-auto custom-scroll flex flex-col gap-3">
            {/* Mode Toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0c1120] border border-white/12">
              <button
                type="button"
                data-testid="mp-mode-peerjs"
                onClick={() => handleModeSwitch('peerjs')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-bold cursor-pointer ${
                  mpMode === 'peerjs'
                    ? 'bg-[#dfb152] text-[#141008]'
                    : 'text-[#b5c4de] hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Online (PeerJS)
              </button>
              <button
                type="button"
                data-testid="mp-mode-local"
                onClick={() => handleModeSwitch('local')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-bold cursor-pointer ${
                  mpMode === 'local'
                    ? 'bg-[#dfb152] text-[#141008]'
                    : 'text-[#b5c4de] hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Local Multi-Tab
              </button>
            </div>

            <div className="rounded-lg bg-[#60c6ff]/12 border border-[#60c6ff]/35 p-3 text-xs leading-relaxed text-[#cbeeff]">
              {hud.party.connected
                ? `Connected to Room "${hud.party.roomCode}" (${hud.party.mode === 'peerjs' ? 'Online PeerJS' : 'Local Multi-Tab'}) · ${hud.party.playerCount}/${hud.party.maxPlayers} Players · You are ${hud.party.isHost ? 'HOST' : 'GUEST'}.`
                : mpMode === 'peerjs'
                  ? 'Host registers a serverless WebRTC PeerJS room (up to 10 players across devices). Share your Room Code so friends can join!'
                  : 'Local Multi-Tab Co-op uses BroadcastChannel across tabs in the same browser (up to 10 tabs).'}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="mp-name" className="text-xs text-[#b5c4de]">
                Hero Name
              </label>
              <input
                id="mp-name"
                type="text"
                maxLength={16}
                value={mpName}
                onChange={(e) => setMpName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#161d2e] border border-white/15 text-sm text-white focus:outline-none focus:border-[#e5c16b]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="mp-room" className="text-xs text-[#b5c4de]">
                Room Code
              </label>
              <div className="flex gap-2">
                <input
                  id="mp-room"
                  type="text"
                  maxLength={14}
                  value={mpRoom}
                  onChange={(e) => setMpRoom(e.target.value.toUpperCase())}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#161d2e] border border-white/15 text-sm text-white font-mono-num focus:outline-none focus:border-[#e5c16b]"
                />
                <button
                  type="button"
                  onClick={handleCopyRoom}
                  className="px-3 py-2 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-white/15 text-xs font-semibold text-[#e6ecf7] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {mpCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#7ee3a2]" />
                      <span className="text-[#7ee3a2]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#f0cf82]" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {mpError && <p className="text-xs text-[#ff8787]">{mpError}</p>}

            <div className="flex flex-wrap gap-2 mt-1">
              <button
                type="button"
                disabled={mpConnecting}
                onClick={() => handleConnect(true)}
                className="flex-1 py-2.5 rounded-lg bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {mpConnecting ? 'Connecting…' : 'Host Room'}
              </button>
              <button
                type="button"
                disabled={mpConnecting}
                onClick={() => handleConnect(false)}
                className="flex-1 py-2.5 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-[#e5c16b]/40 text-[#f3e6c4] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                Join Room
              </button>
              {hud.party.connected && (
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3.5 py-2.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/20 text-xs text-[#e6ecf7] cursor-pointer"
                >
                  Leave
                </button>
              )}
            </div>

            {hud.party.connected && (
              <div className="mt-2 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8ad8ff]">
                    Connected Heroes ({partyEntries.length}/{hud.party.maxPlayers})
                  </span>
                  {hud.party.canWarpToHost && (
                    <button
                      type="button"
                      onClick={() => {
                        onWarpToHost();
                        onCloseModal();
                      }}
                      className="px-2.5 py-1 rounded bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                    >
                      <Navigation className="w-3 h-3" />
                      Teleport to Host
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 max-h-[150px] overflow-y-auto custom-scroll">
                  {partyEntries.map(([uid, p]) => {
                    const cls = getClassDef(p.playerClass);
                    return (
                      <div
                        key={uid}
                        className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/4 border border-white/10 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: cls.accentHex }}
                          />
                          <span className="font-semibold text-white truncate">
                            {p.isHost ? '★ ' : ''}
                            {p.name}
                            {uid === hud.party.localUid ? ' (You)' : ''}
                          </span>
                          <span className="text-[10px] text-[#9eb2d4]">{cls.shortName}</span>
                        </div>
                        <span className="font-mono-num text-[11px] text-[#7ee3a2] shrink-0">
                          Lv.{p.level} · {p.zoneName || 'Village'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // EIGHT REALMS WORLD FAST-TRAVEL MAP & REALM SEALS MODAL
  // =========================================================================
  if (activeModal === 'map') {
    const toMap = (wx: number, wz: number) => ({
      x: ((wx + 245) / 490) * 488 + 26,
      y: ((wz + 148) / 326) * 308 + 26,
    });
    const playerPt = toMap(hud.world.playerX, hud.world.playerZ);
    const playerDeg =
      (Math.atan2(Math.sin(hud.world.playerYaw), -Math.cos(hud.world.playerYaw)) * 180) / Math.PI;
    const bossBlockingTravel = hud.boss.visible;
    const unlockedWaystones = new Set(hud.world.unlockedWaystones);

    const gateways = [
      { label: 'Vine Arch', x: -140, z: -10, color: '#86efac' },
      { label: 'Stone Bridge', x: 139, z: 23, color: '#93c5fd' },
      { label: 'Obsidian Gate', x: 0, z: 108, color: '#fca5a5' },
      { label: 'Dragon Ascent', x: 0, z: -48, color: '#fde047' },
    ];

    return (
      <div
        data-ui-interactive="true"
        data-testid="world-map-modal"
        className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 safe-area-pad"
        style={{ background: 'rgba(6, 9, 16, 0.82)' }}
      >
        <div
          className="w-full max-w-[960px] max-h-[92dvh] rounded-xl border border-[#e5c16b]/50 flex flex-col overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
          style={{ background: 'rgba(13, 17, 29, 0.98)' }}
        >
          <div className="px-4 sm:px-5 py-3 border-b border-white/12 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold tracking-wider uppercase text-[#f0cf82]">
                World Fast-Travel Map · Eight Realms
              </h3>
              <p className="text-xs text-[#a5b7d6]">
                Waystones Attuned:{' '}
                <span className="text-[#62e8ff] font-bold">{hud.world.unlockedWaystones.length}/8</span>
                {' · '}Realm Seals Lit:{' '}
                <span className="text-[#f0cf82] font-bold">{hud.world.realmSeals.length}/6</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseModal}
              className="min-h-[40px] px-3 py-1.5 rounded-md border border-white/20 bg-white/8 hover:bg-white/15 text-xs text-[#e6ecf7] cursor-pointer"
            >
              Close [M]
            </button>
          </div>

          {bossBlockingTravel && (
            <div
              data-testid="boss-fast-travel-warning"
              className="px-4 py-2 bg-[#4a121b]/95 border-b border-[#ff5c5c]/55 text-xs font-semibold text-[#ffd1d1] flex items-center gap-2"
            >
              <Lock className="w-4 h-4 text-[#ff7b7b] shrink-0" />
              <span>
                Fast-Travel is sealed during an active boss fight ({hud.boss.name}). Defeat or retreat first.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] flex-1 min-h-0 overflow-y-auto lg:overflow-hidden custom-scroll">
            {/* Interactive SVG Atlas */}
            <div className="p-3.5 sm:p-4 flex flex-col gap-3 lg:overflow-y-auto custom-scroll">
              <svg
                viewBox="0 0 540 360"
                className="w-full h-auto rounded-lg bg-[#0b101c] border border-[#e5c16b]/25"
              >
                {/* Wing region halos */}
                <ellipse cx="140" cy="158" rx="115" ry="62" fill="#4cb86a" opacity="0.08" />
                <ellipse cx="404" cy="184" rx="118" ry="74" fill="#7bb6ff" opacity="0.08" />
                <ellipse cx="268" cy="276" rx="132" ry="64" fill="#d97736" opacity="0.08" />
                <ellipse cx="270" cy="70" rx="88" ry="48" fill="#d45cff" opacity="0.09" />

                {/* Wing labels */}
                <text x="112" y="106" textAnchor="middle" fill="#86efac" opacity="0.72" style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.12em' }}>
                  WING I · NATURE &amp; MAGIC
                </text>
                <text x="415" y="114" textAnchor="middle" fill="#93c5fd" opacity="0.72" style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.12em' }}>
                  WING II · FORGE &amp; TITANS
                </text>
                <text x="270" y="346" textAnchor="middle" fill="#fdba74" opacity="0.72" style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.12em' }}>
                  WING III · CHAOS &amp; WILDS
                </text>

                {/* Roads */}
                {ZONE_CONNECTIONS.map(([aId, bId]) => {
                  const za = ZONES[aId];
                  const zb = ZONES[bId];
                  const pa = toMap(za.center.x, za.center.z);
                  const pb = toMap(zb.center.x, zb.center.z);
                  return (
                    <line
                      key={`${aId}-${bId}`}
                      x1={pa.x}
                      y1={pa.y}
                      x2={pb.x}
                      y2={pb.y}
                      stroke="#9eb0cf"
                      strokeWidth="2.4"
                      strokeDasharray="6 4"
                      opacity="0.6"
                    />
                  );
                })}

                {/* Border Gateways */}
                {gateways.map((gw) => {
                  const pt = toMap(gw.x, gw.z);
                  const labelOffsetY = gw.label === 'Stone Bridge' ? -12 : -9;
                  const labelOffsetX = gw.label === 'Stone Bridge' ? 14 : 0;
                  return (
                    <g key={gw.label}>
                      <rect
                        x={pt.x - 4}
                        y={pt.y - 4}
                        width={8}
                        height={8}
                        transform={`rotate(45 ${pt.x} ${pt.y})`}
                        fill="#141b2c"
                        stroke={gw.color}
                        strokeWidth="1.4"
                      />
                      <text
                        x={pt.x + labelOffsetX}
                        y={pt.y + labelOffsetY}
                        textAnchor="middle"
                        fill={gw.color}
                        style={{ fontSize: '8.5px', fontWeight: 600 }}
                      >
                        {gw.label}
                      </text>
                    </g>
                  );
                })}

                {/* 8 Realm & Clickable Waystone Nodes */}
                {ZONE_LIST.map((z) => {
                  const pt = toMap(z.center.x, z.center.z);
                  const discovered = hud.world.discoveredZones.includes(z.id);
                  const wsUnlocked = unlockedWaystones.has(z.id);
                  const wsDef = WAYSTONE_DEFS[z.id];
                  const isCurrent = hud.world.currentZoneId === z.id;
                  const bossDef = z.bossId ? BOSS_DEFS[z.bossId] : null;
                  const bossSlain = bossDef ? hud.world.defeatedBosses.includes(bossDef.id) : false;
                  const labelY = z.id === 'village' ? pt.y + 26 : pt.y + 23;
                  const clickable = wsUnlocked && !bossBlockingTravel && !hud.downed.active;
                  return (
                    <g
                      key={z.id}
                      onClick={() => {
                        if (wsUnlocked) onFastTravel(z.id);
                      }}
                      className={clickable ? 'cursor-pointer' : undefined}
                    >
                      {wsUnlocked && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isCurrent ? 18 : 15}
                          fill="none"
                          stroke={wsDef.runeHex}
                          strokeWidth="1.6"
                          strokeDasharray="3 2"
                          opacity={bossBlockingTravel ? 0.3 : 0.85}
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isCurrent ? 14 : 11}
                        fill={discovered || wsUnlocked ? z.mapColor : '#252e42'}
                        stroke={isCurrent ? '#fff4cf' : wsUnlocked ? wsDef.runeHex : '#0b0e17'}
                        strokeWidth={isCurrent ? 2.6 : 1.7}
                        opacity={discovered || wsUnlocked ? 0.94 : 0.65}
                      />
                      {/* Waystone Rune Diamond Badge */}
                      <rect
                        x={pt.x - 15}
                        y={pt.y - 12}
                        width={7.5}
                        height={7.5}
                        transform={`rotate(45 ${pt.x - 11.25} ${pt.y - 8.25})`}
                        fill={wsUnlocked ? wsDef.runeHex : '#323c52'}
                        stroke="#090c14"
                        strokeWidth="1.1"
                      />
                      {bossDef && (
                        <circle
                          cx={pt.x + 10}
                          cy={pt.y - 8.5}
                          r={4.4}
                          fill={bossSlain ? '#34d399' : '#ef4444'}
                          stroke="#0b0e17"
                          strokeWidth="1.2"
                        />
                      )}
                      <text
                        x={pt.x}
                        y={labelY}
                        textAnchor="middle"
                        fill={isCurrent ? '#fff4cf' : discovered || wsUnlocked ? '#edf3ff' : '#8594b0'}
                        style={{ fontSize: '9.8px', fontWeight: 700 }}
                      >
                        {z.id === 'village' ? 'Main Village' : z.name}
                      </text>
                      <text
                        x={pt.x}
                        y={labelY + 11}
                        textAnchor="middle"
                        fill={wsUnlocked ? wsDef.runeHex : bossSlain ? '#7ee3a2' : '#94a3b8'}
                        style={{ fontSize: '8.1px', fontWeight: 600 }}
                      >
                        {wsUnlocked
                          ? '◆ Fast-Travel'
                          : bossDef
                            ? bossSlain
                              ? '✓ Seal Lit'
                              : `Boss Lv.${bossDef.level}`
                            : 'Waystone Locked'}
                      </text>
                    </g>
                  );
                })}

                {/* Player Position Arrow */}
                <g transform={`translate(${playerPt.x}, ${playerPt.y}) rotate(${playerDeg})`}>
                  <polygon
                    points="0,-9 6.5,7 0,3.2 -6.5,7"
                    fill="#ffe680"
                    stroke="#090c14"
                    strokeWidth="1.5"
                  />
                </g>
              </svg>

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#b4c4e0] px-1">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rotate-45 bg-[#62e8ff]" /> Attuned Waystone (Click to Warp)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ffe680]" /> You ({hud.locationName})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#34d399]" /> Seal Lit ({hud.world.realmSeals.length}/6)
                </span>
              </div>
            </div>

            {/* Right Panel: Fast-Travel Waystone List & Seal Status */}
            <div className="border-t lg:border-t-0 lg:border-l border-white/10 p-3.5 sm:p-4 lg:overflow-y-auto custom-scroll flex flex-col gap-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#62e8ff]">
                Rune Waystones ({hud.world.unlockedWaystones.length}/8)
              </div>
              <div className="flex flex-col gap-1.5">
                {ZONE_LIST.map((z) => {
                  const ws = WAYSTONE_DEFS[z.id];
                  const unlocked = unlockedWaystones.has(z.id);
                  const isCurrent = hud.world.currentZoneId === z.id;
                  const bossDef = z.bossId ? BOSS_DEFS[z.bossId] : null;
                  const bossSlain = bossDef ? hud.world.defeatedBosses.includes(bossDef.id) : false;
                  const disabled = !unlocked || bossBlockingTravel || hud.downed.active;
                  return (
                    <div
                      key={z.id}
                      className={`rounded-lg p-2.5 border text-xs flex items-center justify-between gap-2 ${
                        unlocked
                          ? 'bg-white/6 border-[#62e8ff]/35'
                          : 'bg-white/3 border-white/10 opacity-70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-[#fff4d4]">
                          <span
                            className="inline-block w-2 h-2 rotate-45 shrink-0"
                            style={{ background: unlocked ? ws.runeHex : '#55627c' }}
                          />
                          <span className="truncate">{z.id === 'village' ? 'Main Village' : z.name}</span>
                        </div>
                        <div className="text-[10.5px] text-[#a5b7d6] truncate mt-0.5">
                          {ws.name}
                          {bossDef ? ` · ${bossSlain ? '✓ Seal Lit' : `Lv.${bossDef.level} Boss`}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`fast-travel-${z.id}`}
                        disabled={disabled}
                        onClick={() => onFastTravel(z.id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 transition-colors ${
                          !unlocked
                            ? 'bg-white/5 border border-white/10 text-[#7f8fa8] cursor-not-allowed'
                            : bossBlockingTravel
                              ? 'bg-[#3d1720] border border-[#ff6b6b]/45 text-[#ffabab] cursor-not-allowed'
                              : isCurrent
                                ? 'bg-[#1a2b3f] border border-[#62e8ff]/55 text-[#9eeeff] hover:bg-[#233a54] cursor-pointer'
                                : 'bg-[#62e8ff] hover:bg-[#8cf0ff] text-[#091522] cursor-pointer'
                        }`}
                      >
                        {!unlocked ? 'Locked' : bossBlockingTravel ? 'Sealed' : isCurrent ? 'Warp Hub' : 'Travel'}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-1 pt-2.5 border-t border-white/10">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#f0cf82] mb-1.5">
                  Realm Seals ({hud.world.realmSeals.length}/6)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {WING_BOSS_IDS.map((bId) => {
                    const bd = BOSS_DEFS[bId];
                    const defeated = hud.world.defeatedBosses.includes(bId);
                    return (
                      <div
                        key={bId}
                        className={`rounded px-2 py-1 border text-[10px] truncate ${
                          defeated
                            ? 'bg-[#34d399]/12 border-[#34d399]/45 text-[#86efac]'
                            : 'bg-white/4 border-white/10 text-[#b7c5de]'
                        }`}
                      >
                        {defeated ? '✓ ' : '◆ '}
                        {ZONES[bd.zoneId].shortName}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // PAUSE / GAME MENU MODAL
  // =========================================================================
  if (activeModal === 'pause') {
    const activePreset = GRAPHICS_PRESETS[hud.settings.graphicsQuality];
    return (
      <div
        data-ui-interactive="true"
        data-testid="pause-modal"
        className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 safe-area-pad"
        style={{ background: 'rgba(6, 9, 16, 0.78)' }}
      >
        <div
          className="w-full max-w-[760px] max-h-[92dvh] rounded-xl border border-[#e5c16b]/45 flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
          style={{ background: 'rgba(13, 17, 29, 0.98)' }}
        >
          <div className="px-4 sm:px-5 py-3 border-b border-white/12 flex items-center justify-between gap-2">
            <h3 className="font-display text-base sm:text-lg font-bold tracking-wider uppercase text-[#f0cf82]">
              Game Menu &amp; Settings
            </h3>
            <button
              type="button"
              data-testid="pause-resume-btn"
              onClick={onResume}
              className="min-h-[40px] px-3.5 py-1.5 rounded-md border border-white/20 bg-white/8 hover:bg-white/15 text-xs font-semibold text-[#e6ecf7] cursor-pointer"
            >
              Resume {hud.settings.touchControlsActive ? '' : '[P]'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[248px_1fr] overflow-y-auto custom-scroll">
            {/* Left: Adventure & Audio Actions */}
            <div className="p-4 sm:p-5 flex flex-col gap-2.5 sm:border-r sm:border-white/10">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9eb0cf] mb-0.5">
                Adventure
              </div>
              <button
                type="button"
                onClick={() => {
                  onSave();
                  onResume();
                }}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-sm font-bold uppercase tracking-wider cursor-pointer"
              >
                Save Adventure
              </button>

              <button
                type="button"
                disabled={!hud.saveMeta}
                onClick={onLoad}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-[#e5c16b]/40 text-[#f3e6c4] text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Load Last Save
              </button>

              <button
                type="button"
                onClick={onOpenMap}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-[#e5c16b]/40 text-[#f3e6c4] text-sm font-semibold cursor-pointer"
              >
                Eight Realms Map
              </button>

              <button
                type="button"
                onClick={onOpenCoop}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-[#e5c16b]/40 text-[#f3e6c4] text-sm font-semibold cursor-pointer"
              >
                Co-op 2–10P Host / Join
              </button>

              {hud.party.canWarpToHost && (
                <button
                  type="button"
                  data-testid="pause-warp-to-host"
                  onClick={() => {
                    onWarpToHost();
                    onResume();
                  }}
                  className="w-full min-h-[44px] py-2.5 rounded-lg bg-[#203247] hover:bg-[#29405b] border border-[#72d4ff]/55 text-[#d8f3ff] text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Navigation className="w-4 h-4 text-[#72d4ff]" />
                  Teleport to Host
                </button>
              )}

              <button
                type="button"
                data-testid="pause-manage-companions"
                onClick={onOpenGuildBoard}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-[#34d399]/40 text-[#c9fae0] text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Users className="w-4 h-4 text-[#68d99a]" />
                AI Companions ({hud.party.companions.length}/{hud.party.maxAllowedCompanions})
              </button>

              <div className="flex gap-2 mt-1">
                <button
                  type="button"
                  onClick={onToggleMusic}
                  className="flex-1 min-h-[42px] py-2 rounded-lg bg-white/6 hover:bg-white/12 border border-white/15 text-xs font-semibold text-[#e6ecf7] cursor-pointer"
                >
                  Music: {hud.audio.musicEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={onToggleSFX}
                  className="flex-1 min-h-[42px] py-2 rounded-lg bg-white/6 hover:bg-white/12 border border-white/15 text-xs font-semibold text-[#e6ecf7] cursor-pointer"
                >
                  SFX: {hud.audio.sfxEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              <button
                type="button"
                onClick={onReturnTitle}
                className="w-full min-h-[42px] mt-auto pt-2.5 pb-2.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/20 text-xs font-semibold text-[#cfd8ea] cursor-pointer"
              >
                Return to Main Menu
              </button>
            </div>

            {/* Right: Mobile/Touch & Graphics Settings + Class-Adaptive Controls Guide */}
            <div className="p-4 sm:p-5 flex flex-col gap-4 border-t sm:border-t-0 border-white/10">
              {/* Mobile, Touch & Graphics Settings Panel */}
              <div
                data-testid="pause-mobile-settings"
                className="rounded-lg bg-white/4 border border-[#e5c16b]/25 p-3.5 flex flex-col gap-3"
              >
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#f0cf82]">
                  Touch &amp; Graphics Settings
                </div>

                {/* Touch Controls Mode: Auto / On / Off */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#cfd8ea] font-semibold">Touch Controls</span>
                    <span className="text-[11px] font-mono-num text-[#8ad8ff]">
                      {hud.settings.touchControlsActive ? 'Active' : 'Hidden'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Touch Controls Mode">
                    {(['auto', 'on', 'off'] as const).map((modeOpt) => {
                      const active = hud.settings.touchMode === modeOpt;
                      return (
                        <button
                          key={modeOpt}
                          type="button"
                          data-testid={`setting-touch-${modeOpt}`}
                          onClick={() => onSetTouchMode(modeOpt)}
                          className={`min-h-[40px] py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer border transition-colors ${
                            active
                              ? 'bg-[#dfb152] text-[#141008] border-[#f6dc93]'
                              : 'bg-[#141c2e] hover:bg-[#1e2942] border-white/15 text-[#cbd7ec]'
                          }`}
                        >
                          {modeOpt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Touch Look Sensitivity Slider */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="touch-sensitivity-slider" className="text-[#cfd8ea] font-semibold">
                      Touch Sensitivity
                    </label>
                    <span className="font-mono-num text-xs font-bold text-[#f0cf82]">
                      {hud.settings.touchSensitivity.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    id="touch-sensitivity-slider"
                    data-testid="setting-touch-sensitivity"
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.1}
                    value={hud.settings.touchSensitivity}
                    onChange={(e) => onSetTouchSensitivity(parseFloat(e.target.value))}
                    className="w-full accent-[#dfb152] h-6 cursor-pointer"
                  />
                </div>

                {/* Graphics Quality Preset: High / Medium / Mobile Lite */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#cfd8ea] font-semibold">Graphics Quality</span>
                    <span className="text-[10px] font-mono-num text-[#9eb2d4] truncate max-w-[190px]">
                      {activePreset.shortDesc}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Graphics Quality">
                    {GRAPHICS_PRESET_LIST.map((preset) => {
                      const active = hud.settings.graphicsQuality === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`setting-graphics-${preset.id}`}
                          onClick={() => onSetGraphicsQuality(preset.id)}
                          className={`min-h-[40px] py-1.5 px-1.5 rounded-md text-[11px] font-bold cursor-pointer border transition-colors ${
                            active
                              ? 'bg-[#dfb152] text-[#141008] border-[#f6dc93]'
                              : 'bg-[#141c2e] hover:bg-[#1e2942] border-white/15 text-[#cbd7ec]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {(() => {
                const classDef = getClassDef(hud.stats.playerClass);
                return (
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#f0cf82] mb-2">
                      Combat · {classDef.name}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 text-xs">
                      <div className="flex justify-between gap-3 rounded-md bg-white/4 px-3 py-1.5 border border-white/8">
                        <span className="font-mono-num font-bold text-[#f0cf82]">
                          {hud.settings.touchControlsActive ? 'Tap Attack' : 'LMB Tap / F'}
                        </span>
                        <span className="text-[#dce5f5] text-right">{classDef.skills.lightName}</span>
                      </div>
                      <div className="flex justify-between gap-3 rounded-md bg-white/4 px-3 py-1.5 border border-white/8">
                        <span className="font-mono-num font-bold text-[#f0cf82]">
                          {hud.settings.touchControlsActive ? 'Hold Attack' : 'Hold LMB / Shift+LMB / R'}
                        </span>
                        <span className="text-[#dce5f5] text-right">{classDef.skills.heavyName}</span>
                      </div>
                      <div className="flex justify-between gap-3 rounded-md bg-white/4 px-3 py-1.5 border border-white/8">
                        <span className="font-mono-num font-bold text-[#8ad8ff]">
                          {hud.settings.touchControlsActive ? 'Hold / Tap Guard' : 'RMB Hold / Tap'}
                        </span>
                        <span className="text-[#dce5f5] text-right">{classDef.skills.defenseName}</span>
                      </div>
                      <div className="flex justify-between gap-3 rounded-md bg-white/4 px-3 py-1.5 border border-white/8">
                        <span className="font-mono-num font-bold text-[#8ad8ff]">
                          {hud.settings.touchControlsActive ? 'Dodge Button' : 'Alt / C / 2xWASD'}
                        </span>
                        <span className="text-[#dce5f5] text-right">Dodge Roll (i-Frames)</span>
                      </div>
                      <div className="flex justify-between gap-3 rounded-md bg-white/4 px-3 py-1.5 border border-white/8">
                        <span className="font-mono-num font-bold text-[#f0cf82]">
                          {hud.settings.touchControlsActive ? 'Lock Button' : 'V / Middle Click'}
                        </span>
                        <span className="text-[#dce5f5] text-right">Target Lock-On</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {!hud.settings.touchControlsActive && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9eb0cf] mb-1.5">
                      Movement
                    </div>
                    <ul className="flex flex-col gap-1 text-[#cfd8ea]">
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82]">WASD</span> Move
                      </li>
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82]">Space</span> Jump
                      </li>
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82]">Shift</span> Sprint
                      </li>
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82]">Mouse / MMB</span> Look / Orbit
                      </li>
                    </ul>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9eb0cf] mb-1.5">
                      Adventure
                    </div>
                    <ul className="flex flex-col gap-1 text-[#cfd8ea]">
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82] mr-1">E</span>Talk / Loot / Revive
                      </li>
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82] mr-1">Q</span>Drink Potion
                      </li>
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82] mr-1">H · M</span>Mount · Fast-Travel Map
                      </li>
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82] mr-1">I / J / O</span>Bag &amp; Pets / Quests / Co-op
                      </li>
                      <li>
                        <span className="font-mono-num font-bold text-[#f0cf82] mr-1">T/Enter · Y · G</span>Chat · Time · Hide Guide
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
