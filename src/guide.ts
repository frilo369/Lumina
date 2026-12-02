export interface Guide {
  id: string
  name: string
  group: 'Act 1' | 'Act 2' | 'Act 3' | 'Act 4' | 'Endgame'
  zone: string
  tags: string[]
  summary: string
  tips: string[]
  wiki: string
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
    reward: 'Passive skill points', wiki: 'The_Crowbell' },
  { id: 'king', name: 'The King in the Mists', group: 'Act 1', zone: 'Freythorn', tags: ['Permanent reward', 'Spirit'],
    summary: 'Complete the rituals in Freythorn to reach the King in the Mists.',
    tips: ['Read the movement instructions during the fight. One curse requires standing still and another requires moving.', 'Use the reward consumable to gain permanent Spirit.'],
    reward: '+30 Spirit in the campaign encounter', wiki: 'The_King_in_the_Mists' },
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
    reward: 'Passive skill points', wiki: 'Kabala,_Constrictor_Queen' },
  { id: 'garukhan', name: 'Sisters of Garukhan', group: 'Act 2', zone: 'The Spires of Deshar', tags: ['Permanent reward', 'Lightning'],
    summary: 'Look for the Sisters of Garukhan shrine in the Spires of Deshar for the permanent lightning resistance reward.',
    tips: ['Check the area map for the shrine icon before leaving the zone.', 'The checklist can be updated manually once you claim it.'],
    reward: '+10% to Lightning Resistance from the shrine', wiki: 'The_Spires_of_Deshar' },
  { id: 'jamanra', name: 'Jamanra, the Abomination', group: 'Act 2', zone: 'Dreadnought Vanguard', tags: ['Act boss', 'Lightning'],
    summary: 'Bring lightning resistance and leave enough space to cross the arena between attacks.',
    tips: ['Shelter behind Asala during the sandstorm sequence.', 'Track the moving hazards while repositioning.'],
    wiki: 'Jamanra,_the_Abomination' },
  { id: 'ignagduk', name: 'Ignagduk, the Bog Witch', group: 'Act 3', zone: 'The Azak Bog', tags: ['Permanent reward', 'Spirit'],
    summary: 'Find Ignagduk in the Azak Bog and collect her permanent Spirit reward.',
    tips: ['Watch the ground effects before committing to long attacks.', 'Remember to use the reward consumable.'],
    reward: 'Permanent Spirit', wiki: 'Ignagduk,_the_Bog_Witch' },
  { id: 'venom', name: 'The Slithering Dead', group: 'Act 3', zone: 'Venom Crypts', tags: ['Permanent reward', 'Quest'],
    summary: 'Find the Corpse-snake Venom and return it to Servi. Compare the permanent reward choices for your build before selecting one.',
    tips: ['Pick the option that supports the character you plan to play.', 'Check the current quest reward text in-game before committing.'],
    reward: 'Choice of permanent character bonus', wiki: 'The_Slithering_Dead' },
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
  { id: 'prison', name: 'Goddess of Justice', group: 'Act 4', zone: 'Abandoned Prison', tags: ['Permanent reward', 'Flasks'],
    summary: 'Find the Goddess of Justice in the Abandoned Prison to choose a permanent flask recovery bonus.',
    tips: ['Choose Life or Mana based on the recovery your build depends on.'],
    reward: 'Choice of Life or Mana flask recovery bonus', wiki: 'Abandoned_Prison' },
  { id: 'waystones', name: 'Waystone preparation', group: 'Endgame', zone: 'Atlas', tags: ['Maps', 'Preparation'],
    summary: 'Read a Waystone and its active modifiers before opening a map. Use Lumina’s risk check for modifiers you can supply.',
    tips: ['Consider tablet and Atlas effects alongside the Waystone.', 'Start a session and tag your setup to compare pacing over several attempts.'],
    wiki: 'Waystone' },
  { id: 'arbiter', name: 'Arbiter of Ash', group: 'Endgame', zone: 'The Burning Monolith', tags: ['Pinnacle', 'Fire'],
    summary: 'Study the encounter cues and movement requirements before spending your entry fragments.',
    tips: ['Review the current encounter guide and difficulty before entry.', 'Record recurring deaths in the journal alongside the game’s own recap.'],
    wiki: 'Arbiter_of_Ash' },
]

export function guideMatches(guide: Guide, query: string): boolean {
  const haystack = [guide.name, guide.group, guide.zone, guide.summary, guide.reward ?? '', ...guide.tags].join(' ').toLowerCase()
  return query.trim().toLowerCase().split(/\s+/).every(token => haystack.includes(token))
}

export const waystoneRisks = [
  { id: 'recovery', text: 'Reduced recovery or regeneration', patterns: [/less recovery/, /reduced recovery/, /cannot regenerate/, /less regeneration/], explanation: 'Sustain can fall below what your build needs for long encounters.' },
  { id: 'crit', text: 'Monster critical strikes', patterns: [/critical hit chance/, /critical damage bonus/], explanation: 'Monster critical hits can increase incoming damage spikes.' },
  { id: 'resist', text: 'Lower player resistances', patterns: [/maximum.*resistance/, /players have.*resistance/, /elemental weakness/], explanation: 'Check your effective resistances under the map modifier.' },
  { id: 'damage', text: 'Extra damage from monsters', patterns: [/extra.*damage/, /more damage/, /penetrates?.*resistance/], explanation: 'Review the damage type and mitigation available to your build.' },
  { id: 'buff', text: 'Reduced player defenses or buffs', patterns: [/less defences/, /reduced effect of.*aura/, /less.*block/, /less armour/], explanation: 'The modifier can weaken the defenses your build normally relies on.' },
]
