import type { PlayerClassId } from './classes';
import type { GraphicsQuality, TouchControlsMode } from './mobileSettings';
import type { MountId, PetId } from './phase5Data';

export type ItemType = 'weapon' | 'armor' | 'consumable' | 'trophy';
export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface ItemDef {
  id: string;
  name: string;
  type: ItemType;
  rarity: ItemRarity;
  atk?: number;
  def?: number;
  hpBonus?: number;
  heal?: number;
  stamina?: number;
  value?: number;
  bladeColor?: number;
  glowColor?: number;
  armorColor?: number;
  scale?: number;
  desc: string;
}

export interface InventoryEntry {
  itemId: string;
  qty: number;
}

export type ZoneId =
  | 'village'
  | 'elf'
  | 'fairy'
  | 'dwarf'
  | 'giant'
  | 'demon'
  | 'demihuman'
  | 'dragon';

export type WingId = 'hub' | 'nature' | 'forge' | 'chaos' | 'endgame';

export type WingBossId =
  | 'boss_thaelor'
  | 'boss_lumeria'
  | 'boss_khaz9'
  | 'boss_brogmar'
  | 'boss_vexar'
  | 'boss_kaelen';

export type BossId = WingBossId | 'boss_malakor';

export interface ZoneDef {
  id: ZoneId;
  name: string;
  shortName: string;
  subtitle: string;
  wing: WingId;
  center: { x: number; z: number };
  fogTint: number;
  fogTintWeight: number;
  mapColor: string;
  bossId?: BossId;
}

export interface BossDef {
  id: BossId;
  name: string;
  title: string;
  zoneId: ZoneId;
  level: number;
  maxHp: number;
  atk: number;
  speed: number;
  arenaPos: { x: number; z: number };
  sealId?: string;
  sealName?: string;
  sealColor?: number;
  sealHex?: string;
  epicDropId: string;
  xpReward: number;
  goldReward: number;
}

export interface TitleDef {
  id: string;
  name: string;
  source: string;
  colorHex: string;
}

export interface QuestObjective {
  id: string;
  text: string;
  current: number;
  target: number;
  done: boolean;
  targetPos?: { x: number; z: number };
  isBoss?: boolean;
}

export interface QuestDef {
  id: string;
  type: 'Main Story' | 'Side Quest';
  title: string;
  subtitle?: string;
  giver?: string;
  giverNpcId?: string;
  zoneId?: ZoneId;
  act?: number;
  wing?: WingId;
  rewardSummary?: string;
  titleRewardId?: string;
  status: 'available' | 'active' | 'completed';
  stage?: number;
  description: string;
  objectives: QuestObjective[];
}

export interface QuestReward {
  xp?: number;
  gold?: number;
  item?: string;
  itemQty?: number;
  titleId?: string;
}

export interface CompassMarker {
  x: number;
  z: number;
  type: 'main' | 'side' | 'boss';
  label: string;
}

export interface SerializedStats {
  level: number;
  xp: number;
  xpToNext: number;
  gold: number;
  baseMaxHp: number;
  baseMaxStamina: number;
  baseAtk: number;
  hp: number;
  stamina: number;
  mana?: number;
  playerClass?: PlayerClassId;
  weaponId: string;
  armorId: string;
  inventory: InventoryEntry[];
}

export interface SavePayload {
  heroName: string;
  playerClass?: PlayerClassId;
  pos: { x: number; y: number; z: number; yaw: number };
  zoneName: string;
  timeHours: number;
  stats: SerializedStats;
  quests: Record<string, QuestDef>;
  trackedQuestId: string;
  usedPickups: string[];
  discoveredZones?: ZoneId[];
  defeatedBosses?: string[];
  realmSeals?: string[];
  storyFlags?: Record<string, boolean>;
  unlockedTitles?: string[];
  activeTitleId?: string | null;
  unlockedWaystones?: ZoneId[];
  unlockedMounts?: MountId[];
  unlockedPets?: PetId[];
  equippedMountId?: MountId;
  equippedPetId?: PetId | null;
  enemiesSlain?: number;
  playTimeSeconds?: number;
  savedAt?: number;
}

export interface SaveMeta {
  level: number;
  playerClass: PlayerClassId;
  className: string;
  zoneName: string;
  name: string;
  when: string;
  realmSealsCount: number;
  discoveredCount: number;
}

export type CoopTransportMode = 'peerjs' | 'local';
export type CoopConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'host_disconnected'
  | 'error';

export interface NetPlayerState {
  uid: string;
  name: string;
  isHost: boolean;
  playerClass: PlayerClassId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: string;
  level: number;
  hp: number;
  maxHp: number;
  zoneName?: string;
  titleName?: string | null;
  weaponId: string;
  armorId: string;
  mounted?: boolean;
  mountId?: MountId;
  petId?: PetId | null;
  downed?: boolean;
  downedTimer?: number;
  reviveProgress?: number;
  lastSeen?: number;
}

export interface CompanionHUDState {
  id: string;
  name: string;
  title: string;
  playerClass: PlayerClassId;
  hp: number;
  maxHp: number;
  zoneName: string;
  stateLabel: string;
  downed: boolean;
}

export interface RemoteProjectileEvent {
  kind: 'arrow' | 'piercing_arrow' | 'arcane_bolt' | 'fireball' | 'shield_slam';
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface EnemyNetSnapshot {
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp?: number;
  phase?: number;
  dead: boolean;
}

export interface ChatMessage {
  id: number;
  sender: string;
  text: string;
  sys: boolean;
}

export interface DialogueChoice {
  label: string;
  highlight?: boolean;
  onSelect: () => void;
}

export interface DialogueState {
  npcId?: string;
  npcName: string;
  npcRace: string;
  npcTitle: string;
  portraitIcon?: string;
  portraitBg?: string;
  storyTag?: string;
  body: string;
  choices: DialogueChoice[];
}

export type GamePhase =
  | 'TITLE'
  | 'BEDROOM_MORNING'
  | 'BEDROOM_NIGHT'
  | 'TELEPORTING'
  | 'FANTASY_PLAY'
  | 'PAUSED'
  | 'VICTORY'
  | 'DEFEAT';

export interface RunSummary {
  outcome: 'victory' | 'defeat';
  cause?: string;
  level: number;
  enemiesSlain: number;
  questsCompleted: number;
  totalQuests: number;
  gold: number;
  playTimeSeconds: number;
}

export interface HUDSnapshot {
  phase: GamePhase;
  fantasyHudVisible: boolean;
  locationName: string;
  timeDisplay: string;
  simpleObjective: { title: string; text: string } | null;
  trackedQuest: QuestDef | null;
  pointerLocked: boolean;
  canLockPointer: boolean;
  interactPrompt: string | null;
  skipHintVisible: boolean;
  controlsCollapsed: boolean;
  stats: {
    playerClass: PlayerClassId;
    className: string;
    level: number;
    xp: number;
    xpToNext: number;
    hp: number;
    maxHp: number;
    stamina: number;
    maxStamina: number;
    mana: number;
    maxMana: number;
    usesMana: boolean;
    attackPower: number;
    defense: number;
    gold: number;
    potions: number;
    weaponName: string;
    armorName: string;
    weaponAtk: number;
    armorDef: number;
    armorHpBonus: number;
    weaponId: string;
    armorId: string;
    inventory: InventoryEntry[];
  };
  boss: {
    visible: boolean;
    id: string;
    name: string;
    title: string;
    level: number;
    hp: number;
    maxHp: number;
    phase: number;
  };
  world: {
    currentZoneId: ZoneId;
    discoveredZones: ZoneId[];
    unlockedWaystones: ZoneId[];
    defeatedBosses: string[];
    realmSeals: string[];
    playerX: number;
    playerZ: number;
    playerYaw: number;
  };
  mounts: {
    mounted: boolean;
    equippedMountId: MountId;
    unlockedMounts: MountId[];
  };
  pets: {
    equippedPetId: PetId | null;
    unlockedPets: PetId[];
  };
  party: {
    connected: boolean;
    mode: CoopTransportMode;
    status: CoopConnectionStatus;
    statusDetail: string;
    roomCode: string;
    isHost: boolean;
    localUid: string;
    playerName: string;
    maxPlayers: number;
    playerCount: number;
    hostDisconnected: boolean;
    canWarpToHost: boolean;
    modeShort: string;
    modeDesc: string;
    players: Record<string, NetPlayerState>;
    companions: CompanionHUDState[];
    maxAllowedCompanions: number;
  };
  downed: {
    active: boolean;
    timer: number;
    maxTimer: number;
    reviveProgress: number;
  };
  revivingTarget: {
    uid: string;
    name: string;
    progress: number;
  } | null;
  audio: {
    musicEnabled: boolean;
    sfxEnabled: boolean;
  };
  toast: { tag: string; msg: string } | null;
  caption: string | null;
  zoneBanner: { title: string; subtitle: string } | null;
  storyBeat: { actLabel: string; title: string; subtitle: string } | null;
  titles: {
    activeTitleId: string | null;
    activeTitleName: string | null;
    activeTitleColor: string;
    unlockedTitles: string[];
  };
  teleport: { opacity: 0 | number; text: string };
  damageVignette: number;
  lowHpPulse: boolean;
  saveMeta: SaveMeta | null;
  runSummary: RunSummary | null;
  enemiesSlain: number;
  questsMap: Record<string, QuestDef>;
  trackedQuestId: string;
  combat: {
    comboStep: number; // 0..3
    activeAttackLabel: string | null;
    dodgeCooldownPct: number; // 0 = ready, 1 = just dodged
    isDodging: boolean;
    isBlocking: boolean;
    isAiming: boolean;
    parryWindowActive: boolean;
    chargeProgress: number; // 0..1 while holding LMB to charge Heavy
    empoweredTimer: number;
    lockTarget: {
      id: string;
      name: string;
      level: number;
      hp: number;
      maxHp: number;
      screenX: number;
      screenY: number;
      visible: boolean;
    } | null;
  };
  settings: {
    touchMode: TouchControlsMode;
    touchSensitivity: number;
    graphicsQuality: GraphicsQuality;
    touchControlsActive: boolean;
    isMobileDevice: boolean;
  };
}
