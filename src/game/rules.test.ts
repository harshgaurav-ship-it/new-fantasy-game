import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ZONE_IDS,
  BOSS_DEFS,
  getTerrainHeight,
  getZoneAt,
  ITEM_DB,
  normalizeAngle,
  TITLE_DB,
  WING_BOSS_IDS,
  ZONE_CONNECTIONS,
  ZONES,
} from './worldData';
import { PlayerStats } from './playerStats';
import {
  FUNNY_SIDE_QUEST_IDS,
  QuestManager,
  SIDE_QUEST_REWARDS,
  WING_STORY_QUEST_IDS,
  type StoryBeatPayload,
} from './questManager';
import { SAVE_KEY, SaveManager } from './saveManager';
import { getClassDef, normalizePlayerClass, PLAYER_CLASS_LIST } from './classes';
import {
  BOSS_HP_SCALE_PER_EXTRA_PLAYER,
  COMPANION_ROSTER,
  computeMaxAllowedCompanions,
  computeScaledBossMaxHp,
  derivePeerRoomId,
  getCompanionTemplate,
  MAX_PARTY_PLAYERS,
  PARTY_CALLOUTS,
  sanitizeRoomCode,
} from './coopRules';
import {
  clampTouchSensitivity,
  computeVirtualJoystickVector,
  getDefaultGraphicsQuality,
  GRAPHICS_PRESETS,
  loadMobileSettings,
  normalizeGraphicsQuality,
  normalizeTouchMode,
  resolveTouchControlsActive,
  saveMobileSettings,
  SETTINGS_STORAGE_KEY,
} from './mobileSettings';
import {
  canFastTravelToWaystone,
  computeMountedMoveSpeed,
  evaluatePhase5Unlocks,
  getPetPassiveBonuses,
  MOUNT_LIST,
  PET_LIST,
  WAYSTONE_DEFS,
  WAYSTONE_LIST,
} from './phase5Data';
import {
  ATTACK_SPECS,
  BLOCK_DAMAGE_MULT,
  BLOCK_PARRY_WINDOW,
  BLOCK_STAMINA_COST,
  COMBO_RESET_WINDOW,
  computeAttackDamage,
  createCombatActionState,
  DODGE_COOLDOWN,
  DODGE_IFRAME_DURATION,
  DODGE_STAMINA_COST,
  EMPOWERED_COUNTER_MULT,
  evaluateIncomingHitDefense,
  evaluateIncomingHitWithDodge,
  getAttackSpecsForClass,
  isEnemyInSweptArc,
  PARRY_STAMINA_REFUND,
  selectLockOnTarget,
  selectSoftAttackTarget,
  setBlockingState,
  stepCombatActionState,
  TANK_BLOCK_DAMAGE_MULT,
  TANK_BLOCK_STAMINA_COST,
  TANK_PARRY_STAGGER_DURATION,
  tryStartAttack,
  tryStartDodge,
  WIZARD_FIREBALL_MANA_COST,
  WIZARD_WARD_MANA_COST,
} from './combatRules';

test('getZoneAt identifies all eight connected realms and wing border transitions accurately', () => {
  assert.equal(ALL_ZONE_IDS.length, 8);
  assert.equal(ZONE_CONNECTIONS.length, 7);

  // All 8 zone centers
  assert.equal(getZoneAt(0, 0).id, 'village');
  assert.equal(getZoneAt(-92, -4).id, 'elf');
  assert.equal(getZoneAt(-188, -16).id, 'fairy');
  assert.equal(getZoneAt(92, -4).id, 'dwarf');
  assert.equal(getZoneAt(184, 54).id, 'giant');
  assert.equal(getZoneAt(66, 86).id, 'demon');
  assert.equal(getZoneAt(-68, 122).id, 'demihuman');
  assert.equal(getZoneAt(0, -108).id, 'dragon');

  // Wing 1 border: Elf Forest -> Vine Archway (-140, -10) -> Fairy Glade
  assert.equal(getZoneAt(-125, -8).id, 'elf');
  assert.equal(getZoneAt(-158, -12).id, 'fairy');

  // Wing 2 border: Dwarf Mountains -> Stone Bridge -> Giant Peaks
  assert.equal(getZoneAt(118, 8).id, 'dwarf');
  assert.equal(getZoneAt(162, 40).id, 'giant');

  // Wing 3 border: Demon Wastes -> Obsidian Canyon Gate (0, 108) -> Demi-Human Steppes
  assert.equal(getZoneAt(36, 98).id, 'demon');
  assert.equal(getZoneAt(-32, 114).id, 'demihuman');
});

test('getTerrainHeight elevates Dragon Peak and Giant Peaks above Elderbrook Village and dips ponds', () => {
  const villageY = getTerrainHeight(0, 0);
  const summitY = getTerrainHeight(0, -116);
  const giantY = getTerrainHeight(184, 54);
  const villagePondY = getTerrainHeight(-22, 14);
  const fairyPondY = getTerrainHeight(-176, 6);
  assert.ok(summitY > villageY + 10, `Expected summit (${summitY}) to be much higher than village (${villageY})`);
  assert.ok(giantY > villageY + 5, `Expected Giant Peaks (${giantY}) to be elevated above village (${villageY})`);
  assert.ok(villagePondY < villageY - 0.5, `Expected village pond (${villagePondY}) to dip below village (${villageY})`);
  assert.ok(fairyPondY < getTerrainHeight(-188, -16), `Expected Fairy crystal pond (${fairyPondY}) to dip below glade ground`);
});

test('normalizeAngle keeps angles within [-PI, PI]', () => {
  const a = normalizeAngle(Math.PI * 3.5);
  assert.ok(a >= -Math.PI && a <= Math.PI);
  assert.ok(Math.abs(a - -Math.PI / 2) < 1e-6);
});

test('PlayerStats leveling, equipment bonuses, potions, and serialization roundtrip', () => {
  let leveledTo = 0;
  let lastWeapon = '';
  const stats = new PlayerStats(
    (lv) => {
      leveledTo = lv;
    },
    (w) => {
      lastWeapon = w.id;
    },
  );

  assert.equal(stats.level, 1);
  assert.equal(stats.attackPower, 8 + (ITEM_DB.iron_sword.atk ?? 0));
  assert.equal(stats.getPotionCount(), 3);

  stats.addItem('stariron_sword', 1);
  stats.addItem('dwarf_plate', 1);
  stats.useItem('stariron_sword');
  stats.useItem('dwarf_plate');
  assert.equal(lastWeapon, 'stariron_sword');
  assert.equal(stats.attackPower, 8 + (ITEM_DB.stariron_sword.atk ?? 0));
  assert.equal(stats.maxHp, 100 + (ITEM_DB.dwarf_plate.hpBonus ?? 0));

  const taken = stats.takeDamage(40);
  assert.equal(taken, Math.max(2, Math.round(40 - stats.defense * 0.75)));
  const hpBeforePotion = stats.hp;
  const potMsg = stats.useQuickPotion();
  assert.ok(potMsg?.includes('Health Potion'));
  assert.ok(stats.hp > hpBeforePotion);
  assert.equal(stats.getPotionCount(), 2);

  const didLevel = stats.gainXP(250);
  assert.equal(didLevel, true);
  assert.ok(leveledTo >= 2);
  assert.equal(stats.hp, stats.maxHp);

  const serialized = stats.serialize();
  const restored = new PlayerStats(
    () => {},
    () => {},
  );
  restored.deserialize(serialized);
  assert.equal(restored.level, stats.level);
  assert.equal(restored.equippedWeapon.id, 'stariron_sword');
  assert.equal(restored.equippedArmor.id, 'dwarf_plate');
  assert.equal(restored.getPotionCount(), 2);
});

test('QuestManager advances Main Story through all stages and completes Side Quests', () => {
  const notifications: string[] = [];
  const rewards: Array<{ xp?: number; gold?: number; item?: string }> = [];
  const qm = new QuestManager(
    (tag, msg) => notifications.push(`${tag}: ${msg}`),
    (r) => rewards.push(r),
  );

  assert.equal(qm.getNPCMarkerState('rowan'), '!');
  qm.advanceMainAfterRowan();
  assert.equal(qm.getQuest('main_summoning')?.stage, 1);
  assert.equal(qm.getCompassMarkers().length, 3);

  qm.markMainEnvoyConsulted('consult_elf');
  qm.markMainEnvoyConsulted('consult_dwarf');
  qm.markMainEnvoyConsulted('consult_demon');
  assert.equal(qm.getQuest('main_summoning')?.stage, 2);
  assert.equal(qm.getNPCMarkerState('aurelion'), '!');

  qm.advanceMainToBoss();
  assert.equal(qm.getQuest('main_summoning')?.stage, 3);
  assert.equal(qm.getCompassMarkers()[0]?.type, 'boss');

  qm.acceptSideQuest('side_moonpetals');
  assert.equal(qm.getQuest('side_moonpetals')?.status, 'active');
  qm.incrementObjective('side_moonpetals', 'collect_moonpetals', 1);
  qm.incrementObjective('side_moonpetals', 'collect_moonpetals', 2);
  assert.equal(qm.isReadyToTurnIn('side_moonpetals'), true);
  assert.equal(qm.getNPCMarkerState('lyra'), '?');
  qm.completeSideQuest('side_moonpetals');
  assert.equal(qm.getQuest('side_moonpetals')?.status, 'completed');
  assert.ok(rewards.some((r) => r.item === 'silverleaf_blade'));

  qm.onBossDefeated();
  assert.equal(qm.getQuest('main_summoning')?.status, 'completed');
  assert.equal(qm.getCompletedCount(), 2);
  assert.ok(notifications.length > 0);
});

test('SaveManager saves, reads metadata, and reloads state cleanly', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  assert.equal(SaveManager.getMeta(mockStorage), null);
  const stats = new PlayerStats(
    () => {},
    () => {},
  );
  stats.gainXP(100);
  const qm = new QuestManager(
    () => {},
    () => {},
  );
  const ok = SaveManager.save(
    {
      heroName: 'Aria',
      pos: { x: 12, y: 1, z: -8, yaw: 1.2 },
      zoneName: ZONES.elf.name,
      timeHours: 14.5,
      stats: stats.serialize(),
      quests: qm.serialize(),
      trackedQuestId: qm.trackedQuestId,
      usedPickups: ['mp1'],
      enemiesSlain: 4,
    },
    mockStorage,
  );
  assert.equal(ok, true);
  const meta = SaveManager.getMeta(mockStorage);
  assert.equal(meta?.name, 'Aria');
  assert.equal(meta?.level, 2);
  assert.equal(meta?.zoneName, 'Elf Forest');

  const loaded = SaveManager.load(mockStorage);
  assert.equal(loaded?.usedPickups[0], 'mp1');
  assert.equal(loaded?.enemiesSlain, 4);
});

test('Combat 3-hit light combo chains cleanly, emits frame-accurate swept arc windows, and resets after timeout', () => {
  const state = createCombatActionState();

  const s1 = tryStartAttack(state, 'light', 100);
  assert.equal(s1.started?.kind, 'light1');
  assert.equal(s1.staminaSpent, ATTACK_SPECS.light1.staminaCost);
  assert.equal(state.comboCount, 1);

  // Before activeStart -> no active sweep
  const windup = stepCombatActionState(state, ATTACK_SPECS.light1.activeStart * 0.5);
  assert.equal(windup.activeSweep, null);

  // During active frames -> activeSweep returned with valid angles
  const active = stepCombatActionState(state, ATTACK_SPECS.light1.activeStart + 0.03);
  assert.equal(active.activeSweep?.spec.kind, 'light1');

  // After activeEnd -> no active sweep
  stepCombatActionState(state, ATTACK_SPECS.light1.activeEnd);
  const recovery = stepCombatActionState(state, 0.02);
  assert.equal(recovery.activeSweep, null);

  // Chain into light2 near end of recovery
  stepCombatActionState(state, ATTACK_SPECS.light1.duration);
  const s2 = tryStartAttack(state, 'light', 100);
  assert.equal(s2.started?.kind, 'light2');
  assert.equal(state.comboCount, 2);

  // Chain into light3 Lunging Finisher (staggers enemies)
  stepCombatActionState(state, ATTACK_SPECS.light2.duration);
  const s3 = tryStartAttack(state, 'light', 100);
  assert.equal(s3.started?.kind, 'light3');
  assert.equal(s3.started?.staggersEnemy, true);
  assert.equal(state.comboCount, 3);

  // Let finisher finish and combo window expire -> comboCount resets to 0
  stepCombatActionState(state, ATTACK_SPECS.light3.duration + 0.01);
  stepCombatActionState(state, COMBO_RESET_WINDOW + 0.05);
  assert.equal(state.comboCount, 0);
});

test('Swept arc hit detection matches blade direction, range, point-blank, and 360 finisher', () => {
  // Player at origin facing +Z (yaw = 0), swinging right-to-center [1.2 .. 0.0]
  // Enemy directly ahead (+Z, relAngle = 0) at 2.8m -> HIT
  assert.equal(isEnemyInSweptArc(0, 0, 0, 0, 2.8, 0.8, 3.6, 1.2, 0.0), true);

  // Enemy far to the left (-X, relAngle = -PI/2) at 2.8m during right-side sweep [1.2 .. 0.4] -> MISS
  assert.equal(isEnemyInSweptArc(0, 0, 0, -2.8, 0, 0.5, 3.6, 1.2, 0.4), false);

  // Enemy behind player (-Z) at 3.2m during front arc -> MISS
  assert.equal(isEnemyInSweptArc(0, 0, 0, 0, -3.2, 0.6, 3.6, 1.35, -1.35), false);

  // Enemy beyond weapon range -> MISS
  assert.equal(isEnemyInSweptArc(0, 0, 0, 0, 6.5, 0.6, 3.6, 1.35, -1.35), false);

  // Point-blank enemy right against hero's chest -> HIT
  assert.equal(isEnemyInSweptArc(0, 0, 0, -0.4, -0.6, 0.7, 3.6, 1.2, 0.5), true);

  // Full 360-degree Lunging Finisher hits enemy behind within range -> HIT
  assert.equal(isEnemyInSweptArc(0, 0, 0, 0, -3.2, 0.6, 4.25, -Math.PI, Math.PI), true);
});

test('Heavy Charged Cleave gates on stamina, breaks guard, fires heavy impact, and scales with Empowered Counter', () => {
  const state = createCombatActionState();
  const blocked = tryStartAttack(state, 'heavy', ATTACK_SPECS.heavy.staminaCost - 1);
  assert.equal(blocked.started, null);

  const started = tryStartAttack(state, 'heavy', 100);
  assert.equal(started.started?.kind, 'heavy');
  assert.equal(started.started?.staggersEnemy, true);
  assert.equal(started.started?.breaksGuard, true);

  const stepWindup = stepCombatActionState(state, ATTACK_SPECS.heavy.activeStart - 0.02);
  assert.equal(stepWindup.heavyImpactJustLanded, false);

  const stepActive = stepCombatActionState(state, 0.04);
  assert.equal(stepActive.heavyImpactJustLanded, true);
  assert.equal(stepActive.activeSweep?.spec.kind, 'heavy');

  const normalHit = computeAttackDamage(20, ATTACK_SPECS.heavy, false, 0.5, 0.99);
  const empoweredHit = computeAttackDamage(20, ATTACK_SPECS.heavy, true, 0.5, 0.99);
  assert.equal(normalHit.isCrit, false);
  assert.equal(empoweredHit.damage, Math.round(20 * ATTACK_SPECS.heavy.damageMult * EMPOWERED_COUNTER_MULT));
  assert.ok(empoweredHit.damage > normalHit.damage);
});

test('Block and Timed Parry cancel recovery, negate damage on parry, and reduce damage on sustained block', () => {
  const state = createCombatActionState();

  // Start light1 and advance past activeEnd into recovery
  tryStartAttack(state, 'light', 100);
  stepCombatActionState(state, ATTACK_SPECS.light1.activeEnd + 0.02);
  assert.ok(state.activeAttack);

  // Raising guard during recovery cancels swing and opens Parry window
  const raised = setBlockingState(state, true, 100);
  assert.equal(raised.justRaisedGuard, true);
  assert.equal(state.activeAttack, null);
  assert.equal(state.isBlocking, true);
  assert.ok(state.parryWindowTimer > 0);

  // Incoming hit inside Parry window -> Parry (0 damage, stamina refund, Empowered Counter)
  const parryRes = evaluateIncomingHitDefense(state, 100);
  assert.equal(parryRes.outcome, 'parry');
  assert.equal(parryRes.damageMult, 0);
  assert.equal(parryRes.staminaRefund, PARRY_STAMINA_REFUND);
  assert.ok(state.empoweredTimer > 0);

  // Re-raise guard and let parry window expire -> standard Block (70% damage reduction)
  setBlockingState(state, false, 100);
  setBlockingState(state, true, 100);
  stepCombatActionState(state, BLOCK_PARRY_WINDOW + 0.02);
  assert.equal(state.isBlocking, true);
  assert.equal(state.parryWindowTimer, 0);

  const blockRes = evaluateIncomingHitDefense(state, 100);
  assert.equal(blockRes.outcome, 'block');
  assert.equal(blockRes.damageMult, BLOCK_DAMAGE_MULT);
  assert.equal(blockRes.staminaCost, BLOCK_STAMINA_COST);

  // If stamina is too low to block, hit breaks through
  const guardBroken = evaluateIncomingHitDefense(state, BLOCK_STAMINA_COST - 2);
  assert.equal(guardBroken.outcome, 'hit');
  assert.equal(guardBroken.damageMult, 1.0);
});

test('Dodge Roll cancels attack recovery, grants i-frames, and triggers Perfect Dodge once per roll', () => {
  const state = createCombatActionState();
  tryStartAttack(state, 'heavy', 100);
  assert.ok(state.activeAttack);

  const dodge = tryStartDodge(state, 3, 4, 100);
  assert.equal(dodge.started, true);
  assert.equal(dodge.staminaSpent, DODGE_STAMINA_COST);
  assert.equal(state.activeAttack, null); // canceled recovery
  assert.ok(Math.abs(Math.hypot(state.dodgeDirX, state.dodgeDirZ) - 1) < 1e-6);

  const firstEvade = evaluateIncomingHitWithDodge(state);
  assert.equal(firstEvade.evaded, true);
  assert.equal(firstEvade.perfectDodge, true);
  assert.ok(state.empoweredTimer > 0);

  // Second hit in same roll still evaded but does not re-trigger Perfect Dodge
  const secondEvade = evaluateIncomingHitWithDodge(state);
  assert.equal(secondEvade.evaded, true);
  assert.equal(secondEvade.perfectDodge, false);

  // After i-frames expire, incoming hits connect
  stepCombatActionState(state, DODGE_IFRAME_DURATION + 0.02);
  const afterIframes = evaluateIncomingHitWithDodge(state);
  assert.equal(afterIframes.evaded, false);

  // Cooldown prevents instant re-dodge until elapsed
  const blockedRedodge = tryStartDodge(state, 0, 1, 100);
  assert.equal(blockedRedodge.started, false);
  stepCombatActionState(state, DODGE_COOLDOWN);
  const allowedRedodge = tryStartDodge(state, 0, 1, 100);
  assert.equal(allowedRedodge.started, true);
});

test('Soft-target magnetism and Lock-On select front-most enemies and toggle cleanly', () => {
  const enemies = [
    { id: 'far', x: 0, z: -12, radius: 1 },
    { id: 'front', x: 0.4, z: -3.5, radius: 1 },
    { id: 'behind', x: 0, z: 3.5, radius: 1 },
  ];

  // Player facing -Z (yaw = PI)
  const soft = selectSoftAttackTarget(0, 0, Math.PI, enemies);
  assert.equal(soft?.target.id, 'front');

  // Camera yaw = 0 looks along -Z
  const locked = selectLockOnTarget(0, 0, 0, enemies, null);
  assert.equal(locked?.id, 'front');

  // Pressing lock-on while already locked toggles off
  const unlocked = selectLockOnTarget(0, 0, 0, enemies, locked?.id ?? null);
  assert.equal(unlocked, null);
});

test('Starter classes normalize safely and preserve level, XP, gold, and inventory when switching', () => {
  assert.equal(PLAYER_CLASS_LIST.length, 4);
  assert.equal(normalizePlayerClass('wizard'), 'wizard');
  assert.equal(normalizePlayerClass('archer'), 'archer');
  assert.equal(normalizePlayerClass('tank'), 'tank');
  assert.equal(normalizePlayerClass('swordsman'), 'swordsman');
  assert.equal(normalizePlayerClass(undefined), 'swordsman');
  assert.equal(normalizePlayerClass('unknown_legacy'), 'swordsman');

  let visualClass = '';
  const stats = new PlayerStats(
    () => {},
    (_w, _a, cls) => {
      visualClass = cls;
    },
  );
  stats.gainXP(120); // Level 2+
  stats.gold = 145;
  stats.addItem('stariron_sword', 1);
  const levelBefore = stats.level;
  const xpBefore = stats.xp;
  const invLenBefore = stats.inventory.length;

  // Switch to Tank: +45 HP & +5 DEF, no Mana
  stats.setPlayerClass('tank', true);
  assert.equal(visualClass, 'tank');
  assert.equal(stats.level, levelBefore);
  assert.equal(stats.xp, xpBefore);
  assert.equal(stats.gold, 145);
  assert.equal(stats.inventory.length, invLenBefore);
  const tankDef = getClassDef('tank');
  assert.equal(stats.maxHp, stats.baseMaxHp + tankDef.hpBonus);
  assert.equal(stats.maxMana, 0);

  // Switch to Wizard: Mana bar unlocked, passive Mana regen works
  stats.setPlayerClass('wizard', true);
  assert.equal(stats.classDef.usesMana, true);
  const expectedMaxMana = 100 + (stats.level - 1) * 12;
  assert.equal(stats.maxMana, expectedMaxMana);
  assert.equal(stats.mana, expectedMaxMana);
  assert.equal(stats.spendMana(WIZARD_FIREBALL_MANA_COST), true);
  assert.equal(stats.mana, expectedMaxMana - WIZARD_FIREBALL_MANA_COST);
  stats.update(2.0, false, false);
  assert.ok(
    stats.mana > expectedMaxMana - WIZARD_FIREBALL_MANA_COST,
    'Wizard Mana should regenerate over time',
  );

  // Switch to Archer: mobility bonus & higher base ATK than Swordsman
  stats.setPlayerClass('archer', true);
  assert.equal(stats.classDef.usesMana, false);
  assert.ok(stats.classDef.moveSpeedMult > 1.15);
  assert.ok(stats.classDef.dodgeDistMult > 1.2);
});

test('Wizard Fireball Mana gating, Arcane Ward parry pulse, and Tank Fortress Guard defense rules', () => {
  const wizState = createCombatActionState();
  // Fireball fails if Mana < 32
  const lowMana = tryStartAttack(wizState, 'heavy', 100, 'wizard', WIZARD_FIREBALL_MANA_COST - 5);
  assert.equal(lowMana.started, null);
  assert.equal(lowMana.notEnoughMana, true);

  // Fireball succeeds with sufficient Mana and spends WIZARD_FIREBALL_MANA_COST
  const castFireball = tryStartAttack(wizState, 'heavy', 100, 'wizard', 100);
  assert.equal(castFireball.started?.kind, 'heavy');
  assert.equal(castFireball.manaSpent, WIZARD_FIREBALL_MANA_COST);

  // Wizard Arcane Ward parry releases knockback pulse
  const wardState = createCombatActionState();
  setBlockingState(wardState, true, 100, 'wizard', 50);
  const wardParry = evaluateIncomingHitDefense(wardState, 100, 'wizard', 50);
  assert.equal(wardParry.outcome, 'parry');
  assert.equal(wardParry.triggersWardPulse, true);
  assert.equal(wardParry.damageMult, 0);

  // Expired parry window -> Arcane Ward drains Mana to mitigate 85% damage
  setBlockingState(wardState, false, 100, 'wizard', 50);
  setBlockingState(wardState, true, 100, 'wizard', 50);
  stepCombatActionState(wardState, 0.35);
  const wardBlock = evaluateIncomingHitDefense(wardState, 100, 'wizard', 50);
  assert.equal(wardBlock.outcome, 'block');
  assert.equal(wardBlock.manaCost, WIZARD_WARD_MANA_COST);
  assert.equal(wardBlock.damageMult, 0.15);

  // Tank Fortress Guard: low stamina cost, 85% DR, and extended 2.1s Shield Bash parry stagger
  const tankState = createCombatActionState();
  assert.equal(getAttackSpecsForClass('tank').heavy.label, 'Shield Slam');
  setBlockingState(tankState, true, 100, 'tank', 0);
  const tankParry = evaluateIncomingHitDefense(tankState, 100, 'tank', 0);
  assert.equal(tankParry.outcome, 'parry');
  assert.equal(tankParry.parryStaggerDuration, TANK_PARRY_STAGGER_DURATION);

  setBlockingState(tankState, false, 100, 'tank', 0);
  setBlockingState(tankState, true, 100, 'tank', 0);
  stepCombatActionState(tankState, 0.4);
  const tankBlock = evaluateIncomingHitDefense(tankState, 100, 'tank', 0);
  assert.equal(tankBlock.outcome, 'block');
  assert.equal(tankBlock.damageMult, TANK_BLOCK_DAMAGE_MULT);
  assert.equal(tankBlock.staminaCost, TANK_BLOCK_STAMINA_COST);
});

test('SaveManager persists playerClass and gracefully defaults legacy saves to Swordsman', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  const stats = new PlayerStats(() => {}, () => {});
  stats.setPlayerClass('wizard', true);
  const qm = new QuestManager(() => {}, () => {});

  SaveManager.save(
    {
      heroName: 'Lyra',
      pos: { x: 0, y: 1, z: 0, yaw: 0 },
      zoneName: ZONES.village.name,
      timeHours: 10,
      stats: stats.serialize(),
      quests: qm.serialize(),
      trackedQuestId: qm.trackedQuestId,
      usedPickups: [],
      enemiesSlain: 2,
    },
    mockStorage,
  );

  const meta = SaveManager.getMeta(mockStorage);
  assert.equal(meta?.playerClass, 'wizard');
  assert.equal(meta?.className, 'Wizard');
  const loaded = SaveManager.load(mockStorage);
  assert.equal(loaded?.playerClass, 'wizard');

  // Legacy save without playerClass field should default cleanly to swordsman
  const raw = JSON.parse(map.get(SAVE_KEY)!);
  delete raw.playerClass;
  delete raw.stats.playerClass;
  map.set(SAVE_KEY, JSON.stringify(raw));

  const legacyMeta = SaveManager.getMeta(mockStorage);
  assert.equal(legacyMeta?.playerClass, 'swordsman');
  assert.equal(legacyMeta?.className, 'Swordsman');
  const legacyLoaded = SaveManager.load(mockStorage);
  assert.equal(legacyLoaded?.playerClass, 'swordsman');
});

test('All six Wing Bosses and Malakor define valid zones, unique Realm Seals, and Epic Gear drops in ITEM_DB', () => {
  assert.equal(WING_BOSS_IDS.length, 6);
  const seals = new Set<string>();
  const zones = new Set<string>();
  for (const id of WING_BOSS_IDS) {
    const def = BOSS_DEFS[id];
    assert.ok(def, `Missing BOSS_DEFS entry for ${id}`);
    assert.ok(ZONES[def.zoneId], `Invalid zoneId ${def.zoneId} for ${id}`);
    assert.equal(
      getZoneAt(def.arenaPos.x, def.arenaPos.z).id,
      def.zoneId,
      `Boss ${id} arena (${def.arenaPos.x},${def.arenaPos.z}) should fall inside ${def.zoneId}`,
    );
    assert.ok(def.sealId && !seals.has(def.sealId), `Duplicate or missing sealId on ${id}`);
    seals.add(def.sealId);
    zones.add(def.zoneId);
    const drop = ITEM_DB[def.epicDropId];
    assert.ok(drop, `Missing epicDropId ${def.epicDropId} in ITEM_DB`);
    assert.equal(drop.rarity, 'epic', `Wing Boss drop ${drop.id} should have epic rarity`);
  }
  assert.equal(seals.size, 6);
  assert.equal(zones.size, 6);

  // Endgame Malakor
  assert.equal(BOSS_DEFS.boss_malakor.zoneId, 'dragon');
  assert.equal(getZoneAt(BOSS_DEFS.boss_malakor.arenaPos.x, BOSS_DEFS.boss_malakor.arenaPos.z).id, 'dragon');
});

test('SaveManager persists discoveredZones, defeatedBosses, and realmSeals with Phase 1 backward compatibility', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  const stats = new PlayerStats(() => {}, () => {});
  const qm = new QuestManager(() => {}, () => {});

  SaveManager.save(
    {
      heroName: 'Aethel',
      pos: { x: -188, y: 1, z: -16, yaw: 0 },
      zoneName: ZONES.fairy.name,
      timeHours: 18,
      stats: stats.serialize(),
      quests: qm.serialize(),
      trackedQuestId: qm.trackedQuestId,
      usedPickups: [],
      discoveredZones: ['village', 'elf', 'fairy'],
      defeatedBosses: ['boss_thaelor', 'boss_lumeria'],
      realmSeals: ['seal_elf', 'seal_fairy'],
      enemiesSlain: 12,
    },
    mockStorage,
  );

  const meta = SaveManager.getMeta(mockStorage);
  assert.equal(meta?.discoveredCount, 3);
  assert.equal(meta?.realmSealsCount, 2);

  const loaded = SaveManager.load(mockStorage);
  assert.deepEqual(loaded?.discoveredZones, ['village', 'elf', 'fairy']);
  assert.deepEqual(loaded?.defeatedBosses, ['boss_thaelor', 'boss_lumeria']);
  assert.deepEqual(loaded?.realmSeals, ['seal_elf', 'seal_fairy']);

  // Phase 1 legacy save without Phase 2A fields should default cleanly
  const raw = JSON.parse(map.get(SAVE_KEY)!);
  delete raw.discoveredZones;
  delete raw.defeatedBosses;
  delete raw.realmSeals;
  map.set(SAVE_KEY, JSON.stringify(raw));

  const legacyMeta = SaveManager.getMeta(mockStorage);
  assert.equal(legacyMeta?.discoveredCount, 1);
  assert.equal(legacyMeta?.realmSealsCount, 0);
  const legacyLoaded = SaveManager.load(mockStorage);
  assert.deepEqual(legacyLoaded?.discoveredZones, ['village']);
  assert.deepEqual(legacyLoaded?.defeatedBosses, []);
  assert.deepEqual(legacyLoaded?.realmSeals, []);
});

test('Phase 2B 3-Act Main Story progresses through all Three Wings in any order to Act III & Hero of Aethelgaard', () => {
  const beats: StoryBeatPayload[] = [];
  const rewards: Array<{ xp?: number; gold?: number; item?: string; titleId?: string }> = [];
  const qm = new QuestManager(
    () => {},
    (r) => rewards.push(r),
    undefined,
    (b) => beats.push(b),
  );

  // Act I start
  assert.equal(qm.getQuest('main_summoning')?.act, 1);
  assert.equal(qm.getNPCMarkerState('rowan'), '!');
  qm.advanceMainAfterRowan();
  assert.equal(qm.getQuest('main_summoning')?.act, 2);
  assert.equal(beats[0]?.title, 'Unite the Three Wings');
  for (const wId of WING_STORY_QUEST_IDS) {
    assert.equal(qm.getQuest(wId)?.status, 'active');
  }
  assert.equal(qm.getNPCMarkerState('lyra'), '!');
  assert.equal(qm.getNPCMarkerState('balin'), '!');
  assert.equal(qm.getNPCMarkerState('nyx'), '!');

  // Play Act II Wings in reverse order: Wing III -> Wing I -> Wing II
  qm.markWingLeaderSpoken('chaos');
  qm.onWingBossDefeated('boss_vexar');
  assert.equal(qm.getQuest('main_wing_chaos')?.status, 'active');
  qm.onWingBossDefeated('boss_kaelen');
  assert.equal(qm.getQuest('main_wing_chaos')?.status, 'completed');
  assert.equal(qm.getQuest('main_summoning')?.act, 2);

  qm.markWingLeaderSpoken('nature');
  qm.onWingBossDefeated('boss_thaelor');
  qm.onWingBossDefeated('boss_lumeria');
  assert.equal(qm.getQuest('main_wing_nature')?.status, 'completed');

  qm.markWingLeaderSpoken('forge');
  qm.onWingBossDefeated('boss_khaz9');
  qm.onWingBossDefeated('boss_brogmar');
  assert.equal(qm.getQuest('main_wing_forge')?.status, 'completed');

  // All 3 Wings united -> Act III unlocked automatically
  assert.equal(qm.getQuest('main_summoning')?.stage, 2);
  assert.equal(qm.getQuest('main_summoning')?.act, 3);
  assert.equal(qm.getNPCMarkerState('aurelion'), '!');
  assert.ok(beats.some((b) => b.actLabel.includes('ACT III')));

  // Finale -> Hero of Aethelgaard title awarded
  qm.advanceMainToBoss();
  assert.equal(qm.getQuest('main_summoning')?.stage, 3);
  qm.onBossDefeated();
  assert.equal(qm.getQuest('main_summoning')?.status, 'completed');
  assert.ok(rewards.some((r) => r.titleId === 'title_hero_aethelgaard'));
  assert.ok(TITLE_DB.title_hero_aethelgaard);
});

test('All 12 Phase 2B funny side quests cover all 8 zones, valid Titles & items, and complete cleanly', () => {
  assert.equal(FUNNY_SIDE_QUEST_IDS.length, 12);
  const rewards: Array<{ xp?: number; gold?: number; item?: string; titleId?: string }> = [];
  const qm = new QuestManager(
    () => {},
    (r) => rewards.push(r),
  );

  const coveredZones = new Set<string>();
  const awardedTitles = new Set<string>();

  for (const sqId of FUNNY_SIDE_QUEST_IDS) {
    const q = qm.getQuest(sqId);
    assert.ok(q, `Missing funny side quest ${sqId}`);
    assert.equal(q.type, 'Side Quest');
    assert.ok(q.zoneId && ZONES[q.zoneId], `Invalid zoneId ${q.zoneId} on ${sqId}`);
    coveredZones.add(q.zoneId);
    assert.ok(q.giverNpcId, `Missing giverNpcId on ${sqId}`);

    const rewardDef = SIDE_QUEST_REWARDS[sqId];
    assert.ok(rewardDef, `Missing SIDE_QUEST_REWARDS entry for ${sqId}`);
    assert.ok(rewardDef.titleId && TITLE_DB[rewardDef.titleId], `Invalid titleId ${rewardDef.titleId} on ${sqId}`);
    if (rewardDef.item) {
      assert.ok(ITEM_DB[rewardDef.item], `Invalid reward item ${rewardDef.item} on ${sqId}`);
    }

    // Verify marker lifecycle: ! -> ?dim -> ? -> null
    assert.equal(qm.getNPCMarkerState(q.giverNpcId), '!');
    qm.acceptSideQuest(sqId);
    assert.equal(qm.getNPCMarkerState(q.giverNpcId), '?dim');

    const obj0 = q.objectives[0];
    qm.incrementObjective(sqId, obj0.id, obj0.target);
    assert.equal(qm.isReadyToTurnIn(sqId), true);
    assert.equal(qm.getNPCMarkerState(q.giverNpcId), '?');

    qm.completeSideQuest(sqId);
    assert.equal(qm.getQuest(sqId)?.status, 'completed');
    assert.equal(qm.getNPCMarkerState(q.giverNpcId), null);
    awardedTitles.add(rewardDef.titleId);
  }

  assert.equal(coveredZones.size, 8, 'All 8 zones must have at least one Phase 2B funny side quest');
  assert.equal(awardedTitles.size, 12, 'Each of the 12 funny side quests must grant a unique Title');
  assert.equal(qm.getFunnySideQuestsCompletedCount(), 12);
  assert.equal(rewards.length, 12);
});

test('SaveManager persists storyFlags, unlockedTitles, and activeTitleId with Phase 2A backward compatibility', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  const stats = new PlayerStats(() => {}, () => {});
  const qm = new QuestManager(() => {}, () => {});
  qm.advanceMainAfterRowan();

  SaveManager.save(
    {
      heroName: 'Sora',
      pos: { x: 8, y: 1, z: 4, yaw: 0 },
      zoneName: ZONES.village.name,
      timeHours: 11.5,
      stats: stats.serialize(),
      quests: qm.serialize(),
      trackedQuestId: qm.trackedQuestId,
      usedPickups: ['tk1', 'tk2', 'tk3', 'er1'],
      discoveredZones: ['village'],
      defeatedBosses: [],
      realmSeals: [],
      storyFlags: { toaster_cursed_bluff: true, vane_exposed: false },
      unlockedTitles: ['title_truck_survivor', 'title_toaster_inspector'],
      activeTitleId: 'title_toaster_inspector',
      enemiesSlain: 3,
    },
    mockStorage,
  );

  const loaded = SaveManager.load(mockStorage);
  assert.deepEqual(loaded?.storyFlags, { toaster_cursed_bluff: true, vane_exposed: false });
  assert.deepEqual(loaded?.unlockedTitles, ['title_truck_survivor', 'title_toaster_inspector']);
  assert.equal(loaded?.activeTitleId, 'title_toaster_inspector');

  // Phase 2A legacy save without storyFlags/titles should default cleanly
  const raw = JSON.parse(map.get(SAVE_KEY)!);
  delete raw.storyFlags;
  delete raw.unlockedTitles;
  delete raw.activeTitleId;
  // Also simulate Phase 2A quests object missing new Phase 2B wing quests
  delete raw.quests.main_wing_nature;
  delete raw.quests.main_wing_forge;
  delete raw.quests.main_wing_chaos;
  map.set(SAVE_KEY, JSON.stringify(raw));

  const legacyLoaded = SaveManager.load(mockStorage);
  assert.deepEqual(legacyLoaded?.storyFlags, {});
  assert.deepEqual(legacyLoaded?.unlockedTitles, []);
  assert.equal(legacyLoaded?.activeTitleId, null);

  // QuestManager.deserialize should automatically activate Act 2 wing quests on a stage-1 Phase 2A save
  const restoredQm = new QuestManager(() => {}, () => {});
  restoredQm.deserialize(legacyLoaded?.quests);
  for (const wId of WING_STORY_QUEST_IDS) {
    assert.equal(restoredQm.getQuest(wId)?.status, 'active');
  }
});

test('Phase 3 Co-op room code sanitization, boss HP scaling (1-10P), and AI companion party caps', () => {
  assert.equal(MAX_PARTY_PLAYERS, 10);
  assert.equal(sanitizeRoomCode('  aethel-99!!  '), 'AETHEL-99');
  assert.equal(sanitizeRoomCode('abcdefghijklmnop'), 'ABCDEFGHIJKLMN');
  assert.equal(derivePeerRoomId('  dragon_1 '), 'aethelgaard-DRAGON_1');
  assert.equal(derivePeerRoomId('   '), 'aethelgaard-AETHEL-1');

  // Boss HP scaling: +45% per extra player beyond 1, clamped 1..10
  assert.equal(computeScaledBossMaxHp(1000, 1), 1000);
  assert.equal(
    computeScaledBossMaxHp(1000, 2),
    Math.round(1000 * (1 + BOSS_HP_SCALE_PER_EXTRA_PLAYER)),
  );
  assert.equal(
    computeScaledBossMaxHp(1000, 4),
    Math.round(1000 * (1 + BOSS_HP_SCALE_PER_EXTRA_PLAYER * 3)),
  );
  assert.equal(
    computeScaledBossMaxHp(1000, 10),
    Math.round(1000 * (1 + BOSS_HP_SCALE_PER_EXTRA_PLAYER * 9)),
  );
  assert.equal(computeScaledBossMaxHp(1000, 25), computeScaledBossMaxHp(1000, 10));

  // AI companion cap: solo gets 3 (4-hero squad), 2 humans get 2, 3 humans get 1, 4-10 humans get 0
  assert.equal(computeMaxAllowedCompanions(1), 3);
  assert.equal(computeMaxAllowedCompanions(2), 2);
  assert.equal(computeMaxAllowedCompanions(3), 1);
  assert.equal(computeMaxAllowedCompanions(4), 0);
  assert.equal(computeMaxAllowedCompanions(10), 0);
  assert.ok(PARTY_CALLOUTS.length >= 4);
});

test('Phase 3 Mercenary Guild Companion Roster covers all 4 starter classes with valid gear in ITEM_DB', () => {
  assert.equal(COMPANION_ROSTER.length, 4);
  const coveredClasses = new Set<string>();
  for (const tpl of COMPANION_ROSTER) {
    assert.equal(getCompanionTemplate(tpl.id)?.name, tpl.name);
    coveredClasses.add(tpl.playerClass);
    assert.ok(ITEM_DB[tpl.weaponId], `Missing companion weaponId ${tpl.weaponId}`);
    assert.ok(ITEM_DB[tpl.armorId], `Missing companion armorId ${tpl.armorId}`);
    assert.ok(tpl.abilitySummary.length > 0);
    assert.ok(tpl.roleSummary.length > 0);
  }
  assert.equal(coveredClasses.size, 4, 'All 4 starter classes must be represented in COMPANION_ROSTER');
});

test('Phase 4 Virtual Analog Joystick deadzone, 360-degree analog scaling, clamping, and outer-ring Sprint', () => {
  // Center / inside deadzone returns zero movement and no sprint
  const center = computeVirtualJoystickVector(0, 0, 50);
  assert.equal(center.moveX, 0);
  assert.equal(center.moveZ, 0);
  assert.equal(center.magnitude, 0);
  assert.equal(center.sprinting, false);

  const insideDeadzone = computeVirtualJoystickVector(5, 2, 50);
  assert.equal(insideDeadzone.moveX, 0);
  assert.equal(insideDeadzone.moveZ, 0);
  assert.equal(insideDeadzone.sprinting, false);

  // Mid-range analog push (50% radius -> smooth partial speed, not sprinting)
  const midForward = computeVirtualJoystickVector(0, -25, 50);
  assert.equal(midForward.moveX, 0);
  assert.ok(midForward.moveZ < -0.35 && midForward.moveZ > -0.5, `Expected analog midForward, got ${midForward.moveZ}`);
  assert.equal(midForward.sprinting, false);

  // Outer-ring push (>= 78% radius) engages auto-Sprint and clamps visual knob to maxRadius
  const sprintRight = computeVirtualJoystickVector(120, 0, 50);
  assert.ok(Math.abs(sprintRight.moveX - 1) < 1e-6);
  assert.equal(sprintRight.moveZ, 0);
  assert.equal(sprintRight.sprinting, true);
  assert.ok(Math.abs(sprintRight.clampedX - 50) < 1e-6);
  assert.equal(sprintRight.clampedY, 0);

  // Diagonal 360-degree vector is normalized so total magnitude never exceeds 1
  const diag = computeVirtualJoystickVector(45, -45, 50);
  assert.ok(Math.abs(Math.hypot(diag.moveX, diag.moveZ) - 1) < 1e-6);
  assert.ok(diag.moveX > 0.7 && diag.moveZ < -0.7);
  assert.equal(diag.sprinting, true);
});

test('Phase 4 Touch Controls resolution (Auto / On / Off) and Mobile Graphics Presets', () => {
  // Desktop fine pointer at 1280x720 -> auto disables touch controls
  assert.equal(resolveTouchControlsActive('auto', false, 1280, 720), false);
  // Desktop with manual 'on' override -> enables touch controls for testing
  assert.equal(resolveTouchControlsActive('on', false, 1280, 720), true);
  // Mobile coarse pointer -> auto enables touch controls
  assert.equal(resolveTouchControlsActive('auto', true, 1024, 768), true);
  // Mobile landscape viewport (844x390) -> auto enables touch controls even without coarse pointer emulation
  assert.equal(resolveTouchControlsActive('auto', false, 844, 390), true);
  // Mobile portrait viewport (390x844) -> auto enables touch controls
  assert.equal(resolveTouchControlsActive('auto', false, 390, 844), true);
  // Explicit 'off' overrides even coarse pointer & mobile viewport
  assert.equal(resolveTouchControlsActive('off', true, 390, 844), false);

  // Default graphics quality & preset bounds
  assert.equal(getDefaultGraphicsQuality(true), 'mobile_lite');
  assert.equal(getDefaultGraphicsQuality(false), 'high');

  const lite = GRAPHICS_PRESETS.mobile_lite;
  const high = GRAPHICS_PRESETS.high;
  assert.ok(lite.maxDpr <= 1.25);
  assert.equal(lite.shadowMapSize, 512);
  assert.equal(lite.bloomEnabled, false);
  assert.ok(lite.cameraFar < high.cameraFar);
  assert.ok(lite.propCullDist < high.propCullDist);
  assert.equal(high.shadowMapSize, 2048);
  assert.equal(high.bloomEnabled, true);
});

test('Phase 4 Mobile settings clamping, normalization, and localStorage persistence roundtrip', () => {
  assert.equal(clampTouchSensitivity(0.05), 0.4);
  assert.equal(clampTouchSensitivity(5.5), 2.2);
  assert.equal(clampTouchSensitivity(1.35), 1.35);
  assert.equal(clampTouchSensitivity(Number.NaN), 1.0);
  assert.equal(normalizeTouchMode('invalid'), 'auto');
  assert.equal(normalizeGraphicsQuality('ultra', 'mobile_lite'), 'mobile_lite');

  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
  };

  // Fresh mobile storage defaults to auto + mobile_lite
  const freshMobile = loadMobileSettings(true, mockStorage);
  assert.deepEqual(freshMobile, {
    touchMode: 'auto',
    touchSensitivity: 1.0,
    graphicsQuality: 'mobile_lite',
  });

  // Save and reload custom settings
  assert.equal(
    saveMobileSettings({ touchMode: 'on', touchSensitivity: 1.65, graphicsQuality: 'medium' }, mockStorage),
    true,
  );
  assert.ok(backing.has(SETTINGS_STORAGE_KEY));
  const reloaded = loadMobileSettings(false, mockStorage);
  assert.deepEqual(reloaded, {
    touchMode: 'on',
    touchSensitivity: 1.65,
    graphicsQuality: 'medium',
  });

  // Corrupted storage falls back cleanly to environment defaults
  backing.set(SETTINGS_STORAGE_KEY, '{not-valid-json');
  const recovered = loadMobileSettings(false, mockStorage);
  assert.deepEqual(recovered, {
    touchMode: 'auto',
    touchSensitivity: 1.0,
    graphicsQuality: 'high',
  });
});

test('Phase 5 Waystones exist in all 8 realms and Fast-Travel rules enforce unlocks & boss lockouts', () => {
  assert.equal(WAYSTONE_LIST.length, 8);
  for (const zId of ALL_ZONE_IDS) {
    const ws = WAYSTONE_DEFS[zId];
    assert.ok(ws, `Missing Waystone definition for zone ${zId}`);
    assert.equal(
      getZoneAt(ws.arrivalX, ws.arrivalZ).id,
      zId,
      `Waystone arrival (${ws.arrivalX}, ${ws.arrivalZ}) must fall inside ${zId}`,
    );
  }

  // Unlocked Waystone allowed when safe
  const ok = canFastTravelToWaystone({
    targetZoneId: 'elf',
    unlockedWaystones: ['village', 'elf'],
    inBossFight: false,
    isDowned: false,
    fastTravelInProgress: false,
  });
  assert.equal(ok.allowed, true);

  // Locked Waystone rejected
  const locked = canFastTravelToWaystone({
    targetZoneId: 'dragon',
    unlockedWaystones: ['village', 'elf'],
    inBossFight: false,
    isDowned: false,
    fastTravelInProgress: false,
  });
  assert.equal(locked.allowed, false);
  assert.match(locked.reason || '', /Attune/i);

  // Active boss fight blocks fast-travel even to unlocked Waystone
  const bossBlocked = canFastTravelToWaystone({
    targetZoneId: 'village',
    unlockedWaystones: ['village', 'elf'],
    inBossFight: true,
    isDowned: false,
    fastTravelInProgress: false,
  });
  assert.equal(bossBlocked.allowed, false);
  assert.match(bossBlocked.reason || '', /boss/i);

  // Downed state blocks fast-travel
  const downedBlocked = canFastTravelToWaystone({
    targetZoneId: 'village',
    unlockedWaystones: ['village'],
    inBossFight: false,
    isDowned: true,
    fastTravelInProgress: false,
  });
  assert.equal(downedBlocked.allowed, false);
});

test('Phase 5 Mounts provide ~1.7x speed boost with Dire Steppe Wolf fastest sprint and Ember Drake hover', () => {
  assert.equal(MOUNT_LIST.length, 4);
  const baseWalk = 6.2;
  const baseSprint = 11.4;

  const horseWalk = computeMountedMoveSpeed(baseWalk, baseSprint, false, 'warhorse');
  const horseSprint = computeMountedMoveSpeed(baseWalk, baseSprint, true, 'warhorse');
  const wolfSprint = computeMountedMoveSpeed(baseWalk, baseSprint, true, 'steppe_wolf');
  const stagSprint = computeMountedMoveSpeed(baseWalk, baseSprint, true, 'fairy_stag');
  const drakeSprint = computeMountedMoveSpeed(baseWalk, baseSprint, true, 'ember_drake');

  assert.ok(horseWalk >= baseWalk * 1.65, 'Warhorse walk should be ~1.7x faster');
  assert.ok(horseSprint > horseWalk, 'Mounted gallop should exceed mounted trot');
  assert.ok(
    wolfSprint > horseSprint && wolfSprint > stagSprint && wolfSprint > drakeSprint,
    'Dire Steppe Wolf should have the fastest sprint speed',
  );

  const drake = MOUNT_LIST.find((m) => m.id === 'ember_drake')!;
  assert.equal(drake.hovers, true);
  assert.equal(drake.isWinged, true);
});

test('Phase 5 Loot Pets grant distinct passive perks and apply to PlayerStats & combat crit rolls', () => {
  assert.equal(PET_LIST.length, 4);

  const slime = getPetPassiveBonuses('blue_slime');
  assert.ok(slime.goldMult >= 1.1, 'Blue Slime grants +10% Gold');
  assert.ok(slime.pickupRadius >= 15);

  const lantern = getPetPassiveBonuses('fairy_lantern');
  assert.ok(lantern.regenMult >= 1.12, 'Pocket Fairy Lantern grants +12% Regen');

  const golem = getPetPassiveBonuses('clockwork_golem');
  assert.ok(golem.defenseMult >= 1.1, 'Clockwork Mini-Golem grants +10% Defense');

  const wyrm = getPetPassiveBonuses('ember_wyrm');
  assert.ok(wyrm.critChanceBonus >= 0.1, 'Baby Ember-Wyrm grants +10% Crit Chance');

  // Verify PlayerStats applies Defense & Regen pet passives
  const stats = new PlayerStats(() => {}, () => {});
  stats.setPlayerClass('tank', true);
  const baseDef = stats.defense;
  stats.setPetBonuses(golem);
  assert.ok(stats.defense > baseDef, 'Clockwork Mini-Golem increases total defense');

  // Verify combat crit roll respects extraCritChance from Baby Ember-Wyrm
  const spec = ATTACK_SPECS.light1; // critBonus = 0 -> base threshold = 0.20
  const withoutWyrm = computeAttackDamage(20, spec, false, 0.5, 0.25, 0);
  const withWyrm = computeAttackDamage(20, spec, false, 0.5, 0.25, wyrm.critChanceBonus);
  assert.equal(withoutWyrm.isCrit, false);
  assert.equal(withWyrm.isCrit, true);
  assert.ok(withWyrm.damage > withoutWyrm.damage);
});

test('Phase 5 Mount & Pet unlock evaluation and SaveManager backward compatibility with Phase 4 saves', () => {
  const initialUnlocks = evaluatePhase5Unlocks(
    { unlockedWaystones: ['village'], defeatedBosses: [], completedQuests: [] },
    ['warhorse'],
    ['blue_slime'],
  );
  assert.deepEqual(initialUnlocks.newMounts, []);
  assert.deepEqual(initialUnlocks.newPets, []);

  const progressed = evaluatePhase5Unlocks(
    {
      unlockedWaystones: ['village', 'fairy', 'dwarf', 'demihuman', 'dragon'],
      defeatedBosses: ['boss_lumeria'],
      completedQuests: [],
    },
    ['warhorse'],
    ['blue_slime'],
  );
  assert.ok(progressed.newMounts.includes('fairy_stag'));
  assert.ok(progressed.newMounts.includes('steppe_wolf'));
  assert.ok(progressed.newMounts.includes('ember_drake'));
  assert.ok(progressed.newPets.includes('fairy_lantern'));
  assert.ok(progressed.newPets.includes('clockwork_golem'));
  assert.ok(progressed.newPets.includes('ember_wyrm'));

  // SaveManager Phase 5 roundtrip + Phase 4 backward compatibility
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
  const stats = new PlayerStats(() => {}, () => {});
  const qm = new QuestManager(() => {}, () => {});

  SaveManager.save(
    {
      heroName: 'Sora',
      pos: { x: 6, y: 1, z: -2, yaw: 0 },
      zoneName: ZONES.village.name,
      timeHours: 11,
      stats: stats.serialize(),
      quests: qm.serialize(),
      trackedQuestId: qm.trackedQuestId,
      usedPickups: [],
      unlockedWaystones: ['village', 'elf', 'dragon'],
      unlockedMounts: ['warhorse', 'ember_drake'],
      unlockedPets: ['blue_slime', 'ember_wyrm'],
      equippedMountId: 'ember_drake',
      equippedPetId: 'ember_wyrm',
      enemiesSlain: 9,
    },
    mockStorage,
  );
  const loaded = SaveManager.load(mockStorage);
  assert.deepEqual(loaded?.unlockedWaystones, ['village', 'elf', 'dragon']);
  assert.equal(loaded?.equippedMountId, 'ember_drake');
  assert.equal(loaded?.equippedPetId, 'ember_wyrm');

  // Strip Phase 5 fields to simulate a legacy Phase 4 save
  const raw = JSON.parse(map.get(SAVE_KEY)!);
  delete raw.unlockedWaystones;
  delete raw.unlockedMounts;
  delete raw.unlockedPets;
  delete raw.equippedMountId;
  delete raw.equippedPetId;
  map.set(SAVE_KEY, JSON.stringify(raw));

  const legacy = SaveManager.load(mockStorage);
  assert.deepEqual(legacy?.unlockedWaystones, ['village']);
  assert.deepEqual(legacy?.unlockedMounts, ['warhorse']);
  assert.deepEqual(legacy?.unlockedPets, ['blue_slime']);
  assert.equal(legacy?.equippedMountId, 'warhorse');
  assert.equal(legacy?.equippedPetId, 'blue_slime');
});



