import type { BossDef, BossId, ItemDef, ItemRarity, TitleDef, WingBossId, ZoneDef, ZoneId } from './types';

export const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const normalizeAngle = (a: number): number => {
  const r = ((a + Math.PI) % (Math.PI * 2)) - Math.PI;
  return r < -Math.PI ? r + Math.PI * 2 : r;
};

export const lerpAngle = (c: number, t: number, f: number): number =>
  c + normalizeAngle(t - c) * clamp(f, 0, 1);

export const createRNG = (seed = 1337): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

export const ITEM_DB: Record<string, ItemDef> = {
  iron_sword: {
    id: 'iron_sword',
    name: 'Iron Shortsword',
    type: 'weapon',
    rarity: 'common',
    atk: 10,
    bladeColor: 0xd8e0ea,
    glowColor: 0x000000,
    scale: 1.0,
    desc: 'Reliable Elderbrook iron blade.',
  },
  silverleaf_blade: {
    id: 'silverleaf_blade',
    name: 'Silverleaf Blade',
    type: 'weapon',
    rarity: 'uncommon',
    atk: 16,
    bladeColor: 0x7effdf,
    glowColor: 0x2ec9a1,
    scale: 1.08,
    desc: 'Elven blade humming with moonlight.',
  },
  stariron_sword: {
    id: 'stariron_sword',
    name: 'Star-Iron Broadsword',
    type: 'weapon',
    rarity: 'rare',
    atk: 23,
    bladeColor: 0x8cc8ff,
    glowColor: 0x3b8dff,
    scale: 1.18,
    desc: 'Forged by Thrain from star-metal.',
  },
  titan_cleaver: {
    id: 'titan_cleaver',
    name: 'Titanbone Cleaver',
    type: 'weapon',
    rarity: 'rare',
    atk: 28,
    bladeColor: 0xf5d68a,
    glowColor: 0xc98b24,
    scale: 1.24,
    desc: 'Heavy steppe greatsword.',
  },
  abyssal_edge: {
    id: 'abyssal_edge',
    name: 'Abyssal Riftblade',
    type: 'weapon',
    rarity: 'epic',
    atk: 35,
    bladeColor: 0xff4d6d,
    glowColor: 0xc9143b,
    scale: 1.26,
    desc: 'Tempered in the Ashen Rift.',
  },
  dragonheart_blade: {
    id: 'dragonheart_blade',
    name: 'Dragonheart Runeblade',
    type: 'weapon',
    rarity: 'legendary',
    atk: 52,
    bladeColor: 0xffe484,
    glowColor: 0xff9b21,
    scale: 1.35,
    desc: 'Legendary blade of Skyrend.',
  },
  hoodie: {
    id: 'hoodie',
    name: "Traveler's Hoodie",
    type: 'armor',
    rarity: 'common',
    def: 1,
    hpBonus: 0,
    armorColor: 0x3b6fa8,
    desc: 'Your modern blue hoodie from Earth.',
  },
  elven_cloak: {
    id: 'elven_cloak',
    name: 'Silverleaf Tunic',
    type: 'armor',
    rarity: 'uncommon',
    def: 5,
    hpBonus: 25,
    armorColor: 0x2c7a58,
    desc: 'Woven elven ranger armor.',
  },
  dwarf_plate: {
    id: 'dwarf_plate',
    name: 'Ironforge Mail',
    type: 'armor',
    rarity: 'rare',
    def: 10,
    hpBonus: 55,
    armorColor: 0x5c6678,
    desc: 'Sturdy dwarven plate mail.',
  },
  demon_aegis: {
    id: 'demon_aegis',
    name: 'Obsidian Aegis',
    type: 'armor',
    rarity: 'epic',
    def: 15,
    hpBonus: 85,
    armorColor: 0x451f2d,
    desc: 'Heat-forged demon armor.',
  },
  health_potion: {
    id: 'health_potion',
    name: 'Health Potion',
    type: 'consumable',
    rarity: 'common',
    heal: 55,
    desc: 'Restores 55 Health.',
  },
  sunberry_elixir: {
    id: 'sunberry_elixir',
    name: 'Sunberry Elixir',
    type: 'consumable',
    rarity: 'uncommon',
    heal: 110,
    stamina: 70,
    desc: 'Restores 110 HP & 70 Stamina.',
  },
  shadow_essence: {
    id: 'shadow_essence',
    name: 'Shadow Essence',
    type: 'trophy',
    rarity: 'uncommon',
    value: 20,
    desc: 'Condensed dark mist.',
  },
  dragon_scale: {
    id: 'dragon_scale',
    name: 'Obsidian Dragon Scale',
    type: 'trophy',
    rarity: 'legendary',
    value: 250,
    desc: 'Trophy of vanquishing Malakor.',
  },
  thaelor_thornblade: {
    id: 'thaelor_thornblade',
    name: 'Thornblade of Thaelor',
    type: 'weapon',
    rarity: 'epic',
    atk: 25,
    bladeColor: 0x52f2a6,
    glowColor: 0x1da86a,
    scale: 1.18,
    desc: 'Sylvan warden blade claimed from Thaelor.',
  },
  lumeria_prismstaff: {
    id: 'lumeria_prismstaff',
    name: 'Starlight Prismblade',
    type: 'weapon',
    rarity: 'epic',
    atk: 30,
    bladeColor: 0x8ef7ff,
    glowColor: 0x45c8ff,
    scale: 1.22,
    desc: 'Luminous crystalline weapon of Arch-Fae Lumeria.',
  },
  khaz9_runehammer: {
    id: 'khaz9_runehammer',
    name: 'Khaz-9 Runehammer',
    type: 'weapon',
    rarity: 'epic',
    atk: 33,
    bladeColor: 0xffb85c,
    glowColor: 0xe6651c,
    scale: 1.26,
    desc: 'Magma-runed warblade forged from Automaton Khaz-9.',
  },
  brogmar_frostplate: {
    id: 'brogmar_frostplate',
    name: 'Frostgiant Warplate',
    type: 'armor',
    rarity: 'epic',
    def: 14,
    hpBonus: 75,
    armorColor: 0x567799,
    desc: 'Heavy glacier-forged armor of Titan Chieftain Brogmar.',
  },
  vexar_hellblade: {
    id: 'vexar_hellblade',
    name: 'Hellfire Sovereign Blade',
    type: 'weapon',
    rarity: 'epic',
    atk: 40,
    bladeColor: 0xff5a3c,
    glowColor: 0xd91e2b,
    scale: 1.3,
    desc: 'Blazing obsidian greatsword seized from General Vexar.',
  },
  kaelen_fangcoat: {
    id: 'kaelen_fangcoat',
    name: 'Fanglord Battlecoat',
    type: 'armor',
    rarity: 'epic',
    def: 17,
    hpBonus: 95,
    armorColor: 0x9c6b32,
    desc: 'Savannah warlord armor worn by Kaelen the Fang.',
  },
  cursed_toaster: {
    id: 'cursed_toaster',
    name: 'Definitely Cursed Toaster',
    type: 'weapon',
    rarity: 'uncommon',
    atk: 15,
    bladeColor: 0xe8edf5,
    glowColor: 0xff6b2b,
    scale: 1.04,
    desc: 'A suspiciously familiar 2-slot Earth toaster. Pops with "ancient fire magic."',
  },
  spiky_gel_crown: {
    id: 'spiky_gel_crown',
    name: 'Static-Gel Hairband',
    type: 'armor',
    rarity: 'uncommon',
    def: 4,
    hpBonus: 22,
    armorColor: 0x2f8de0,
    desc: 'Locks protagonist hair at a defiant 75-degree anime angle.',
  },
  walnut_hammer: {
    id: 'walnut_hammer',
    name: 'Nutcracker War-Mallet',
    type: 'weapon',
    rarity: 'rare',
    atk: 26,
    bladeColor: 0xffd178,
    glowColor: 0xff9b38,
    scale: 1.2,
    desc: 'Reforged with star-crystal specifically to defeat one legendary walnut.',
  },
  dramatic_cape: {
    id: 'dramatic_cape',
    name: 'Overly Dramatic Cape',
    type: 'armor',
    rarity: 'rare',
    def: 11,
    hpBonus: 60,
    armorColor: 0x5c1f4d,
    desc: 'Billows heroically even indoors. Caution: tripping hazard during monologues.',
  },
  golden_comb: {
    id: 'golden_comb',
    name: '300-Year Enchanted Comb',
    type: 'trophy',
    rarity: 'rare',
    value: 95,
    desc: 'Elven heirloom capable of detangling three centuries of wind-sprite mischief.',
  },
  dental_plan_badge: {
    id: 'dental_plan_badge',
    name: 'Infernal Dental Plan Stamp',
    type: 'trophy',
    rarity: 'rare',
    value: 110,
    desc: 'Official Abyssal HR approval for imps seeking dental coverage and PTO.',
  },
};

export const TITLE_DB: Record<string, TitleDef> = {
  title_hero_aethelgaard: {
    id: 'title_hero_aethelgaard',
    name: 'Hero of Aethelgaard',
    source: 'Complete the Main Storyline',
    colorHex: '#ffe073',
  },
  title_truck_survivor: {
    id: 'title_truck_survivor',
    name: 'Truck-Kun Survivor',
    source: 'Side Quest: Beware of Truck-Kun',
    colorHex: '#ffb86c',
  },
  title_toaster_inspector: {
    id: 'title_toaster_inspector',
    name: 'Certified Toaster Inspector',
    source: 'Side Quest: Authentic Earth Relic',
    colorHex: '#ff8a5c',
  },
  title_spiky_protagonist: {
    id: 'title_spiky_protagonist',
    name: 'Spiky-Haired Protagonist',
    source: 'Side Quest: Isekai Protagonist Hair',
    colorHex: '#6ce5ff',
  },
  title_follicle_savior: {
    id: 'title_follicle_savior',
    name: 'Follicle Savior',
    source: 'Side Quest: 300-Year Bad Hair Day',
    colorHex: '#7ee3a2',
  },
  title_sugar_warden: {
    id: 'title_sugar_warden',
    name: 'Sugar-Crash Warden',
    source: 'Side Quest: Emergency Sugar Rush',
    colorHex: '#f5a6ff',
  },
  title_mild_inconvenience: {
    id: 'title_mild_inconvenience',
    name: 'Foe of Mild Inconvenience',
    source: 'Side Quest: Size Matters',
    colorHex: '#94f7ff',
  },
  title_walnut_cracker: {
    id: 'title_walnut_cracker',
    name: 'Walnut Cracker',
    source: 'Side Quest: The Unbreakable Walnut',
    colorHex: '#f6c85e',
  },
  title_slime_exterminator: {
    id: 'title_slime_exterminator',
    name: 'Slime Exterminator',
    source: 'Side Quest: Colossal Coward',
    colorHex: '#88e3ff',
  },
  title_union_rep: {
    id: 'title_union_rep',
    name: 'Infernal Union Rep',
    source: 'Side Quest: Infernal HR Department',
    colorHex: '#ff6e7f',
  },
  title_good_boy_rival: {
    id: 'title_good_boy_rival',
    name: 'Totally Not Fetching',
    source: 'Side Quest: Totally Not Fetching',
    colorHex: '#f7c56b',
  },
  title_anime_mentor: {
    id: 'title_anime_mentor',
    name: 'Senpai of Dramatic Capes',
    source: 'Side Quest: The Overly Dramatic Rival',
    colorHex: '#d49cff',
  },
  title_tax_auditor: {
    id: 'title_tax_auditor',
    name: 'Royal Hoard Auditor',
    source: 'Side Quest: Hoard Tax Audit',
    colorHex: '#ffe382',
  },
};

export const RARITY_COLOR: Record<ItemRarity, number> = {
  common: 0xe6edf7,
  uncommon: 0x58e08a,
  rare: 0x5eb3ff,
  epic: 0xc472ff,
  legendary: 0xffc84a,
};

export const RARITY_HEX: Record<ItemRarity, string> = {
  common: '#e6edf7',
  uncommon: '#58e08a',
  rare: '#5eb3ff',
  epic: '#c472ff',
  legendary: '#ffc84a',
};

export const ZONES: Record<ZoneId, ZoneDef> = {
  village: {
    id: 'village',
    name: 'Elderbrook Village',
    shortName: 'Main Village',
    subtitle: 'Center Hub — Heartland of Aethelgaard',
    wing: 'hub',
    center: { x: 0, z: 0 },
    fogTint: 0x000000,
    fogTintWeight: 0,
    mapColor: '#78b86b',
  },
  elf: {
    id: 'elf',
    name: 'Elf Forest',
    shortName: 'Elf Forest',
    subtitle: 'Wing I · Silverleaf Woods · Lv. 1–2',
    wing: 'nature',
    center: { x: -92, z: -4 },
    fogTint: 0x45c49e,
    fogTintWeight: 0.24,
    mapColor: '#3ec78e',
    bossId: 'boss_thaelor',
  },
  fairy: {
    id: 'fairy',
    name: 'Fairy Glade',
    shortName: 'Fairy Glade',
    subtitle: 'Wing I · Twilight Bioluminescent Grove · Lv. 2–3',
    wing: 'nature',
    center: { x: -188, z: -16 },
    fogTint: 0x3bd4c2,
    fogTintWeight: 0.32,
    mapColor: '#5cf0e3',
    bossId: 'boss_lumeria',
  },
  dwarf: {
    id: 'dwarf',
    name: 'Dwarf Mountains',
    shortName: 'Dwarf Mtns',
    subtitle: 'Wing II · Ironforge Crags · Lv. 2–3',
    wing: 'forge',
    center: { x: 92, z: -4 },
    fogTint: 0x8ea0b5,
    fogTintWeight: 0.22,
    mapColor: '#98adc4',
    bossId: 'boss_khaz9',
  },
  giant: {
    id: 'giant',
    name: 'Giant Peaks',
    shortName: 'Giant Peaks',
    subtitle: 'Wing II · Frost Titan Summit · Lv. 3–4',
    wing: 'forge',
    center: { x: 184, z: 54 },
    fogTint: 0xc2d8f0,
    fogTintWeight: 0.3,
    mapColor: '#cfe6ff',
    bossId: 'boss_brogmar',
  },
  demon: {
    id: 'demon',
    name: 'Demon Wastes',
    shortName: 'Demon Wastes',
    subtitle: 'Wing III · The Ashen Rift · Lv. 4–5',
    wing: 'chaos',
    center: { x: 66, z: 86 },
    fogTint: 0x9e342b,
    fogTintWeight: 0.36,
    mapColor: '#e35d52',
    bossId: 'boss_vexar',
  },
  demihuman: {
    id: 'demihuman',
    name: 'Demi-Human Steppes',
    shortName: 'Beast Steppes',
    subtitle: 'Wing III · Golden Highland Savannah · Lv. 4–5',
    wing: 'chaos',
    center: { x: -68, z: 122 },
    fogTint: 0xe3b15b,
    fogTintWeight: 0.28,
    mapColor: '#ebba57',
    bossId: 'boss_kaelen',
  },
  dragon: {
    id: 'dragon',
    name: 'Dragon Realm',
    shortName: 'Dragon Realm',
    subtitle: 'Endgame · Skyrend Citadel · Lv. 6',
    wing: 'endgame',
    center: { x: 0, z: -108 },
    fogTint: 0xb5c9e0,
    fogTintWeight: 0.26,
    mapColor: '#d4a1ff',
    bossId: 'boss_malakor',
  },
};

export const ZONE_LIST: ZoneDef[] = [
  ZONES.village,
  ZONES.elf,
  ZONES.fairy,
  ZONES.dwarf,
  ZONES.giant,
  ZONES.demon,
  ZONES.demihuman,
  ZONES.dragon,
];

export const ZONE_CONNECTIONS: Array<[ZoneId, ZoneId]> = [
  ['village', 'elf'],
  ['elf', 'fairy'],
  ['village', 'dwarf'],
  ['dwarf', 'giant'],
  ['village', 'demon'],
  ['demon', 'demihuman'],
  ['village', 'dragon'],
];

export const BOSS_DEFS: Record<BossId, BossDef> = {
  boss_thaelor: {
    id: 'boss_thaelor',
    name: 'Sylvan Warden Thaelor',
    title: 'Keeper of the Silverleaf Ring',
    zoneId: 'elf',
    level: 2,
    maxHp: 240,
    atk: 17,
    speed: 6.2,
    arenaPos: { x: -106, z: -34 },
    sealId: 'seal_elf',
    sealName: 'Seal of the Silverleaf',
    sealColor: 0x45e39e,
    sealHex: '#45e39e',
    epicDropId: 'thaelor_thornblade',
    xpReward: 130,
    goldReward: 85,
  },
  boss_lumeria: {
    id: 'boss_lumeria',
    name: 'Arch-Fae Lumeria',
    title: 'Sovereign of the Twilight Glade',
    zoneId: 'fairy',
    level: 3,
    maxHp: 270,
    atk: 20,
    speed: 4.9,
    arenaPos: { x: -208, z: -22 },
    sealId: 'seal_fairy',
    sealName: 'Seal of the Starlight Glade',
    sealColor: 0x6bf5ff,
    sealHex: '#6bf5ff',
    epicDropId: 'lumeria_prismstaff',
    xpReward: 175,
    goldReward: 110,
  },
  boss_khaz9: {
    id: 'boss_khaz9',
    name: 'Runeforged Automaton Khaz-9',
    title: 'Warden of the Deep Foundry',
    zoneId: 'dwarf',
    level: 3,
    maxHp: 330,
    atk: 23,
    speed: 4.1,
    arenaPos: { x: 108, z: -36 },
    sealId: 'seal_dwarf',
    sealName: 'Seal of the Deep Forge',
    sealColor: 0xffb347,
    sealHex: '#ffb347',
    epicDropId: 'khaz9_runehammer',
    xpReward: 195,
    goldReward: 125,
  },
  boss_brogmar: {
    id: 'boss_brogmar',
    name: 'Titan Chieftain Brogmar',
    title: 'Crusher of the Frost Peaks',
    zoneId: 'giant',
    level: 4,
    maxHp: 380,
    atk: 27,
    speed: 4.3,
    arenaPos: { x: 206, z: 74 },
    sealId: 'seal_giant',
    sealName: 'Seal of the Frost Crown',
    sealColor: 0x99d0ff,
    sealHex: '#99d0ff',
    epicDropId: 'brogmar_frostplate',
    xpReward: 240,
    goldReward: 150,
  },
  boss_vexar: {
    id: 'boss_vexar',
    name: 'Abyssal General Vexar',
    title: 'Blade of the Ashen Rift',
    zoneId: 'demon',
    level: 5,
    maxHp: 410,
    atk: 31,
    speed: 5.8,
    arenaPos: { x: 86, z: 114 },
    sealId: 'seal_demon',
    sealName: 'Seal of the Ashen Rift',
    sealColor: 0xff524d,
    sealHex: '#ff524d',
    epicDropId: 'vexar_hellblade',
    xpReward: 280,
    goldReward: 185,
  },
  boss_kaelen: {
    id: 'boss_kaelen',
    name: 'Warlord Kaelen the Fang',
    title: 'Alpha of the Golden Steppes',
    zoneId: 'demihuman',
    level: 5,
    maxHp: 430,
    atk: 33,
    speed: 6.1,
    arenaPos: { x: -92, z: 146 },
    sealId: 'seal_demihuman',
    sealName: 'Seal of the Golden Fang',
    sealColor: 0xf5c04e,
    sealHex: '#f5c04e',
    epicDropId: 'kaelen_fangcoat',
    xpReward: 310,
    goldReward: 210,
  },
  boss_malakor: {
    id: 'boss_malakor',
    name: 'Malakor, Corrupted Wyrm',
    title: 'Tyrant of Skyrend Summit',
    zoneId: 'dragon',
    level: 6,
    maxHp: 560,
    atk: 38,
    speed: 4.6,
    arenaPos: { x: 0, z: -118 },
    epicDropId: 'dragonheart_blade',
    xpReward: 480,
    goldReward: 320,
  },
};

export const WING_BOSS_IDS: WingBossId[] = [
  'boss_thaelor',
  'boss_lumeria',
  'boss_khaz9',
  'boss_brogmar',
  'boss_vexar',
  'boss_kaelen',
];

export const ALL_ZONE_IDS: ZoneId[] = [
  'village',
  'elf',
  'fairy',
  'dwarf',
  'giant',
  'demon',
  'demihuman',
  'dragon',
];

const OUTER_ZONES: ZoneDef[] = [
  ZONES.elf,
  ZONES.fairy,
  ZONES.dwarf,
  ZONES.giant,
  ZONES.demon,
  ZONES.demihuman,
  ZONES.dragon,
];

export function getZoneAt(x: number, z: number): ZoneDef {
  if (Math.hypot(x, z) < 42) return ZONES.village;
  let best = ZONES.village;
  let bestD = Infinity;
  for (const zDef of OUTER_ZONES) {
    const d = Math.hypot(x - zDef.center.x, z - zDef.center.z);
    if (d < bestD) {
      bestD = d;
      best = zDef;
    }
  }
  return best;
}

export function pointSegmentDistance(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export function getTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const pondDip = (1 - smoothstep(3.5, 9.5, Math.hypot(x + 22, z - 14))) * -1.35;
  const out = smoothstep(24, 52, r);
  let h =
    out *
      (Math.sin(x * 0.04) * Math.cos(z * 0.04) * 2.1 +
        Math.sin(x * 0.085 + 1.1) * Math.sin(z * 0.075 - 0.6) * 0.95 +
        0.9) +
    pondDip;

  // Dragon Peak Summit (North)
  h += (1 - smoothstep(22, 72, Math.hypot(x, z + 108))) * 15.2;
  h = lerp(h, 15.4, (1 - smoothstep(14, 24, Math.hypot(x, z + 118))) * 0.92);
  h = lerp(h, 12.2, (1 - smoothstep(8, 16, Math.hypot(x, z + 84))) * 0.85);
  // 6 Realm Seal Pedestal terrace
  h = lerp(h, 8.2, (1 - smoothstep(10, 18, Math.hypot(x, z + 68))) * 0.88);

  // Wing 1: Elf Forest & Fairy Glade (West)
  h = lerp(h, 1.4, (1 - smoothstep(16, 32, Math.hypot(x + 92, z + 4))) * 0.85);
  // Thaelor Boss Arena
  h = lerp(h, 1.5, (1 - smoothstep(13, 21, Math.hypot(x + 106, z + 34))) * 0.92);
  // Fairy Glade dreamy gently terraced basin
  const fairyDist = Math.hypot(x + 188, z + 16);
  h = lerp(
    h,
    1.8 + Math.sin(x * 0.05) * Math.cos(z * 0.05) * 0.75,
    (1 - smoothstep(26, 58, fairyDist)) * 0.84,
  );
  // Fairy Crystal Pond gentle dip
  h -= (1 - smoothstep(4.5, 11.5, Math.hypot(x + 182, z + 28))) * 1.15;
  // Lumeria Boss Arena
  h = lerp(h, 2.2, (1 - smoothstep(13, 22, Math.hypot(x + 208, z + 22))) * 0.94);

  // Wing 2: Dwarf Mountains -> Carved Mountain Bridge & Pass -> Giant Peaks (East -> SE)
  const dDist = Math.hypot(x - 92, z + 4);
  h +=
    (1 - smoothstep(14, 48, dDist)) * 6.4 +
    (1 - smoothstep(18, 46, dDist)) *
      smoothstep(12, 24, dDist) *
      (Math.sin(x * 0.16) * Math.cos(z * 0.16) * 2.8 + 1.8);
  // Khaz-9 Boss Arena
  h = lerp(h, 5.8, (1 - smoothstep(13, 22, Math.hypot(x - 108, z + 36))) * 0.92);

  // Giant Peaks snowy alpine massif (connected to Dwarf Mountains)
  const giantDist = Math.hypot(x - 184, z - 54);
  h +=
    (1 - smoothstep(24, 72, giantDist)) * 10.6 +
    (1 - smoothstep(26, 68, giantDist)) *
      smoothstep(18, 34, giantDist) *
      (Math.sin(x * 0.09) * Math.cos(z * 0.09) * 2.2 + 1.4);
  // Giant Peaks central plateau & Brogmar Boss Arena
  h = lerp(h, 11.2, (1 - smoothstep(18, 32, giantDist)) * 0.85);
  h = lerp(h, 12.0, (1 - smoothstep(14, 24, Math.hypot(x - 206, z - 74))) * 0.94);

  // Smooth carved-stone mountain pass & bridge corridor from Dwarf (118, 8) to Giant (160, 40)
  const passDist = pointSegmentDistance(x, z, 112, 4, 168, 44);
  if (passDist < 16) {
    const tBridge = clamp(((x - 112) * 56 + (z - 4) * 40) / (56 * 56 + 40 * 40), 0, 1);
    const bridgeDeckH = lerp(6.6, 11.0, tBridge);
    // Slight chasm dip under the central stone bridge span (tBridge 0.25..0.75) outside deck width
    const isBridgeSpan = tBridge > 0.22 && tBridge < 0.78;
    if (isBridgeSpan && passDist > 5.2) {
      const chasmW = 1 - smoothstep(5.2, 13.5, passDist);
      h = lerp(h, bridgeDeckH - 5.2, chasmW * 0.7);
    } else {
      const deckBlend = 1 - smoothstep(4.2, 8.2, passDist);
      h = lerp(h, bridgeDeckH, deckBlend * 0.95);
    }
  }

  // Wing 3: Demon Wastes -> Obsidian Canyon Gate -> Demi-Human Steppes (South)
  h = lerp(
    h,
    1.1 + Math.sin(x * 0.13) * Math.cos(z * 0.13) * 0.85,
    (1 - smoothstep(18, 44, Math.hypot(x - 66, z - 86))) * 0.78,
  );
  h -= (1 - smoothstep(4, 11, Math.hypot(x - 76, z - 94))) * 1.4;
  // Vexar Boss Arena
  h = lerp(h, 1.4, (1 - smoothstep(13, 22, Math.hypot(x - 86, z - 114))) * 0.94);

  // Demi-Human Steppes golden highland plateau
  const dhDist = Math.hypot(x + 68, z - 122);
  h = lerp(
    h,
    2.6 + Math.sin(x * 0.035) * Math.cos(z * 0.035) * 0.9,
    (1 - smoothstep(26, 60, dhDist)) * 0.85,
  );
  // Kaelen Boss Arena
  h = lerp(h, 2.8, (1 - smoothstep(14, 23, Math.hypot(x + 92, z - 146))) * 0.94);

  // Smooth Obsidian Canyon road between Demon (66, 86) -> Gate (0, 108) -> Demi-Human (-68, 122)
  const canyonDist = Math.min(
    pointSegmentDistance(x, z, 66, 86, 0, 108),
    pointSegmentDistance(x, z, 0, 108, -68, 122),
  );
  if (canyonDist < 12) {
    const roadBlend = 1 - smoothstep(4.5, 11, canyonDist);
    const tWest = clamp((66 - x) / 134, 0, 1);
    h = lerp(h, lerp(1.3, 2.5, tWest), roadBlend * 0.78);
  }

  // Outer world mountain rim
  return h + smoothstep(242, 276, r) * 20.0;
}

export function formatTimeHours(timeHours: number, fastMode: boolean): string {
  const h24 = Math.floor(timeHours) % 24;
  const m = Math.floor((timeHours % 1) * 60);
  const h12 = h24 % 12 || 12;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const label = h24 >= 6 && h24 < 12 ? 'Morning' : h24 >= 12 && h24 < 18 ? 'Afternoon' : h24 >= 18 && h24 < 21 ? 'Dusk' : 'Night';
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period} · ${label}${fastMode ? ' (10x)' : ''}`;
}
