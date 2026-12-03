export interface Guide {
  id: string
  name: string
  group: 'Act 1' | 'Act 2' | 'Act 3' | 'Act 4' | 'Interludes' | 'Endgame'
  zone: string
  tags: string[]
  summary: string
  tips: string[]
  wiki: string
  source?: string
  reward?: string
}

export const guides: Guide[] = [
  { id: 'clearfell', name: 'Beira of the Rotten Pack', group: 'Act 1', zone: 'Clearfell', tags: ['Permanent reward', 'Cold'],
    summary: 'Explore the edge of Clearfell and look for a group of wolves around a frozen clearing.',
    tips: ['Keep moving when ice forms on the ground.', 'Collect and use the consumable reward after the fight.'],
    reward: '+10% to Cold Resistance', wiki: 'Beira_of_the_Rotten_Pack' },
  { id: 'crowbell', name: 'The Crowbell', group: 'Act 1', zone: 'Hunting Grounds', tags: ['Permanent reward', 'Boss'],
    summary: 'Follow the Crowbell between arenas when it retreats, then finish the encounter.',
    tips: ['Give its bell swings room and watch for the delayed slam.', 'Check your inventory for the Book of Specialisation afterward.'],
    reward: '+2 Weapon Set Passive Skill Points', wiki: 'The_Crowbell' },
  { id: 'king', name: 'The King in the Mists', group: 'Act 1', zone: 'Freythorn', tags: ['Permanent reward', 'Spirit'],
    summary: 'Complete the rituals in Freythorn to reach the King in the Mists.',
    tips: ['Read the movement instructions during the fight. One curse requires standing still and another requires moving.', 'Use the reward consumable to gain permanent Spirit.'],
    reward: '+30 Spirit in the campaign encounter', wiki: 'The_King_in_the_Mists' },
  { id: 'lost-lute', name: 'The Lost Lute', group: 'Act 1', zone: 'Ogham Farmlands', tags: ['Permanent reward', 'Quest'],
    summary: 'Look for Una’s hut in the farmlands and return the lute to her in Clearfell Encampment.',
    tips: ['Use the reward book after turning in the lute.'],
    reward: '+2 Weapon Set Passive Skill Points', wiki: 'The_Lost_Lute', source: 'https://poe2db.tw/us/Act_1' },
  { id: 'lachlann', name: 'Lachlann of Endless Lament', group: 'Act 1', zone: 'Cemetery of the Eternals', tags: ['Campaign', 'Boss'],
    summary: 'Find the two memorial keys in the side crypts, then return to Lachlann at the gate.',
    tips: ['Move out of the impact area when Lachlann raises his weapon.', 'Collect the quest item before returning to town.'],
    wiki: 'Lachlann_of_Endless_Lament' },
  { id: 'geonor', name: 'Count Geonor', group: 'Act 1', zone: 'Ogham Manor', tags: ['Act boss', 'Cold'],
    summary: 'Prepare cold resistance and flask charges before entering the manor’s final arena.',
    tips: ['During the fog, listen for the audio cue before Geonor rushes through the middle.', 'Keep moving across the gaps between ice beams.'],
    wiki: 'Count_Geonor' },
  { id: 'kabala', name: 'Kabala, Constrictor Queen', group: 'Act 2', zone: 'Keth', tags: ['Permanent reward', 'Poison'],
    summary: 'Look for Kabala in Keth and claim the Book of Specialisation after the fight.',
    tips: ['Leave room to move when poison clouds cut off the arena.', 'Use the book before moving on to the next area.'],
    reward: '+2 Weapon Set Passive Skill Points', wiki: 'Kabala,_Constrictor_Queen' },
  { id: 'final-letter', name: 'Tradition’s Toll', group: 'Act 2', zone: 'Deshar', tags: ['Permanent reward', 'Quest'],
    summary: 'Pick up the Final Letter from the Fallen Dekhara and bring it to Shambrin on the Ardura Caravan.',
    tips: ['Claim the book in town before marking this reward as complete.'],
    reward: '+2 Weapon Set Passive Skill Points', wiki: "Tradition's_Toll", source: 'https://poe2db.tw/us/Act_2' },
  { id: 'garukhan', name: 'Sisters of Garukhan', group: 'Act 2', zone: 'The Spires of Deshar', tags: ['Permanent reward', 'Lightning'],
    summary: 'Look for the Sisters of Garukhan shrine in the Spires of Deshar for the permanent lightning resistance reward.',
    tips: ['Check the area map for the shrine icon before leaving the zone.', 'The checklist can be updated manually once you claim it.'],
    reward: '+10% to Lightning Resistance from the shrine', wiki: 'The_Spires_of_Deshar' },
  { id: 'jamanra', name: 'Jamanra, the Abomination', group: 'Act 2', zone: 'The Dreadnought', tags: ['Act boss', 'Lightning'],
    summary: 'Bring lightning resistance and leave enough space to cross the arena between attacks.',
    tips: ['Shelter behind Asala during the sandstorm sequence.', 'Track the moving hazards while repositioning.'],
    wiki: 'Jamanra,_the_Abomination' },
  { id: 'silverfist', name: 'Mighty Silverfist', group: 'Act 3', zone: 'Jungle Ruins', tags: ['Permanent reward', 'Boss'],
    summary: 'Defeat the large ape in Jungle Ruins to claim the passive reward.',
    tips: ['Save a dodge for its committed overhead attacks.'],
    reward: '+2 Weapon Set Passive Skill Points', wiki: 'Mighty_Silverfist', source: 'https://poe2db.tw/us/Act_3' },
  { id: 'blackjaw', name: 'Blackjaw, the Remnant', group: 'Act 3', zone: 'Jiquani’s Machinarium', tags: ['Permanent reward', 'Fire'],
    summary: 'Open the optional boss chamber with a Small Soul Core and defeat Blackjaw.',
    tips: ['Consume the Flame Core to apply the reward.'],
    reward: '+10% to Fire Resistance', wiki: 'Blackjaw,_the_Remnant', source: 'https://poe2db.tw/us/Act_3' },
  { id: 'ignagduk', name: 'Ignagduk, the Bog Witch', group: 'Act 3', zone: 'The Azak Bog', tags: ['Permanent reward', 'Spirit'],
    summary: 'Find Ignagduk in the Azak Bog and collect her permanent Spirit reward.',
    tips: ['Watch the ground effects before committing to long attacks.', 'Remember to use the reward consumable.'],
    reward: '+30 Spirit', wiki: 'Ignagduk,_the_Bog_Witch' },
  { id: 'venom', name: 'The Slithering Dead', group: 'Act 3', zone: 'Venom Crypts', tags: ['Permanent reward', 'Quest'],
    summary: 'Find the Corpse-snake Venom and return it to Servi. Compare the permanent reward choices for your build before selecting one.',
    tips: ['Pick the option that supports the character you plan to play.', 'Check the current quest reward text in-game before committing.'],
    reward: 'Choice of permanent character bonus', wiki: 'The_Slithering_Dead' },
  { id: 'sacrificial-heart', name: 'Sacrificial Heart', group: 'Act 3', zone: 'Aggorat', tags: ['Permanent reward', 'Utzaal'],
    summary: 'Bring the Sacrificial Heart to the dais in Aggorat and use the knife found beside the altar.',
    tips: ['If you still need the heart, look for it while clearing Utzaal or Aggorat.'],
    reward: '+2 Weapon Set Passive Skill Points', wiki: 'Sacrificial_Heart', source: 'https://poe2db.tw/us/Act_3' },
  { id: 'doryani', name: 'Doryani', group: 'Act 3', zone: 'The Black Chambers', tags: ['Act boss', 'Mechanics'],
    summary: 'Watch Doryani’s wind-ups and leave room to reposition during the second phase.',
    tips: ['Move away from telegraphed beam paths.', 'Save movement options for the larger arena attacks.'],
    wiki: 'Doryani' },
  { id: 'hinekorarest', name: 'Navali’s Rest', group: 'Act 4', zone: 'Eye of Hinekora', tags: ['Permanent reward', 'Mana'],
    summary: 'Complete the trials in the Eye of Hinekora and pay your respects at Navali’s Rest.',
    tips: ['Interact with the memorial before continuing to Halls of the Dead.'],
    reward: '5% increased maximum Mana', wiki: 'Eye_of_Hinekora' },
  { id: 'yama', name: 'Yama the White', group: 'Act 4', zone: 'Halls of the Dead', tags: ['Permanent reward', 'Boss'],
    summary: 'Defeat Yama and bring the Silver Coin to Navali for the Tattoo of Hinekora.',
    tips: ['Use the tattoo to claim the reward.', 'The other tests in this area offer a choice of attribute or resistance tattoos.'],
    reward: 'Two Weapon Set Passive Skill Points', wiki: 'Yama_The_White_(boss)' },
  { id: 'dark-mists', name: 'Dark Mists', group: 'Act 4', zone: 'Kedge Bay', tags: ['Permanent reward', 'Quest', 'Kingsmarch'],
    summary: 'Start Dark Mists at Kedge Bay and follow it through to the Mist-shrouded Tome reward.',
    tips: ['Use the tome and then mark this entry as claimed.'],
    reward: '+2 Weapon Set Passive Skill Points', wiki: 'Dark_Mists', source: 'https://poe2db.tw/us/Dark_Mists' },
  { id: 'prison', name: 'Goddess of Justice', group: 'Act 4', zone: 'Abandoned Prison', tags: ['Permanent reward', 'Flasks'],
    summary: 'Find the Goddess of Justice in the Abandoned Prison to choose a permanent flask recovery bonus.',
    tips: ['Choose Life or Mana based on the recovery your build depends on.'],
    reward: 'Choice of Life or Mana flask recovery bonus', wiki: 'Abandoned_Prison' },
  { id: 'oswin', name: 'Oswin, the Dread Warden', group: 'Interludes', zone: 'Wolvenhold', tags: ['Permanent reward', 'Ogham'],
    summary: 'Defeat the Dread Warden in Wolvenhold during the Ogham interlude.',
    tips: ['Check for a reward book after the fight.'], reward: '+2 Weapon Set Passive Skill Points', wiki: 'Wolvenhold', source: 'https://poe2db.tw/us/Quest' },
  { id: 'khari-life', name: 'Skullmaw Stairway', group: 'Interludes', zone: 'The Khari Crossing', tags: ['Permanent reward', 'Life'],
    summary: 'Explore the Khari Crossing for the Skullmaw Stairway.',
    tips: ['Claim the permanent Life reward before moving on.'], reward: '5% increased maximum Life', wiki: 'The_Khari_Crossing', source: 'https://poe2db.tw/us/Interlude_The_Stolen_Barya' },
  { id: 'khari-points', name: 'Clearing the Way', group: 'Interludes', zone: 'The Khari Crossing', tags: ['Permanent reward', 'Boss'],
    summary: 'Find and defeat the worm and scorpion in the Khari Crossing.',
    tips: ['Use the reward book after the encounter.'], reward: '+2 Weapon Set Passive Skill Points', wiki: 'The_Khari_Crossing', source: 'https://poe2db.tw/us/Interlude_The_Stolen_Barya' },
  { id: 'orbala-boon', name: 'Orbala’s Pillar', group: 'Interludes', zone: 'Qimah', tags: ['Permanent reward', 'Choice'],
    summary: 'Find the pillar in Qimah and choose a permanent boon for your character.',
    tips: ['Return to the pillar whenever you want to change the chosen boon.'], reward: 'Choice of boon', wiki: 'Qimah', source: 'https://poe2db.tw/us/Interlude_The_Stolen_Barya' },
  { id: 'lythara', name: 'Lythara, the Wayward Spear', group: 'Interludes', zone: 'Kriar Village', tags: ['Permanent reward', 'Spirit'],
    summary: 'Defeat Lythara in Kriar Village during the Mount Kriar interlude.',
    tips: ['Use the permanent reward after the fight.'], reward: '+40 maximum Spirit', wiki: 'Kriar_Village', source: 'https://poe2db.tw/us/Quest' },
  { id: 'yeti', name: 'The Abominable Yeti', group: 'Interludes', zone: 'Howling Caves', tags: ['Permanent reward', 'Boss'],
    summary: 'Find the Abominable Yeti in the Howling Caves.',
    tips: ['Use the reward book after the encounter.'], reward: '+2 Weapon Set Passive Skill Points', wiki: 'Howling_Caves', source: 'https://poe2db.tw/us/Quest' },
  { id: 'waystones', name: 'Waystone preparation', group: 'Endgame', zone: 'Atlas', tags: ['Maps', 'Preparation'],
    summary: 'Read a Waystone and its active modifiers before opening a map. Use Lumina’s risk check for modifiers you can supply.',
    tips: ['Consider tablet and Atlas effects alongside the Waystone.', 'Start a session and tag your setup to compare pacing over several attempts.'],
    wiki: 'Waystone' },
  { id: 'arbiter', name: 'Arbiter of Ash', group: 'Endgame', zone: 'The Burning Monolith', tags: ['Pinnacle', 'Fire'],
    summary: 'Study the encounter cues and movement requirements before spending your entry fragments.',
    tips: ['Review the current encounter guide and difficulty before entry.', 'Record recurring deaths in the journal alongside the game’s own recap.'],
    wiki: 'Arbiter_of_Ash' },
]

function normalizedReference(value: string) {
  return value.trim().toLowerCase().replaceAll('’', "'").replace(/[\s_]+/g, ' ')
}

export function guidesForZone(zone: string) {
  const key = normalizedReference(zone).replace(/^the /, '').replace(/ \(past\)$/, '')
  return key ? guides.filter(guide => normalizedReference(guide.zone).replace(/^the /, '') === key) : []
}

export function guideMatches(guide: Guide, query: string): boolean {
  const haystack = [guide.name, guide.group, guide.zone, guide.summary, guide.reward ?? '', ...guide.tags].join(' ')
  const searchable = normalizedReference(haystack)
  return normalizedReference(query).split(/\s+/).every(token => searchable.includes(token))
}

export const waystoneRisks = [
  { id: 'recovery', text: 'Reduced recovery or regeneration', patterns: [/less recovery/, /reduced recovery/, /cannot regenerate/, /less regeneration/], explanation: 'Sustain can fall below what your build needs for long encounters.' },
  { id: 'crit', text: 'Monster critical strikes', patterns: [/critical hit chance/, /critical damage bonus/], explanation: 'Monster critical hits can increase incoming damage spikes.' },
  { id: 'resist', text: 'Lower player resistances', patterns: [/maximum.*resistance/, /players have.*resistance/, /elemental weakness/], explanation: 'Check your effective resistances under the map modifier.' },
  { id: 'damage', text: 'Extra damage from monsters', patterns: [/extra.*damage/, /more damage/, /penetrates?.*resistance/], explanation: 'Review the damage type and mitigation available to your build.' },
  { id: 'buff', text: 'Reduced player defenses or buffs', patterns: [/less defences/, /reduced effect of.*aura/, /less.*block/, /less armour/], explanation: 'The modifier can weaken the defenses your build normally relies on.' },
]
