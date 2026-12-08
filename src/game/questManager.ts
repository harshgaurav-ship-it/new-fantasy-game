import type { BossId, CompassMarker, QuestDef, QuestReward } from './types';

export const FUNNY_SIDE_QUEST_IDS = [
  'sq_truck_kun',
  'sq_earth_relic',
  'sq_protag_hair',
  'sq_bad_hair_day',
  'sq_sugar_rush',
  'sq_size_matters',
  'sq_unbreakable_walnut',
  'sq_colossal_coward',
  'sq_infernal_hr',
  'sq_not_fetching',
  'sq_dramatic_rival',
  'sq_hoard_audit',
] as const;

export const WING_STORY_QUEST_IDS = [
  'main_wing_nature',
  'main_wing_forge',
  'main_wing_chaos',
] as const;

export const SIDE_QUEST_REWARDS: Record<string, QuestReward> = {
  // Classic envoy side quests (preserved for backward compatibility)
  side_moonpetals: { xp: 90, gold: 45, item: 'silverleaf_blade' },
  side_starore: { xp: 120, gold: 65, item: 'stariron_sword' },
  side_runestones: { xp: 150, gold: 80, item: 'titan_cleaver' },
  side_riftembers: { xp: 180, gold: 100, item: 'demon_aegis' },
  // 12 Phase 2B Self-Aware Isekai Side Quests
  sq_truck_kun: { xp: 70, gold: 75, item: 'health_potion', itemQty: 2, titleId: 'title_truck_survivor' },
  sq_earth_relic: { xp: 85, gold: 90, item: 'cursed_toaster', titleId: 'title_toaster_inspector' },
  sq_protag_hair: { xp: 85, gold: 85, item: 'spiky_gel_crown', titleId: 'title_spiky_protagonist' },
  sq_bad_hair_day: { xp: 110, gold: 110, item: 'golden_comb', titleId: 'title_follicle_savior' },
  sq_sugar_rush: { xp: 120, gold: 120, item: 'sunberry_elixir', itemQty: 2, titleId: 'title_sugar_warden' },
  sq_size_matters: { xp: 130, gold: 130, item: 'sunberry_elixir', titleId: 'title_mild_inconvenience' },
  sq_unbreakable_walnut: { xp: 145, gold: 145, item: 'walnut_hammer', titleId: 'title_walnut_cracker' },
  sq_colossal_coward: { xp: 160, gold: 160, item: 'sunberry_elixir', itemQty: 2, titleId: 'title_slime_exterminator' },
  sq_infernal_hr: { xp: 180, gold: 180, item: 'dental_plan_badge', titleId: 'title_union_rep' },
  sq_not_fetching: { xp: 190, gold: 190, item: 'sunberry_elixir', itemQty: 2, titleId: 'title_good_boy_rival' },
  sq_dramatic_rival: { xp: 210, gold: 210, item: 'dramatic_cape', titleId: 'title_anime_mentor' },
  sq_hoard_audit: { xp: 260, gold: 260, item: 'sunberry_elixir', itemQty: 2, titleId: 'title_tax_auditor' },
};

export interface StoryBeatPayload {
  actLabel: string;
  title: string;
  subtitle: string;
}

export class QuestManager {
  trackedQuestId = 'main_summoning';
  quests: Record<string, QuestDef> = {};

  private onNotify: (tag: string, msg: string) => void;
  private onReward: (reward: QuestReward) => void;
  private onSyncOut?: (state: Record<string, QuestDef>) => void;
  private onStoryBeat?: (beat: StoryBeatPayload) => void;

  constructor(
    onNotify: (tag: string, msg: string) => void,
    onReward: (reward: QuestReward) => void,
    onSyncOut?: (state: Record<string, QuestDef>) => void,
    onStoryBeat?: (beat: StoryBeatPayload) => void,
  ) {
    this.onNotify = onNotify;
    this.onReward = onReward;
    this.onSyncOut = onSyncOut;
    this.onStoryBeat = onStoryBeat;
    this.defineQuests();
  }

  defineQuests(): void {
    this.trackedQuestId = 'main_summoning';
    this.quests = {
      // =====================================================================
      // MAIN STORYLINE — "THE SHATTERED SEALS OF AETHELGAARD"
      // =====================================================================
      main_summoning: {
        id: 'main_summoning',
        type: 'Main Story',
        act: 1,
        zoneId: 'village',
        title: 'The Shattered Seals of Aethelgaard',
        subtitle: 'Prologue & Act I — The Accidental Hero',
        giver: 'Elder Rowan (Main Village)',
        giverNpcId: 'rowan',
        rewardSummary: 'Unlocks Act II · Title: Hero of Aethelgaard (Finale)',
        titleRewardId: 'title_hero_aethelgaard',
        status: 'active',
        stage: 0,
        description:
          'You woke up in another world at the Elderbrook Summoning Circle! Speak with Elder Rowan to uncover why Malakor shattered the Six Realm Seals and why only an Otherworlder can cross every border.',
        objectives: [
          {
            id: 'talk_rowan',
            text: 'Speak with Elder Rowan in Elderbrook Village',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 0, z: -6.5 },
          },
        ],
      },
      main_wing_nature: {
        id: 'main_wing_nature',
        type: 'Main Story',
        act: 2,
        wing: 'nature',
        zoneId: 'elf',
        title: 'Wing I: Wards of Wood & Starlight',
        subtitle: 'Act II — Elf Forest → Fairy Glade',
        giver: 'Elven Ranger Lyra',
        giverNpcId: 'lyra',
        rewardSummary: 'Elf & Fairy Realm Seals · +140 XP · 90g',
        status: 'available',
        description:
          'Malakor’s Miasma of Mistrust turned Elves and Fairies against each other. Help Ranger Lyra investigate the corrupted forest wards, defeat Sylvan Warden Thaelor, and cross the Vine Archway to calm Arch-Fae Lumeria.',
        objectives: [
          {
            id: 'talk_lyra_wing',
            text: 'Speak with Elven Ranger Lyra in Elf Forest',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -92, z: -4 },
          },
          {
            id: 'defeat_thaelor',
            text: 'Defeat Sylvan Warden Thaelor (Elf Seal)',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -106, z: -34 },
            isBoss: true,
          },
          {
            id: 'calm_lumeria',
            text: 'Cross the Vine Arch & calm Arch-Fae Lumeria (Fairy Seal)',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -208, z: -22 },
            isBoss: true,
          },
        ],
      },
      main_wing_forge: {
        id: 'main_wing_forge',
        type: 'Main Story',
        act: 2,
        wing: 'forge',
        zoneId: 'dwarf',
        title: 'Wing II: The Broken Forge Pact',
        subtitle: 'Act II — Dwarf Mountains → Giant Peaks',
        giver: 'Forge-Lord Balin',
        giverNpcId: 'balin',
        rewardSummary: 'Dwarf & Giant Realm Seals · +165 XP · 110g',
        status: 'available',
        description:
          'Dwarves and Giants once shared the mountain passes until the Miasma struck. Aid Forge-Lord Balin in shutting down Runeforged Automaton Khaz-9, then cross the carved stone bridge to duel Titan Chieftain Brogmar in an honorable trial.',
        objectives: [
          {
            id: 'talk_balin_wing',
            text: 'Speak with Forge-Lord Balin in Dwarf Mountains',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 86, z: -12 },
          },
          {
            id: 'stop_khaz9',
            text: 'Defeat Runeforged Automaton Khaz-9 (Dwarf Seal)',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 108, z: -36 },
            isBoss: true,
          },
          {
            id: 'duel_brogmar',
            text: 'Cross the Mountain Bridge & duel Titan Chieftain Brogmar (Giant Seal)',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 206, z: 74 },
            isBoss: true,
          },
        ],
      },
      main_wing_chaos: {
        id: 'main_wing_chaos',
        type: 'Main Story',
        act: 2,
        wing: 'chaos',
        zoneId: 'demon',
        title: 'Wing III: Alliance of Ash & Fang',
        subtitle: 'Act II — Demon Wastes → Demi-Human Steppes',
        giver: 'Rebel Scout Nyx',
        giverNpcId: 'nyx',
        rewardSummary: 'Demon & Steppes Realm Seals · +190 XP · 130g',
        status: 'available',
        description:
          'Even the Demon Wastes have rebels tired of Malakor’s tyranny. Team up with Demon Scout Nyx to overthrow Abyssal General Vexar, then cross the Scarred Obsidian Canyon to earn Warlord Kaelen the Fang’s respect in battle.',
        objectives: [
          {
            id: 'talk_nyx_wing',
            text: 'Speak with Rebel Demon Scout Nyx in Demon Wastes',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 60, z: 78 },
          },
          {
            id: 'overthrow_vexar',
            text: 'Overthrow Abyssal General Vexar (Demon Seal)',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 86, z: 114 },
            isBoss: true,
          },
          {
            id: 'respect_kaelen',
            text: 'Cross the Obsidian Canyon & best Warlord Kaelen (Steppes Seal)',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -92, z: 146 },
            isBoss: true,
          },
        ],
      },

      // =====================================================================
      // 12 HILARIOUS SELF-AWARE ISEKAI SIDE QUESTS (ALL 8 ZONES)
      // =====================================================================
      sq_truck_kun: {
        id: 'sq_truck_kun',
        type: 'Side Quest',
        zoneId: 'village',
        title: 'Beware of Truck-Kun',
        giver: 'Paranoid Barnaby (Main Village)',
        giverNpcId: 'npc_barnaby',
        rewardSummary: '75g · 2x Health Potion · Title: Truck-Kun Survivor',
        titleRewardId: 'title_truck_survivor',
        status: 'available',
        description:
          'Barnaby is convinced an apex iron predator named "Truck-Kun" chased you through the summoning portal. Inspect 3 suspicious "tire skid marks" around Elderbrook Village to calm his nerves.',
        objectives: [
          {
            id: 'inspect_skids',
            text: 'Inspect suspicious "skid marks" around Main Village',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: 11, z: 11 },
          },
          {
            id: 'return_barnaby',
            text: 'Report your forensic findings to Barnaby',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 8, z: 4 },
          },
        ],
      },
      sq_earth_relic: {
        id: 'sq_earth_relic',
        type: 'Side Quest',
        zoneId: 'village',
        title: 'Authentic Earth Relic',
        giver: 'Shady Merchant Vane (Main Village)',
        giverNpcId: 'npc_vane',
        rewardSummary: '90g · Definitely Cursed Toaster · Title: Certified Toaster Inspector',
        titleRewardId: 'title_toaster_inspector',
        status: 'available',
        description:
          'Merchant Vane is hawking a "Legendary Fire-Elemental Artifact" for 10,000 gold—which is blatantly a broken 2-slot toaster from modern Earth. Inspect it up close, then expose his scam or convince him it is cursed!',
        objectives: [
          {
            id: 'inspect_toaster',
            text: 'Inspect Vane’s "Legendary Fire Artifact" at his stall',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -12, z: -2.2 },
          },
          {
            id: 'confront_vane',
            text: 'Confront Merchant Vane about the toaster',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -12, z: -4 },
          },
        ],
      },
      sq_protag_hair: {
        id: 'sq_protag_hair',
        type: 'Side Quest',
        zoneId: 'village',
        title: 'Isekai Protagonist Hair',
        giver: 'Barber Snipps (Main Village)',
        giverNpcId: 'npc_snipps',
        rewardSummary: '85g · Static-Gel Hairband · Title: Spiky-Haired Protagonist',
        titleRewardId: 'title_spiky_protagonist',
        status: 'available',
        description:
          'Barber Snipps insists your "Chosen Hero" credentials are fake because your hair lacks gravity-defying anime spikes. Gather 3 Static-Charged Slime Gels from the village outskirts so he can fix your silhouette.',
        objectives: [
          {
            id: 'collect_slime_gel',
            text: 'Collect Static-Charged Slime Gels near Main Village',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: 18, z: -14 },
          },
          {
            id: 'return_snipps',
            text: 'Bring the Slime Gels to Barber Snipps',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 12, z: -10 },
          },
        ],
      },
      sq_bad_hair_day: {
        id: 'sq_bad_hair_day',
        type: 'Side Quest',
        zoneId: 'elf',
        title: '300-Year Bad Hair Day',
        giver: 'Lord Aelindor (Elf Forest)',
        giverNpcId: 'npc_aelindor',
        rewardSummary: '110g · 300-Year Enchanted Comb · Title: Follicle Savior',
        titleRewardId: 'title_follicle_savior',
        status: 'available',
        description:
          'Lord Aelindor refuses to take a single step until his centuries-old hairstyle is restored. Track down the mischievous Wind Sprite’s stash in Elf Forest and recover his Enchanted Comb!',
        objectives: [
          {
            id: 'recover_comb',
            text: 'Catch the Wind Sprite’s glowing stash in Elf Forest',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -116, z: 12 },
          },
          {
            id: 'return_aelindor',
            text: 'Return the Enchanted Comb to Lord Aelindor',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -84, z: 8 },
          },
        ],
      },
      sq_sugar_rush: {
        id: 'sq_sugar_rush',
        type: 'Side Quest',
        zoneId: 'fairy',
        title: 'Emergency Sugar Rush',
        giver: 'Nurse Pip (Fairy Glade)',
        giverNpcId: 'npc_pip',
        rewardSummary: '120g · 2x Sunberry Elixir · Title: Sugar-Crash Warden',
        titleRewardId: 'title_sugar_warden',
        status: 'available',
        description:
          'The local fairies read an Earth cookbook about "donut glazes" and are vibrating through mushroom caps at Mach 2. Harvest 3 Calming Moon-Berries around Fairy Glade before the whole forest explodes in glitter!',
        objectives: [
          {
            id: 'collect_moonberries',
            text: 'Gather Calming Moon-Berries in Fairy Glade',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: -182, z: -26 },
          },
          {
            id: 'return_pip',
            text: 'Deliver the Moon-Berries to Nurse Pip',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -164, z: -18 },
          },
        ],
      },
      sq_size_matters: {
        id: 'sq_size_matters',
        type: 'Side Quest',
        zoneId: 'fairy',
        title: 'Size Matters',
        giver: 'Sir Bramble (Fairy Glade)',
        giverNpcId: 'npc_bramble',
        rewardSummary: '130g · Sunberry Elixir · Title: Foe of Mild Inconvenience',
        titleRewardId: 'title_mild_inconvenience',
        status: 'available',
        description:
          'Sir Bramble—a fiercely proud 6-inch Fairy knight—mistook you for a "weirdly hairless Giant" and challenged you to a "duel to the mild inconvenience." Defeat his summoned Spark-Sprite champion nearby!',
        objectives: [
          {
            id: 'defeat_bramble_sprite',
            text: 'Defeat Sir Bramble’s Mighty Spark-Sprite in Fairy Glade',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -184, z: -2 },
          },
          {
            id: 'return_bramble',
            text: 'Accept Sir Bramble’s tiny concession speech',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -178, z: -2 },
          },
        ],
      },
      sq_unbreakable_walnut: {
        id: 'sq_unbreakable_walnut',
        type: 'Side Quest',
        zoneId: 'dwarf',
        title: 'The Unbreakable Walnut',
        giver: 'Master Smith Borin (Dwarf Mountains)',
        giverNpcId: 'npc_borin',
        rewardSummary: '145g · Nutcracker War-Mallet · Title: Walnut Cracker',
        titleRewardId: 'title_walnut_cracker',
        status: 'available',
        description:
          'Master Blacksmith Borin shattered a centuries-old runehammer trying to crack one freakishly indestructible walnut. Retrieve a radiant Forge-Crystal from the Dwarf ridges so he can reforge it and settle the score!',
        objectives: [
          {
            id: 'collect_forge_crystal',
            text: 'Retrieve a Forge-Crystal in Dwarf Mountains',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 112, z: -12 },
          },
          {
            id: 'return_borin',
            text: 'Bring the Forge-Crystal to Master Smith Borin',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 100, z: 6 },
          },
        ],
      },
      sq_colossal_coward: {
        id: 'sq_colossal_coward',
        type: 'Side Quest',
        zoneId: 'giant',
        title: 'Colossal Coward',
        giver: 'Trembling Giant Grog (Giant Peaks)',
        giverNpcId: 'npc_grog',
        rewardSummary: '160g · 2x Sunberry Elixir · Title: Slime Exterminator',
        titleRewardId: 'title_slime_exterminator',
        status: 'available',
        description:
          'Grog is a 20-foot-tall mountain Giant currently stranded on top of a boulder because one tiny, completely harmless slime is sitting in front of his house. Vanquish this "unspeakable horror" for him.',
        objectives: [
          {
            id: 'slay_doorstep_slime',
            text: 'Defeat the Totally Harmless Doorstep Slime below Grog’s boulder',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 176, z: 48 },
          },
          {
            id: 'return_grog',
            text: 'Let Grog know the coast is clear',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 173, z: 44 },
          },
        ],
      },
      sq_infernal_hr: {
        id: 'sq_infernal_hr',
        type: 'Side Quest',
        zoneId: 'demon',
        title: 'Infernal HR Department',
        giver: 'Overworked Imp Zibble (Demon Wastes)',
        giverNpcId: 'npc_zibble',
        rewardSummary: '180g · Infernal Dental Plan Stamp · Title: Infernal Union Rep',
        titleRewardId: 'title_union_rep',
        status: 'available',
        description:
          'Zibble refuses to fight you because Malakor denied the imps dental coverage and paid time off. Collect 3 Signed Complaint Scrolls from lazy demon captains across the Demon Wastes so Zibble can file a formal grievance!',
        objectives: [
          {
            id: 'collect_complaints',
            text: 'Collect Signed Complaint Scrolls in Demon Wastes',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: 76, z: 74 },
          },
          {
            id: 'return_zibble',
            text: 'Deliver the Complaint Scrolls to Imp Zibble',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 54, z: 94 },
          },
        ],
      },
      sq_not_fetching: {
        id: 'sq_not_fetching',
        type: 'Side Quest',
        zoneId: 'demihuman',
        title: 'Totally Not Fetching',
        giver: 'Wolf-Kin Fenrir (Demi-Human Steppes)',
        giverNpcId: 'npc_fenrir',
        rewardSummary: '190g · 2x Sunberry Elixir · Title: Totally Not Fetching',
        titleRewardId: 'title_good_boy_rival',
        status: 'available',
        description:
          'Fenrir insists he is a brooding, dignified wolf-kin warrior—yet his tail wags uncontrollably whenever an arcane orb glows. Beat his record by touching 3 glowing Arcane Orbs scattered around the Steppes sparring grounds!',
        objectives: [
          {
            id: 'catch_fetch_orbs',
            text: 'Catch Glowing Arcane Orbs in Demi-Human Steppes',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: -56, z: 112 },
          },
          {
            id: 'return_fenrir',
            text: 'Report back to Wolf-Kin Fenrir',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -56, z: 126 },
          },
        ],
      },
      sq_dramatic_rival: {
        id: 'sq_dramatic_rival',
        type: 'Side Quest',
        zoneId: 'demihuman',
        title: 'The Overly Dramatic Rival',
        giver: 'Cat-Kin Shadowclaw (Demi-Human Steppes)',
        giverNpcId: 'npc_shadowclaw',
        rewardSummary: '210g · Overly Dramatic Cape · Title: Senpai of Dramatic Capes',
        titleRewardId: 'title_anime_mentor',
        status: 'available',
        description:
          'Shadowclaw keeps delivering 10-minute anime villain monologues before tripping over his own cape. Defeat 5 wild monsters anywhere across the realms so he can "take notes on true protagonist form."',
        objectives: [
          {
            id: 'slay_beasts_rival',
            text: 'Defeat wild beasts/monsters while Shadowclaw takes notes',
            current: 0,
            target: 5,
            done: false,
            targetPos: { x: -82, z: 118 },
          },
          {
            id: 'return_shadowclaw',
            text: 'Review combat notes with Shadowclaw',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -78, z: 116 },
          },
        ],
      },
      sq_hoard_audit: {
        id: 'sq_hoard_audit',
        type: 'Side Quest',
        zoneId: 'dragon',
        title: 'Hoard Tax Audit',
        giver: 'Kobold Pipwick (Dragon Realm)',
        giverNpcId: 'npc_pipwick',
        rewardSummary: '260g · 2x Sunberry Elixir · Title: Royal Hoard Auditor',
        titleRewardId: 'title_tax_auditor',
        status: 'available',
        description:
          'Stressed kobold accountant Pipwick is 48 hours from the Royal Tax Audit deadline and rogue drakes keep eating his spreadsheets! Clear out 3 Rogue Hoard Drakes on the Dragon Ascent slopes.',
        objectives: [
          {
            id: 'slay_rogue_drakes',
            text: 'Clear out Rogue Hoard Drakes in Dragon Realm',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: 14, z: -78 },
          },
          {
            id: 'return_pipwick',
            text: 'Return to Kobold Accountant Pipwick',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -10, z: -60 },
          },
        ],
      },

      // =====================================================================
      // CLASSIC ENVOY SIDE QUESTS (PRESERVED FOR FULL COMPATIBILITY)
      // =====================================================================
      side_moonpetals: {
        id: 'side_moonpetals',
        type: 'Side Quest',
        zoneId: 'elf',
        title: 'Moonpetal Harvest',
        giver: 'Lyra (Elf Forest)',
        giverNpcId: 'lyra',
        rewardSummary: 'Silverleaf Blade · 45g · +90 XP',
        status: 'available',
        description:
          'Gather 3 Moonpetal Blossoms in Elf Forest and return to Lyra. Reward: Silverleaf Blade + 90 XP.',
        objectives: [
          {
            id: 'collect_moonpetals',
            text: 'Gather Moonpetal Blossoms in Elf Forest',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: -98, z: -15 },
          },
          {
            id: 'return_lyra',
            text: 'Return to Lyra in Elf Forest',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: -92, z: -4 },
          },
        ],
      },
      side_starore: {
        id: 'side_starore',
        type: 'Side Quest',
        zoneId: 'dwarf',
        title: 'Lost Star-Iron',
        giver: 'Thrain (Dwarf Mountains)',
        giverNpcId: 'thrain',
        rewardSummary: 'Star-Iron Broadsword · 65g · +120 XP',
        status: 'available',
        description:
          'Collect 3 Star-Iron Chunks on Dwarf Mountain and deliver them to Thrain. Reward: Star-Iron Broadsword + 120 XP.',
        objectives: [
          {
            id: 'collect_starore',
            text: 'Collect Star-Iron Chunks on Dwarf Mountain',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: 96, z: -17 },
          },
          {
            id: 'return_thrain',
            text: 'Deliver Star-Iron to Thrain',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 92, z: -4 },
          },
        ],
      },
      side_runestones: {
        id: 'side_runestones',
        type: 'Side Quest',
        zoneId: 'giant',
        title: 'Stones of the Ancestors',
        giver: 'Bramm (Giant Peaks)',
        giverNpcId: 'bramm',
        rewardSummary: 'Titanbone Cleaver · 80g · +150 XP',
        status: 'available',
        description:
          'Rekindle 3 Titan Runestones atop Giant Peaks (past Dwarf Mountains bridge) and report back to Bramm. Reward: Titanbone Cleaver + 150 XP.',
        objectives: [
          {
            id: 'activate_stones',
            text: 'Activate Titan Runestones on Giant Peaks',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: 172, z: 66 },
          },
          {
            id: 'return_bramm',
            text: 'Report back to Bramm on Giant Peaks',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 184, z: 54 },
          },
        ],
      },
      side_riftembers: {
        id: 'side_riftembers',
        type: 'Side Quest',
        zoneId: 'demon',
        title: 'Shards of the Rift',
        giver: 'Vexis (Demon Wastes)',
        giverNpcId: 'vexis',
        rewardSummary: 'Obsidian Aegis · 100g · +180 XP',
        status: 'available',
        description:
          'Harvest 3 Rift Embers in Demon Wastes and return to Vexis. Reward: Obsidian Aegis + 180 XP.',
        objectives: [
          {
            id: 'collect_embers',
            text: 'Collect Rift Embers in Demon Wastes',
            current: 0,
            target: 3,
            done: false,
            targetPos: { x: 78, z: 86 },
          },
          {
            id: 'return_vexis',
            text: 'Bring Rift Embers to Vexis',
            current: 0,
            target: 1,
            done: false,
            targetPos: { x: 66, z: 86 },
          },
        ],
      },
    };
  }

  serialize(): Record<string, QuestDef> {
    return JSON.parse(JSON.stringify(this.quests)) as Record<string, QuestDef>;
  }

  deserialize(data?: Record<string, QuestDef> | null): void {
    if (!data) return;
    for (const [k, v] of Object.entries(data)) {
      if (this.quests[k]) {
        // Merge saved status/stage/objectives onto fresh definitions so new Phase 2B metadata stays intact
        this.quests[k] = {
          ...this.quests[k],
          ...JSON.parse(JSON.stringify(v)),
        };
      }
    }
    // Phase 2A save compatibility: if main_summoning is already in stage 1+, ensure Act 2 wing quests are active if not completed
    const main = this.quests.main_summoning;
    if ((main.stage ?? 0) >= 1) {
      for (const wId of WING_STORY_QUEST_IDS) {
        if (this.quests[wId].status === 'available') {
          this.quests[wId].status = (main.stage ?? 0) >= 2 ? 'completed' : 'active';
        }
      }
    }
  }

  applyRemoteState(remote?: Record<string, QuestDef> | null): void {
    if (!remote) return;
    for (const [id, rq] of Object.entries(remote)) {
      const loc = this.quests[id];
      if (!loc) continue;
      const prevStatus = loc.status;
      const prevStage = loc.stage ?? 0;
      this.quests[id] = {
        ...loc,
        ...(JSON.parse(JSON.stringify(rq)) as QuestDef),
      };
      if (rq.status === 'completed' && prevStatus !== 'completed') {
        this.onNotify('Party Quest Completed', rq.title);
      } else if (id === 'main_summoning' && (rq.stage ?? 0) > prevStage) {
        this.onNotify('Party Story Advanced', rq.title);
      }
    }
  }

  private sync(): void {
    if (this.onSyncOut) this.onSyncOut(this.serialize());
  }

  getQuest(id: string): QuestDef | undefined {
    return this.quests[id];
  }

  getTrackedQuest(): QuestDef {
    return this.quests[this.trackedQuestId] || this.quests.main_summoning;
  }

  setTrackedQuest(id: string): void {
    if (this.quests[id] && this.quests[id].status !== 'available') {
      this.trackedQuestId = id;
    }
  }

  getCompletedCount(): number {
    return Object.values(this.quests).filter((q) => q.status === 'completed').length;
  }

  getTotalCount(): number {
    return Object.keys(this.quests).length;
  }

  getFunnySideQuestsCompletedCount(): number {
    return FUNNY_SIDE_QUEST_IDS.filter((id) => this.quests[id]?.status === 'completed').length;
  }

  acceptSideQuest(id: string): void {
    const q = this.quests[id];
    if (!q || q.status !== 'available') return;
    q.status = 'active';
    this.trackedQuestId = id;
    this.onNotify('Side Quest Accepted', q.title);
    this.sync();
  }

  completeSideQuest(id: string): void {
    const q = this.quests[id];
    if (!q || q.status !== 'active') return;
    q.objectives.forEach((o) => {
      o.current = o.target;
      o.done = true;
    });
    q.status = 'completed';
    if (this.trackedQuestId === id) this.trackedQuestId = 'main_summoning';
    const reward = SIDE_QUEST_REWARDS[id];
    if (reward) {
      this.onReward(reward);
    }
    this.onNotify('Quest Completed', q.title);
    this.sync();
  }

  incrementObjective(qid: string, oid: string, amt = 1): boolean {
    const q = this.quests[qid];
    if (!q || q.status !== 'active') return false;
    const o = q.objectives.find((x) => x.id === oid);
    if (!o || o.done) return false;
    o.current = Math.min(o.target, o.current + amt);
    if (o.current >= o.target) o.done = true;
    this.onNotify('Objective Updated', `${o.text} (${o.current}/${o.target})`);
    this.sync();
    return true;
  }

  // =========================================================================
  // MAIN STORYLINE PROGRESSION (ACT 1 -> ACT 2 THREE WINGS -> ACT 3 FINALE)
  // =========================================================================
  advanceMainAfterRowan(): void {
    const q = this.quests.main_summoning;
    if (q.stage !== 0) return;
    q.stage = 1;
    q.act = 2;
    q.subtitle = 'Act II — Uniting the Three Wings';
    q.description =
      'Malakor’s Miasma of Mistrust turned neighboring lands against each other. Because you are an Otherworlder, you are immune! Unite all Three Wings in any order to light the Six Realm Seals at the Dragon Gate.';
    q.objectives = [
      {
        id: 'consult_elf',
        text: 'Unite Wing I: Elves & Fairies (Lyra → Thaelor & Lumeria)',
        current: 0,
        target: 1,
        done: false,
        targetPos: { x: -92, z: -4 },
      },
      {
        id: 'consult_dwarf',
        text: 'Unite Wing II: Dwarves & Giants (Balin → Khaz-9 & Brogmar)',
        current: 0,
        target: 1,
        done: false,
        targetPos: { x: 86, z: -12 },
      },
      {
        id: 'consult_demon',
        text: 'Unite Wing III: Demons & Beastfolk (Nyx → Vexar & Kaelen)',
        current: 0,
        target: 1,
        done: false,
        targetPos: { x: 60, z: 78 },
      },
    ];

    // Activate all 3 Wing story arcs (playable in any order)
    for (const wId of WING_STORY_QUEST_IDS) {
      if (this.quests[wId].status === 'available') {
        this.quests[wId].status = 'active';
      }
    }

    this.onReward({ xp: 40, gold: 25, item: 'health_potion' });
    this.trackedQuestId = 'main_summoning';
    this.onNotify('Act II Unlocked', 'Unite the Three Wings (Playable in Any Order)');
    this.onStoryBeat?.({
      actLabel: 'ACT II · THE SHATTERED SEALS',
      title: 'Unite the Three Wings',
      subtitle: 'Immune to the Miasma of Mistrust, cross every border and light all 6 Realm Seals',
    });
    this.sync();
  }

  markWingLeaderSpoken(wing: 'nature' | 'forge' | 'chaos'): void {
    const map = {
      nature: { qid: 'main_wing_nature', oid: 'talk_lyra_wing', label: 'Elven Ranger Lyra' },
      forge: { qid: 'main_wing_forge', oid: 'talk_balin_wing', label: 'Forge-Lord Balin' },
      chaos: { qid: 'main_wing_chaos', oid: 'talk_nyx_wing', label: 'Rebel Scout Nyx' },
    }[wing];

    const wq = this.quests[map.qid];
    if (!wq) return;
    if (wq.status === 'available') wq.status = 'active';
    const obj = wq.objectives.find((o) => o.id === map.oid);
    if (obj && !obj.done) {
      obj.current = 1;
      obj.done = true;
      this.onReward({ xp: 45, gold: 30 });
      this.onNotify('Story Progress', `Spoke with ${map.label}`);
      this.checkWingCompletion(wing);
      this.sync();
    }
  }

  onWingBossDefeated(bossId: BossId): void {
    const bossMap: Record<string, { wing: 'nature' | 'forge' | 'chaos'; qid: string; oid: string }> = {
      boss_thaelor: { wing: 'nature', qid: 'main_wing_nature', oid: 'defeat_thaelor' },
      boss_lumeria: { wing: 'nature', qid: 'main_wing_nature', oid: 'calm_lumeria' },
      boss_khaz9: { wing: 'forge', qid: 'main_wing_forge', oid: 'stop_khaz9' },
      boss_brogmar: { wing: 'forge', qid: 'main_wing_forge', oid: 'duel_brogmar' },
      boss_vexar: { wing: 'chaos', qid: 'main_wing_chaos', oid: 'overthrow_vexar' },
      boss_kaelen: { wing: 'chaos', qid: 'main_wing_chaos', oid: 'respect_kaelen' },
    };
    const hit = bossMap[bossId];
    if (!hit) return;

    const wq = this.quests[hit.qid];
    if (!wq) return;
    if (wq.status === 'available') wq.status = 'active';
    const obj = wq.objectives.find((o) => o.id === hit.oid);
    if (obj && !obj.done) {
      obj.current = 1;
      obj.done = true;
    }
    this.checkWingCompletion(hit.wing);
    this.sync();
  }

  private checkWingCompletion(wing: 'nature' | 'forge' | 'chaos'): void {
    const cfg = {
      nature: {
        qid: 'main_wing_nature',
        mainObjId: 'consult_elf',
        bossIds: ['defeat_thaelor', 'calm_lumeria'],
        reward: { xp: 140, gold: 90 },
        beatTitle: 'Elves & Fairies United!',
        beatSub: 'Wing I Seals lit — the Emerald Vine Arch shines with restored peace',
      },
      forge: {
        qid: 'main_wing_forge',
        mainObjId: 'consult_dwarf',
        bossIds: ['stop_khaz9', 'duel_brogmar'],
        reward: { xp: 165, gold: 110 },
        beatTitle: 'Dwarf-Giant Pact Restored!',
        beatSub: 'Wing II Seals lit — the Mountain Bridge echoes with forged unity',
      },
      chaos: {
        qid: 'main_wing_chaos',
        mainObjId: 'consult_demon',
        bossIds: ['overthrow_vexar', 'respect_kaelen'],
        reward: { xp: 190, gold: 130 },
        beatTitle: 'Alliance of Ash & Fang Forged!',
        beatSub: 'Wing III Seals lit — Demon rebels and Beastfolk stand together',
      },
    }[wing];

    const wq = this.quests[cfg.qid];
    if (!wq || wq.status === 'completed') return;
    const bothBossesDone = cfg.bossIds.every((id) => wq.objectives.find((o) => o.id === id)?.done);
    if (bothBossesDone) {
      wq.objectives.forEach((o) => {
        o.current = o.target;
        o.done = true;
      });
      wq.status = 'completed';
      this.onReward(cfg.reward);
      this.onStoryBeat?.({
        actLabel: 'WING UNITED',
        title: cfg.beatTitle,
        subtitle: cfg.beatSub,
      });
      // Advance main story wing objective cleanly
      if (this.quests.main_summoning.stage === 0) {
        this.advanceMainAfterRowan();
      }
      this.markMainEnvoyConsulted(cfg.mainObjId);
    }
  }

  markMainEnvoyConsulted(oid: string): void {
    const q = this.quests.main_summoning;
    if (q.stage !== 1) return;
    const o = q.objectives.find((x) => x.id === oid);
    if (!o || o.done) return;
    o.current = 1;
    o.done = true;
    this.onReward({ xp: 45, gold: 25 });
    if (q.objectives.every((x) => x.done)) {
      q.stage = 2;
      q.act = 3;
      q.subtitle = 'Act III — The Dragon Ascent';
      q.description =
        'All Six Realm Seals blaze at the Dragon Gate! Representatives of the united races cheer you on at the entrance. Ascend Dragon Peak and speak with Aurelion to begin the final battle!';
      q.objectives = [
        {
          id: 'speak_dragon',
          text: 'Pass the United Coalition & speak with Aurelion at Dragon Peak',
          current: 0,
          target: 1,
          done: false,
          targetPos: { x: 0, z: -84 },
        },
      ];
      this.onNotify('Act III Unlocked', 'All 6 Seals Lit — Storm the Dragon Ascent!');
      this.onStoryBeat?.({
        actLabel: 'ACT III · THE DRAGON ASCENT',
        title: 'All Eight Realms Stand With You',
        subtitle: 'The united races gather at the Dragon Gate — ascend to face Malakor!',
      });
    } else {
      this.onNotify('Main Quest Progress', o.text);
    }
    this.sync();
  }

  advanceMainToBoss(): void {
    const q = this.quests.main_summoning;
    if (q.stage !== 2) return;
    q.stage = 3;
    q.act = 3;
    q.subtitle = 'Act III — Skyrend Finale';
    q.description =
      'Enter Skyrend Summit Arena just ahead and defeat Malakor, the Corrupted Obsidian Wyrm, to shatter the Miasma of Mistrust forever!';
    q.objectives = [
      {
        id: 'slay_dragon',
        text: 'Defeat Malakor atop Skyrend Summit',
        current: 0,
        target: 1,
        done: false,
        targetPos: { x: 0, z: -118 },
        isBoss: true,
      },
    ];
    this.onReward({ xp: 75, item: 'sunberry_elixir' });
    this.onNotify('Final Trial', 'Slay Malakor atop Dragon Peak!');
    this.sync();
  }

  onBossDefeated(): void {
    const q = this.quests.main_summoning;
    q.stage = 4;
    q.act = 3;
    q.status = 'completed';
    q.subtitle = 'Epilogue — Hero of Aethelgaard';
    q.objectives = [
      {
        id: 'slay_dragon',
        text: 'Defeated Malakor and united all Eight Realms!',
        current: 1,
        target: 1,
        done: true,
      },
    ];
    q.description =
      'You shattered Malakor’s Miasma of Mistrust and united all Eight Realms! Keep exploring Aethelgaard to finish side quests and collect every Title.';
    this.onReward({ xp: 300, gold: 250, titleId: 'title_hero_aethelgaard' });
    this.onNotify('Hero of Aethelgaard', 'Malakor Vanquished — All Eight Realms Saved!');
    this.sync();
  }

  isReadyToTurnIn(id: string): boolean {
    const q = this.quests[id];
    return Boolean(q && q.status === 'active' && q.objectives[0]?.done && !q.objectives[1]?.done);
  }

  getNPCMarkerState(nid: string): '!' | '?' | '?dim' | null {
    const m = this.quests.main_summoning;
    if (nid === 'rowan') return m.stage === 0 ? '!' : null;

    // Wing Story Leaders
    if (nid === 'lyra') {
      if (this.isReadyToTurnIn('side_moonpetals')) return '?';
      const w1 = this.quests.main_wing_nature;
      const needsStory = w1.status === 'active' && !w1.objectives[0]?.done;
      if (needsStory || this.quests.side_moonpetals.status === 'available') return '!';
      return this.quests.side_moonpetals.status === 'active' ? '?dim' : null;
    }
    if (nid === 'balin') {
      const w2 = this.quests.main_wing_forge;
      if (w2.status === 'active' && !w2.objectives[0]?.done) return '!';
      return w2.status === 'active' ? '?dim' : null;
    }
    if (nid === 'nyx') {
      const w3 = this.quests.main_wing_chaos;
      if (w3.status === 'active' && !w3.objectives[0]?.done) return '!';
      return w3.status === 'active' ? '?dim' : null;
    }
    if (nid === 'thrain') {
      if (this.isReadyToTurnIn('side_starore')) return '?';
      if (this.quests.side_starore.status === 'available') return '!';
      return this.quests.side_starore.status === 'active' ? '?dim' : null;
    }
    if (nid === 'bramm') {
      if (this.isReadyToTurnIn('side_runestones')) return '?';
      if (this.quests.side_runestones.status === 'available') return '!';
      return this.quests.side_runestones.status === 'active' ? '?dim' : null;
    }
    if (nid === 'vexis') {
      if (this.isReadyToTurnIn('side_riftembers')) return '?';
      if (this.quests.side_riftembers.status === 'available') return '!';
      return this.quests.side_riftembers.status === 'active' ? '?dim' : null;
    }
    if (nid === 'aurelion') return m.stage === 2 ? '!' : null;

    // 12 Phase 2B Side Quest Givers
    const npcSideMap: Record<string, string> = {
      npc_barnaby: 'sq_truck_kun',
      npc_vane: 'sq_earth_relic',
      npc_snipps: 'sq_protag_hair',
      npc_aelindor: 'sq_bad_hair_day',
      npc_pip: 'sq_sugar_rush',
      npc_bramble: 'sq_size_matters',
      npc_borin: 'sq_unbreakable_walnut',
      npc_grog: 'sq_colossal_coward',
      npc_zibble: 'sq_infernal_hr',
      npc_fenrir: 'sq_not_fetching',
      npc_shadowclaw: 'sq_dramatic_rival',
      npc_pipwick: 'sq_hoard_audit',
    };
    const sqId = npcSideMap[nid];
    if (sqId) {
      const sq = this.quests[sqId];
      if (!sq) return null;
      if (this.isReadyToTurnIn(sqId)) return '?';
      if (sq.status === 'available') return '!';
      if (sq.status === 'active') return '?dim';
    }
    return null;
  }

  getCompassMarkers(): CompassMarker[] {
    const q = this.getTrackedQuest();
    if (!q || q.status !== 'active') return [];
    const list =
      q.type === 'Main Story'
        ? q.objectives.filter((o) => !o.done && o.targetPos)
        : [q.objectives.find((o) => !o.done && o.targetPos)].filter(
            (x): x is NonNullable<typeof x> => Boolean(x),
          );
    return list.map((o) => ({
      x: o.targetPos!.x,
      z: o.targetPos!.z,
      type: o.isBoss ? 'boss' : q.type === 'Main Story' ? 'main' : 'side',
      label: o.isBoss ? '☠' : q.type === 'Main Story' ? '★' : '◆',
    }));
  }
}
