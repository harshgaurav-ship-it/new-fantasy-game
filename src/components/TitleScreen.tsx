import React, { useState } from 'react';
import { Check, Copy, Globe, Layers } from 'lucide-react';
import { sanitizeRoomCode } from '../game/coopRules';
import { GRAPHICS_PRESET_LIST, type GraphicsQuality } from '../game/mobileSettings';
import type { CoopTransportMode, HUDSnapshot } from '../game/types';

interface TitleScreenProps {
  hud: HUDSnapshot;
  onContinue: () => void;
  onNewStory: () => void;
  onSetCoopMode: (mode: CoopTransportMode) => void;
  onHostRoom: (room: string, name: string, mode: CoopTransportMode) => Promise<string | null>;
  onJoinRoom: (room: string, name: string, mode: CoopTransportMode) => Promise<string | null>;
  onToggleMusic: () => void;
  onToggleSFX: () => void;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hud,
  onContinue,
  onNewStory,
  onSetCoopMode,
  onHostRoom,
  onJoinRoom,
  onToggleMusic,
  onToggleSFX,
  onSetGraphicsQuality,
}) => {
  const [heroName, setHeroName] = useState(hud.party.playerName || 'Hero-101');
  const [roomCode, setRoomCode] = useState('AETHEL-1');
  const [mode, setMode] = useState<CoopTransportMode>(hud.party.mode || 'peerjs');
  const [coopError, setCoopError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [copied, setCopied] = useState(false);

  if (hud.phase !== 'TITLE') return null;

  const hasSave = Boolean(hud.saveMeta);

  const handleModeChange = (nextMode: CoopTransportMode) => {
    setMode(nextMode);
    setCoopError(null);
    onSetCoopMode(nextMode);
  };

  const handleCopyCode = async () => {
    const clean = sanitizeRoomCode(roomCode);
    setRoomCode(clean);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
      }
    } catch {
      // Clipboard may be restricted in sandboxed iframes; still confirm UI feedback
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleCoop = async (asHost: boolean) => {
    setCoopError(null);
    if (!heroName.trim()) {
      setCoopError('Enter a Hero Name to start co-op.');
      return;
    }
    if (!roomCode.trim()) {
      setCoopError('Enter a Room Code.');
      return;
    }
    const cleanRoom = sanitizeRoomCode(roomCode);
    setRoomCode(cleanRoom);
    setConnecting(true);
    const err = asHost
      ? await onHostRoom(cleanRoom, heroName, mode)
      : await onJoinRoom(cleanRoom, heroName, mode);
    setConnecting(false);
    if (err) setCoopError(err);
  };

  const statusTone =
    connecting || hud.party.status === 'connecting'
      ? 'text-[#ffe08a] border-[#e5c16b]/40 bg-[#e5c16b]/10'
      : hud.party.status === 'connected'
        ? 'text-[#86efac] border-[#34d399]/40 bg-[#34d399]/10'
        : hud.party.status === 'host_disconnected' || hud.party.status === 'error'
          ? 'text-[#fca5a5] border-[#ef4444]/40 bg-[#ef4444]/10'
          : 'text-[#9ecaff] border-[#60c6ff]/30 bg-[#60c6ff]/10';

  const statusText = connecting
    ? mode === 'peerjs'
      ? 'Connecting to PeerJS signaling…'
      : 'Opening Local Multi-Tab channel…'
    : hud.party.status === 'connected'
      ? `Connected · ${hud.party.playerCount}/${hud.party.maxPlayers} Players`
      : hud.party.status === 'host_disconnected'
        ? 'Host Disconnected'
        : mode === 'peerjs'
          ? 'Online WebRTC · Ready (Up to 10 Players)'
          : 'Local Multi-Tab · Ready (Same Browser)';

  return (
    <div
      data-testid="title-screen"
      className="fixed inset-0 z-50 overflow-y-auto custom-scroll safe-area-pad select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 34%, rgba(10, 15, 28, 0.14) 0%, rgba(8, 11, 20, 0.56) 68%, rgba(5, 7, 13, 0.86) 100%)',
      }}
    >
      <div className="min-h-full flex flex-col items-center justify-between gap-4 px-3 sm:px-6 py-4 sm:py-7">
      {/* Top negative space with bespoke SVG Title Emblem Lockup */}
      <div className="flex flex-col items-center mt-0.5 sm:mt-2">
        <svg
          viewBox="0 0 700 136"
          className="w-[min(640px,92vw)] h-auto drop-shadow-[0_6px_22px_rgba(0,0,0,0.85)]"
          role="img"
          aria-label="Realm of Aethelgaard"
        >
          {/* Sword & Wyrm Crest */}
          <g transform="translate(350, 26)">
            <line x1="-150" y1="8" x2="-30" y2="8" stroke="#d4a44c" strokeWidth="1.2" opacity="0.7" />
            <line x1="30" y1="8" x2="150" y2="8" stroke="#d4a44c" strokeWidth="1.2" opacity="0.7" />
            <polygon points="0,-20 12,8 0,20 -12,8" fill="#171b28" stroke="#e8c878" strokeWidth="1.6" />
            <polygon points="0,-13 6,6 0,13 -6,6" fill="#e8c878" />
            <rect x="-18" y="6" width="36" height="3" rx="1" fill="#d4a44c" />
          </g>
          <text
            x="350"
            y="84"
            textAnchor="middle"
            fill="#f7e5b4"
            stroke="#0b0e17"
            strokeWidth="5"
            paintOrder="stroke fill"
            style={{
              fontFamily: 'Cinzel, Georgia, serif',
              fontSize: '36px',
              fontWeight: 800,
              letterSpacing: '0.1em',
            }}
          >
            REALM OF AETHELGAARD
          </text>
          <text
            x="350"
            y="114"
            textAnchor="middle"
            fill="#d4dff2"
            stroke="#0b0e17"
            strokeWidth="3"
            paintOrder="stroke fill"
            style={{
              fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '0.26em',
            }}
          >
            EIGHT REALMS · REAL-TIME COMBAT · 2–10P CO-OP ADVENTURE
          </text>
        </svg>
      </div>

      {/* Main Command Deck */}
      <div
        className="w-full max-w-[720px] rounded-xl border border-[#e5c16b]/35 p-4 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.72)]"
        style={{ background: 'rgba(11, 15, 25, 0.92)' }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
          {/* Singleplayer Column */}
          <div className="flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-3">
              <h2 className="text-xs font-semibold tracking-[0.18em] uppercase text-[#e5c16b]">
                Singleplayer &amp; AI Party
              </h2>

              <button
                type="button"
                onClick={onContinue}
                disabled={!hasSave}
                data-start={hasSave ? 'true' : undefined}
                className={`w-full py-3 px-4 rounded-lg text-sm font-bold tracking-wider uppercase transition-transform active:scale-[0.99] whitespace-nowrap cursor-pointer ${
                  hasSave
                    ? 'bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] shadow-[0_6px_18px_rgba(223,177,82,0.28)]'
                    : 'bg-[#1c2233] text-[#7c89a3] border border-white/10 cursor-not-allowed'
                }`}
              >
                Continue Saved Game
              </button>

              <div className="text-xs min-h-[18px] text-[#8be0a9]">
                {hud.saveMeta ? (
                  <span>
                    {hud.saveMeta.name} · Lv.{hud.saveMeta.level} {hud.saveMeta.className} ·{' '}
                    {hud.saveMeta.zoneName} · {hud.saveMeta.discoveredCount}/8 Realms ·{' '}
                    {hud.saveMeta.realmSealsCount}/6 Seals · {hud.saveMeta.when}
                  </span>
                ) : (
                  <span className="text-[#8e9bb5]">No saved adventure yet.</span>
                )}
              </div>

              <button
                type="button"
                onClick={onNewStory}
                data-start={!hasSave ? 'true' : undefined}
                className={`w-full py-3 px-4 rounded-lg text-sm font-bold tracking-wider uppercase transition-colors whitespace-nowrap cursor-pointer ${
                  !hasSave
                    ? 'bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] shadow-[0_6px_18px_rgba(223,177,82,0.28)]'
                    : 'bg-[#1a2235] hover:bg-[#24304a] text-[#f4e5be] border border-[#e5c16b]/40'
                }`}
              >
                New Story (Full Intro)
              </button>

              <p className="text-[11px] leading-relaxed text-[#9cb2d6] mt-0.5">
                Recruit up to 3 AI party companions at Elderbrook&apos;s Mercenary Guild Board for solo or small-group boss raids.
              </p>
            </div>
          </div>

          {/* Co-op Multiplayer Column */}
          <div className="flex flex-col gap-2.5 sm:border-l sm:border-white/10 sm:pl-6">
            <h2 className="text-xs font-semibold tracking-[0.18em] uppercase text-[#e5c16b]">
              Co-op Multiplayer (2–10P)
            </h2>

            {/* Mode Toggle: Online (PeerJS) vs Local Multi-Tab */}
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0d1220] border border-white/12"
              role="group"
              aria-label="Co-op Connection Mode"
            >
              <button
                type="button"
                data-testid="title-mode-peerjs"
                onClick={() => handleModeChange('peerjs')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'peerjs'
                    ? 'bg-[#dfb152] text-[#141008]'
                    : 'text-[#b5c4de] hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                Online (PeerJS)
              </button>
              <button
                type="button"
                data-testid="title-mode-local"
                onClick={() => handleModeChange('local')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'local'
                    ? 'bg-[#dfb152] text-[#141008]'
                    : 'text-[#b5c4de] hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                Local Multi-Tab
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <label className="sr-only" htmlFor="title-hero-name">
                Hero Name
              </label>
              <input
                id="title-hero-name"
                type="text"
                maxLength={16}
                value={heroName}
                onChange={(e) => setHeroName(e.target.value)}
                placeholder="Hero Name"
                className="w-full px-3 py-2 rounded-lg bg-[#161d2e] border border-white/15 text-sm text-white placeholder-[#7f8da8] focus:outline-none focus:border-[#e5c16b]"
              />
              <div className="flex gap-1.5">
                <label className="sr-only" htmlFor="title-room-code">
                  Room Code
                </label>
                <input
                  id="title-room-code"
                  type="text"
                  maxLength={14}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="Room Code"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#161d2e] border border-white/15 text-sm text-white font-mono-num placeholder-[#7f8da8] focus:outline-none focus:border-[#e5c16b]"
                />
                <button
                  type="button"
                  data-testid="title-copy-room"
                  onClick={handleCopyCode}
                  title="Copy Room Code"
                  className="px-2.5 py-2 rounded-lg bg-[#1a2235] hover:bg-[#24304a] border border-white/15 text-xs font-semibold text-[#e6ecf7] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#7ee3a2]" />
                      <span className="text-[#7ee3a2]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#f0cf82]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Live Connection Status */}
            <div
              data-testid="title-coop-status"
              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium ${statusTone}`}
            >
              {statusText}
            </div>

            {coopError && <p className="text-xs text-[#ff8787] leading-snug">{coopError}</p>}

            <div className="flex gap-2">
              <button
                type="button"
                data-testid="title-host-btn"
                disabled={connecting}
                onClick={() => handleCoop(true)}
                className="flex-1 py-2.5 px-3 rounded-lg bg-[#dfb152] hover:bg-[#ecc26a] text-[#141008] text-xs font-bold uppercase tracking-wider whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {connecting ? 'Connecting…' : 'Host Room'}
              </button>
              <button
                type="button"
                data-testid="title-join-btn"
                disabled={connecting}
                onClick={() => handleCoop(false)}
                className="flex-1 py-2.5 px-3 rounded-lg bg-[#1a2235] hover:bg-[#24304a] text-[#f4e5be] border border-[#e5c16b]/40 text-xs font-bold uppercase tracking-wider whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                Join Room
              </button>
            </div>
          </div>
        </div>

        {/* Footer Strip inside Menu Card: Graphics Preset & Audio */}
        <div className="mt-5 pt-4 border-t border-white/10 flex flex-col gap-3 text-xs text-[#9cb2d6]">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Graphics Quality">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#e5c16b] mr-1">
                Graphics:
              </span>
              {GRAPHICS_PRESET_LIST.map((preset) => {
                const active = hud.settings.graphicsQuality === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`title-graphics-${preset.id}`}
                    onClick={() => onSetGraphicsQuality(preset.id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer border whitespace-nowrap ${
                      active
                        ? 'bg-[#dfb152] text-[#141008] border-[#f6dc93]'
                        : 'bg-[#161d2e] hover:bg-[#222d46] border-white/15 text-[#cbd7ec]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleMusic}
                className="min-h-[38px] px-3 py-1.5 rounded-md bg-[#161d2e] hover:bg-[#222d46] border border-[#e5c16b]/30 text-[#f3e6c4] font-semibold whitespace-nowrap cursor-pointer"
              >
                Music: {hud.audio.musicEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={onToggleSFX}
                className="min-h-[38px] px-3 py-1.5 rounded-md bg-[#161d2e] hover:bg-[#222d46] border border-[#e5c16b]/30 text-[#f3e6c4] font-semibold whitespace-nowrap cursor-pointer"
              >
                SFX: {hud.audio.sfxEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <span className="text-[11px] text-[#8fa5cb]">
            {mode === 'peerjs'
              ? 'Serverless WebRTC PeerJS · Host-Authoritative 2–10P Co-op'
              : 'Local Multi-Tab BroadcastChannel · Open 2–10 Tabs & Join Same Code'}
          </span>
        </div>
      </div>

      {/* Flat borderless bottom control hint */}
      <p className="text-[11px] sm:text-xs text-[#c7d4eb] tracking-wide world-label-shadow text-center max-w-[94vw] pb-1">
        {hud.settings.touchControlsActive
          ? 'Left Thumb Joystick (Edge to Sprint) · Drag Screen to Look · Tap/Hold Attack · Guard · Dodge · Lock-On · Tap Quick Bar'
          : 'WASD Move · Space Jump · LMB/F Combo · Hold LMB/R Heavy · RMB Guard · Alt/C Dodge · V Lock-On · E Interact/Revive · T/Enter Chat · N Map · Q Potion · F5 Save · P Pause'}
      </p>
      </div>
    </div>
  );
};
