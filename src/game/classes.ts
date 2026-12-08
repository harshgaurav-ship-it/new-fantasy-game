export type PlayerClassId = 'swordsman' | 'archer' | 'wizard' | 'tank';

export interface PlayerClassDef {
  id: PlayerClassId;
  name: string;
  shortName: string;
  archetype: string;
  accentHex: string;
  accentColor: number;
  tagline: string;
  // Stat modifiers layered on top of Hero base + equipped gear
  hpBonus: number;
  atkBonus: number;
  defBonus: number;
  moveSpeedMult: number;
  dodgeDistMult: number;
  staggerResist: number;
  usesMana: boolean;
  baseMaxMana: number;
  manaRegen: number;
  // Visual rating bars (1..5) for the Class Selection cards
  ratings: {
    hp: number;
    attack: number;
    defense: number;
    mobility: number;
  };
  // Skill summaries for Class Selection & Pause/HUD dynamic legends
  skills: {
    lightName: string;
    lightDesc: string;
    heavyName: string;
    heavyDesc: string;
    defenseName: string;
    defenseDesc: string;
  };
  hudHints: {
    light: string;
    heavy: string;
    defense: string;
  };
}

export const DEFAULT_PLAYER_CLASS: PlayerClassId = 'swordsman';

export const PLAYER_CLASS_MAP: Record<PlayerClassId, PlayerClassDef> = {
  swordsman: {
    id: 'swordsman',
    name: 'Swordsman',
    shortName: 'Swordsman',
    archetype: 'Balanced Melee',
    accentHex: '#e8c166',
    accentColor: 0xe8c166,
    tagline: 'Master of steel combos, guard-breaking cleaves, and crisp parries.',
    hpBonus: 0,
    atkBonus: 0,
    defBonus: 1,
    moveSpeedMult: 1.0,
    dodgeDistMult: 1.0,
    staggerResist: 0.1,
    usesMana: false,
    baseMaxMana: 0,
    manaRegen: 0,
    ratings: { hp: 3, attack: 4, defense: 3, mobility: 3 },
    skills: {
      lightName: '3-Hit Sword Combo',
      lightDesc: 'Swift horizontal slash, cross riposte, and lunging finisher with glowing blade trails.',
      heavyName: 'Charged Cleave',
      heavyDesc: 'Hold LMB / R to unleash a heavy arc that breaks enemy guard and staggers foes.',
      defenseName: 'Sword Block & Parry',
      defenseDesc: 'Raise blade to cut damage by 70%; time right before impact to parry and counter (+35%).',
    },
    hudHints: {
      light: '3-Hit Combo',
      heavy: 'Charged Cleave',
      defense: 'Block / Parry',
    },
  },
  archer: {
    id: 'archer',
    name: 'Archer',
    shortName: 'Archer',
    archetype: 'High-Mobility Ranged',
    accentHex: '#68d99a',
    accentColor: 0x68d99a,
    tagline: 'Swift marksman firing piercing arrows while kiting foes with ease.',
    hpBonus: -15,
    atkBonus: 2,
    defBonus: 0,
    moveSpeedMult: 1.22,
    dodgeDistMult: 1.28,
    staggerResist: 0.0,
    usesMana: false,
    baseMaxMana: 0,
    manaRegen: 0,
    ratings: { hp: 2, attack: 4, defense: 2, mobility: 5 },
    skills: {
      lightName: 'Quick Shot',
      lightDesc: 'Fires fast 3D arrows with wind trails toward your reticle or locked-on target.',
      heavyName: 'Piercing Fan Volley',
      heavyDesc: 'Hold LMB / R to loose 3 high-crit arrows that pierce straight through enemy lines.',
      defenseName: 'Focused Aim & Backstep',
      defenseDesc: 'Hold RMB to zoom & steady aim; tap RMB while moving backward for a rapid disengage.',
    },
    hudHints: {
      light: 'Quick Arrow',
      heavy: '3-Arrow Volley',
      defense: 'Aim / Backstep',
    },
  },
  wizard: {
    id: 'wizard',
    name: 'Wizard',
    shortName: 'Wizard',
    archetype: 'Arcane Elemental Caster',
    accentHex: '#78b8ff',
    accentColor: 0x78b8ff,
    tagline: 'Channel volatile Mana into homing arcane bolts, fireballs, and wards.',
    hpBonus: -25,
    atkBonus: 5,
    defBonus: 0,
    moveSpeedMult: 1.04,
    dodgeDistMult: 1.06,
    staggerResist: 0.0,
    usesMana: true,
    baseMaxMana: 100,
    manaRegen: 10,
    ratings: { hp: 2, attack: 5, defense: 2, mobility: 3 },
    skills: {
      lightName: 'Arcane Bolt',
      lightDesc: 'Fires homing glowing bolts that burst on impact and restore Mana on hit.',
      heavyName: 'Fireball Nova',
      heavyDesc: 'Hold LMB / R (32 Mana) to hurl an explosive fireball with wide AoE splash damage.',
      defenseName: 'Arcane Ward',
      defenseDesc: 'Hold RMB to conjure a glowing barrier draining Mana on hit; timed parry emits a knockback pulse.',
    },
    hudHints: {
      light: 'Arcane Bolt',
      heavy: 'Fireball (Mana)',
      defense: 'Arcane Ward',
    },
  },
  tank: {
    id: 'tank',
    name: 'Tank / Shield Bearer',
    shortName: 'Shield Bearer',
    archetype: 'Heavy Frontline Guardian',
    accentHex: '#e08a58',
    accentColor: 0xe08a58,
    tagline: 'Unbreakable tower-shield vanguard built to stun packs and hold boss aggro.',
    hpBonus: 45,
    atkBonus: -1,
    defBonus: 5,
    moveSpeedMult: 0.88,
    dodgeDistMult: 0.86,
    staggerResist: 0.65,
    usesMana: false,
    baseMaxMana: 0,
    manaRegen: 0,
    ratings: { hp: 5, attack: 3, defense: 5, mobility: 2 },
    skills: {
      lightName: 'Heavy Warhammer Cleave',
      lightDesc: 'Wide 3-hit crushing combo with heightened stagger and heavy knockback per strike.',
      heavyName: 'Shield Slam Charge',
      heavyDesc: 'Hold LMB / R to lunge and slam the ground, stunning nearby foes and drawing aggro.',
      defenseName: 'Fortress Guard',
      defenseDesc: 'Wide tower-shield stance with minimal stamina drain and a crushing Shield Bash parry.',
    },
    hudHints: {
      light: 'Heavy Cleave',
      heavy: 'Shield Slam',
      defense: 'Fortress Guard',
    },
  },
};

export const PLAYER_CLASS_LIST: PlayerClassDef[] = [
  PLAYER_CLASS_MAP.swordsman,
  PLAYER_CLASS_MAP.archer,
  PLAYER_CLASS_MAP.wizard,
  PLAYER_CLASS_MAP.tank,
];

export function normalizePlayerClass(raw?: string | null): PlayerClassId {
  if (raw === 'swordsman' || raw === 'archer' || raw === 'wizard' || raw === 'tank') {
    return raw;
  }
  return DEFAULT_PLAYER_CLASS;
}

export function getClassDef(id?: string | null): PlayerClassDef {
  return PLAYER_CLASS_MAP[normalizePlayerClass(id)];
}
