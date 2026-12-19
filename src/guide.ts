export type GuideGroup = 'Act 1' | 'Act 2' | 'Act 3' | 'Act 4' | 'Act 5' | 'Act 6' | 'Endgame'
export type GuideRewardKind = 'permanent' | 'choice' | 'encounter' | 'none'

export interface GuideSource {
  label: string
  url: string
}

export interface GuideChoiceSet {
  mode: 'permanent' | 'swappable'
  note: string
  options: { label: string; detail?: string }[]
}

export interface Guide {
  id: string
  name: string
  group: GuideGroup
  zone: string
  zones?: string[]
  kindLabel: string
  tags: string[]
  aliases?: string[]
  summary: string
  whereToGo: string
  whatToDo: string
  reward?: string
  rewardKind: GuideRewardKind
  rewardDetail?: string
  claimStep?: string
  choices?: GuideChoiceSet
  tips: string[]
  caveat?: string
  relatedId?: string
  wiki: string
  source?: string
  sources?: GuideSource[]
  confirmedPatch?: string
  checkedDate: string
  confirmInGame?: string
}

export const GUIDE_GROUPS: readonly GuideGroup[] = ['Act 1', 'Act 2', 'Act 3', 'Act 4', 'Act 5', 'Act 6', 'Endgame']
export const CAMPAIGN_GROUPS: readonly GuideGroup[] = ['Act 1', 'Act 2', 'Act 3', 'Act 4', 'Act 5', 'Act 6']

const CHECKED_DATE = '2026-12-12'

export const guides: Guide[] = [
  {
    id: 'clearfell',
    name: 'Beira of the Rotten Pack',
    group: 'Act 1',
    zone: 'Clearfell',
    kindLabel: 'Optional Boss · Cold',
    tags: ['Permanent reward', 'Boss', 'Cold'],
    aliases: ['cold res', 'cold resistance', 'beira', 'rotten pack', 'wolves'],
    summary: 'Optional Act 1 frost-wolf boss guarding a permanent +10% Cold Resistance bonus.',
    whereToGo: 'Search the outer edges of Clearfell for a frozen clearing surrounded by wolves.',
    whatToDo: 'Defeat Beira of the Rotten Pack while dodging her expanding ice ground rings and leap slams.',
    reward: '+10% to Cold Resistance',
    rewardKind: 'permanent',
    rewardDetail: 'Permanent character resistance bonus.',
    claimStep: 'Pick up and right-click the dropped consumable in your inventory after the fight.',
    tips: [
      'Sidestep out of white frost circles before they detonate.',
      'Equip a Sapphire Charm or cold-resist gear if your Cold Resistance is still low.',
    ],
    wiki: 'Beira_of_the_Rotten_Pack',
    sources: [
      { label: 'PoE2Wiki: Beira of the Rotten Pack', url: 'https://www.poe2wiki.net/wiki/Beira_of_the_Rotten_Pack' },
      { label: 'PoE2DB: Act 1', url: 'https://poe2db.tw/us/Act_1' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'crowbell',
    name: 'The Crowbell',
    group: 'Act 1',
    zone: 'Hunting Grounds',
    kindLabel: 'Optional Boss · Skill Points',
    tags: ['Permanent reward', 'Boss', 'Skill points'],
    aliases: ['book of specialisation', 'passive points', 'weapon set', 'crowbell'],
    summary: 'Multi-arena Act 1 optional boss that drops a Book of Specialisation for +2 Weapon Set Passive Skill Points.',
    whereToGo: 'Explore Hunting Grounds until you find The Crowbell’s walled ritual arena.',
    whatToDo: 'Damage The Crowbell until it breaks the wall and retreats, follow it through each connected arena, and defeat it in the final chamber.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Book of Specialisation (+2 passive skill points for Weapon Set allocation).',
    claimStep: 'Pick up the Book of Specialisation drop and right-click it in your inventory.',
    tips: [
      'Give its wide bell swings space and wait out the delayed overhead slam before countering.',
      'Check the ground after the final arena phase so you do not leave the Book behind.',
    ],
    wiki: 'The_Crowbell',
    sources: [
      { label: 'PoE2Wiki: The Crowbell', url: 'https://www.poe2wiki.net/wiki/The_Crowbell' },
      { label: 'PoE2DB: Act 1', url: 'https://poe2db.tw/us/Act_1' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'king',
    name: 'The King in the Mists',
    group: 'Act 1',
    zone: 'Freythorn',
    kindLabel: 'Ritual Boss · Spirit',
    tags: ['Permanent reward', 'Boss', 'Spirit'],
    aliases: ['spirit', 'ritual', 'freythorn', 'gembloom skull', 'king in the mists'],
    summary: 'Ritual encounter in Freythorn that grants +30 Spirit — your first permanent Spirit upgrade.',
    whereToGo: 'Clear the three Ritual Altars in Freythorn, then activate the fourth main altar to enter the boss arena.',
    whatToDo: 'Defeat The King in the Mists across his two phases while obeying his coloured curse prompts.',
    reward: '+30 Spirit',
    rewardKind: 'permanent',
    rewardDetail: 'Permanent +30 maximum Spirit (campaign encounter reward, distinct from the Endgame Ritual boss).',
    claimStep: 'Pick up the Gembloom Skull dropped on defeat and right-click it in your inventory.',
    tips: [
      'Watch the debuff colour above your character: stand completely still during Purple (Ritual of Paralysis) and keep moving during Red (Ritual of Dance).',
      'Clear the ritual totems and adds quickly in Phase 2 so arena clutter stays manageable.',
    ],
    wiki: 'The_King_in_the_Mists',
    sources: [
      { label: 'PoE2Wiki: The King in the Mists', url: 'https://www.poe2wiki.net/wiki/The_King_in_the_Mists' },
      { label: 'PoE2DB: Act 1', url: 'https://poe2db.tw/us/Act_1' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'lost-lute',
    name: 'The Lost Lute',
    group: 'Act 1',
    zone: 'Ogham Farmlands',
    zones: ['Clearfell Encampment'],
    kindLabel: 'Side Quest · Skill Points',
    tags: ['Permanent reward', 'Quest', 'Skill points'],
    aliases: ['una', "una's lute", 'unas lute', 'book of specialisation', 'passive points'],
    summary: 'Quick Act 1 fetch quest in Ogham Farmlands rewarding +2 Weapon Set Passive Skill Points.',
    whereToGo: 'Search Ogham Farmlands for Una’s Hut (usually near the middle or side roads) and open the chest inside for Una’s Lute.',
    whatToDo: 'Return to Clearfell Encampment and hand Una’s Lute to Una.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Book of Specialisation (+2 passive skill points).',
    claimStep: 'Accept the Book of Specialisation from Una in Clearfell Encampment and right-click it in your inventory.',
    tips: [
      'There is no boss inside Una’s Hut — grab the Lute while crossing Ogham Farmlands toward Ogham Village.',
    ],
    wiki: 'The_Lost_Lute',
    source: 'https://poe2db.tw/us/Act_1',
    sources: [
      { label: 'PoE2DB: Act 1', url: 'https://poe2db.tw/us/Act_1' },
      { label: 'PoE2Wiki: The Lost Lute', url: 'https://www.poe2wiki.net/wiki/The_Lost_Lute' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'lachlann',
    name: 'Lachlann of Endless Lament',
    group: 'Act 1',
    zone: 'Cemetery of the Eternals',
    kindLabel: 'Story Boss · Progression',
    tags: ['Campaign', 'Boss', 'Cold'],
    aliases: ['lachlann', 'memorial keys', 'countess', 'ring', 'cemetery'],
    summary: 'Required Act 1 story boss guarding the Countess’s Ring needed to open the path toward Ogham Manor.',
    whereToGo: 'Locate the Mausoleum and Tomb of the Consort in Cemetery of the Eternals to gather the two memorial keys, then unlock the gate to Lachlann.',
    whatToDo: 'Defeat Lachlann of Endless Lament and loot the Countess’s Ring quest item.',
    rewardKind: 'none',
    tips: [
      'Dodge sideways when Lachlann raises his weapon for a line slam or frost wave.',
      'Bring Cold Resistance and avoid standing in chilled ground puddles.',
    ],
    wiki: 'Lachlann_of_Endless_Lament',
    sources: [
      { label: 'PoE2Wiki: Lachlann of Endless Lament', url: 'https://www.poe2wiki.net/wiki/Lachlann_of_Endless_Lament' },
      { label: 'PoE2DB: Act 1', url: 'https://poe2db.tw/us/Act_1' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'geonor',
    name: 'Count Geonor',
    group: 'Act 1',
    zone: 'Ogham Manor',
    kindLabel: 'Act 1 Boss · Cold & Physical',
    tags: ['Act boss', 'Boss', 'Cold'],
    aliases: ['geonor', 'putrid wolf', 'ogham manor', 'act 1 boss'],
    summary: 'Act 1 finale encounter inside Ogham Manor. Watch for Candlemass in a side wing before descending.',
    whereToGo: 'Descend through the levels of Ogham Manor to the final arena beneath the manor.',
    whatToDo: 'Defeat Count Geonor’s human and wolf phases to advance into Act 2.',
    rewardKind: 'none',
    relatedId: 'candlemass',
    tips: [
      'Stack Cold Resistance (and a Sapphire Charm) before pulling the boss.',
      'During the dark fog phase, listen for his voice line and dodge perpendicular right as he lunges across the arena.',
      'Stay inside the rotating blood-beam safe gaps and clear wolves quickly when they spawn.',
    ],
    wiki: 'Count_Geonor',
    sources: [
      { label: 'PoE2Wiki: Count Geonor', url: 'https://www.poe2wiki.net/wiki/Count_Geonor' },
      { label: 'PoE2DB: Act 1', url: 'https://poe2db.tw/us/Act_1' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'candlemass',
    name: 'Candlemass, the Living Rite',
    group: 'Act 1',
    zone: 'Ogham Manor',
    kindLabel: 'Optional Boss · Life',
    tags: ['Permanent reward', 'Boss', 'Life', 'Fire'],
    aliases: ['life', 'max life', 'candlemass', 'essence of water', 'ogham manor'],
    summary: 'Optional boss in a side wing of Ogham Manor granting +20 to maximum Life.',
    whereToGo: 'Explore the first floor side corridors of Ogham Manor before heading down to Count Geonor.',
    whatToDo: 'Interact with Candlemass’s altar in the chapel room and defeat the boss.',
    reward: '+20 to maximum Life',
    rewardKind: 'permanent',
    rewardDetail: 'Permanent flat maximum Life bonus.',
    claimStep: 'Pick up Candlemass’s Essence and right-click it in your inventory.',
    tips: [
      'Avoid the sweeping fire arcs and falling embers by staying close behind his turn radius.',
    ],
    wiki: 'Candlemass,_the_Living_Rite',
    sources: [
      { label: 'PoE2Wiki: Candlemass, the Living Rite', url: 'https://www.poe2wiki.net/wiki/Candlemass,_the_Living_Rite' },
      { label: 'PoE2DB: Act 1', url: 'https://poe2db.tw/us/Act_1' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'kabala',
    name: 'Kabala, Constrictor Queen',
    group: 'Act 2',
    zone: 'Keth',
    kindLabel: 'Optional Boss · Skill Points',
    tags: ['Permanent reward', 'Boss', 'Poison', 'Skill points'],
    aliases: ['kabala', 'keth', 'book of specialisation', 'passive points', 'poison'],
    summary: 'Optional snake-queen boss in Keth that drops a Book of Specialisation (+2 Weapon Set Passive Skill Points).',
    whereToGo: 'Explore Keth for the raised stone ruin arena housing Kabala, Constrictor Queen.',
    whatToDo: 'Defeat Kabala while navigating around her poison pools and sweeping tail strikes.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Book of Specialisation (+2 passive skill points).',
    claimStep: 'Pick up the Book of Specialisation from Kabala and right-click it in your inventory.',
    tips: [
      'While in Keth, also farm for the Kabala Clan Relic drop needed for Ancient Vows.',
      'Kite out of overlapping green poison clouds so you keep clean footing.',
    ],
    wiki: 'Kabala,_Constrictor_Queen',
    sources: [
      { label: 'PoE2Wiki: Kabala, Constrictor Queen', url: 'https://www.poe2wiki.net/wiki/Kabala,_Constrictor_Queen' },
      { label: 'PoE2DB: Act 2', url: 'https://poe2db.tw/us/Act_2' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'valley-medallion',
    name: 'Ancient Vows',
    group: 'Act 2',
    zone: 'Valley of the Titans',
    zones: ['The Bone Pits', 'Keth'],
    kindLabel: 'Relic Altar · Choice',
    tags: ['Permanent reward', 'Charms', 'Choice'],
    aliases: ['medallion', 'relic', 'sun clan', 'kabala clan', 'charm slot', 'charm charges', 'charm duration'],
    summary: 'Turn in the Sun Clan and Kabala Clan Relics at Valley of the Titans to unlock +1 Charm Slot and a swappable Charm bonus.',
    whereToGo: 'Loot the Sun Clan Relic (The Bone Pits) and Kabala Clan Relic (Keth), then interact with the circular altar near the Valley of the Titans waypoint.',
    whatToDo: 'Socket both relics into the medallion altar and click your chosen Charm medallion.',
    reward: '+1 Charm Slot & Charm bonus choice',
    rewardKind: 'choice',
    rewardDetail: 'Unlocks an extra Charm slot plus 1 swappable Charm passive.',
    claimStep: 'Socket both relics at the Valley of the Titans altar and select one of the two Charm bonuses.',
    choices: {
      mode: 'swappable',
      note: 'Pick 1 — you can return to the Valley of the Titans altar anytime to switch.',
      options: [
        { label: '+1 Charm Slot & 30% increased Charm Charges Gained' },
        { label: '+1 Charm Slot & 30% increased Charm Effect Duration' },
      ],
    },
    tips: [
      'Charm Charges Gained helps trigger anti-freeze or anti-stun charms more often across packs.',
      'Charm Effect Duration stretches longer uptime on resistance or rarity charms.',
    ],
    wiki: 'Ancient_Vows',
    sources: [
      { label: 'PoE2Wiki: Ancient Vows', url: 'https://www.poe2wiki.net/wiki/Ancient_Vows' },
      { label: 'PoE2DB: Act 2', url: 'https://poe2db.tw/us/Act_2' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
    confirmInGame: 'Early Access values verified in PoB2 0.23.1; confirm exact altar wording if a future patch adjusts Charm bonuses.',
  },
  {
    id: 'final-letter',
    name: 'Tradition’s Toll',
    group: 'Act 2',
    zone: 'Deshar',
    zones: ['The Ardura Caravan'],
    kindLabel: 'Side Quest · Skill Points',
    tags: ['Permanent reward', 'Quest', 'Skill points'],
    aliases: ['final letter', 'shambrin', 'dekhara', 'book of specialisation', 'passive points'],
    summary: 'Find the Final Letter in Deshar and return it to Shambrin on the Ardura Caravan for +2 Weapon Set Passive Skill Points.',
    whereToGo: 'Search the ruined buildings of Deshar for the Fallen Dekhara corpse holding the Final Letter.',
    whatToDo: 'Pick up the Final Letter, return to the Ardura Caravan, and turn it in to Shambrin.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Book of Specialisation (+2 passive skill points).',
    claimStep: 'Collect the Book of Specialisation from Shambrin and right-click it in your inventory.',
    tips: [
      'Check the outskirts and building alcoves while clearing Deshar so you do not have to backtrack later.',
    ],
    wiki: "Tradition's_Toll",
    source: 'https://poe2db.tw/us/Act_2',
    sources: [
      { label: 'PoE2DB: Act 2', url: 'https://poe2db.tw/us/Act_2' },
      { label: "PoE2Wiki: Tradition's Toll", url: "https://www.poe2wiki.net/wiki/Tradition's_Toll" },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'garukhan',
    name: 'Sisters of Garukhan',
    group: 'Act 2',
    zone: 'The Spires of Deshar',
    kindLabel: 'World Shrine · Lightning',
    tags: ['Permanent reward', 'Lightning'],
    aliases: ['lightning res', 'lightning resistance', 'garukhan', 'shrine', 'spires of deshar'],
    summary: 'Hidden shrine in The Spires of Deshar granting a permanent +10% to Lightning Resistance.',
    whereToGo: 'Scan the side platforms and dead-end walkways of The Spires of Deshar for the Sisters of Garukhan shrine marker.',
    whatToDo: 'Click the Sisters of Garukhan shrine.',
    reward: '+10% to Lightning Resistance',
    rewardKind: 'permanent',
    rewardDetail: 'Permanent character Lightning Resistance bonus.',
    claimStep: 'Interact directly with the Sisters of Garukhan shrine — no consumable item is needed.',
    tips: [
      'Claim this before fighting Tor Gul or entering The Dreadnought to reduce incoming lightning damage.',
    ],
    wiki: 'The_Spires_of_Deshar',
    sources: [
      { label: 'PoE2Wiki: The Spires of Deshar', url: 'https://www.poe2wiki.net/wiki/The_Spires_of_Deshar' },
      { label: 'PoE2DB: Act 2', url: 'https://poe2db.tw/us/Act_2' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'jamanra',
    name: 'Jamanra, the Abomination',
    group: 'Act 2',
    zone: 'Dreadnought',
    kindLabel: 'Act 2 Boss · Lightning & Physical',
    tags: ['Act boss', 'Boss', 'Lightning'],
    aliases: ['jamanra', 'the dreadnought', 'act 2 boss', 'asala', 'sandstorm'],
    summary: 'Act 2 finale boss aboard The Dreadnought. High Lightning Resistance and clean dodging make Phase 2 much safer.',
    whereToGo: 'Push across The Dreadnought Vanguard and Dreadnought to the bow platform.',
    whatToDo: 'Defeat Jamanra across both phases to unlock Act 3.',
    rewardKind: 'none',
    tips: [
      'Stand tightly inside Asala’s golden barrier when Jamanra triggers the sandstorm.',
      'Dodge sideways out of the twin lightning pylons and sweeping greatsword cleave.',
    ],
    wiki: 'Jamanra,_the_Abomination',
    sources: [
      { label: 'PoE2Wiki: Jamanra, the Abomination', url: 'https://www.poe2wiki.net/wiki/Jamanra,_the_Abomination' },
      { label: 'PoE2DB: Act 2', url: 'https://poe2db.tw/us/Act_2' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'silverfist',
    name: 'Mighty Silverfist',
    group: 'Act 3',
    zone: 'Jungle Ruins',
    kindLabel: 'Optional Boss · Skill Points',
    tags: ['Permanent reward', 'Boss', 'Skill points'],
    aliases: ['silverfist', 'ape', 'gorilla', 'book of specialisation', 'passive points'],
    summary: 'Hard-hitting optional Act 3 boss in Jungle Ruins that drops +2 Weapon Set Passive Skill Points.',
    whereToGo: 'Explore Jungle Ruins off the main path until you spot the Mighty Silverfist boss icon.',
    whatToDo: 'Defeat Mighty Silverfist while avoiding its telegraphed pillar slam.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Book of Specialisation (+2 passive skill points).',
    claimStep: 'Pick up the Book of Specialisation drop and right-click it in your inventory.',
    tips: [
      'Save your dodge roll for the heavy overhead pillar slam — it deals massive physical damage and tracks early.',
      'Stay close behind its flank so roll-attacks overshoot you.',
    ],
    wiki: 'Mighty_Silverfist',
    source: 'https://poe2db.tw/us/Act_3',
    sources: [
      { label: 'PoE2DB: Act 3', url: 'https://poe2db.tw/us/Act_3' },
      { label: 'PoE2Wiki: Mighty Silverfist', url: 'https://www.poe2wiki.net/wiki/Mighty_Silverfist' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'blackjaw',
    name: 'Blackjaw, the Remnant',
    group: 'Act 3',
    zone: 'Jiquani’s Machinarium',
    kindLabel: 'Optional Boss · Fire',
    tags: ['Permanent reward', 'Boss', 'Fire'],
    aliases: ['fire res', 'fire resistance', 'blackjaw', 'flame core', 'small soul core', 'jiquani'],
    summary: 'Optional sealed-door boss in Jiquani’s Machinarium granting a permanent +10% to Fire Resistance.',
    whereToGo: 'Find a Small Soul Core inside Jiquani’s Machinarium and use it to unlock the sealed side chamber.',
    whatToDo: 'Defeat Blackjaw, the Remnant inside the unlocked chamber.',
    reward: '+10% to Fire Resistance',
    rewardKind: 'permanent',
    rewardDetail: 'Permanent character Fire Resistance bonus.',
    claimStep: 'Pick up the Flame Core dropped by Blackjaw and right-click it in your inventory.',
    tips: [
      'Check side alcoves for an extra Small Soul Core if you already spent the first one on the main progression door.',
      'Circle tightly around Blackjaw when he winds up his triple fire slam.',
    ],
    wiki: 'Blackjaw,_the_Remnant',
    source: 'https://poe2db.tw/us/Act_3',
    sources: [
      { label: 'PoE2DB: Act 3', url: 'https://poe2db.tw/us/Act_3' },
      { label: 'PoE2Wiki: Blackjaw, the Remnant', url: 'https://www.poe2wiki.net/wiki/Blackjaw,_the_Remnant' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'ignagduk',
    name: 'Ignagduk, the Bog Witch',
    group: 'Act 3',
    zone: 'The Azak Bog',
    kindLabel: 'Optional Boss · Spirit',
    tags: ['Permanent reward', 'Boss', 'Spirit', 'Fire'],
    aliases: ['spirit', 'ignagduk', 'bog witch', 'azak bog', 'gemrot skull'],
    summary: 'Act 3 optional bog boss granting +30 Spirit (bring Fire Resistance for her broom-fire volleys).',
    whereToGo: 'Search the outer clearings of The Azak Bog for Ignagduk’s ritual arena.',
    whatToDo: 'Defeat Ignagduk, the Bog Witch.',
    reward: '+30 Spirit',
    rewardKind: 'permanent',
    rewardDetail: 'Permanent +30 maximum Spirit.',
    claimStep: 'Pick up the Gemrot Skull dropped by Ignagduk and right-click it in your inventory.',
    tips: [
      'Light the ritual pyres scattered through The Azak Bog beforehand for temporary defensive buffs.',
      'Sidestep her flaming ground lanes rather than dodging backward along the beam.',
    ],
    wiki: 'Ignagduk,_the_Bog_Witch',
    sources: [
      { label: 'PoE2Wiki: Ignagduk, the Bog Witch', url: 'https://www.poe2wiki.net/wiki/Ignagduk,_the_Bog_Witch' },
      { label: 'PoE2DB: Act 3', url: 'https://poe2db.tw/us/Act_3' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'venom',
    name: 'The Slithering Dead',
    group: 'Act 3',
    zone: 'The Venom Crypts',
    zones: ['Ziggurat Encampment'],
    kindLabel: 'Side Quest · Permanent Choice',
    tags: ['Permanent reward', 'Quest', 'Choice'],
    aliases: ['venom draught', 'servi', 'corpse-snake', 'stun threshold', 'ailment threshold', 'mana regen', 'mana regeneration'],
    summary: 'Retrieve the Corpse-snake Venom for Servi to pick 1 of 3 permanent Venom Draught bonuses. Cannot be changed later.',
    whereToGo: 'Enter The Venom Crypts from Jungle Ruins and search the side alcoves for the Corpse-snake Venom corpse.',
    whatToDo: 'Bring the Corpse-snake Venom back to Servi in Ziggurat Encampment and select one Venom Draught.',
    reward: 'Venom Draught (choice of 1 permanent bonus)',
    rewardKind: 'choice',
    rewardDetail: 'One permanent passive modifier per character — choose carefully.',
    claimStep: 'Talk to Servi in Ziggurat Encampment, pick one draught, and right-click it in your inventory.',
    choices: {
      mode: 'permanent',
      note: 'Pick 1 — permanent and cannot be changed once consumed.',
      options: [
        { label: '25% increased Stun Threshold' },
        { label: '30% increased Elemental Ailment Threshold' },
        { label: '25% increased Mana Regeneration Rate' },
      ],
    },
    caveat: 'Unlike Ancient Vows or Seven Pillars, Servi’s Venom Draught cannot be swapped after you drink it.',
    tips: [
      'Most life/ES builds lean toward Stun Threshold or Elemental Ailment Threshold unless Mana sustain is tight.',
    ],
    wiki: 'The_Slithering_Dead',
    sources: [
      { label: 'PoE2Wiki: The Slithering Dead', url: 'https://www.poe2wiki.net/wiki/The_Slithering_Dead' },
      { label: 'PoE2DB: Act 3', url: 'https://poe2db.tw/us/Act_3' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
    confirmInGame: 'Confirmed against bundled PoB2 0.23.1 QuestRewards; double-check Servi’s dialog if a patch alters draught values.',
  },
  {
    id: 'sacrificial-heart',
    name: 'Sacrificial Heart',
    group: 'Act 3',
    zone: 'Aggorat',
    zones: ['Utzaal'],
    kindLabel: 'Altar Quest · Skill Points',
    tags: ['Permanent reward', 'Quest', 'Utzaal', 'Skill points'],
    aliases: ['blood sacrifice', 'sacrificial heart', 'sacrificial dagger', 'aggorat', 'utzaal', 'passive points'],
    summary: 'Loot a Sacrificial Heart in Utzaal or Aggorat and stab it on the Aggorat blood altar for +2 Weapon Set Passive Skill Points.',
    whereToGo: 'Kill Vaal enemies in Utzaal or Aggorat until a Sacrificial Heart drops, then locate the raised Blood Sacrifice altar in Aggorat.',
    whatToDo: 'Pick up the Sacrificial Dagger beside the altar, place the Sacrificial Heart onto the altar, and stab it with the dagger.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Direct +2 passive skill points granted on sacrifice.',
    claimStep: 'Place the Sacrificial Heart on the Aggorat altar and click the Sacrificial Dagger beside it.',
    tips: [
      'If you missed the Sacrificial Heart in Utzaal, keep clearing packs inside Aggorat — it drops in both zones.',
    ],
    wiki: 'Sacrificial_Heart',
    source: 'https://poe2db.tw/us/Act_3',
    sources: [
      { label: 'PoE2DB: Act 3', url: 'https://poe2db.tw/us/Act_3' },
      { label: 'PoE2Wiki: Sacrificial Heart', url: 'https://www.poe2wiki.net/wiki/Sacrificial_Heart' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'doryani',
    name: 'Doryani',
    group: 'Act 3',
    zone: 'The Black Chambers',
    kindLabel: 'Act 3 Boss · Fire, Cold & Lightning',
    tags: ['Act boss', 'Boss', 'Mechanics'],
    aliases: ['doryani', 'royal thaumaturge', "doryani's triumph", 'black chambers', 'act 3 boss'],
    summary: 'Act 3 finale encounter in The Black Chambers featuring elemental lasers and a mech phase.',
    whereToGo: 'Fight through The Black Chambers past the checkpoint to Doryani’s central laboratory.',
    whatToDo: 'Defeat Doryani, Royal Thaumaturge and his Phase 2 mech (Doryani’s Triumph) to unlock Act 4.',
    rewardKind: 'none',
    tips: [
      'Move behind or perpendicular to sweeping red laser beams rather than rolling backward.',
      'Save a dodge charge for the Phase 2 detached-limbs slam and rotating elemental beams.',
    ],
    wiki: 'Doryani',
    sources: [
      { label: 'PoE2Wiki: Doryani', url: 'https://www.poe2wiki.net/wiki/Doryani' },
      { label: 'PoE2DB: Act 3', url: 'https://poe2db.tw/us/Act_3' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'blind-beast',
    name: 'The Blind Beast',
    group: 'Act 4',
    zone: 'Isle of Kin',
    kindLabel: 'Optional Boss · Encounter Drop',
    tags: ['Boss', 'Encounter drop'],
    aliases: ['blind beast', 'isle of kin', 'blank greater rune', 'rune'],
    summary: 'Optional Act 4 boss on Isle of Kin. Since PoE2 0.4.0 it drops a Blank Greater Rune rather than passive skill points.',
    whereToGo: 'Explore Isle of Kin to reach the Primal Arena housing The Blind Beast.',
    whatToDo: 'Defeat The Blind Beast while sidestepping its charging slams and lightning bursts.',
    reward: 'Blank Greater Rune',
    rewardKind: 'encounter',
    rewardDetail: 'Encounter item drop only — not counted toward permanent character rewards.',
    caveat: 'Changed in PoE2 0.4.0: The Blind Beast no longer drops a Book of Specialisation. Complete Dark Mists for Act 4’s quest passive points.',
    relatedId: 'dark-mists',
    tips: [
      'Worth killing for the Blank Greater Rune drop and boss practice, but skip if you are rushing permanent character bonuses.',
    ],
    wiki: 'The_Blind_Beast',
    sources: [
      { label: 'PoE2Wiki: The Blind Beast', url: 'https://www.poe2wiki.net/wiki/The_Blind_Beast' },
      { label: 'GGG 0.4.0 Patch Notes', url: 'https://www.pathofexile.com/forum/view-thread/3883495' },
    ],
    confirmedPatch: '0.4.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'hinekorarest',
    name: 'Navali’s Rest',
    group: 'Act 4',
    zone: 'Eye of Hinekora',
    kindLabel: 'Area Memorial · Mana',
    tags: ['Permanent reward', 'Mana'],
    aliases: ['mana', 'max mana', 'silent hall', 'navali', 'eye of hinekora'],
    summary: 'Memorial in Eye of Hinekora granting a permanent 5% increased maximum Mana.',
    whereToGo: 'Complete the three Tests of Mettle inside Eye of Hinekora to open the Silent Hall / Navali’s Rest alcove.',
    whatToDo: 'Click the memorial / pay your respects at Navali’s Rest before entering Halls of the Dead.',
    reward: '5% increased maximum Mana',
    rewardKind: 'permanent',
    rewardDetail: 'Permanent character maximum Mana modifier.',
    claimStep: 'Interact with Navali’s Rest in Eye of Hinekora to apply the 5% maximum Mana bonus.',
    tips: [
      'Do not sprint straight into the Halls of the Dead portal without clicking the memorial first.',
    ],
    wiki: 'Eye_of_Hinekora',
    sources: [
      { label: 'PoE2Wiki: Eye of Hinekora', url: 'https://www.poe2wiki.net/wiki/Eye_of_Hinekora' },
      { label: 'PoE2DB: Eye of Hinekora', url: 'https://poe2db.tw/us/Eye_of_Hinekora' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'tribal-medicine',
    name: 'Tribal Medicine',
    group: 'Act 4',
    zone: 'Whakapanu Island',
    zones: ['Ngakanu', 'Kingsmarch'],
    kindLabel: 'Side Quest · Permanent Choice',
    tags: ['Permanent reward', 'Defence', 'Choice', 'Quest'],
    aliases: ['shark fin', 'great white one', 'kaimana', 'kaom', 'rakiata', 'armour', 'evasion', 'energy shield', 'deflection'],
    summary: 'Hunt Great White One on Whakapanu Island for the Shark Fin and give it to Kaimana for 1 of 2 permanent defensive lessons.',
    whereToGo: 'Search the shoreline Shark Pit on Whakapanu Island for Great White One (or start with Kaimana on Ngakanu).',
    whatToDo: 'Defeat Great White One to loot the Shark Fin, then turn it in to Kaimana in Ngakanu (or on the Karui ship docked in Kingsmarch if Ngakanu shifted).',
    reward: 'Choice of permanent Karui defensive lesson',
    rewardKind: 'choice',
    rewardDetail: 'Permanent character defensive choice — cannot be respecced.',
    claimStep: 'Hand the Shark Fin to Kaimana and choose either Kaom’s Lesson or Rakiata’s Lesson.',
    choices: {
      mode: 'permanent',
      note: 'Pick 1 — permanent and cannot be changed on this character.',
      options: [
        { label: "Kaom's Lesson", detail: '30% increased Global Armour, Evasion and Energy Shield' },
        { label: "Rakiata's Lesson", detail: '+15% of Armour also applies to Elemental Damage; Deflection Rating equal to 12% of Evasion; 12% faster start of Energy Shield Recharge' },
      ],
    },
    caveat: 'If Ngakanu’s village state advances before you turn in the Shark Fin, find Kaimana aboard the Karui ship docked in Kingsmarch.',
    tips: [
      'Great White One deals heavy bleed/physical hits and is weak to Lightning — use a Staunching charm if needed.',
    ],
    wiki: 'Tribal_Medicine',
    sources: [
      { label: 'PoE2DB: Tribal Medicine', url: 'https://poe2db.tw/us/Tribal_Medicine' },
      { label: 'PoE2Wiki: Tribal Medicine', url: 'https://www.poe2wiki.net/wiki/Tribal_Medicine' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'yama',
    name: 'Yama the White',
    group: 'Act 4',
    zone: 'Halls of the Dead',
    zones: ['Trial of the Ancestors'],
    kindLabel: 'Boss · Skill Points',
    tags: ['Permanent reward', 'Boss', 'Skill points'],
    aliases: ['yama', 'silver coin', 'tattoo of hinekora', 'navali', 'passive points'],
    summary: 'Defeat Yama the White at the end of Halls of the Dead and exchange his Silver Coin with Navali for +2 Weapon Set Passive Skill Points.',
    whereToGo: 'Traverse Halls of the Dead to Yama the White’s arena, then step through the portal to the Trial of the Ancestors.',
    whatToDo: 'Defeat Yama the White to get the Silver Coin, enter the Trial of the Ancestors portal, and speak with Navali.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Tattoo of Hinekora (+2 Weapon Set Passive Skill Points).',
    claimStep: 'Trade the Silver Coin to Navali for the Tattoo of Hinekora and right-click the tattoo in your inventory.',
    relatedId: 'halls-tattoos',
    tips: [
      'Also clear the three Ancestral Tests inside Halls of the Dead on the same run.',
    ],
    wiki: 'Yama_The_White_(boss)',
    sources: [
      { label: 'PoE2Wiki: Yama the White', url: 'https://www.poe2wiki.net/wiki/Yama_The_White_(boss)' },
      { label: 'PoE2DB: Halls of the Dead', url: 'https://poe2db.tw/us/Halls_of_the_Dead' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'halls-tattoos',
    name: 'Ancestral Tests',
    group: 'Act 4',
    zone: 'Halls of the Dead',
    kindLabel: '3 Optional Trials · Permanent Choices',
    tags: ['Permanent reward', 'Choice', 'Resistances', 'Attributes'],
    aliases: ['tawhoa', 'tasalio', 'ngamahu', 'tattoo', 'dexterity', 'intelligence', 'strength', 'fire res', 'cold res', 'lightning res'],
    summary: 'Complete Tawhoa’s, Tasalio’s, and Ngamahu’s tests in Halls of the Dead for three separate permanent tattoo choices.',
    whereToGo: 'Locate the three ancestral test shrines branching off the corridors of Halls of the Dead.',
    whatToDo: 'Complete each test encounter and choose either +5 Attribute or +5% matching Elemental Resistance.',
    reward: '3 Ancestral Test choices (+5 Attribute or +5% Resistance each)',
    rewardKind: 'choice',
    rewardDetail: 'Three independent permanent choices (one tattoo per test).',
    claimStep: 'Pick your tattoo reward after each test and right-click all three tattoos in your inventory.',
    choices: {
      mode: 'permanent',
      note: 'Three separate permanent choices (one per test) — you pick either the attribute or the matching resistance per test, not both.',
      options: [
        { label: "Tawhoa's Test", detail: '+5 to Dexterity OR +5% to Lightning Resistance' },
        { label: "Tasalio's Test", detail: '+5 to Intelligence OR +5% to Cold Resistance' },
        { label: "Ngamahu's Test", detail: '+5 to Strength OR +5% to Fire Resistance' },
      ],
    },
    relatedId: 'yama',
    tips: [
      'Elemental Resistance tattoos help hit the 75% cap heading into Acts 5–6 and Maps; Attribute tattoos ease gem/gear requirements.',
    ],
    wiki: 'Halls_of_the_Dead',
    sources: [
      { label: 'PoE2Wiki: Halls of the Dead', url: 'https://www.poe2wiki.net/wiki/Halls_of_the_Dead' },
      { label: 'PoE2DB: Halls of the Dead', url: 'https://poe2db.tw/us/Halls_of_the_Dead' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'dark-mists',
    name: 'Dark Mists',
    group: 'Act 4',
    zone: 'Kedge Bay',
    zones: ["Journey's End", 'Kingsmarch'],
    kindLabel: 'Side Quest · Skill Points',
    tags: ['Permanent reward', 'Quest', 'Kingsmarch', 'Skill points'],
    aliases: ['tujen', 'dannig', 'hartlin', 'freya', 'mist-shrouded tome', 'passive points', 'book of specialisation'],
    summary: 'Act 4 Kingsmarch questline sailing to Kedge Bay and Journey’s End for the Mist-shrouded Tome (+2 Weapon Set Passive Skill Points).',
    whereToGo: 'Speak to Tujen in Kingsmarch, sail via Makoru to Kedge Bay, and follow the fog-cleared path into Journey’s End.',
    whatToDo: 'Defeat Captain Hartlin in Journey’s End, forge Verisium Spikes with Dannig in Kingsmarch, free Freya Hartlin, then return to Tujen.',
    reward: '+2 Weapon Set Passive Skill Points',
    rewardKind: 'permanent',
    rewardDetail: 'Mist-shrouded Tome (+2 Weapon Set Passive Skill Points; moved here from The Blind Beast in 0.4.0).',
    claimStep: 'Collect the Mist-shrouded Tome from Tujen in Kingsmarch and right-click it in your inventory.',
    tips: [
      'Activate the stone totems inside Journey’s End to push back the lethal mist.',
      'Be ready for an ambush right after placing the Verisium Spikes to free Freya Hartlin.',
    ],
    wiki: 'Dark_Mists',
    source: 'https://poe2db.tw/us/Dark_Mists',
    sources: [
      { label: 'PoE2DB: Dark Mists', url: 'https://poe2db.tw/us/Dark_Mists' },
      { label: 'PoE2Wiki: Dark Mists', url: 'https://www.poe2wiki.net/wiki/Dark_Mists' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'prison',
    name: 'Goddess of Justice',
    group: 'Act 4',
    zone: 'Abandoned Prison',
    kindLabel: 'Shrine · Swappable Choice',
    tags: ['Permanent reward', 'Flasks', 'Choice'],
    aliases: ['chapel key', 'flask recovery', 'life flask', 'mana flask', 'abandoned prison'],
    summary: 'Unlock the chapel in Abandoned Prison to choose +30% Life or Mana Recovery from Flasks (swappable anytime).',
    whereToGo: 'Search the cells of Abandoned Prison for the Chapel Key, then open the locked chapel holding the Goddess of Justice statue.',
    whatToDo: 'Interact with the Goddess of Justice shrine and select Life or Mana flask recovery.',
    reward: '30% increased Life or Mana Recovery from Flasks',
    rewardKind: 'choice',
    rewardDetail: 'Swappable permanent flask recovery bonus.',
    claimStep: 'Interact with the Goddess of Justice shrine in Abandoned Prison and pick one option.',
    choices: {
      mode: 'swappable',
      note: 'Pick 1 — return to the Goddess of Justice shrine anytime to switch.',
      options: [
        { label: '30% increased Life Recovery from Flasks' },
        { label: '30% increased Mana Recovery from Flasks' },
      ],
    },
    tips: [
      'Life Recovery helps almost every campaign character unless you rely heavily on Mana Flasks (e.g. Mind over Matter).',
    ],
    wiki: 'Abandoned_Prison',
    sources: [
      { label: 'PoE2Wiki: Abandoned Prison', url: 'https://www.poe2wiki.net/wiki/Abandoned_Prison' },
      { label: 'PoE2DB: Abandoned Prison', url: 'https://poe2db.tw/us/Abandoned_Prison' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'act5-oriath-progression',
    name: 'Oriath Campaign (Act 5)',
    group: 'Act 5',
    zone: 'Oriath Harbour',
    zones: ['The Hideaway', 'Slums of Theopolis', 'The Cisterns', 'Plaza of Patrons', 'Eternal Pantheon',
      'The Grand Arena', 'Estate of the High Templar', 'The Procession Hall', 'Heretical Temple', 'Fallen Estates',
      'Garrisoned Estate', 'The Undercroft', 'Gardens of Cecilia'],
    kindLabel: 'Act 5 · Oriath Zones & Bosses',
    tags: ['Act 5', 'Oriath', 'Boss'],
    aliases: ['act 5', 'oriath', 'theopolis', 'pantheon', 'grand arena', 'procession hall', 'passives', 'spirit'],
    summary: 'Act 5 brings the 1.0 campaign back to Oriath (replacing Early Access Interludes). Clear optional encounters and run /passives to check permanent rewards.',
    whereToGo: 'Progress from Oriath Harbour and Slums of Theopolis through Eternal Pantheon, The Grand Arena, Estate of the High Templar, and Heretical Temple toward Square of the Saviour.',
    whatToDo: 'Follow the main Oriath questline and check optional side zones (Enslavement Quarry, The Cisterns, The Hallowed Tombs, Blighted Crypt, Den of Pleasure, Cradle of the Nine, Twilight Watchtower).',
    rewardKind: 'none',
    tips: [
      'Type /passives in PoE2 chat to verify whether any Act 5 optional side boss or quest book was missed before advancing to Act 6.',
      'Key bosses in the 1.0 catalog include Odyg, Phanos, Thrax, Siro, Nero, and Kyros.',
    ],
    confirmInGame: 'Zone names and bosses are verified in the PoE2 1.0 catalog; confirm exact Act 5 permanent reward books in game with /passives.',
    wiki: 'Act_5',
    sources: [
      { label: 'GGG 1.0.0 Notes', url: 'https://www.pathofexile.com/forum/view-thread/4023062' },
      { label: 'PoE2DB: Act 5', url: 'https://poe2db.tw/us/Act_5' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'oriath-side-areas',
    name: 'Oriath side encounters',
    group: 'Act 5',
    zone: 'The Hallowed Tombs',
    zones: ['Blighted Crypt', 'Enslavement Quarry', 'Den of Pleasure', 'Cradle of the Nine', 'Twilight Watchtower'],
    kindLabel: 'Area and boss reference',
    tags: ['Oriath', 'Boss'],
    aliases: ['Caelus', 'Heart of the Blight', 'Valen', 'Armando', 'Paulius', 'Pruvius'],
    summary: 'Find side encounters by boss or area while exploring Oriath.',
    whereToGo: 'The Hallowed Tombs connect to Eternal Pantheon and Blighted Crypt. Reach Den of Pleasure from Fallen Estates or The Undercroft.',
    whatToDo: 'Look for Caelus in The Hallowed Tombs, Heart of the Blight in Blighted Crypt and Armando in Den of Pleasure.',
    tips: [
      'Enslavement Quarry · Valen, the Dread Carnifex',
      'Cradle of the Nine · Paulius, Protector of the Nine',
      'Twilight Watchtower · Pruvius, the Unbroken',
    ],
    rewardKind: 'none',
    caveat: 'Boss locations are listed separately from confirmed permanent rewards.',
    wiki: 'Act_5',
    sources: [{ label: 'PoE2DB · Act 5', url: 'https://poe2db.tw/us/Act_5' }],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'lumerius',
    name: 'Lumerius, the Saviour',
    group: 'Act 5',
    zone: 'Square of the Saviour',
    zones: ['Noble Terraces'],
    kindLabel: 'Act 5 Pinnacle Story Boss',
    tags: ['Act 5', 'Boss', 'Oriath'],
    aliases: ['lumerius', 'saviour', 'square of the saviour', 'noble terraces', 'magnus', 'act 5 boss'],
    summary: 'Act 5 climax in Square of the Saviour after confronting Magnus, Gavel of the Saviour in Noble Terraces.',
    whereToGo: 'Ascend through Noble Terraces (level 60) into Square of the Saviour.',
    whatToDo: 'Defeat Magnus, Gavel of the Saviour, then defeat Lumerius, the Saviour to advance into Act 6.',
    rewardKind: 'none',
    tips: [
      'Check your Elemental Resistances and Flask charges before entering Square of the Saviour at area level 60.',
      'Run /passives after Act 5 to confirm no optional Oriath reward was left behind.',
    ],
    confirmInGame: 'Boss and area names are verified in the PoE2 1.0 catalog; confirm any quest turn-in rewards in game.',
    wiki: 'Square_of_the_Saviour',
    sources: [
      { label: 'GGG 1.0.0 Notes', url: 'https://www.pathofexile.com/forum/view-thread/4023062' },
      { label: 'PoE2DB: Act 5', url: 'https://poe2db.tw/us/Act_5' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'act6-dreams',
    name: 'The Four Dreams (Act 6)',
    group: 'Act 6',
    zone: "Asala's Dream",
    zones: ["Doryani's Dream", "Tavakai's Dream", "Oriana's Dream", 'Corrupted Expanse'],
    kindLabel: 'Act 6 · Boss Encounters',
    tags: ['Act 6', 'Boss', 'Dreams'],
    aliases: ['act 6', 'asala', 'doryani', 'tavakai', 'oriana', 'dream', 'corrupted expanse'],
    summary: 'Act 6 progresses through Corrupted Expanse and four Dream realms before entering the Domain of the Beast.',
    whereToGo: 'Traverse Corrupted Expanse (level 61) and enter Asala’s Dream, Doryani’s Dream, Tavakai’s Dream, and Oriana’s Dream.',
    whatToDo: 'Defeat Asala, the Divine Sekhema; Doryani, the Prodigium; Tavakai, the Ngakuramakoi; and Oriana, the Fractured.',
    rewardKind: 'none',
    tips: [
      'Expect mixed elemental and chaos pressure across the Dream bosses — check your flasks and charms before each Dream.',
    ],
    confirmInGame: 'Area and boss names are verified in the PoE2 1.0 catalog; confirm exact Dream quest order and rewards in game.',
    wiki: 'Act_6',
    sources: [
      { label: 'GGG 1.0.0 Notes', url: 'https://www.pathofexile.com/forum/view-thread/4023062' },
      { label: 'PoE2DB: Act 6', url: 'https://poe2db.tw/us/Act_6' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'the-beast',
    name: 'The Beast',
    group: 'Act 6',
    zone: 'Nexus of Nightmare',
    zones: ['Domain of the Beast', 'All That Remains'],
    kindLabel: 'Act 6 Final Campaign Boss',
    tags: ['Act 6', 'Boss', 'Campaign finale'],
    aliases: ['beast', 'the beast', 'nexus of nightmare', 'domain of the beast', 'all that remains', 'act 6 boss', 'endgame unlock'],
    summary: 'Final confrontation of the 6-act campaign in Nexus of Nightmare (area level 64) before Endgame Atlas mapping.',
    whereToGo: 'Progress through Domain of the Beast into Nexus of Nightmare and All That Remains.',
    whatToDo: 'Defeat The Beast to complete the PoE2 1.0 story campaign and transition to the 75-point Endgame Atlas.',
    rewardKind: 'none',
    tips: [
      'Type /passives after completing Act 6 to confirm your character has claimed all permanent Spirit, Resistance, and Weapon Set Passive Skill Points across Acts 1–6 before rolling Waystones.',
    ],
    confirmInGame: 'Area and boss names are verified in the PoE2 1.0 catalog; confirm post-campaign Endgame unlock turn-ins in game.',
    wiki: 'Nexus_of_Nightmare',
    sources: [
      { label: 'GGG 1.0.0 Notes', url: 'https://www.pathofexile.com/forum/view-thread/4023062' },
      { label: 'PoE2DB: Act 6', url: 'https://poe2db.tw/us/Act_6' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'conquerors-strongholds',
    name: 'Conquerors Strongholds',
    group: 'Endgame',
    zone: 'Rathmire Castle',
    zones: ['Morukoa Castle', 'Lazarin Castle', 'The Last Bastion'],
    kindLabel: '1.0 League · Strongholds & Fracturing',
    tags: ['Endgame', 'Conquerors', 'League', 'Boss'],
    aliases: ['conquerors', 'stronghold', 'castle', 'varric', 'eldra', 'laukoto', 'rithva', 'bloated miller', 'fracturing'],
    summary: 'Conquerors of Wraeclast endgame league encounters: align with a faction, raid enemy castles, and defeat Warlords for Bloodvials, Signets, and Fracturing materials.',
    whereToGo: 'Work with Varric and your chosen faction to open Stronghold castles on your endgame map.',
    whatToDo: 'Clear castle defences, defeat Warlords (Eldra, Laukoto, Rithva) and The Bloated Miller, and claim treasury rewards.',
    rewardKind: 'none',
    tips: [
      'Inspect Stronghold currencies and Bloodvials in Exchange → Currency directory under the Conquerors group.',
    ],
    confirmInGame: 'Castle areas, Warlords, and Conquerors materials are verified in the 1.0 catalog; confirm faction unlock rules in game.',
    wiki: 'Conquerors_of_Wraeclast',
    sources: [
      { label: 'GGG 1.0.0 Notes', url: 'https://www.pathofexile.com/forum/view-thread/4023062' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'waystones',
    name: 'Waystone preparation',
    group: 'Endgame',
    zone: 'Atlas',
    kindLabel: 'Endgame Checklist · Maps',
    tags: ['Maps', 'Preparation', 'Waystone'],
    aliases: ['waystone', 'tablet', 'map', 'risk', 'modifiers', 'atlas', 'stash regex'],
    summary: 'Pre-run Waystone and Tablet safety checklist. Check copied modifiers with Lumina’s shared Waystone Checker before opening portals.',
    whereToGo: 'Open your Map Device and inspect both the rolled Waystone and any active Precursor Tablets.',
    whatToDo: 'Copy the Waystone (Ctrl+C) and inspect it with Lumina’s overlay or Waystone Checker to spot lethal combinations for your build.',
    rewardKind: 'none',
    tips: [
      'Watch for combinations: Minus Max Resistances + Extra Elemental Damage, or Reduced Recovery + Hazardous Ground.',
      'Customize ignored risk groups in Waystone Checker to generate a PoE2 stash regex for bulk rolling.',
    ],
    wiki: 'Waystone',
    sources: [
      { label: 'PoE2Wiki: Waystone', url: 'https://www.poe2wiki.net/wiki/Waystone' },
      { label: 'PoE2DB: Waystones', url: 'https://poe2db.tw/us/Waystones' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'arbiter',
    name: 'Arbiter of Ash',
    group: 'Endgame',
    zone: 'The Burning Monolith',
    kindLabel: 'Pinnacle Boss · Fire & Physical',
    tags: ['Pinnacle', 'Boss', 'Fire'],
    aliases: ['arbiter', 'burning monolith', 'crisis fragment', 'citadel', 'blackflame', 'pinnacle'],
    summary: 'Precursor Fortress pinnacle boss unlocked with three Citadel Crisis Fragments. Heavy Fire/Physical hits and strict Phase 2 ground control.',
    whereToGo: 'Complete your first Precursor Tower, clear Fortress Gateways, and socket Ancient, Faded, and Weathered Crisis Fragments into The Burning Monolith.',
    whatToDo: 'Survive Phase 1 fire storms and defeat Phase 2 after his 50% HP heal while avoiding Blackflame recovery lock zones.',
    rewardKind: 'none',
    relatedId: 'arbiter-divinity',
    tips: [
      'Phase 1 Flame Seed Rings explode outside the ring — step inside the safe circle.',
      'During Burning Gales, look for the clear safe corridor straight down the center strip of the arena.',
      'Phase 2 Purple Seed creates Blackflame (blocks all Life/ES recovery for 20s); White Seed slows/chills by 30%. Stay clear of Purple zones and cap Fire Resistance.',
    ],
    wiki: 'Arbiter_of_Ash',
    sources: [
      { label: 'PoE2Wiki: Arbiter of Ash', url: 'https://www.poe2wiki.net/wiki/Arbiter_of_Ash' },
      { label: 'PoE2DB: The Burning Monolith', url: 'https://poe2db.tw/us/The_Burning_Monolith' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
  {
    id: 'arbiter-divinity',
    name: 'Arbiter of Divinity',
    group: 'Endgame',
    zone: 'The Origin Tower',
    zones: ['Patriarch Halls', 'Matriarch Halls'],
    kindLabel: 'Pinnacle Boss · Lightning & Physical',
    tags: ['Pinnacle', 'Boss', 'Lightning'],
    aliases: ['arbiter of divinity', 'origin tower', 'origin core', 'origin spark', 'origin cradle', 'phyx', 'phya', 'fortress'],
    summary: 'Top Precursor Fortress pinnacle encounter. Requires forging the Origin Core from Patriarch and Matriarch Halls.',
    whereToGo: 'After defeating Arbiter of Ash, clear Patriarch Halls (Phyx → Origin Spark) and Matriarch Halls (Phya → Origin Cradle), forge the Origin Core at the reactor, and ascend The Origin Tower.',
    whatToDo: 'Defeat both phases of Arbiter of Divinity while absorbing Orbs of Divinity to survive Phase 2 clone barrages.',
    rewardKind: 'none',
    relatedId: 'arbiter',
    caveat: 'Defeating repeatable Arbiter of Divinity with a non-quest Origin Core completes the Fortress for the map owner.',
    tips: [
      'Prioritize capped Lightning Resistance and strong physical hit mitigation for spear lunges.',
      'Below ~40% HP, grab Orbs of Divinity when clones spawn so the protective buff blocks screen-wide onslaughts.',
    ],
    wiki: 'The_Origin_Tower',
    sources: [
      { label: 'GGG 1.0.0 Notes', url: 'https://www.pathofexile.com/forum/view-thread/4023062' },
      { label: 'PoE2DB: The Origin Tower', url: 'https://poe2db.tw/us/The_Origin_Tower' },
    ],
    confirmedPatch: '1.0',
    checkedDate: CHECKED_DATE,
  },
]

function normalizedReference(value: string) {
  return value
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/[_.,:/\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function compactSearchForm(value: string) {
  return normalizedReference(value).replaceAll("'", '')
}

export function isTrackedReward(guide: Pick<Guide, 'rewardKind'>): boolean {
  return guide.rewardKind === 'permanent' || guide.rewardKind === 'choice'
}

export function guideZones(guide: Pick<Guide, 'zone' | 'zones'>): string[] {
  return [guide.zone, ...(guide.zones ?? [])]
}

export function guideSources(guide: Pick<Guide, 'wiki' | 'source' | 'sources'>): GuideSource[] {
  if (guide.sources?.length) return guide.sources
  const list: GuideSource[] = [
    { label: 'Open PoE2Wiki', url: 'https://www.poe2wiki.net/wiki/' + encodeURIComponent(guide.wiki) },
  ]
  if (guide.source) list.push({ label: 'Open PoE2DB', url: guide.source })
  return list
}

export function rewardProgress(checked: readonly string[], group?: GuideGroup) {
  const scoped = guides.filter(guide => isTrackedReward(guide) && (!group || guide.group === group))
  const claimed = scoped.filter(guide => checked.includes(guide.id)).length
  const total = scoped.length
  return {
    claimed,
    total,
    remaining: Math.max(0, total - claimed),
    scopeLabel: group ?? 'campaign',
  }
}

export function formatRewardProgress(checked: readonly string[], group?: GuideGroup): string {
  const { claimed, total, scopeLabel } = rewardProgress(checked, group)
  if (!total) return 'No tracked permanent rewards in ' + scopeLabel
  if (group) return claimed + ' of ' + total + ' tracked rewards claimed in ' + group
  return claimed + ' of ' + total + ' tracked campaign rewards claimed'
}

function normalizedZoneKey(zone: string) {
  return normalizedReference(zone).replace(/^the /, '').replace(/ \(past\)$/, '')
}

export function guidesForZone(zone: string): Guide[] {
  const key = normalizedZoneKey(zone)
  if (!key) return []
  const primary: Guide[] = []
  const secondary: Guide[] = []
  const seen = new Set<string>()
  for (const guide of guides) {
    if (normalizedZoneKey(guide.zone) === key) {
      primary.push(guide)
      seen.add(guide.id)
    }
  }
  for (const guide of guides) {
    if (seen.has(guide.id)) continue
    if (guide.zones?.some(alt => normalizedZoneKey(alt) === key)) {
      secondary.push(guide)
      seen.add(guide.id)
    }
  }
  const byPriority = (a: Guide, b: Guide) => Number(isTrackedReward(b)) - Number(isTrackedReward(a))
  return [...primary.sort(byPriority), ...secondary.sort(byPriority)]
}

function searchField(value: string) {
  const norm = normalizedReference(value)
  return { norm, compact: norm.replaceAll("'", '') }
}

function fieldMatchScore({ norm, compact }: ReturnType<typeof searchField>, tokens: readonly string[], phrase: string, compactPhrase: string, weight: number): number {
  if (!norm) return 0
  let score = 0
  if (norm.includes(phrase) || compact.includes(compactPhrase)) score += weight * 2
  for (const token of tokens) {
    const compactToken = token.replaceAll("'", '')
    if (norm.includes(token) || (compactToken && compact.includes(compactToken))) score += weight
  }
  return score
}

function indexGuide(g: Guide) {
  const weighted = (value: string, weight: number) => ({ ...searchField(value), weight })
  const name = weighted(g.name, 120)
  const zone = weighted(g.zone, 100)
  const fields = [
    name, zone, weighted(g.reward ?? '', 95), weighted((g.aliases ?? []).join(' '), 80),
    weighted(g.tags.join(' '), 60), weighted([g.group, ...(g.zones ?? [])].join(' '), 50),
    weighted([g.kindLabel, g.summary, g.whereToGo, g.whatToDo, g.claimStep, g.rewardDetail,
      g.choices?.note, ...(g.choices?.options.flatMap(opt => [opt.label, opt.detail]) ?? []),
      ...g.tips, g.caveat, g.confirmInGame].join(' '), 20),
  ]
  return { name, zone, fields, norm: fields.map(f => f.norm).join(' '), compact: fields.map(f => f.compact).join(' ') }
}

// Only the shipped guide entries are immutable. Custom pools can change between searches.
const bundled = new Set(guides)
const guideIndex = new WeakMap<Guide, ReturnType<typeof indexGuide>>()
function indexedGuide(guide: Guide) {
  const cached = guideIndex.get(guide)
  if (cached) return cached
  const entry = indexGuide(guide)
  if (bundled.has(guide)) guideIndex.set(guide, entry)
  return entry
}

function matchesTokens(entry: ReturnType<typeof indexGuide>, tokens: string[]) {
  return tokens.every(token => {
    const compact = token.replaceAll("'", '')
    return entry.norm.includes(token) || (compact.length > 0 && entry.compact.includes(compact))
  })
}

export function guideMatches(guide: Guide, query: string): boolean {
  const norm = normalizedReference(query)
  return !norm || matchesTokens(indexedGuide(guide), norm.split(' '))
}

export function searchGuides(
  query: string,
  pool: readonly Guide[] = guides,
  opts: { currentZone?: string; pinned?: readonly string[] } = {},
): Guide[] {
  const normQuery = normalizedReference(query)
  const zoneIds = new Set(opts.currentZone ? guidesForZone(opts.currentZone).map(g => g.id) : [])
  const pinnedIds = new Set(opts.pinned ?? [])

  if (!normQuery) {
    return [...pool].sort((a, b) => {
      const aZone = zoneIds.has(a.id) ? 0 : 1
      const bZone = zoneIds.has(b.id) ? 0 : 1
      if (aZone !== bZone) return aZone - bZone
      const aPin = pinnedIds.has(a.id) ? 0 : 1
      const bPin = pinnedIds.has(b.id) ? 0 : 1
      if (aPin !== bPin) return aPin - bPin
      return 0
    })
  }

  const compactQuery = compactSearchForm(query)
  const bareQuery = normQuery.replace(/^the /, '')
  const compactBareQuery = compactQuery.replace(/^the /, '')
  const tokens = normQuery.split(/\s+/).filter(Boolean)

  const scored: { guide: Guide; score: number; index: number }[] = []
  pool.forEach((guide, index) => {
    const entry = indexedGuide(guide)
    if (!matchesTokens(entry, tokens)) return
    let score = 0
    const { norm: normName, compact: compactName } = entry.name
    const bareName = normName.replace(/^the /, '')
    const compactBareName = compactName.replace(/^the /, '')

    const { norm: normZone, compact: compactZone } = entry.zone
    const bareZone = normZone.replace(/^the /, '')
    const compactBareZone = compactZone.replace(/^the /, '')

    if (normName === normQuery || bareName === bareQuery || compactName === compactQuery || compactBareName === compactBareQuery) {
      score += 1000
    } else if (normName.startsWith(normQuery) || bareName.startsWith(bareQuery) || compactBareName.startsWith(compactBareQuery)) {
      score += 600
    }

    if (normZone === normQuery || bareZone === bareQuery || compactZone === compactQuery || compactBareZone === compactBareQuery) {
      score += 850
    } else if (normZone.startsWith(normQuery) || bareZone.startsWith(bareQuery) || compactBareZone.startsWith(compactBareQuery)) {
      score += 520
    }

    if (guide.aliases?.some(alias => compactSearchForm(alias) === compactQuery || compactSearchForm(alias) === compactBareQuery)) {
      score += 480
    }
    if (guide.zones?.some(z => normalizedZoneKey(z) === compactBareQuery || normalizedZoneKey(z) === bareQuery)) {
      score += 450
    }

    entry.fields.forEach(field => {
      score += fieldMatchScore(field, tokens, normQuery, compactQuery, field.weight)
    })

    if (zoneIds.has(guide.id)) score += 15
    if (pinnedIds.has(guide.id)) score += 5
    scored.push({ guide, score, index })
  })

  scored.sort((a, b) => (b.score - a.score) || (a.index - b.index))
  return scored.map(row => row.guide)
}
