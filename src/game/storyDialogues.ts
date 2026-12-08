import type { NPCEntity } from './entities';
import type { QuestManager } from './questManager';
import type { DialogueState } from './types';

export interface DialogueContext {
  qm: QuestManager;
  discoveredZonesCount: number;
  realmSealsCount: number;
  defeatedBosses: Set<string>;
  storyFlags: Record<string, boolean>;
  setStoryFlag: (key: string, val: boolean) => void;
  showDialogue: (state: DialogueState) => void;
  closeDialogue: () => void;
  healPlayer: (title: string, msg: string, burstHex: number) => void;
  showToast: (tag: string, msg: string, dur?: number) => void;
}

interface PortraitMeta {
  icon: string;
  bg: string;
  defaultTag?: string;
}

const PORTRAIT_MAP: Record<string, PortraitMeta> = {
  rowan: { icon: 'sage', bg: 'linear-gradient(135deg, #2b4c7e, #182742)', defaultTag: 'MAIN STORY' },
  lyra: { icon: 'elf', bg: 'linear-gradient(135deg, #1f6e52, #10382a)', defaultTag: 'WING 1 LEADER' },
  balin: { icon: 'dwarf', bg: 'linear-gradient(135deg, #9a5b24, #402612)', defaultTag: 'WING 2 LEADER' },
  nyx: { icon: 'demon', bg: 'linear-gradient(135deg, #8c2341, #381020)', defaultTag: 'WING 3 LEADER' },
  aurelion: { icon: 'dragon', bg: 'linear-gradient(135deg, #b88323, #422b0c)', defaultTag: 'ACT 3 · SUMMIT' },
  thrain: { icon: 'dwarf', bg: 'linear-gradient(135deg, #6b4c38, #2e2018)', defaultTag: 'DWARF ENVOY' },
  bramm: { icon: 'giant', bg: 'linear-gradient(135deg, #4f6b8a, #213042)', defaultTag: 'GIANT KEEPER' },
  vexis: { icon: 'demon', bg: 'linear-gradient(135deg, #6e263b, #29111c)', defaultTag: 'RIFT SCHOLAR' },
  sylphina: { icon: 'fairy', bg: 'linear-gradient(135deg, #2994a8, #144352)', defaultTag: 'GLADE KEEPER' },
  rogar: { icon: 'beast', bg: 'linear-gradient(135deg, #8f3b26, #3d1b12)', defaultTag: 'STEPPES SCOUT' },
  tala: { icon: 'beast', bg: 'linear-gradient(135deg, #a66c2b, #452b12)', defaultTag: 'STEPPES CHAMPION' },
  npc_barnaby: { icon: 'villager', bg: 'linear-gradient(135deg, #4b6e42, #23361f)', defaultTag: 'SIDE QUEST' },
  npc_vane: { icon: 'merchant', bg: 'linear-gradient(135deg, #6e2e5e, #30142a)', defaultTag: 'SIDE QUEST' },
  npc_snipps: { icon: 'barber', bg: 'linear-gradient(135deg, #27698f, #13354a)', defaultTag: 'SIDE QUEST' },
  npc_aelindor: { icon: 'elf', bg: 'linear-gradient(135deg, #23614e, #123329)', defaultTag: 'SIDE QUEST' },
  npc_pip: { icon: 'fairy', bg: 'linear-gradient(135deg, #b84282, #4d1938)', defaultTag: 'SIDE QUEST' },
  npc_bramble: { icon: 'fairy', bg: 'linear-gradient(135deg, #2b65c4, #142c5c)', defaultTag: 'SIDE QUEST' },
  npc_borin: { icon: 'dwarf', bg: 'linear-gradient(135deg, #873726, #3d1810)', defaultTag: 'SIDE QUEST' },
  npc_grog: { icon: 'giant', bg: 'linear-gradient(135deg, #53667d, #242f3d)', defaultTag: 'SIDE QUEST' },
  npc_zibble: { icon: 'imp', bg: 'linear-gradient(135deg, #a62b3b, #47121b)', defaultTag: 'SIDE QUEST' },
  npc_fenrir: { icon: 'beast', bg: 'linear-gradient(135deg, #3c5070, #1b2538)', defaultTag: 'SIDE QUEST' },
  npc_shadowclaw: { icon: 'beast', bg: 'linear-gradient(135deg, #4d1d3d, #1b0e1c)', defaultTag: 'SIDE QUEST' },
  npc_pipwick: { icon: 'kobold', bg: 'linear-gradient(135deg, #8c5a26, #3b2610)', defaultTag: 'SIDE QUEST' },
};

export function openStoryDialogue(npc: NPCEntity, ctx: DialogueContext): void {
  const { qm, closeDialogue } = ctx;
  const main = qm.getQuest('main_summoning')!;
  const meta = PORTRAIT_MAP[npc.id] ?? {
    icon: 'villager',
    bg: 'linear-gradient(135deg, #3a465c, #1c222e)',
  };

  const show = (body: string, choices: DialogueState['choices'], storyTag = meta.defaultTag) => {
    ctx.showDialogue({
      npcId: npc.id,
      npcName: npc.name,
      npcRace: npc.race,
      npcTitle: npc.title,
      portraitIcon: meta.icon,
      portraitBg: meta.bg,
      storyTag,
      body,
      choices,
    });
  };

  // =========================================================================
  // MAIN STORY: ELDER ROWAN (ACT 1 -> ACT 2 -> EPILOGUE)
  // =========================================================================
  if (npc.id === 'rowan') {
    const stage = main.stage ?? 0;
    if (stage === 0) {
      show(
        'By the Starlight—the Ancient Summoning Circle actually worked! Welcome to Elderbrook, Otherworlder. Forgive the abrupt bedroom abduction, truly... though I see you kept your pajamas-adjacent hoodie.',
        [
          {
            label: 'Wait—why did you yank me out of my bedroom at midnight?!',
            highlight: true,
            onSelect: () => {
              show(
                'Because Malakor, the Corrupted Wyrm of Dragon Peak, shattered the Six Realm Seals and loosed a "Miasma of Mistrust." Overnight, Elves turned on Fairies, Dwarves barricaded against Giants, and Demons clashed with the Beastfolk Steppes! Because you hail from Earth, the Miasma cannot touch your mind.',
                [
                  {
                    label: '[Accept Destiny] So I am the only one who can cross all borders?',
                    highlight: true,
                    onSelect: () => {
                      qm.advanceMainAfterRowan();
                      show(
                        'Precisely! Unite the Three Wings in any order: Lyra in Elf Forest (West), Forge-Lord Balin in Dwarf Mountains (East), and Rebel Scout Nyx in Demon Wastes (South-East). Break the Miasma, relight all 6 Realm Seals, and press [J] or [N] anytime to chart your path!',
                        [{ label: 'Alright, time to save eight realms!', highlight: true, onSelect: closeDialogue }],
                        'ACT 2 BEGINS',
                      );
                    },
                  },
                  {
                    label: '[Witty] Does this "Accidental Hero" gig come with a dental plan?',
                    highlight: true,
                    onSelect: () => {
                      qm.advanceMainAfterRowan();
                      show(
                        'Ha! Spirit like that will carry you far—though you might ask Imp Zibble in the Demon Wastes about dental plans. Seek Lyra (West), Forge-Lord Balin (East), and Scout-Captain Nyx (South-East) in any order to unite the Three Wings and relight the 6 Realm Seals!',
                        [{ label: 'Fair enough—let us roll!', highlight: true, onSelect: closeDialogue }],
                        'ACT 2 BEGINS',
                      );
                    },
                  },
                ],
                'ACT 1 · THE ACCIDENTAL HERO',
              );
            },
          },
          { label: 'Let me stretch my legs first.', onSelect: closeDialogue },
        ],
        'ACT 1 · PROLOGUE',
      );
      return;
    }

    if (stage >= 4) {
      show(
        `The Hero of Aethelgaard returns! All eight realms sing of how you shattered Malakor's Miasma and united Elves, Fairies, Dwarves, Giants, Demons, and Beastfolk. (${ctx.discoveredZonesCount}/8 Realms discovered · ${ctx.realmSealsCount}/6 Seals lit)`,
        [{ label: 'Not bad for someone summoned in a hoodie.', highlight: true, onSelect: closeDialogue }],
        'EPILOGUE',
      );
      return;
    }

    if (stage >= 2) {
      show(
        `The Three Wings stand united at last! Representatives of every realm have gathered at the Dragon Ascent entrance to the north to cheer you onward. Speak with Aurelion near the summit and end Malakor's reign! (${ctx.realmSealsCount}/6 Seals lit)`,
        [{ label: 'To Skyrend Summit!', highlight: true, onSelect: closeDialogue }],
        'ACT 3 · DRAGON ASCENT',
      );
      return;
    }

    show(
      `The Miasma of Mistrust still divides the Three Wings (${ctx.realmSealsCount}/6 Realm Seals lit · ${ctx.discoveredZonesCount}/8 Realms visited). Speak with Lyra (West), Forge-Lord Balin (East), and Scout-Captain Nyx (South-East)—and check the villagers around the plaza if you want some side-quest gold!`,
      [{ label: 'I am on it, Elder.', onSelect: closeDialogue }],
      'ACT 2 · UNITED FRONT',
    );
    return;
  }

  // =========================================================================
  // WING 1 STORY LEADER: LYRA OF SILVERLEAF (ELF FOREST -> FAIRY GLADE)
  // =========================================================================
  if (npc.id === 'lyra') {
    const wq = qm.getQuest('main_wing_nature')!;
    const sq = qm.getQuest('side_moonpetals')!;
    const choices: DialogueState['choices'] = [];

    if (wq.status === 'active' && !wq.objectives.find((o) => o.id === 'talk_lyra_wing')?.done) {
      choices.push({
        label: '[Wing 1 Story] Elder Rowan sent me—why are Elves & Fairies feuding?',
        highlight: true,
        onSelect: () => {
          qm.markWingLeaderSpoken('nature');
          show(
            'Malakor\'s Miasma whispered lies through the canopy! Our guardian Sylvan Warden Thaelor sealed the Vine Archway, and Arch-Fae Lumeria locked the Fairy Glade in a prism storm. Defeat both bosses to break their trance, claim the Nature Seals, and reconcile our peoples!',
            [{ label: 'I will calm Thaelor and Lumeria!', highlight: true, onSelect: closeDialogue }],
            'WING 1 · NATURE & MAGIC',
          );
        },
      });
    }

    if (qm.isReadyToTurnIn('side_moonpetals')) {
      choices.push({
        label: '[Complete Quest] Here are the 3 Moonpetal Blossoms!',
        highlight: true,
        onSelect: () => {
          qm.completeSideQuest('side_moonpetals');
          show('Radiant! Take this Silverleaf Blade—equip it from your Inventory [I]!', [
            { label: 'Thank you!', onSelect: closeDialogue },
          ]);
        },
      });
    } else if (sq.status === 'available') {
      choices.push({
        label: '[Side Quest] Need help gathering Moonpetal Blossoms?',
        highlight: true,
        onSelect: () => {
          qm.acceptSideQuest('side_moonpetals');
          show('Gather 3 glowing Moonpetal Blossoms around the grove and I will gift you a Silverleaf Blade!', [
            { label: 'Consider it done.', highlight: true, onSelect: closeDialogue },
          ]);
        },
      });
    }

    choices.push({ label: 'Farewell, Lyra.', onSelect: closeDialogue });
    const body =
      wq.status === 'completed'
        ? 'The Vine Archway blooms in harmony again! Elves and Fairies have dispatched envoys to the Dragon Ascent to stand behind you!'
        : 'Welcome to Silverleaf, Otherworlder. The canopy hums with uneasy magic since Malakor shattered the Seals.';
    show(body, choices);
    return;
  }

  // =========================================================================
  // WING 2 STORY LEADER: FORGE-LORD BALIN (DWARF MOUNTAINS -> GIANT PEAKS)
  // =========================================================================
  if (npc.id === 'balin') {
    const wq = qm.getQuest('main_wing_forge')!;
    const choices: DialogueState['choices'] = [];

    if (wq.status === 'active' && !wq.objectives.find((o) => o.id === 'talk_balin_wing')?.done) {
      choices.push({
        label: '[Wing 2 Story] What happened between the Dwarves and the Giants?',
        highlight: true,
        onSelect: () => {
          qm.markWingLeaderSpoken('forge');
          show(
            'Malakor\'s Miasma fried the logic-runes of our Runeforged Automaton Khaz-9 and drove Titan Chieftain Brogmar into a frost-fury across the Stone Bridge! Shut down Khaz-9 to the north-east, cross into Giant Peaks to calm Brogmar, and the Forge-Giant Pact will stand again!',
            [{ label: 'Two giant problems, one hero. On it!', highlight: true, onSelect: closeDialogue }],
            'WING 2 · FORGE & GIANTS',
          );
        },
      });
    }
    choices.push({ label: 'Keep your anvil hot, Balin.', onSelect: closeDialogue });
    const body =
      wq.status === 'completed'
        ? 'Har! Khaz-9 is back to forging horseshoes and Brogmar sent a keg of Frost-Ale across the bridge! Dwarves and Giants are rallying for you at Dragon Gate!'
        : 'Hail, Outsider! Mind the sparks—ever since the Six Seals cracked, our mountain defense golem has been firing magma vents at anything with legs.';
    show(body, choices);
    return;
  }

  // =========================================================================
  // WING 3 STORY LEADER: SCOUT-CAPTAIN NYX (DEMON WASTES -> DEMI-HUMAN STEPPES)
  // =========================================================================
  if (npc.id === 'nyx') {
    const wq = qm.getQuest('main_wing_chaos')!;
    const choices: DialogueState['choices'] = [];

    if (wq.status === 'active' && !wq.objectives.find((o) => o.id === 'talk_nyx_wing')?.done) {
      choices.push({
        label: '[Wing 3 Story] A rebel Demon? Tell me how to stop this border war.',
        highlight: true,
        onSelect: () => {
          qm.markWingLeaderSpoken('chaos');
          show(
            'Don\'t look so surprised—not every Demon wants to be Malakor\'s unpaid intern! Abyssal General Vexar fell completely to the Miasma and provoked Warlord Kaelen the Fang in the Demi-Human Steppes. Defeat Vexar, cross the Obsidian Canyon, best Kaelen in honorable combat, and our clans will unite!',
            [{ label: 'I will forge the Chaos-Steppes Alliance!', highlight: true, onSelect: closeDialogue }],
            'WING 3 · CHAOS & BEASTFOLK',
          );
        },
      });
    }
    choices.push({ label: 'Stay out of the lava, Nyx.', onSelect: closeDialogue });
    const body =
      wq.status === 'completed'
        ? 'You actually pulled it off! Vexar\'s dark leash is broken and Warlord Kaelen practically adopted half our scouts. Our banners are already flying at the Dragon Ascent!'
        : 'Psst—over here, Otherworlder. Keep your head low; General Vexar is in a terrible mood today.';
    show(body, choices);
    return;
  }

  // =========================================================================
  // ACT 3: ANCIENT DRAGON AURELION
  // =========================================================================
  if (npc.id === 'aurelion') {
    const stage = main.stage ?? 0;
    const sealNote =
      ctx.realmSealsCount >= 6
        ? ' All 6 Realm Seals blaze behind you, and the United Coalition cheers at the Dragon Gate!'
        : ` (${ctx.realmSealsCount}/6 Realm Seal Pedestals lit along the Ascent.)`;

    if (stage < 2) {
      show(
        `Speak first with Elder Rowan and unite the Three Wings (Elves & Fairies, Dwarves & Giants, Demons & Beastfolk) before ascending to face my corrupted brother Malakor.${sealNote}`,
        [{ label: 'I will unite the realms first.', onSelect: closeDialogue }],
        'ACT 3 · LOCKED SUMMIT',
      );
    } else if (stage === 2) {
      show(
        `You did it, Otherworlder! I cast the Summoning Spell across worlds hoping someone immune to the Miasma could heal this broken land—and you united all Eight Realms.${sealNote} Step north into Skyrend Summit Arena and free Malakor from the Shadow!`,
        [
          {
            label: '[Final Battle] For Aethelgaard—let us face Malakor!',
            highlight: true,
            onSelect: () => {
              qm.advanceMainToBoss();
              closeDialogue();
            },
          },
        ],
        'ACT 3 · FINAL ASCENT',
      );
    } else if (stage === 3) {
      show(
        `Malakor awaits just north in the pillared Summit Arena! Below 50% health he enters Shadow Enrage—dodge his triple fireballs and Shadow Nova!${sealNote}`,
        [{ label: 'Into the final battle!', highlight: true, onSelect: closeDialogue }],
        'FINAL BATTLE',
      );
    } else {
      show(
        `The Miasma is gone, and Malakor's spirit rests at peace! Every wing of Aethelgaard honors you as the Hero of Aethelgaard.${sealNote}`,
        [{ label: 'Thank you for summoning me, Aurelion.', onSelect: closeDialogue }],
        'EPILOGUE',
      );
    }
    return;
  }

  // =========================================================================
  // CLASSIC ENVOYS & WING HELPERS (100% PRESERVED)
  // =========================================================================
  const classicSideMap: Record<string, [string, string, string]> = {
    thrain: ['side_starore', 'Star-Iron Chunks', 'Star-Iron Broadsword'],
    bramm: ['side_runestones', 'Titan Runestones', 'Titanbone Cleaver'],
    vexis: ['side_riftembers', 'Rift Embers', 'Obsidian Aegis'],
  };
  if (classicSideMap[npc.id]) {
    const [sqId, itemLabel, rewardName] = classicSideMap[npc.id];
    const sq = qm.getQuest(sqId)!;
    const ch: DialogueState['choices'] = [];

    if (qm.isReadyToTurnIn(sqId)) {
      ch.push({
        label: `[Complete Quest] Finished the ${itemLabel}!`,
        highlight: true,
        onSelect: () => {
          qm.completeSideQuest(sqId);
          show(`Masterful work! Take this ${rewardName}—equip it from your Inventory [I]!`, [
            { label: 'Thank you!', onSelect: closeDialogue },
          ]);
        },
      });
    } else if (sq.status === 'available') {
      ch.push({
        label: `[Side Quest] How can I help in ${npc.race} lands?`,
        highlight: true,
        onSelect: () => {
          qm.acceptSideQuest(sqId);
          show(`Find 3 ${itemLabel} nearby and return to me—I will reward you with the ${rewardName}!`, [
            { label: 'Accepted!', highlight: true, onSelect: closeDialogue },
          ]);
        },
      });
    }
    ch.push({ label: 'Farewell.', onSelect: closeDialogue });
    show('Greetings, Otherworlder. Stay sharp—Miasma-touched foes patrol the roads.', ch);
    return;
  }

  if (npc.id === 'sylphina') {
    const lumeriaDead = ctx.defeatedBosses.has('boss_lumeria');
    show(
      lumeriaDead
        ? 'The crystal pond shimmers with pure starlight once more! Thank you for freeing Arch-Fae Lumeria and reconciling Fairies and Elves.'
        : 'Welcome past the Vine Archway into the Fairy Glade! Beyond the crystal pond waits Arch-Fae Lumeria—watch out for her Prism Beams and homing Star Orbs.',
      [
        {
          label: 'Receive Fairy Dew Blessing (Restore HP & Mana)',
          highlight: true,
          onSelect: () => {
            ctx.healPlayer('Fairy Blessing', 'Health, Stamina & Mana restored!', 0x67e8f9);
            closeDialogue();
          },
        },
        { label: 'Farewell, Sylphina.', onSelect: closeDialogue },
      ],
    );
    return;
  }

  if (npc.id === 'rogar') {
    const kaelenDead = ctx.defeatedBosses.has('boss_kaelen');
    show(
      kaelenDead
        ? 'Warlord Kaelen bowed to your strength! The Beastfolk clans of the Golden Savannah honor you as Fang-Breaker.'
        : 'You crossed the Scarred Obsidian Canyon! South-west of our sparring ring waits Warlord Kaelen the Fang. Stay mobile when he leaps!',
      [{ label: 'I will face Kaelen.', highlight: true, onSelect: closeDialogue }],
    );
    return;
  }

  if (npc.id === 'tala') {
    show(
      'Welcome to the Demi-Human Steppes! Train by the timber sparring ring before challenging Warlord Kaelen—dodge through his Battle-Roar Shockwave with [Alt/C]!',
      [
        {
          label: 'Drink Savannah Herb Tonic (Restore HP & Stamina)',
          highlight: true,
          onSelect: () => {
            ctx.healPlayer('Savannah Tonic', 'Health & Stamina fully restored!', 0xf5c04e);
            closeDialogue();
          },
        },
        { label: 'Thanks for the tip!', onSelect: closeDialogue },
      ],
    );
    return;
  }

  // =========================================================================
  // 12 HILARIOUS SELF-AWARE ISEKAI SIDE QUESTS
  // =========================================================================
  const handleFunnyQuest = (cfg: {
    questId: string;
    introBody: string;
    acceptLabel: string;
    acceptReply: string;
    inProgressBody: string;
    turnInLabel: string;
    turnInReply: string;
    completedBody: string;
    customTurnIn?: () => void;
  }) => {
    const q = qm.getQuest(cfg.questId)!;
    if (q.status === 'completed') {
      show(cfg.completedBody, [{ label: 'Catch you later!', onSelect: closeDialogue }], 'QUEST COMPLETE');
      return;
    }
    if (qm.isReadyToTurnIn(cfg.questId)) {
      if (cfg.customTurnIn) {
        cfg.customTurnIn();
        return;
      }
      show(
        cfg.inProgressBody,
        [
          {
            label: cfg.turnInLabel,
            highlight: true,
            onSelect: () => {
              qm.completeSideQuest(cfg.questId);
              show(cfg.turnInReply, [{ label: 'Awesome—worth every second!', highlight: true, onSelect: closeDialogue }], 'REWARD EARNED');
            },
          },
          { label: 'Hold that thought.', onSelect: closeDialogue },
        ],
        'READY TO TURN IN',
      );
      return;
    }
    if (q.status === 'active') {
      show(cfg.inProgressBody, [{ label: 'Working on it!', onSelect: closeDialogue }], 'SIDE QUEST ACTIVE');
      return;
    }
    show(
      cfg.introBody,
      [
        {
          label: cfg.acceptLabel,
          highlight: true,
          onSelect: () => {
            qm.acceptSideQuest(cfg.questId);
            show(cfg.acceptReply, [{ label: 'On the case!', highlight: true, onSelect: closeDialogue }], 'SIDE QUEST ACCEPTED');
          },
        },
        { label: 'I have enough trauma for one day.', onSelect: closeDialogue },
      ],
      'SIDE QUEST',
    );
  };

  // 1. Main Village — Beware of Truck-Kun
  if (npc.id === 'npc_barnaby') {
    handleFunnyQuest({
      questId: 'sq_truck_kun',
      introBody:
        'Psst! Hey, Otherworlder! Keep your eyes peeled! Folks say every hero from your world arrives after getting bonked by a mythical iron beast called "Truck-Kun"—and I just spotted three massive skid marks around the village!',
      acceptLabel: '[Accept] Wait... Truck-Kun followed me here?! I better inspect those skid marks.',
      acceptReply:
        'Thank the stars! Check all 3 suspicious skid marks around Elderbrook Plaza. If you hear a horn honk, DIVE!',
      inProgressBody:
        'Did you inspect all 3 skid marks around Elderbrook yet? I swear I heard squeaky brakes behind the bakery!',
      turnInLabel: '[Report] False alarm, Barnaby—those are just runaway turnip-cart tracks.',
      turnInReply:
        'A turnip cart?! *Whew!* My heart nearly jumped out of my tunic! Here—take these gold coins, a potion, and the proud Title « Truck-Kun Survivor »!',
      completedBody:
        'I still look both ways before crossing the village well, just in case a rogue delivery van spawns out of a portal.',
    });
    return;
  }

  // 2. Main Village — Authentic Earth Relic (with branching Expose Scam vs. Cursed Toaster!)
  if (npc.id === 'npc_vane') {
    handleFunnyQuest({
      questId: 'sq_earth_relic',
      introBody:
        'Step right up, Otherworlder! Behold my rarest treasure—an "Ancient Arcane Summoning Box" from your own dimension! Only 5,000 gold! Go ahead, inspect it right beside my stall and tell the crowd how priceless it is!',
      acceptLabel: '[Accept] Let me take a closer look at this "ancient artifact"...',
      acceptReply:
        'Marvel at its twin dark portals and mystical chrome sheen! Inspect it on the pedestal right next to me!',
      inProgressBody:
        'Well? Have you inspected the sacred Summoning Box right next to my stall? Magnificent craftsmanship, eh?',
      turnInLabel: '',
      turnInReply: '',
      completedBody: ctx.storyFlags.vane_toaster_route
        ? 'Fine, FINE, it only makes crispy bread—and only if you find a "120-volt wall outlet," whatever dark sorcery that is!'
        : 'Keep that Demon Bread-Scorcher away from my stall! I am sticking to honest potions from now on!',
      customTurnIn: () => {
        show(
          'Well, Otherworlder? You inspected the gleaming Twin-Slot Artifact! Tell me—what ancient earthbound power slumbers inside it?',
          [
            {
              label: '[Expose Scam] Dude, that is a broken $19.99 kitchen toaster.',
              highlight: true,
              onSelect: () => {
                ctx.setStoryFlag('vane_toaster_route', true);
                qm.completeSideQuest('sq_earth_relic');
                show(
                  'A... "toas-ter"?! You mean I paid a goblin 400 gold for a glorified bread-warmer?! Ugh, take it for free and keep your voice down! Here—gold and the Title « Certified Toaster Inspector »!',
                  [{ label: 'Pleasure doing business!', highlight: true, onSelect: closeDialogue }],
                  'SCAM EXPOSED!',
                );
              },
            },
            {
              label: '[Bluff] Gasp! That is the Cursed Bread-Scorcher of Suburban Doom!',
              highlight: true,
              onSelect: () => {
                ctx.setStoryFlag('vane_toaster_route', false);
                qm.completeSideQuest('sq_earth_relic');
                show(
                  'C-CURSED?! Take it!! Get it off my velvet pedestal right now! I will PAY you 110 gold to haul that chrome abomination away—and everyone shall know you as a « Certified Toaster Inspector »!',
                  [{ label: 'Hehehe. Happy to contain the threat.', highlight: true, onSelect: closeDialogue }],
                  'BLUFF SUCCESS!',
                );
              },
            },
          ],
          'MAKE YOUR CHOICE',
        );
      },
    });
    return;
  }

  // 3. Main Village — Isekai Protagonist Hair
  if (npc.id === 'npc_snipps') {
    handleFunnyQuest({
      questId: 'sq_protag_hair',
      introBody:
        'HOLD EVERYTHING! Stop the quest! You\'re an Otherworlder hero, yes? Then WHY does your hair obey normal gravity?! You need twelve-inch anime spikes that defy wind, rain, and basic physics!',
      acceptLabel: '[Accept] Honestly, my hair could use more main-character energy.',
      acceptReply:
        'YES! Bring me 3 globs of Static-Charged Slime Gel from the outskirts of Elderbrook and I shall sculpt a legend!',
      inProgressBody:
        'Bring me 3 Static-Charged Slime Gels from around Elderbrook—regular hair wax just melts under dragon fire!',
      turnInLabel: '[Turn In] Got all 3 Static Slime Gels! Try not to electrocute me.',
      turnInReply:
        '*ZAP! SNIP! WHOOSH!* Magnificent! Every strand stands at a heroic 45-degree angle! Take this Static-Gel Hairband and the Title « Spiky-Haired Protagonist »!',
      completedBody:
        'Look at that aerodynamic silhouette! Even Malakor will tremble before your sheer follicle volume!',
    });
    return;
  }

  // 4. Elf Forest — 300-Year Bad Hair Day
  if (npc.id === 'npc_aelindor') {
    handleFunnyQuest({
      questId: 'sq_bad_hair_day',
      introBody:
        '*Gasp!* Do not look at me! For three hundred glorious years my silken locks have remained immaculately parted—until a mischievous Wind Sprite snatched my Enchanted Comb and stashed it deep in the western grove!',
      acceptLabel: '[Accept] A 300-year hair streak is on the line? I will recover your comb!',
      acceptReply:
        'Bless your noble soul! Follow the western grove trail to the sprite\'s glowing stash and rescue my dignity!',
      inProgressBody:
        'Hurry, traveler! I can feel a single split end forming as we speak! The Wind Sprite stashed my comb deeper west in Elf Forest.',
      turnInLabel: '[Turn In] Here is your Enchanted Comb, Lord Aelindor!',
      turnInReply:
        '*Sweeps hair in slow motion with sparkles* Oh, thank the Silver Canopy! Take my spare 300-Year Enchanted Comb, gold, and the exalted Title « Follicle Savior »!',
      completedBody:
        'Three hundred years and one day of flawless hair. The bards shall sing of your timely intervention.',
    });
    return;
  }

  // 5. Fairy Glade — Emergency Sugar Rush
  if (npc.id === 'npc_pip') {
    handleFunnyQuest({
      questId: 'sq_sugar_rush',
      introBody:
        'CODE MAGENTA! Half the Fairy Glade accidentally brewed Triple-Espresso Starlight Nectar! Two pixies already painted an entire mushroom plaid in four seconds and one is trying to race a comet!',
      acceptLabel: '[Accept] Yikes! What calms down hyper-caffeinated fairies?',
      acceptReply:
        'Calming Moon-Berries! Pluck 3 glowing violet Moon-Berries around the Fairy Glade before someone vibrates into next Tuesday!',
      inProgressBody:
        'Quickly! Gather 3 Calming Moon-Berries across the Fairy Glade before the pixies reorganize the entire forest by alphabetical order!',
      turnInLabel: '[Turn In] Three fresh Calming Moon-Berries—deploy the chamomile!',
      turnInReply:
        'Phew! Everyone is finally yawning and floating below the speed of sound! Take these Sunberry Elixirs and the Title « Sugar-Crash Warden »!',
      completedBody:
        'All quiet in the glade... except one fairy who still insists on humming at 190 beats per minute.',
    });
    return;
  }

  // 6. Fairy Glade — Size Matters
  if (npc.id === 'npc_bramble') {
    handleFunnyQuest({
      questId: 'sq_size_matters',
      introBody:
        'HALT, TITAN OF THE GIANT BOOTS! I am Sir Bramble the Bold—six inches of pure chivalric fury! Dare you mock my stature? Then face my summoned Spark-Sprite Champion in glorious combat to prove your honor!',
      acceptLabel: '[Accept] I would never mock a 6-inch knight! Bring on your champion!',
      acceptReply:
        'HA! Spoken like a worthy colossus! My Mighty Spark-Sprite awaits just west of me—EN GARDE!',
      inProgressBody:
        'My Spark-Sprite Champion hovers just west of here! Strike true, giant—and watch your shoelaces!',
      turnInLabel: '[Turn In] Your Spark-Sprite has been honorably defeated, Sir Bramble!',
      turnInReply:
        'MAGNIFICENT! You fought with grace and did not even step on my tiny cape! I hereby dub thee « Foe of Mild Inconvenience »!',
      completedBody:
        'Should Malakor ever shrink to six inches tall, call upon Sir Bramble—I shall poke his shins relentlessly!',
    });
    return;
  }

  // 7. Dwarf Mountains — The Unbreakable Walnut
  if (npc.id === 'npc_borin') {
    handleFunnyQuest({
      questId: 'sq_unbreakable_walnut',
      introBody:
        'GRRR! Forty years I\'ve forged dragon-slaying axes, and today I met my match—ONE SINGLE WALNUT! Shattered three mythril hammers on its shell! I need an ultra-dense Forge-Crystal from the eastern ridge to crack this smug nut open!',
      acceptLabel: '[Accept] Wait... you want a legendary forge crystal for a walnut? Count me in.',
      acceptReply:
        'It\'s a matter of DWARVEN PRIDE now! Grab that glowing orange Forge-Crystal up on the eastern ridge!',
      inProgressBody:
        'Look at it sitting on my anvil, mocking me! Grab the Forge-Crystal on the eastern Dwarf Mountains ridge!',
      turnInLabel: '[Turn In] Here is your ultra-dense Forge-Crystal, Borin!',
      turnInReply:
        '*KABOOM!* HAHAHA! CRACKED IT! ...Wait, it was empty inside?! Doesn\'t matter—VICTORY IS MINE! Keep this Nutcracker War-Mallet and the Title « Walnut Cracker »!',
      completedBody:
        'Next time I\'m buying pre-shelled almonds. No fruit of nature humiliates Borin twice!',
    });
    return;
  }

  // 8. Giant Peaks — Colossal Coward
  if (npc.id === 'npc_grog') {
    handleFunnyQuest({
      questId: 'sq_colossal_coward',
      introBody:
        'EEP!! DON\'T COME ANY CLOSER—NO, WAIT, DO COME CLOSER! There\'s a... a HORRIFYING, SQUISHY, JIGGLY MONSTER right at the base of my boulder! It blinked at me! Please, tiny hero, defeat it so I can come down!',
      acceptLabel: '[Accept] You are 15 feet tall and terrified of a Level-1 Doorstep Slime?! Fine, I got it.',
      acceptReply:
        'IT HAS NO BONES! HOW CAN YOU TRUST SOMETHING WITH NO BONES?! Please squish it—it\'s right over there!',
      inProgressBody:
        '*Shivering on boulder* Is it gone?! The tiny green Doorstep Slime is right down by the path—please banish it!',
      turnInLabel: '[Turn In] All clear, Grog! The terrifying 30-HP slime has been vanquished.',
      turnInReply:
        '*Climbs down shakily* You\'re braver than a hundred mountain titans! Take my gold stash, elixirs, and the legendary Title « Slime Exterminator »!',
      completedBody:
        'Dragons? Easy. Avalanches? Fun. Tiny gelatinous blobs with googly eyes? Absolutely not.',
    });
    return;
  }

  // 9. Demon Wastes — Infernal HR Department
  if (npc.id === 'npc_zibble') {
    handleFunnyQuest({
      questId: 'sq_infernal_hr',
      introBody:
        '*Sighs into clipboard* Hi, Zibble from Infernal Human Resources. Ever since Malakor canceled Casual Friday and replaced dental insurance with "character-building brimstone," morale has tanked. Could you gather 3 Signed Complaint Scrolls from the Wastes?',
      acceptLabel: '[Accept] Even the Demon Wastes has HR paperwork? Let me grab those scrolls.',
      acceptReply:
        'You\'re a lifesaver! Look for 3 glowing pink Complaint Scrolls scattered across the Demon Wastes—watch out for Marauders who haven\'t had their coffee break!',
      inProgressBody:
        'Still waiting on those 3 Signed Complaint Scrolls across the Demon Wastes so I can file Form 666-B!',
      turnInLabel: '[Turn In] All 3 Complaint Scrolls collected and notarized!',
      turnInReply:
        'Phenomenal! With these signatures, we\'re getting vision, dental, AND two weeks of paid volcano leave! Take this Infernal Dental Plan Stamp and the Title « Infernal Union Rep »!',
      completedBody:
        'Good news—management approved lukewarm water coolers in the basalt canyon! Solidarity forever!',
    });
    return;
  }

  // 10. Demi-Human Steppes — Totally Not Fetching
  if (npc.id === 'npc_fenrir') {
    handleFunnyQuest({
      questId: 'sq_not_fetching',
      introBody:
        '*Tail definitely not wagging* Ahem. Hail, traveler. I am conducting a solemn, dignified warrior ritual called "Tactical Glowing-Orb Interception." I threw 3 Arcane Orbs across the savannah. Go retrieve them—and DO NOT call it fetch!',
      acceptLabel: '[Accept] Right. Totally dignified tactical orb interception. I will grab them.',
      acceptReply:
        'Excellent! Recover all 3 golden Arcane Orbs across the Steppes! ...Wait, why am I getting excited when you run after them?!',
      inProgressBody:
        'Any luck with the 3 golden Arcane Orbs across the Demi-Human Steppes? Remember—this is TACTICS, not fetch!',
      turnInLabel: '[Turn In] All 3 Arcane Orbs retrieved, Fenrir. Who is a proud warrior?',
      turnInReply:
        'I AM! ...Ahem, I mean, satisfactory tactical execution! Take these coins, elixir, and the deeply dignified Title « Totally Not Fetching »!',
      completedBody:
        '*Stares intensely at a stick on the ground* ...No. Stay disciplined, Fenrir.',
    });
    return;
  }

  // 11. Demi-Human Steppes — The Overly Dramatic Rival
  if (npc.id === 'npc_shadowclaw') {
    handleFunnyQuest({
      questId: 'sq_dramatic_rival',
      introBody:
        '*Stares dramatically into the wind* Heh... so you\'re the "Otherworlder." *Flips black cape* You think you can stroll into Aethelgaard without an edgy rival monologuing at you? Prove your Edge Rating by defeating 5 wild monsters anywhere in the world!',
      acceptLabel: '[Accept] Are you seriously holding a rival audition right now? Challenge accepted.',
      acceptReply:
        'Hmph... defeat 5 wild beasts or monsters and return to me when the shadows lengthen... or whenever you\'re done, I\'m free all afternoon.',
      inProgressBody:
        '*Practices brooding pose* Defeat 5 wild monsters across the realms to prove you are worthy of my overly dramatic rivalry!',
      turnInLabel: '[Turn In] Five monsters down! Am I edgy enough to be your rival now?',
      turnInReply:
        'Impossible... your protagonist aura is blinding! *Dramatically tosses spare cloak* Take my Overly Dramatic Cape and the supreme Title « Senpai of Dramatic Capes »!',
      completedBody:
        'Next time we meet, I shall stand on a slightly taller rock so my cape billows 18% harder. Farewell... rival!',
    });
    return;
  }

  // 12. Dragon Realm — Hoard Tax Audit
  if (npc.id === 'npc_pipwick') {
    handleFunnyQuest({
      questId: 'sq_hoard_audit',
      introBody:
        '*Adjusts tiny spectacles* Excuse me! Pipwick, Royal Hoard Auditor! Do you have ANY idea how messy Dragon Realm taxes got under Malakor? Three Rogue Hoard Drakes up the mountain haven\'t filed a single treasure receipt in 400 years—go audit them with extreme prejudice!',
      acceptLabel: '[Accept] Time to serve some medieval tax enforcement!',
      acceptReply:
        'Marvelous! Defeat all 3 Rogue Hoard Drakes patrolling the slopes of Dragon Realm and bring back their compliance!',
      inProgressBody:
        'Those 3 Rogue Hoard Drakes are still dodging their treasure audits along the Dragon Realm slopes! Bonk them for the ledger!',
      turnInLabel: '[Turn In] All 3 Rogue Hoard Drakes thoroughly audited!',
      turnInReply:
        'SPLENDID! The books are balanced down to the last copper! Take your generous contractor fee, Sunberry Elixirs, and the official Title « Royal Hoard Auditor »!',
      completedBody:
        'Even Malakor has to declare stolen crowns as taxable income. Nobody escapes the Royal Ledger!',
    });
  }
}
