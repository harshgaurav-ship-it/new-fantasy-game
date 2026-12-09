import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Backpack,
  Crosshair,
  FlaskConical,
  Focus,
  Footprints,
  Hammer,
  Hand,
  HeartHandshake,
  Map as MapIcon,
  MessageSquare,
  Pause,
  RotateCw,
  Save,
  ScrollText,
  Shield,
  ShieldAlert,
  Sparkles,
  Sword,
  Target,
  X,
} from 'lucide-react';
import { computeVirtualJoystickVector } from '../game/mobileSettings';
import type { PlayerClassId } from '../game/classes';
import type { HUDSnapshot } from '../game/types';

export interface TouchControlsProps {
  hud: HUDSnapshot;
  chatOpen: boolean;
  onMove: (moveX: number, moveZ: number, sprinting: boolean) => void;
  onCameraLook: (dx: number, dy: number) => void;
  onAttackChange: (held: boolean) => void;
  onBlockChange: (held: boolean) => void;
  onDodge: () => void;
  onJump: () => void;
  onLockOn: () => void;
  onInteractChange: (held: boolean) => void;
  onQuickPotion: () => void;
  onOpenInventory: () => void;
  onOpenQuests: () => void;
  onToggleChat: () => void;
  onToggleMount: () => void;
  onOpenMap: () => void;
  onQuickSave: () => void;
  onOpenPause: () => void;
}

interface ClassButtonCopy {
  attackLabel: string;
  defendLabel: string;
  attackIcon: React.ReactNode;
  defendIcon: React.ReactNode;
  accentRing: string;
}

function getClassButtonCopy(cls: PlayerClassId): ClassButtonCopy {
  switch (cls) {
    case 'archer':
      return {
        attackLabel: 'SHOT',
        defendLabel: 'AIM',
        attackIcon: <Crosshair className="w-7 h-7" />,
        defendIcon: <Focus className="w-5 h-5" />,
        accentRing: '#6ee7b7',
      };
    case 'wizard':
      return {
        attackLabel: 'BOLT',
        defendLabel: 'WARD',
        attackIcon: <Sparkles className="w-7 h-7" />,
        defendIcon: <ShieldAlert className="w-5 h-5" />,
        accentRing: '#7dd3fc',
      };
    case 'tank':
      return {
        attackLabel: 'SMASH',
        defendLabel: 'GUARD',
        attackIcon: <Hammer className="w-7 h-7" />,
        defendIcon: <Shield className="w-5 h-5" />,
        accentRing: '#fbbf24',
      };
    default:
      return {
        attackLabel: 'SLASH',
        defendLabel: 'GUARD',
        attackIcon: <Sword className="w-7 h-7" />,
        defendIcon: <Shield className="w-5 h-5" />,
        accentRing: '#f2cf7e',
      };
  }
}

const JOYSTICK_MAX_RADIUS = 44;

export const TouchControls: React.FC<TouchControlsProps> = ({
  hud,
  chatOpen,
  onMove,
  onCameraLook,
  onAttackChange,
  onBlockChange,
  onDodge,
  onJump,
  onLockOn,
  onInteractChange,
  onQuickPotion,
  onOpenInventory,
  onOpenQuests,
  onToggleChat,
  onToggleMount,
  onOpenMap,
  onQuickSave,
  onOpenPause,
}) => {
  const isFantasy = hud.phase === 'FANTASY_PLAY';
  const isBedroom = hud.phase === 'BEDROOM_MORNING' || hud.phase === 'BEDROOM_NIGHT';
  const inControlPhase = isFantasy || isBedroom;

  // Virtual Joystick state (independent pointerId)
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean; sprinting: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprinting: false,
  });

  // Camera Look drag state (independent pointerId)
  const lookPointerId = useRef<number | null>(null);
  const lookLastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Action buttons active pointerIds for simultaneous multi-touch
  const attackPointerId = useRef<number | null>(null);
  const blockPointerId = useRef<number | null>(null);
  const interactPointerId = useRef<number | null>(null);
  const [attackPressed, setAttackPressed] = useState(false);
  const [blockPressed, setBlockPressed] = useState(false);
  const [interactPressed, setInteractPressed] = useState(false);

  // Portrait orientation hint banner (dismissible)
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [isPortraitNarrow, setIsPortraitNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < window.innerHeight && window.innerWidth < 640 : false,
  );

  useEffect(() => {
    const checkOrientation = () => {
      setIsPortraitNarrow(window.innerWidth < window.innerHeight && window.innerWidth < 640);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  // Ensure held virtual inputs reset cleanly on unmount or when controls hide
  useEffect(() => {
    return () => {
      onMove(0, 0, false);
      onAttackChange(false);
      onBlockChange(false);
      onInteractChange(false);
    };
  }, [onMove, onAttackChange, onBlockChange, onInteractChange]);

  if (!inControlPhase) return null;

  const classCopy = getClassButtonCopy(hud.stats.playerClass);
  const chargePct = Math.max(0, Math.min(1, hud.combat.chargeProgress));
  const dodgeCd = Math.max(0, Math.min(1, hud.combat.dodgeCooldownPct));
  const isLockedOn = Boolean(hud.combat.lockTarget);
  const isRevivePrompt = Boolean(hud.revivingTarget) || Boolean(hud.interactPrompt?.toLowerCase().includes('revive'));
  const showInteract = Boolean(hud.interactPrompt) || Boolean(hud.revivingTarget);

  // Cleanly strip desktop "[E]" / "[Hold E]" tags for touch users
  const cleanInteractLabel = hud.revivingTarget
    ? `Reviving ${hud.revivingTarget.name} (${Math.round(hud.revivingTarget.progress * 100)}%)`
    : (hud.interactPrompt || '')
        .replace(/^\[Hold E\]\s*/i, 'Hold · ')
        .replace(/^\[E\]\s*/i, '')
        .trim();

  // ---- Joystick Pointer Handlers ----
  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== null) return;
    e.stopPropagation();
    e.preventDefault();
    joyPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events in tests may not support pointer capture
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    joyCenter.current = { x: cx, y: cy };
    const vec = computeVirtualJoystickVector(e.clientX - cx, e.clientY - cy, JOYSTICK_MAX_RADIUS);
    setJoyKnob({ x: vec.clampedX, y: vec.clampedY, active: true, sprinting: vec.sprinting });
    onMove(vec.moveX, vec.moveZ, vec.sprinting);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    const dx = e.clientX - joyCenter.current.x;
    const dy = e.clientY - joyCenter.current.y;
    const vec = computeVirtualJoystickVector(dx, dy, JOYSTICK_MAX_RADIUS);
    setJoyKnob({ x: vec.clampedX, y: vec.clampedY, active: true, sprinting: vec.sprinting });
    onMove(vec.moveX, vec.moveZ, vec.sprinting);
  };

  const releaseJoy = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    setJoyKnob({ x: 0, y: 0, active: false, sprinting: false });
    onMove(0, 0, false);
  };

  // ---- Camera Look Surface Pointer Handlers ----
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (lookPointerId.current !== null) return;
    e.preventDefault();
    lookPointerId.current = e.pointerId;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - lookLastPos.current.x;
    const dy = e.clientY - lookLastPos.current.y;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    if (dx !== 0 || dy !== 0) {
      onCameraLook(dx, dy);
    }
  };

  const releaseLook = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  // ---- Attack Button Handlers (Tap = Light Combo, Hold = Charged Heavy) ----
  const handleAttackDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (attackPointerId.current !== null) return;
    e.stopPropagation();
    e.preventDefault();
    attackPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setAttackPressed(true);
    onAttackChange(true);
  };

  const releaseAttack = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (attackPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    attackPointerId.current = null;
    setAttackPressed(false);
    onAttackChange(false);
  };

  // ---- Defend / Aim / Ward Handlers (Tap = Parry, Hold = Guard) ----
  const handleBlockDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (blockPointerId.current !== null) return;
    e.stopPropagation();
    e.preventDefault();
    blockPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setBlockPressed(true);
    onBlockChange(true);
  };

  const releaseBlock = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (blockPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    blockPointerId.current = null;
    setBlockPressed(false);
    onBlockChange(false);
  };

  // ---- Interact / Revive Button Handlers (Tap OR Hold) ----
  const handleInteractDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (interactPointerId.current !== null) return;
    e.stopPropagation();
    e.preventDefault();
    interactPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setInteractPressed(true);
    onInteractChange(true);
  };

  const releaseInteract = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (interactPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    interactPointerId.current = null;
    setInteractPressed(false);
    onInteractChange(false);
  };

  // Radial SVG charge ring geometry for Attack button (radius 35px, circumference ~219.9)
  const chargeRadius = 35;
  const chargeCirc = 2 * Math.PI * chargeRadius;
  const chargeDashOffset = chargeCirc * (1 - chargePct);

  return (
    <>
      {/* Full-screen Camera Look drag surface behind HUD controls */}
      <div
        data-testid="touch-look-surface"
        data-ui-interactive="true"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={releaseLook}
        onPointerCancel={releaseLook}
        className="fixed inset-0 z-10 touch-gameplay-surface"
        aria-label="Touch camera look area"
      />

      {/* Dismissible Portrait Rotation Hint */}
      {isPortraitNarrow && !rotateDismissed && (
        <div
          data-testid="portrait-rotate-banner"
          data-ui-interactive="true"
          className="fixed left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 pl-3 pr-1 py-1 rounded-full bg-[#101624]/92 border border-[#f0cf82]/55 text-[#f7eedb] shadow-lg max-w-[92vw]"
          style={{ bottom: 'max(198px, calc(env(safe-area-inset-bottom) + 190px))' }}
        >
          <RotateCw className="w-4 h-4 text-[#f0cf82] shrink-0" />
          <span className="text-[11px] font-semibold tracking-wide truncate">
            Rotate to Landscape for the best view
          </span>
          <button
            type="button"
            data-testid="dismiss-rotate-banner"
            data-ui-interactive="true"
            onClick={() => setRotateDismissed(true)}
            aria-label="Dismiss rotation hint"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full hover:bg-white/10 text-[#d8e2f5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Top-Right Mobile Quick Bar (>=44x44px tap targets) */}
      <div
        data-testid="mobile-quick-bar"
        data-ui-interactive="true"
        className="fixed z-30 flex items-center gap-1.5 flex-wrap justify-end max-w-[58vw]"
        style={{
          top: 'max(8px, env(safe-area-inset-top))',
          right: 'max(8px, env(safe-area-inset-right))',
        }}
      >
        {isFantasy && (
          <>
            <button
              type="button"
              data-testid="mobile-btn-potion"
              data-ui-interactive="true"
              onClick={onQuickPotion}
              aria-label="Drink Health Potion"
              className={`relative min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center border shadow-md active:scale-95 transition-transform ${
                hud.stats.potions > 0
                  ? 'bg-[#12261e]/92 border-[#5ce69a]/65 text-[#7ef2b2]'
                  : 'bg-[#121726]/80 border-white/15 text-[#7b89a6]'
              }`}
            >
              <FlaskConical className="w-5 h-5" />
              <span className="absolute -bottom-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0c111d] border border-[#5ce69a]/70 text-[10px] font-extrabold text-[#dfffe9] flex items-center justify-center">
                {hud.stats.potions}
              </span>
            </button>
            <button
              type="button"
              data-testid="mobile-btn-inventory"
              data-ui-interactive="true"
              onClick={onOpenInventory}
              aria-label="Open Inventory"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0e1422]/90 border border-[#f0cf82]/40 text-[#f3e6c8] flex items-center justify-center shadow-md active:scale-95 transition-transform"
            >
              <Backpack className="w-5 h-5" />
            </button>
            <button
              type="button"
              data-testid="mobile-btn-quests"
              data-ui-interactive="true"
              onClick={onOpenQuests}
              aria-label="Open Quest Journal"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0e1422]/90 border border-[#f0cf82]/40 text-[#f3e6c8] flex items-center justify-center shadow-md active:scale-95 transition-transform"
            >
              <ScrollText className="w-5 h-5" />
            </button>
            <button
              type="button"
              data-testid="mobile-btn-chat"
              data-ui-interactive="true"
              onClick={onToggleChat}
              aria-label="Toggle Party Chat"
              className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center shadow-md active:scale-95 transition-transform ${
                chatOpen
                  ? 'bg-[#253657]/95 border-[#7dd3fc]/80 text-[#9ae6ff]'
                  : 'bg-[#0e1422]/90 border-[#f0cf82]/40 text-[#f3e6c8]'
              }`}
            >
              <MessageSquare className="w-5 h-5" />
            </button>
            <button
              type="button"
              data-testid="mobile-btn-mount"
              data-ui-interactive="true"
              onClick={onToggleMount}
              aria-label={hud.mounts.mounted ? 'Dismount' : 'Summon Mount'}
              className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center shadow-md active:scale-95 transition-transform ${
                hud.mounts.mounted
                  ? 'bg-[#36260e]/95 border-[#ffd86b] text-[#ffe899] shadow-[0_0_14px_rgba(255,216,107,0.45)]'
                  : 'bg-[#0e1422]/90 border-[#f0cf82]/40 text-[#f3e6c8]'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 19v-5l3-4 2-4 3 1 4-2 2 3-2 4-4 1-2 6" />
                <path d="M13 13l3 6" />
              </svg>
            </button>
            <button
              type="button"
              data-testid="mobile-btn-map"
              data-ui-interactive="true"
              onClick={onOpenMap}
              aria-label="Open Fast-Travel Map"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0e1422]/90 border border-[#62e8ff]/45 text-[#d7f7ff] flex items-center justify-center shadow-md active:scale-95 transition-transform"
            >
              <MapIcon className="w-5 h-5" />
            </button>
            <button
              type="button"
              data-testid="mobile-btn-save"
              data-ui-interactive="true"
              onClick={onQuickSave}
              aria-label="Quick Save"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0e1422]/90 border border-[#f0cf82]/40 text-[#f3e6c8] flex items-center justify-center shadow-md active:scale-95 transition-transform"
            >
              <Save className="w-5 h-5" />
            </button>
          </>
        )}
        <button
          type="button"
          data-testid="mobile-btn-pause"
          data-ui-interactive="true"
          onClick={onOpenPause}
          aria-label="Open Pause Menu"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#1a2235]/92 border border-[#f0cf82]/55 text-[#f6dc93] flex items-center justify-center shadow-md active:scale-95 transition-transform"
        >
          <Pause className="w-5 h-5" />
        </button>
      </div>

      {/* LEFT THUMB: Virtual Analog Joystick (360 deg + Outer-Ring Auto-Sprint) */}
      <div
        data-testid="touch-joystick"
        data-ui-interactive="true"
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={releaseJoy}
        onPointerCancel={releaseJoy}
        className="fixed z-30 w-[124px] h-[124px] rounded-full flex items-center justify-center touch-gameplay-surface"
        style={{
          left: 'max(18px, env(safe-area-inset-left))',
          bottom: 'max(18px, env(safe-area-inset-bottom))',
        }}
        aria-label="Virtual movement joystick"
      >
        {/* Outer ring with Sprint glow when pushed near rim */}
        <div
          className={`w-[116px] h-[116px] rounded-full border-2 flex items-center justify-center transition-colors ${
            joyKnob.sprinting
              ? 'bg-[#2a2112]/72 border-[#fbbf24] shadow-[0_0_22px_rgba(251,191,36,0.45)]'
              : joyKnob.active
                ? 'bg-[#0e1422]/68 border-[#f0cf82]/75'
                : 'bg-[#0b101d]/55 border-[#f0cf82]/40'
          }`}
        >
          {/* Subtle directional guide pips */}
          <div className="pointer-events-none absolute top-2.5 w-1.5 h-1.5 rounded-full bg-[#f0cf82]/45" />
          <div className="pointer-events-none absolute bottom-2.5 w-1.5 h-1.5 rounded-full bg-[#f0cf82]/45" />
          <div className="pointer-events-none absolute left-2.5 w-1.5 h-1.5 rounded-full bg-[#f0cf82]/45" />
          <div className="pointer-events-none absolute right-2.5 w-1.5 h-1.5 rounded-full bg-[#f0cf82]/45" />

          {/* Sprint indicator badge */}
          {joyKnob.sprinting && isFantasy && (
            <div className="pointer-events-none absolute -top-6 px-2 py-0.5 rounded-full bg-[#2a1e0c]/92 border border-[#fbbf24]/80 text-[10px] font-extrabold tracking-widest text-[#fde088]">
              SPRINT
            </div>
          )}

          {/* Analog thumb knob */}
          <div
            className={`pointer-events-none w-[48px] h-[48px] rounded-full border-2 shadow-lg flex items-center justify-center ${
              joyKnob.sprinting
                ? 'bg-gradient-to-b from-[#fcd97b] to-[#d98a2b] border-[#fff3c4]'
                : 'bg-gradient-to-b from-[#2b3752] to-[#141c2e] border-[#f0cf82]/85'
            }`}
            style={{
              transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
            }}
          >
            <div className="w-3.5 h-3.5 rounded-full bg-[#f6dc93]/65" />
          </div>
        </div>
      </div>

      {/* CONTEXTUAL INTERACT / REVIVE BUTTON (Pulses into view when near NPC/Shrine/Guild/Teammate) */}
      {showInteract && (
        <button
          type="button"
          data-testid="touch-interact-btn"
          data-ui-interactive="true"
          onPointerDown={handleInteractDown}
          onPointerUp={releaseInteract}
          onPointerCancel={releaseInteract}
          className={`fixed z-30 min-h-[48px] px-4 py-2 rounded-2xl border-2 font-bold text-xs tracking-wide shadow-xl flex items-center gap-2 touch-gameplay-surface transition-transform ${
            interactPressed ? 'scale-95' : 'animate-pulse'
          } ${
            isRevivePrompt
              ? 'bg-[#2a220e]/95 border-[#ffd45c] text-[#fff1b8] shadow-[0_0_24px_rgba(255,212,92,0.45)]'
              : 'bg-[#10261e]/94 border-[#6ee7b7] text-[#e6fff4] shadow-[0_0_20px_rgba(110,231,183,0.35)]'
          }`}
          style={{
            right: 'max(18px, env(safe-area-inset-right))',
            bottom: isFantasy
              ? 'max(188px, calc(env(safe-area-inset-bottom) + 178px))'
              : 'max(34px, calc(env(safe-area-inset-bottom) + 24px))',
            maxWidth: 'min(260px, 60vw)',
          }}
        >
          {isRevivePrompt ? (
            <HeartHandshake className="w-5 h-5 shrink-0 text-[#ffd45c]" />
          ) : (
            <Hand className="w-5 h-5 shrink-0 text-[#6ee7b7]" />
          )}
          <span className="truncate">{cleanInteractLabel || 'Interact'}</span>
        </button>
      )}

      {/* RIGHT THUMB: Class-Adaptive Action-RPG Button Arc */}
      {isFantasy && !hud.downed.active && (
        <div
          data-testid="touch-action-arc"
          data-ui-interactive="true"
          className="fixed z-30 w-[198px] h-[168px] pointer-events-none touch-gameplay-surface"
          style={{
            right: 'max(16px, env(safe-area-inset-right))',
            bottom: 'max(14px, env(safe-area-inset-bottom))',
          }}
        >
          {/* Lock-On Toggle Button */}
          <button
            type="button"
            data-testid="touch-lockon-btn"
            data-ui-interactive="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onLockOn();
            }}
            aria-label="Toggle Target Lock-On"
            className={`pointer-events-auto absolute right-[144px] bottom-[34px] w-[48px] h-[48px] rounded-full border-2 flex flex-col items-center justify-center shadow-lg active:scale-95 transition-transform ${
              isLockedOn
                ? 'bg-[#36260f]/95 border-[#ffd45c] text-[#ffe68a] shadow-[0_0_16px_rgba(255,212,92,0.5)]'
                : 'bg-[#0e1526]/88 border-[#f0cf82]/45 text-[#cad6ee]'
            }`}
          >
            <Target className="w-4 h-4" />
            <span className="text-[8px] font-extrabold tracking-wider leading-none mt-0.5">LOCK</span>
          </button>

          {/* Defensive Button (Hold = Guard / Aim / Ward, Tap = Parry) */}
          <button
            type="button"
            data-testid="touch-defend-btn"
            data-ui-interactive="true"
            onPointerDown={handleBlockDown}
            onPointerUp={releaseBlock}
            onPointerCancel={releaseBlock}
            aria-label={`Defend (${classCopy.defendLabel})`}
            className={`pointer-events-auto absolute right-[88px] bottom-[6px] w-[56px] h-[56px] rounded-full border-2 flex flex-col items-center justify-center shadow-lg transition-transform ${
              blockPressed || hud.combat.isBlocking || hud.combat.isAiming
                ? 'scale-95 bg-[#15304a]/95 border-[#7dd3fc] text-[#bae6fd] shadow-[0_0_18px_rgba(125,211,252,0.5)]'
                : hud.combat.parryWindowActive
                  ? 'bg-[#3d2d10]/95 border-[#fde047] text-[#fef08a]'
                  : 'bg-[#0e1526]/90 border-[#7dd3fc]/50 text-[#d4e8ff]'
            }`}
          >
            {classCopy.defendIcon}
            <span className="text-[9px] font-extrabold tracking-wider leading-none mt-0.5">
              {classCopy.defendLabel}
            </span>
          </button>

          {/* Dodge Button (Directional Dash + Cooldown indicator) */}
          <button
            type="button"
            data-testid="touch-dodge-btn"
            data-ui-interactive="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onDodge();
            }}
            aria-label="Dodge Roll"
            className={`pointer-events-auto overflow-hidden absolute right-[82px] bottom-[72px] w-[54px] h-[54px] rounded-full border-2 flex flex-col items-center justify-center shadow-lg active:scale-95 transition-transform ${
              dodgeCd > 0.05
                ? 'bg-[#0b101c]/82 border-white/25 text-[#8898b8]'
                : 'bg-[#12262e]/92 border-[#5eead4]/65 text-[#99f6e4]'
            }`}
          >
            {dodgeCd > 0.02 && (
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55"
                style={{ height: `${Math.round(dodgeCd * 100)}%` }}
              />
            )}
            <Footprints className="w-5 h-5 relative z-10" />
            <span className="text-[9px] font-extrabold tracking-wider leading-none mt-0.5 relative z-10">
              DODGE
            </span>
          </button>

          {/* Jump Button */}
          <button
            type="button"
            data-testid="touch-jump-btn"
            data-ui-interactive="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onJump();
            }}
            aria-label="Jump"
            className="pointer-events-auto absolute right-[12px] bottom-[92px] w-[52px] h-[52px] rounded-full bg-[#0e1526]/90 border-2 border-[#f0cf82]/55 text-[#f6e6c2] flex flex-col items-center justify-center shadow-lg active:scale-95 transition-transform"
          >
            <ArrowUp className="w-5 h-5" />
            <span className="text-[9px] font-extrabold tracking-wider leading-none mt-0.5">JUMP</span>
          </button>

          {/* Primary Attack Button (Tap = Light Combo, Hold = Charged Heavy with Radial Charge Ring) */}
          <button
            type="button"
            data-testid="touch-attack-btn"
            data-ui-interactive="true"
            onPointerDown={handleAttackDown}
            onPointerUp={releaseAttack}
            onPointerCancel={releaseAttack}
            aria-label={`Attack (${classCopy.attackLabel})`}
            className={`pointer-events-auto absolute right-0 bottom-0 w-[78px] h-[78px] rounded-full border-2 flex flex-col items-center justify-center shadow-xl transition-transform ${
              attackPressed
                ? 'scale-95 bg-gradient-to-b from-[#543214] to-[#2c1708] border-[#ffd86b] shadow-[0_0_24px_rgba(255,204,88,0.55)]'
                : 'bg-gradient-to-b from-[#2b2014]/95 to-[#14100d]/95 border-[#f0cf82]/85 text-[#fff0c4]'
            }`}
          >
            {/* Radial Heavy Charge SVG Ring */}
            <svg
              className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
              viewBox="0 0 78 78"
              aria-hidden="true"
            >
              <circle
                cx="39"
                cy="39"
                r={chargeRadius}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="4"
              />
              {chargePct > 0.01 && (
                <circle
                  cx="39"
                  cy="39"
                  r={chargeRadius}
                  fill="none"
                  stroke={chargePct > 0.72 ? '#ff8b3d' : classCopy.accentRing}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={chargeCirc}
                  strokeDashoffset={chargeDashOffset}
                />
              )}
            </svg>

            <span className="relative z-10 text-[#ffe699]">{classCopy.attackIcon}</span>
            <span className="relative z-10 text-[10px] font-black tracking-widest leading-none mt-0.5 text-[#fff2c8]">
              {chargePct > 0.15 ? 'HEAVY' : classCopy.attackLabel}
            </span>
            {hud.combat.comboStep > 0 && chargePct <= 0.15 && (
              <span className="pointer-events-none absolute -top-1.5 -left-1.5 min-w-[22px] h-[22px] px-1 rounded-full bg-[#e6a638] text-[#1a1105] text-[10px] font-black flex items-center justify-center shadow">
                {hud.combat.comboStep}
              </span>
            )}
          </button>
        </div>
      )}
    </>
  );
};
