import type { ZoneId } from './types';

export type MountId = 'warhorse' | 'fairy_stag' | 'steppe_wolf' | 'ember_drake';
export type PetId = 'blue_slime' | 'fairy_lantern' | 'clockwork_golem' | 'ember_wyrm';

export interface WaystoneDef {
  zoneId: ZoneId;
  name: string;
  x: number;
  z: number;
  arrivalX: number;
  arrivalZ: number;
  arrivalYaw: number;
  runeColor: number;
  runeHex: string;
}

export interface MountDef {
  id: MountId;
  name: string;
  subtitle: string;
  speedMult: number;
  sprintSpeedMult: number;
  jumpBoost: number;
  staminaDrainScale: number;
  seatHeight: number;
  hovers: boolean;
  hoverHeight: number;
  isWinged: boolean;
  primaryColor: number;
  accentColor: number;
  trailColor: number;
  accentHex: string;
  unlockHint: string;
  desc: string;
}

export interface PetDef {
  id: PetId;
  name: string;
  subtitle: string;
  perkLabel: string;
  perkDesc: string;
  pickupRadius: number;
  zipSpeed: number;
  hoverHeight: number;
  primaryColor: number;
  accentColor: number;
  accentHex: string;
  goldMult: number; // e.g. 1.10 for +10% Gold
  regenMult: number; // e.g. 1.12 for +12% Stamina & Mana regen
  defenseMult: number; // e.g. 1.10 for +10% Defense
  critChanceBonus: number; // e.g. 0.10 for +10% Crit Chance
  unlockHint: string;
  desc: string;
}

export const DEFAULT_UNLOCKED_WAYSTONES: ZoneId[] = ['village'];
export const DEFAULT_MOUNT_ID: MountId = 'warhorse';
export const DEFAULT_PET_ID: PetId = 'blue_slime';

/**
 * Eight distinctive Rune Waystone landmarks placed cleanly in open plazas
 * near each realm's hub/arrival point, clear of buildings, trees, and bosses.
 */
export const WAYSTONE_DEFS: Record<ZoneId, WaystoneDef> = {
  village: {
    zoneId: 'village',
    name: 'Elderbrook Waystone',
    x: -9.2,
    z: -6.2,
    arrivalX: -6.6,
    arrivalZ: -4.6,
    arrivalYaw: 0,
    runeColor: 0x62e8ff,
    runeHex: '#62e8ff',
  },
  elf: {
    zoneId: 'elf',
    name: 'Silverleaf Waystone',
    x: -76,
    z: -10,
    arrivalX: -73.2,
    arrivalZ: -8.5,
    arrivalYaw: Math.PI * 0.5,
    runeColor: 0x52f2a6,
    runeHex: '#52f2a6',
  },
  fairy: {
    zoneId: 'fairy',
    name: 'Starlight Glade Waystone',
    x: -168,
    z: -14,
    arrivalX: -165.2,
    arrivalZ: -12.4,
    arrivalYaw: Math.PI * 0.5,
    runeColor: 0x5cf0e3,
    runeHex: '#5cf0e3',
  },
  dwarf: {
    zoneId: 'dwarf',
    name: 'Ironforge Waystone',
    x: 78,
    z: -10,
    arrivalX: 75.2,
    arrivalZ: -8.4,
    arrivalYaw: -Math.PI * 0.5,
    runeColor: 0xffb35c,
    runeHex: '#ffb35c',
  },
  giant: {
    zoneId: 'giant',
    name: 'Frostpeak Waystone',
    x: 164,
    z: 42,
    arrivalX: 161.4,
    arrivalZ: 40.5,
    arrivalYaw: -Math.PI * 0.4,
    runeColor: 0xa8dcff,
    runeHex: '#a8dcff',
  },
  demon: {
    zoneId: 'demon',
    name: 'Ashen Rift Waystone',
    x: 52,
    z: 74,
    arrivalX: 49.5,
    arrivalZ: 72.2,
    arrivalYaw: Math.PI * 0.75,
    runeColor: 0xff6252,
    runeHex: '#ff6252',
  },
  demihuman: {
    zoneId: 'demihuman',
    name: 'Sunsteppe Waystone',
    x: -52,
    z: 108,
    arrivalX: -49.6,
    arrivalZ: 106.2,
    arrivalYaw: -Math.PI * 0.75,
    runeColor: 0xf7c559,
    runeHex: '#f7c559',
  },
  dragon: {
    zoneId: 'dragon',
    name: 'Skyrend Citadel Waystone',
    x: 0,
    z: -68,
    arrivalX: 0,
    arrivalZ: -64.5,
    arrivalYaw: Math.PI,
    runeColor: 0xd98cff,
    runeHex: '#d98cff',
  },
};

export const WAYSTONE_LIST: WaystoneDef[] = [
  WAYSTONE_DEFS.village,
  WAYSTONE_DEFS.elf,
  WAYSTONE_DEFS.fairy,
  WAYSTONE_DEFS.dwarf,
  WAYSTONE_DEFS.giant,
  WAYSTONE_DEFS.demon,
  WAYSTONE_DEFS.demihuman,
  WAYSTONE_DEFS.dragon,
];

export const MOUNT_DEFS: Record<MountId, MountDef> = {
  warhorse: {
    id: 'warhorse',
    name: 'Village Warhorse',
    subtitle: 'Starter Charger · Balanced',
    speedMult: 1.68,
    sprintSpeedMult: 1.72,
    jumpBoost: 1.22,
    staminaDrainScale: 0.25,
    seatHeight: 1.32,
    hovers: false,
    hoverHeight: 0,
    isWinged: false,
    primaryColor: 0x7a4b2a,
    accentColor: 0xd9b15f,
    trailColor: 0xd8c39e,
    accentHex: '#e6be6c',
    unlockHint: 'Unlocked from the start in Elderbrook Village',
    desc: 'Sturdy Elderbrook destrier trained for smooth cross-realm travel and steady jumping.',
  },
  fairy_stag: {
    id: 'fairy_stag',
    name: 'Bioluminescent Fairy Stag',
    subtitle: 'Fairy Glade · Starlight Strider',
    speedMult: 1.74,
    sprintSpeedMult: 1.78,
    jumpBoost: 1.32,
    staminaDrainScale: 0.2,
    seatHeight: 1.42,
    hovers: false,
    hoverHeight: 0,
    isWinged: false,
    primaryColor: 0xe6f8ff,
    accentColor: 0x4df2e6,
    trailColor: 0x7effec,
    accentHex: '#5cf0e3',
    unlockHint: 'Defeat Arch-Fae Lumeria or complete a Fairy Glade quest',
    desc: 'Graceful crystalline stag with glowing antlers that scatters light-pollen hoofprints.',
  },
  steppe_wolf: {
    id: 'steppe_wolf',
    name: 'Dire Steppe Wolf',
    subtitle: 'Demi-Human Steppes · Fastest Sprint',
    speedMult: 1.78,
    sprintSpeedMult: 1.92,
    jumpBoost: 1.26,
    staminaDrainScale: 0.18,
    seatHeight: 1.18,
    hovers: false,
    hoverHeight: 0,
    isWinged: false,
    primaryColor: 0x6f7582,
    accentColor: 0xf2b950,
    trailColor: 0xf5d487,
    accentHex: '#f5c25b',
    unlockHint: 'Attune the Sunsteppe Waystone or triumph in Demi-Human Steppes',
    desc: 'Swift highland alpha wolf bred for relentless savannah sprints across all eight realms.',
  },
  ember_drake: {
    id: 'ember_drake',
    name: 'Ember Mini-Drake',
    subtitle: 'Dragon Realm · Hovering Winged Mount',
    speedMult: 1.76,
    sprintSpeedMult: 1.84,
    jumpBoost: 1.38,
    staminaDrainScale: 0.16,
    seatHeight: 1.56,
    hovers: true,
    hoverHeight: 0.55,
    isWinged: true,
    primaryColor: 0xb83028,
    accentColor: 0xffa63d,
    trailColor: 0xff7b29,
    accentHex: '#ff9642',
    unlockHint: 'Attune Skyrend Citadel Waystone or defeat Malakor in Dragon Realm',
    desc: 'Loyal crimson drake that glides above terrain on beating wings, leaving ember sparks.',
  },
};

export const MOUNT_LIST: MountDef[] = [
  MOUNT_DEFS.warhorse,
  MOUNT_DEFS.fairy_stag,
  MOUNT_DEFS.steppe_wolf,
  MOUNT_DEFS.ember_drake,
];

export const PET_DEFS: Record<PetId, PetDef> = {
  blue_slime: {
    id: 'blue_slime',
    name: 'Bouncy Blue Slime',
    subtitle: 'Main Village · Starter Loot Pet',
    perkLabel: '+10% Gold Drops',
    perkDesc: 'Auto-collects nearby gold & loot orbs and boosts enemy Gold rewards by +10%.',
    pickupRadius: 16,
    zipSpeed: 15,
    hoverHeight: 0,
    primaryColor: 0x3da8ff,
    accentColor: 0x99e2ff,
    accentHex: '#66ccff',
    goldMult: 1.1,
    regenMult: 1.0,
    defenseMult: 1.0,
    critChanceBonus: 0,
    unlockHint: 'Unlocked from the start in Elderbrook Village',
    desc: 'A suspiciously enthusiastic isekai slime that bounces happily toward every shiny drop.',
  },
  fairy_lantern: {
    id: 'fairy_lantern',
    name: 'Pocket Fairy Lantern',
    subtitle: 'Fairy Glade · Luminous Sprite',
    perkLabel: '+12% Stamina & Mana Regen',
    perkDesc: 'Auto-collects nearby drops, casts a warm glow, and speeds Stamina & Mana regen by +12%.',
    pickupRadius: 17,
    zipSpeed: 17,
    hoverHeight: 1.15,
    primaryColor: 0xffe484,
    accentColor: 0x72f5e8,
    accentHex: '#7ef5e8',
    goldMult: 1.0,
    regenMult: 1.12,
    defenseMult: 1.0,
    critChanceBonus: 0,
    unlockHint: 'Attune Starlight Glade Waystone or complete a Fairy Glade quest',
    desc: 'A tiny winged lantern spirit whose warm starlight keeps your stamina and mana flowing.',
  },
  clockwork_golem: {
    id: 'clockwork_golem',
    name: 'Clockwork Mini-Golem',
    subtitle: 'Dwarf Mountains · Runic Construct',
    perkLabel: '+10% Defense',
    perkDesc: 'Auto-collects nearby drops and reinforces your armor for +10% total Defense.',
    pickupRadius: 16,
    zipSpeed: 14.5,
    hoverHeight: 0,
    primaryColor: 0xc28a4b,
    accentColor: 0xffc857,
    accentHex: '#f2b85c',
    goldMult: 1.0,
    regenMult: 1.0,
    defenseMult: 1.1,
    critChanceBonus: 0,
    unlockHint: 'Attune Ironforge Waystone or defeat Automaton Khaz-9 in Dwarf Mountains',
    desc: 'Brass-geared dwarven collector-bot that hums politely while magnetizing fallen treasure.',
  },
  ember_wyrm: {
    id: 'ember_wyrm',
    name: 'Baby Ember-Wyrm',
    subtitle: 'Dragon Realm · Hatchling Mascot',
    perkLabel: '+10% Crit Chance',
    perkDesc: 'Auto-collects nearby drops and ignites your strikes with +10% Critical Hit Chance.',
    pickupRadius: 18,
    zipSpeed: 18.5,
    hoverHeight: 1.25,
    primaryColor: 0xe6492d,
    accentColor: 0xffd166,
    accentHex: '#ff8a47',
    goldMult: 1.0,
    regenMult: 1.0,
    defenseMult: 1.0,
    critChanceBonus: 0.1,
    unlockHint: 'Attune Skyrend Citadel Waystone or complete the Dragon Realm quest',
    desc: 'A fiery little wyrmling with big main-character energy and an eagle eye for dragon-hoard loot.',
  },
};

export const PET_LIST: PetDef[] = [
  PET_DEFS.blue_slime,
  PET_DEFS.fairy_lantern,
  PET_DEFS.clockwork_golem,
  PET_DEFS.ember_wyrm,
];

const VALID_MOUNT_IDS = new Set<string>(MOUNT_LIST.map((m) => m.id));
const VALID_PET_IDS = new Set<string>(PET_LIST.map((p) => p.id));
const VALID_WAYSTONE_ZONES = new Set<string>(WAYSTONE_LIST.map((w) => w.zoneId));

export function normalizeMountId(raw: unknown): MountId {
  if (typeof raw === 'string' && VALID_MOUNT_IDS.has(raw)) return raw as MountId;
  return DEFAULT_MOUNT_ID;
}

export function normalizePetId(raw: unknown): PetId {
  if (typeof raw === 'string' && VALID_PET_IDS.has(raw)) return raw as PetId;
  return DEFAULT_PET_ID;
}

export function normalizeUnlockedWaystones(raw?: string[] | ZoneId[]): ZoneId[] {
  const set = new Set<ZoneId>(DEFAULT_UNLOCKED_WAYSTONES);
  if (Array.isArray(raw)) {
    for (const z of raw) {
      if (typeof z === 'string' && VALID_WAYSTONE_ZONES.has(z)) {
        set.add(z as ZoneId);
      }
    }
  }
  return Array.from(set);
}

export function normalizeUnlockedMounts(raw?: string[] | MountId[]): MountId[] {
  const set = new Set<MountId>([DEFAULT_MOUNT_ID]);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (typeof id === 'string' && VALID_MOUNT_IDS.has(id)) {
        set.add(id as MountId);
      }
    }
  }
  return Array.from(set);
}

export function normalizeUnlockedPets(raw?: string[] | PetId[]): PetId[] {
  const set = new Set<PetId>([DEFAULT_PET_ID]);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (typeof id === 'string' && VALID_PET_IDS.has(id)) {
        set.add(id as PetId);
      }
    }
  }
  return Array.from(set);
}

export interface FastTravelCheckResult {
  allowed: boolean;
  reason?: string;
}

export function canFastTravelToWaystone(params: {
  targetZoneId: ZoneId;
  unlockedWaystones: Iterable<ZoneId>;
  inBossFight: boolean;
  isDowned: boolean;
  fastTravelInProgress: boolean;
}): FastTravelCheckResult {
  if (params.fastTravelInProgress) {
    return { allowed: false, reason: 'Teleportation already in progress.' };
  }
  if (params.isDowned) {
    return { allowed: false, reason: 'Cannot fast-travel while downed.' };
  }
  if (params.inBossFight) {
    return { allowed: false, reason: 'Fast-Travel is sealed during an active boss fight!' };
  }
  const unlocked = new Set<ZoneId>(params.unlockedWaystones);
  if (!unlocked.has(params.targetZoneId)) {
    const ws = WAYSTONE_DEFS[params.targetZoneId];
    return { allowed: false, reason: `Attune ${ws?.name ?? 'this Waystone'} first by visiting it.` };
  }
  return { allowed: true };
}

export function computeMountedMoveSpeed(
  baseWalkSpeed: number,
  baseSprintSpeed: number,
  sprinting: boolean,
  mountId: MountId,
): number {
  const def = MOUNT_DEFS[normalizeMountId(mountId)];
  return sprinting ? baseSprintSpeed * def.sprintSpeedMult : baseWalkSpeed * def.speedMult;
}

export interface PetPassiveBonuses {
  goldMult: number;
  regenMult: number;
  defenseMult: number;
  critChanceBonus: number;
  pickupRadius: number;
}

export function getPetPassiveBonuses(petId: PetId | null): PetPassiveBonuses {
  if (!petId) {
    return { goldMult: 1, regenMult: 1, defenseMult: 1, critChanceBonus: 0, pickupRadius: 0 };
  }
  const def = PET_DEFS[normalizePetId(petId)];
  return {
    goldMult: def.goldMult,
    regenMult: def.regenMult,
    defenseMult: def.defenseMult,
    critChanceBonus: def.critChanceBonus,
    pickupRadius: def.pickupRadius,
  };
}

export interface UnlockProgressInput {
  unlockedWaystones: Iterable<ZoneId>;
  defeatedBosses: Iterable<string>;
  completedQuests: Iterable<string>;
}

/**
 * Evaluates which Mounts & Loot Pets should be newly unlocked given the player's
 * current Waystones, defeated bosses, and completed quests.
 */
export function evaluatePhase5Unlocks(
  progress: UnlockProgressInput,
  currentMounts: Iterable<MountId>,
  currentPets: Iterable<PetId>,
): { newMounts: MountId[]; newPets: PetId[] } {
  const ws = new Set<ZoneId>(progress.unlockedWaystones);
  const bosses = new Set<string>(progress.defeatedBosses);
  const quests = new Set<string>(progress.completedQuests);
  const haveMounts = new Set<MountId>(currentMounts);
  const havePets = new Set<PetId>(currentPets);

  const newMounts: MountId[] = [];
  const newPets: PetId[] = [];

  const grantMount = (id: MountId) => {
    if (!haveMounts.has(id)) {
      haveMounts.add(id);
      newMounts.push(id);
    }
  };
  const grantPet = (id: PetId) => {
    if (!havePets.has(id)) {
      havePets.add(id);
      newPets.push(id);
    }
  };

  // Starter mount & pet
  grantMount('warhorse');
  grantPet('blue_slime');

  // Fairy Glade -> Fairy Stag mount & Pocket Fairy Lantern pet
  const fairyQuestDone = quests.has('sq_sugar_rush') || quests.has('sq_size_matters');
  if (bosses.has('boss_lumeria') || fairyQuestDone) {
    grantMount('fairy_stag');
  }
  if (ws.has('fairy') || bosses.has('boss_lumeria') || fairyQuestDone) {
    grantPet('fairy_lantern');
  }

  // Dwarf Mountains -> Clockwork Mini-Golem pet
  const dwarfQuestDone = quests.has('sq_unbreakable_walnut');
  if (ws.has('dwarf') || bosses.has('boss_khaz9') || dwarfQuestDone) {
    grantPet('clockwork_golem');
  }

  // Demi-Human Steppes -> Dire Steppe Wolf mount
  const steppesQuestDone = quests.has('sq_not_fetching') || quests.has('sq_dramatic_rival');
  if (ws.has('demihuman') || bosses.has('boss_kaelen') || steppesQuestDone) {
    grantMount('steppe_wolf');
  }

  // Dragon Realm -> Ember Mini-Drake mount & Baby Ember-Wyrm pet
  const dragonQuestDone = quests.has('sq_hoard_audit');
  if (ws.has('dragon') || bosses.has('boss_malakor')) {
    grantMount('ember_drake');
  }
  if (ws.has('dragon') || bosses.has('boss_malakor') || dragonQuestDone) {
    grantPet('ember_wyrm');
  }

  return { newMounts, newPets };
}
