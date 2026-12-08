import type { PlayerClassId } from './classes';

export const MAX_PARTY_PLAYERS = 10;
export const MAX_AI_COMPANIONS = 3;
export const BOSS_HP_SCALE_PER_EXTRA_PLAYER = 0.45;
export const DOWNED_DURATION_SEC = 20;
export const REVIVE_HOLD_DURATION_SEC = 2.5;
export const REVIVE_RANGE_METERS = 3.8;
export const REVIVE_HP_RATIO = 0.4;

export const PARTY_CALLOUTS = ['Boss Here!', 'Need Help!', 'Follow Me!', 'GG!'] as const;

export interface CompanionTemplate {
  id: string;
  name: string;
  title: string;
  playerClass: PlayerClassId;
  weaponId: string;
  armorId: string;
  roleSummary: string;
  abilitySummary: string;
  maxHpBonus: number;
  atkMult: number;
}

export const COMPANION_ROSTER: CompanionTemplate[] = [
  {
    id: 'ai_tank',
    name: 'Sir Garrick',
    title: 'Ironwall Guardian',
    playerClass: 'tank',
    weaponId: 'titan_cleaver',
    armorId: 'dwarf_plate',
    roleSummary: 'Frontline Tank · Taunts Bosses',
    abilitySummary: 'Draws enemy aggro with Shield Taunt and slams foes with shockwaves.',
    maxHpBonus: 70,
    atkMult: 0.9,
  },
  {
    id: 'ai_archer',
    name: 'Lyssandra',
    title: 'Silverleaf Marksman',
    playerClass: 'archer',
    weaponId: 'silverleaf_blade',
    armorId: 'elven_cloak',
    roleSummary: 'Ranged DPS · Kites & Pierces',
    abilitySummary: 'Stays agile at mid-range, firing rapid arrows and piercing volleys.',
    maxHpBonus: 10,
    atkMult: 1.05,
  },
  {
    id: 'ai_wizard',
    name: 'Magister Orin',
    title: 'Starfire Arcanist',
    playerClass: 'wizard',
    weaponId: 'stariron_sword',
    armorId: 'hoodie',
    roleSummary: 'Arcane Caster · AoE Fireballs',
    abilitySummary: 'Launches homing Arcane Bolts and explosive Fireballs from range.',
    maxHpBonus: 0,
    atkMult: 1.12,
  },
  {
    id: 'ai_swordsman',
    name: 'Kaelen',
    title: 'Vanguard Duelist',
    playerClass: 'swordsman',
    weaponId: 'stariron_sword',
    armorId: 'kaelen_fangcoat',
    roleSummary: 'Balanced Melee · 3-Hit Combos',
    abilitySummary: 'Charges into melee with swift combo slashes and evasive rolls.',
    maxHpBonus: 35,
    atkMult: 1.0,
  },
];

export function sanitizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 14);
}

export function derivePeerRoomId(roomCode: string): string {
  const clean = sanitizeRoomCode(roomCode);
  return `aethelgaard-${clean || 'AETHEL-1'}`;
}

/**
 * Scales Wing Bosses and Malakor max HP dynamically for multi-player raids
 * (+45% max HP per additional active player beyond the first).
 */
export function computeScaledBossMaxHp(baseMaxHp: number, activePlayerCount: number): number {
  const clampedCount = Math.max(1, Math.min(MAX_PARTY_PLAYERS, Math.floor(activePlayerCount)));
  return Math.round(baseMaxHp * (1 + BOSS_HP_SCALE_PER_EXTRA_PLAYER * (clampedCount - 1)));
}

/**
 * Caps active AI companions so solo players can bring 3 mercenaries (4-hero squad),
 * 2-3 player groups can fill remaining slots up to 4, and 4-10 human player lobbies
 * never get crowded by AI companions.
 */
export function computeMaxAllowedCompanions(humanPlayerCount: number): number {
  const humans = Math.max(1, Math.floor(humanPlayerCount));
  if (humans >= 4) return 0;
  return Math.min(MAX_AI_COMPANIONS, Math.max(0, 4 - humans));
}

export function getCompanionTemplate(id: string): CompanionTemplate | undefined {
  return COMPANION_ROSTER.find((c) => c.id === id);
}
