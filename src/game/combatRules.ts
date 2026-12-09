import { normalizeAngle } from './worldData';
import type { PlayerClassId } from './classes';

export type AttackKind = 'light1' | 'light2' | 'light3' | 'heavy';

export interface AttackSpec {
  kind: AttackKind;
  comboStep: number; // 1, 2, 3 for light combo; 0 for heavy
  label: string;
  staminaCost: number;
  manaCost?: number;
  duration: number;
  activeStart: number; // Start of active hit frames (seconds)
  activeEnd: number;   // End of active hit frames (seconds)
  sweepStartRad: number; // Blade angle relative to facingYaw at activeStart
  sweepEndRad: number;   // Blade angle relative to facingYaw at activeEnd
  damageMult: number;
  critBonus: number;
  range: number;
  knockbackMult: number;
  lungeSpeed: number;
  staggersEnemy: boolean;
  breaksGuard: boolean;
  hitstop: number;
  shake: number;
}

export const ATTACK_SPECS: Record<AttackKind, AttackSpec> = {
  light1: {
    kind: 'light1',
    comboStep: 1,
    label: 'Swift Slash',
    staminaCost: 10,
    duration: 0.29,
    activeStart: 0.06,
    activeEnd: 0.19,
    sweepStartRad: 1.35,
    sweepEndRad: -1.35,
    damageMult: 1.0,
    critBonus: 0,
    range: 3.55,
    knockbackMult: 1.0,
    lungeSpeed: 4.3,
    staggersEnemy: false,
    breaksGuard: false,
    hitstop: 0.018,
    shake: 0.16,
  },
  light2: {
    kind: 'light2',
    comboStep: 2,
    label: 'Cross Riposte',
    staminaCost: 11,
    duration: 0.31,
    activeStart: 0.06,
    activeEnd: 0.20,
    sweepStartRad: -1.45,
    sweepEndRad: 1.45,
    damageMult: 1.2,
    critBonus: 0.08,
    range: 3.7,
    knockbackMult: 1.2,
    lungeSpeed: 5.1,
    staggersEnemy: false,
    breaksGuard: false,
    hitstop: 0.024,
    shake: 0.22,
  },
  light3: {
    kind: 'light3',
    comboStep: 3,
    label: 'Lunging Finisher',
    staminaCost: 14,
    duration: 0.43,
    activeStart: 0.09,
    activeEnd: 0.27,
    sweepStartRad: -Math.PI,
    sweepEndRad: Math.PI,
    damageMult: 1.65,
    critBonus: 0.24,
    range: 4.25,
    knockbackMult: 1.8,
    lungeSpeed: 7.0,
    staggersEnemy: true,
    breaksGuard: false,
    hitstop: 0.038,
    shake: 0.36,
  },
  heavy: {
    kind: 'heavy',
    comboStep: 0,
    label: 'Charged Cleave',
    staminaCost: 22,
    duration: 0.56,
    activeStart: 0.15,
    activeEnd: 0.34,
    sweepStartRad: 1.75,
    sweepEndRad: -1.75,
    damageMult: 2.2,
    critBonus: 0.2,
    range: 4.65,
    knockbackMult: 2.25,
    lungeSpeed: 7.6,
    staggersEnemy: true,
    breaksGuard: true,
    hitstop: 0.045,
    shake: 0.48,
  },
};

export const TANK_ATTACK_SPECS: Record<AttackKind, AttackSpec> = {
  light1: {
    kind: 'light1',
    comboStep: 1,
    label: 'Hammer Sweep',
    staminaCost: 11,
    duration: 0.34,
    activeStart: 0.08,
    activeEnd: 0.24,
    sweepStartRad: 1.5,
    sweepEndRad: -1.5,
    damageMult: 1.05,
    critBonus: 0.02,
    range: 3.85,
    knockbackMult: 1.45,
    lungeSpeed: 3.6,
    staggersEnemy: true,
    breaksGuard: false,
    hitstop: 0.024,
    shake: 0.22,
  },
  light2: {
    kind: 'light2',
    comboStep: 2,
    label: 'Crushing Backhand',
    staminaCost: 12,
    duration: 0.36,
    activeStart: 0.08,
    activeEnd: 0.25,
    sweepStartRad: -1.55,
    sweepEndRad: 1.55,
    damageMult: 1.28,
    critBonus: 0.08,
    range: 4.0,
    knockbackMult: 1.65,
    lungeSpeed: 4.2,
    staggersEnemy: true,
    breaksGuard: false,
    hitstop: 0.028,
    shake: 0.28,
  },
  light3: {
    kind: 'light3',
    comboStep: 3,
    label: 'Seismic Slam',
    staminaCost: 15,
    duration: 0.46,
    activeStart: 0.1,
    activeEnd: 0.29,
    sweepStartRad: -Math.PI,
    sweepEndRad: Math.PI,
    damageMult: 1.72,
    critBonus: 0.18,
    range: 4.45,
    knockbackMult: 2.2,
    lungeSpeed: 5.8,
    staggersEnemy: true,
    breaksGuard: true,
    hitstop: 0.042,
    shake: 0.44,
  },
  heavy: {
    kind: 'heavy',
    comboStep: 0,
    label: 'Shield Slam',
    staminaCost: 22,
    duration: 0.56,
    activeStart: 0.15,
    activeEnd: 0.34,
    sweepStartRad: -Math.PI,
    sweepEndRad: Math.PI,
    damageMult: 2.05,
    critBonus: 0.16,
    range: 5.5,
    knockbackMult: 2.4,
    lungeSpeed: 9.2,
    staggersEnemy: true,
    breaksGuard: true,
    hitstop: 0.048,
    shake: 0.54,
  },
};

const ARCHER_LIGHT_SPEC: AttackSpec = {
  kind: 'light1',
  comboStep: 1,
  label: 'Quick Arrow',
  staminaCost: 7,
  duration: 0.26,
  activeStart: 0.05,
  activeEnd: 0.12,
  sweepStartRad: 0,
  sweepEndRad: 0,
  damageMult: 1.05,
  critBonus: 0.14,
  range: 36,
  knockbackMult: 0.65,
  lungeSpeed: 0,
  staggersEnemy: false,
  breaksGuard: false,
  hitstop: 0.012,
  shake: 0.1,
};

export const ARCHER_ATTACK_SPECS: Record<AttackKind, AttackSpec> = {
  light1: ARCHER_LIGHT_SPEC,
  light2: { ...ARCHER_LIGHT_SPEC, kind: 'light2', comboStep: 2 },
  light3: { ...ARCHER_LIGHT_SPEC, kind: 'light3', comboStep: 3, critBonus: 0.22, damageMult: 1.18 },
  heavy: {
    kind: 'heavy',
    comboStep: 0,
    label: 'Piercing Volley',
    staminaCost: 18,
    duration: 0.42,
    activeStart: 0.08,
    activeEnd: 0.18,
    sweepStartRad: 0,
    sweepEndRad: 0,
    damageMult: 1.42,
    critBonus: 0.32,
    range: 42,
    knockbackMult: 1.25,
    lungeSpeed: 0,
    staggersEnemy: true,
    breaksGuard: true,
    hitstop: 0.025,
    shake: 0.24,
  },
};

export const WIZARD_FIREBALL_MANA_COST = 32;
export const WIZARD_BOLT_MANA_GAIN = 9;
export const WIZARD_WARD_MANA_COST = 14;
export const WIZARD_WARD_DAMAGE_MULT = 0.15;
export const WIZARD_PARRY_KNOCKBACK_RADIUS = 5.5;

const WIZARD_LIGHT_SPEC: AttackSpec = {
  kind: 'light1',
  comboStep: 1,
  label: 'Arcane Bolt',
  staminaCost: 4,
  manaCost: 0,
  duration: 0.3,
  activeStart: 0.06,
  activeEnd: 0.14,
  sweepStartRad: 0,
  sweepEndRad: 0,
  damageMult: 1.02,
  critBonus: 0.08,
  range: 32,
  knockbackMult: 0.55,
  lungeSpeed: 0,
  staggersEnemy: false,
  breaksGuard: false,
  hitstop: 0.012,
  shake: 0.1,
};

export const WIZARD_ATTACK_SPECS: Record<AttackKind, AttackSpec> = {
  light1: WIZARD_LIGHT_SPEC,
  light2: { ...WIZARD_LIGHT_SPEC, kind: 'light2', comboStep: 2 },
  light3: { ...WIZARD_LIGHT_SPEC, kind: 'light3', comboStep: 3, damageMult: 1.15 },
  heavy: {
    kind: 'heavy',
    comboStep: 0,
    label: 'Fireball Nova',
    staminaCost: 10,
    manaCost: WIZARD_FIREBALL_MANA_COST,
    duration: 0.48,
    activeStart: 0.1,
    activeEnd: 0.22,
    sweepStartRad: 0,
    sweepEndRad: 0,
    damageMult: 2.35,
    critBonus: 0.18,
    range: 34,
    knockbackMult: 2.1,
    lungeSpeed: 0,
    staggersEnemy: true,
    breaksGuard: true,
    hitstop: 0.04,
    shake: 0.44,
  },
};

export function getAttackSpecsForClass(cls: PlayerClassId): Record<AttackKind, AttackSpec> {
  if (cls === 'tank') return TANK_ATTACK_SPECS;
  if (cls === 'archer') return ARCHER_ATTACK_SPECS;
  if (cls === 'wizard') return WIZARD_ATTACK_SPECS;
  return ATTACK_SPECS;
}

export const ATTACK_BUFFER_WINDOW = 0.18;
export const COMBO_RESET_WINDOW = 1.2;
export const HEAVY_CHARGE_THRESHOLD = 0.22; // Holding LMB >= 0.22s enters charged heavy
export const HEAVY_CHARGE_FULL = 0.58;      // Auto-release full charge at 0.58s
export const BLOCK_PARRY_WINDOW = 0.22;     // First 220ms of raising guard triggers Parry
export const TANK_PARRY_WINDOW = 0.28;      // Wider Shield Bash parry window for Tank
export const BLOCK_DAMAGE_MULT = 0.3;       // 70% damage reduction on standard block
export const TANK_BLOCK_DAMAGE_MULT = 0.15; // 85% damage reduction on Tank Fortress Guard
export const BLOCK_STAMINA_COST = 10;
export const TANK_BLOCK_STAMINA_COST = 4;
export const PARRY_STAMINA_REFUND = 20;
export const PARRY_STAGGER_DURATION = 1.5;
export const TANK_PARRY_STAGGER_DURATION = 2.1;
export const TANK_SLAM_RADIUS = 5.5;
export const TANK_SLAM_STUN_DURATION = 1.45;
export const ARCHER_BACKSTEP_STAMINA_COST = 14;
export const DODGE_STAMINA_COST = 18;
export const DODGE_DURATION = 0.34;
export const DODGE_IFRAME_DURATION = 0.28;
export const DODGE_COOLDOWN = 0.55;
export const DODGE_SPEED = 16.8;
export const DOUBLE_TAP_WINDOW = 0.24;
export const PERFECT_DODGE_STAMINA_REFUND = 16;
export const EMPOWERED_COUNTER_DURATION = 4.5;
export const EMPOWERED_COUNTER_MULT = 1.35;

export interface ActiveSweepSegment {
  spec: AttackSpec;
  angleA: number;
  angleB: number;
}

export interface CombatActionState {
  comboCount: number; // 0..3
  comboResetTimer: number;
  activeAttack: AttackSpec | null;
  attackTimer: number;
  prevAttackElapsed: number;
  hitEnemyIdsThisSwing: Set<string>;
  isBlocking: boolean;
  parryWindowTimer: number;
  blockFlashTimer: number;
  chargeProgress: number; // 0..1 while holding LMB to charge Heavy Cleave
  dodgeTimer: number;
  dodgeIframeTimer: number;
  dodgeCooldown: number;
  dodgeDirX: number;
  dodgeDirZ: number;
  empoweredTimer: number;
  perfectDodgeTriggeredThisRoll: boolean;
}

export function createCombatActionState(): CombatActionState {
  return {
    comboCount: 0,
    comboResetTimer: 0,
    activeAttack: null,
    attackTimer: 0,
    prevAttackElapsed: 0,
    hitEnemyIdsThisSwing: new Set<string>(),
    isBlocking: false,
    parryWindowTimer: 0,
    blockFlashTimer: 0,
    chargeProgress: 0,
    dodgeTimer: 0,
    dodgeIframeTimer: 0,
    dodgeCooldown: 0,
    dodgeDirX: 0,
    dodgeDirZ: 1,
    empoweredTimer: 0,
    perfectDodgeTriggeredThisRoll: false,
  };
}

/**
 * Steps combat timers and returns the exact frame-accurate blade sweep segment
 * whenever the active attack is inside its [activeStart, activeEnd] hit frames.
 */
export function stepCombatActionState(
  state: CombatActionState,
  dt: number,
): { activeSweep: ActiveSweepSegment | null; heavyImpactJustLanded: boolean } {
  let activeSweep: ActiveSweepSegment | null = null;
  let heavyImpactJustLanded = false;

  if (state.dodgeCooldown > 0) state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt);
  if (state.dodgeTimer > 0) state.dodgeTimer = Math.max(0, state.dodgeTimer - dt);
  if (state.dodgeIframeTimer > 0) state.dodgeIframeTimer = Math.max(0, state.dodgeIframeTimer - dt);
  if (state.empoweredTimer > 0) state.empoweredTimer = Math.max(0, state.empoweredTimer - dt);
  if (state.parryWindowTimer > 0) state.parryWindowTimer = Math.max(0, state.parryWindowTimer - dt);
  if (state.blockFlashTimer > 0) state.blockFlashTimer = Math.max(0, state.blockFlashTimer - dt);

  if (state.activeAttack) {
    const spec = state.activeAttack;
    const prevElapsed = state.prevAttackElapsed;
    state.attackTimer = Math.max(0, state.attackTimer - dt);
    const currElapsed = spec.duration - state.attackTimer;
    state.prevAttackElapsed = currElapsed;

    if (spec.kind === 'heavy' && prevElapsed < spec.activeStart && currElapsed >= spec.activeStart) {
      heavyImpactJustLanded = true;
    }

    const segStart = Math.max(prevElapsed, spec.activeStart);
    const segEnd = Math.min(currElapsed, spec.activeEnd);
    if (segEnd >= segStart && currElapsed >= spec.activeStart && prevElapsed <= spec.activeEnd) {
      const span = Math.max(0.001, spec.activeEnd - spec.activeStart);
      const t0 = Math.max(0, Math.min(1, (segStart - spec.activeStart) / span));
      const t1 = Math.max(0, Math.min(1, (segEnd - spec.activeStart) / span));
      const angleA = spec.sweepStartRad + (spec.sweepEndRad - spec.sweepStartRad) * t0;
      const angleB = spec.sweepStartRad + (spec.sweepEndRad - spec.sweepStartRad) * t1;
      activeSweep = { spec, angleA, angleB };
    }

    if (state.attackTimer <= 0) {
      state.activeAttack = null;
      state.prevAttackElapsed = 0;
    }
  } else if (state.comboResetTimer > 0) {
    state.comboResetTimer = Math.max(0, state.comboResetTimer - dt);
    if (state.comboResetTimer <= 0) {
      state.comboCount = 0;
    }
  }

  return { activeSweep, heavyImpactJustLanded };
}

/**
 * Pure frame-accurate swept arc hit test: returns true if an enemy at (enemyX, enemyZ)
 * intersects the sword's swept angular sector between angleA and angleB relative to facingYaw.
 */
export function isEnemyInSweptArc(
  playerX: number,
  playerZ: number,
  facingYaw: number,
  enemyX: number,
  enemyZ: number,
  enemyRadius: number,
  range: number,
  angleA: number,
  angleB: number,
): boolean {
  const dx = enemyX - playerX;
  const dz = enemyZ - playerZ;
  const dist = Math.hypot(dx, dz);
  if (dist > range + enemyRadius) return false;
  // Point-blank enemies right against the hero's chest always connect cleanly
  if (dist <= Math.max(1.45, enemyRadius + 0.55)) return true;

  // Full 360° whirlwind / lunging finisher covers all angles
  if (Math.abs(angleB - angleA) >= Math.PI * 1.8) return true;

  const enemyYaw = Math.atan2(dx, dz);
  const relAngle = normalizeAngle(enemyYaw - facingYaw);

  // Account for enemy angular width so grazing edges feel fair and accurate
  const angularMargin = Math.atan2(enemyRadius * 0.75 + 0.35, Math.max(0.6, dist));
  const lo = Math.min(angleA, angleB) - angularMargin;
  const hi = Math.max(angleA, angleB) + angularMargin;

  // Check primary and wrapped ±2PI representations
  return (
    (relAngle >= lo && relAngle <= hi) ||
    (relAngle + Math.PI * 2 >= lo && relAngle + Math.PI * 2 <= hi) ||
    (relAngle - Math.PI * 2 >= lo && relAngle - Math.PI * 2 <= hi)
  );
}

/**
 * Attempts to start a light combo step (1 -> 2 -> 3) or heavy/charged attack for the active class.
 * Supports smooth combo-chaining in the final recovery window of the previous swing/cast.
 */
export function tryStartAttack(
  state: CombatActionState,
  requested: 'light' | 'heavy',
  currentStamina: number,
  playerClass: PlayerClassId = 'swordsman',
  currentMana = 0,
): { started: AttackSpec | null; staminaSpent: number; manaSpent: number; notEnoughMana?: boolean } {
  if (state.dodgeTimer > 0.08) return { started: null, staminaSpent: 0, manaSpent: 0 };
  if (state.activeAttack) {
    // Allow chaining once past active hit frames and near recovery end
    const remaining = state.attackTimer;
    if (remaining > 0.11) {
      return { started: null, staminaSpent: 0, manaSpent: 0 };
    }
  }

  let kind: AttackKind;
  if (requested === 'heavy') {
    kind = 'heavy';
  } else {
    const nextStep = state.comboCount >= 3 ? 1 : state.comboCount + 1;
    kind = nextStep === 1 ? 'light1' : nextStep === 2 ? 'light2' : 'light3';
  }

  const specs = getAttackSpecsForClass(playerClass);
  const spec = specs[kind];
  if (currentStamina < spec.staminaCost) {
    return { started: null, staminaSpent: 0, manaSpent: 0 };
  }
  const manaCost = spec.manaCost ?? 0;
  if (manaCost > 0 && currentMana < manaCost) {
    return { started: null, staminaSpent: 0, manaSpent: 0, notEnoughMana: true };
  }

  state.isBlocking = false;
  state.parryWindowTimer = 0;
  state.chargeProgress = 0;
  state.activeAttack = spec;
  state.attackTimer = spec.duration;
  state.prevAttackElapsed = 0;
  state.hitEnemyIdsThisSwing.clear();
  state.comboCount = spec.comboStep;
  state.comboResetTimer = COMBO_RESET_WINDOW;

  return { started: spec, staminaSpent: spec.staminaCost, manaSpent: manaCost };
}

/**
 * Sets defensive Block / Parry / Arcane Ward stance (RMB).
 * Archer uses RMB for Focused Aim & Backstep Disengage instead of melee blocking.
 */
export function setBlockingState(
  state: CombatActionState,
  wantsBlock: boolean,
  currentStamina: number,
  playerClass: PlayerClassId = 'swordsman',
  currentMana = 0,
): { justRaisedGuard: boolean } {
  if (playerClass === 'archer') {
    state.isBlocking = false;
    state.parryWindowTimer = 0;
    return { justRaisedGuard: false };
  }

  const hasResource = playerClass === 'wizard' ? currentMana >= 4 : currentStamina >= 4;
  if (!wantsBlock || state.dodgeTimer > 0 || !hasResource) {
    state.isBlocking = false;
    state.parryWindowTimer = 0;
    return { justRaisedGuard: false };
  }

  // Cancel attack recovery into guard once active swing frames are complete
  if (state.activeAttack) {
    const elapsed = state.activeAttack.duration - state.attackTimer;
    if (elapsed < state.activeAttack.activeEnd) {
      return { justRaisedGuard: false };
    }
    state.activeAttack = null;
    state.attackTimer = 0;
    state.prevAttackElapsed = 0;
  }

  const justRaisedGuard = !state.isBlocking;
  state.isBlocking = true;
  if (justRaisedGuard) {
    state.parryWindowTimer = playerClass === 'tank' ? TANK_PARRY_WINDOW : BLOCK_PARRY_WINDOW;
    state.chargeProgress = 0;
  }
  return { justRaisedGuard };
}

/**
 * Initiates a directional dodge roll (or Archer Backstep) with invulnerability frames.
 * Cancels attack recovery & blocking so combat feels razor-sharp and responsive.
 */
export function tryStartDodge(
  state: CombatActionState,
  dirX: number,
  dirZ: number,
  currentStamina: number,
  staminaCostOverride?: number,
): { started: boolean; staminaSpent: number } {
  if (state.dodgeTimer > 0 || state.dodgeCooldown > 0) {
    return { started: false, staminaSpent: 0 };
  }
  const cost = staminaCostOverride ?? DODGE_STAMINA_COST;
  if (currentStamina < cost) {
    return { started: false, staminaSpent: 0 };
  }

  const len = Math.hypot(dirX, dirZ) || 1;
  state.dodgeDirX = dirX / len;
  state.dodgeDirZ = dirZ / len;
  state.dodgeTimer = DODGE_DURATION;
  state.dodgeIframeTimer = DODGE_IFRAME_DURATION;
  state.dodgeCooldown = DODGE_COOLDOWN;
  state.perfectDodgeTriggeredThisRoll = false;
  state.isBlocking = false;
  state.parryWindowTimer = 0;
  state.chargeProgress = 0;
  state.activeAttack = null;
  state.attackTimer = 0;
  state.prevAttackElapsed = 0;

  return { started: true, staminaSpent: cost };
}

export type IncomingHitResolution =
  | { outcome: 'hit'; damageMult: number; staminaCost: number; manaCost?: number; staminaRefund: number }
  | { outcome: 'dodge'; perfectDodge: boolean; damageMult: 0; staminaCost: 0; manaCost?: number; staminaRefund: number }
  | {
      outcome: 'parry';
      damageMult: 0;
      staminaCost: 0;
      manaCost?: number;
      staminaRefund: number;
      triggersWardPulse?: boolean;
      parryStaggerDuration?: number;
    }
  | { outcome: 'block'; damageMult: number; staminaCost: number; manaCost?: number; staminaRefund: 0 };

/**
 * Resolves an incoming enemy attack against Dodge i-frames, timed Parry / Ward Pulse,
 * and class-specific Block / Fortress Guard / Arcane Ward.
 */
export function evaluateIncomingHitDefense(
  state: CombatActionState,
  currentStamina: number,
  playerClass: PlayerClassId = 'swordsman',
  currentMana = 0,
): IncomingHitResolution {
  // 1. Dodge Roll i-frames take priority
  if (state.dodgeIframeTimer > 0) {
    if (!state.perfectDodgeTriggeredThisRoll) {
      state.perfectDodgeTriggeredThisRoll = true;
      state.empoweredTimer = EMPOWERED_COUNTER_DURATION;
      return {
        outcome: 'dodge',
        perfectDodge: true,
        damageMult: 0,
        staminaCost: 0,
        staminaRefund: PERFECT_DODGE_STAMINA_REFUND,
      };
    }
    return {
      outcome: 'dodge',
      perfectDodge: false,
      damageMult: 0,
      staminaCost: 0,
      staminaRefund: 0,
    };
  }

  // 2. Timed Parry (Swordsman Blade Parry, Tank Shield Bash Parry, Wizard Arcane Ward Parry Pulse)
  if (state.isBlocking && state.parryWindowTimer > 0) {
    state.parryWindowTimer = 0;
    state.blockFlashTimer = 0.35;
    state.empoweredTimer = EMPOWERED_COUNTER_DURATION;
    return {
      outcome: 'parry',
      damageMult: 0,
      staminaCost: 0,
      staminaRefund: PARRY_STAMINA_REFUND,
      triggersWardPulse: playerClass === 'wizard',
      parryStaggerDuration: playerClass === 'tank' ? TANK_PARRY_STAGGER_DURATION : PARRY_STAGGER_DURATION,
    };
  }

  // 3. Class-specific sustained guard / ward
  if (state.isBlocking) {
    if (playerClass === 'wizard') {
      if (currentMana >= WIZARD_WARD_MANA_COST) {
        state.blockFlashTimer = 0.28;
        return {
          outcome: 'block',
          damageMult: WIZARD_WARD_DAMAGE_MULT,
          staminaCost: 0,
          manaCost: WIZARD_WARD_MANA_COST,
          staminaRefund: 0,
        };
      }
    } else if (playerClass === 'tank') {
      if (currentStamina >= TANK_BLOCK_STAMINA_COST) {
        state.blockFlashTimer = 0.25;
        return {
          outcome: 'block',
          damageMult: TANK_BLOCK_DAMAGE_MULT,
          staminaCost: TANK_BLOCK_STAMINA_COST,
          staminaRefund: 0,
        };
      }
    } else if (currentStamina >= BLOCK_STAMINA_COST) {
      state.blockFlashTimer = 0.25;
      return {
        outcome: 'block',
        damageMult: BLOCK_DAMAGE_MULT,
        staminaCost: BLOCK_STAMINA_COST,
        staminaRefund: 0,
      };
    }
  }

  return { outcome: 'hit', damageMult: 1.0, staminaCost: 0, staminaRefund: 0 };
}

/**
 * Legacy helper alias retained for compatibility.
 */
export function evaluateIncomingHitWithDodge(state: CombatActionState): {
  evaded: boolean;
  perfectDodge: boolean;
} {
  const res = evaluateIncomingHitDefense(state, 0);
  if (res.outcome === 'dodge') {
    return { evaded: true, perfectDodge: res.perfectDodge };
  }
  return { evaded: false, perfectDodge: false };
}

/**
 * Computes strike damage including attack multiplier, empowered counter buff, and critical rolls.
 */
export function computeAttackDamage(
  baseAtk: number,
  spec: AttackSpec,
  empowered: boolean,
  rollRand: number,
  critRand: number,
  extraCritChance = 0,
): { damage: number; isCrit: boolean } {
  const isCrit = critRand < 0.2 + spec.critBonus + extraCritChance;
  const variance = 0.9 + rollRand * 0.2;
  const empMult = empowered ? EMPOWERED_COUNTER_MULT : 1.0;
  const critMult = isCrit ? 1.55 : 1.0;
  const damage = Math.max(1, Math.round(baseAtk * spec.damageMult * empMult * variance * critMult));
  return { damage, isCrit };
}

export interface TargetCandidate {
  id: string;
  x: number;
  z: number;
  radius: number;
}

/**
 * Soft-target magnetism: selects the nearest enemy within melee range in front
 * of the camera/player so sword swings smoothly rotate onto nearby foes and never awkwardly miss.
 */
export function selectSoftAttackTarget(
  playerX: number,
  playerZ: number,
  aimYaw: number,
  candidates: TargetCandidate[],
  maxDist = 5.8,
  maxAngleRad = 1.25,
): { target: TargetCandidate; yawToTarget: number } | null {
  let best: TargetCandidate | null = null;
  let bestScore = Infinity;
  let bestYaw = aimYaw;

  for (const c of candidates) {
    const dx = c.x - playerX;
    const dz = c.z - playerZ;
    const dist = Math.hypot(dx, dz) - c.radius * 0.5;
    if (dist > maxDist) continue;
    const yawTo = Math.atan2(dx, dz);
    const angleDiff = Math.abs(normalizeAngle(yawTo - aimYaw));
    if (angleDiff > maxAngleRad && dist > 2.2) continue;
    const score = dist + angleDiff * 2.1;
    if (score < bestScore) {
      bestScore = score;
      best = c;
      bestYaw = yawTo;
    }
  }

  return best ? { target: best, yawToTarget: bestYaw } : null;
}

/**
 * Selects the nearest hostile target for manual Target Lock-On [V / MMB] within 24m.
 */
export function selectLockOnTarget(
  playerX: number,
  playerZ: number,
  cameraYaw: number,
  candidates: TargetCandidate[],
  currentLockId: string | null,
  maxDist = 24,
): TargetCandidate | null {
  const lookYaw = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
  const scored: Array<{ c: TargetCandidate; score: number }> = [];

  for (const c of candidates) {
    const dx = c.x - playerX;
    const dz = c.z - playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist) continue;
    const yawTo = Math.atan2(dx, dz);
    const angleDiff = Math.abs(normalizeAngle(yawTo - lookYaw));
    scored.push({ c, score: dist + angleDiff * 5.0 });
  }

  if (scored.length === 0) return null;
  scored.sort((a, b) => a.score - b.score);

  if (currentLockId) {
    return null;
  }
  return scored[0].c;
}
