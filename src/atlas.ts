interface Route {
  id: string
  name: string
  glyph: string
  start: string
  steps: string[]
  items?: string[]
  confirmInGame?: string
}

export const atlasRoutes: Route[] = [
  { id: 'fortress', name: 'Origins of Divinity', glyph: 'compass', start: 'Your first Precursor Tower opens the Fortress.',
    steps: [
      'Complete your first tower and locate the Precursor Fortress.',
      'Clear Gateway maps to open sections of the Fortress and earn Atlas points.',
      'Find the Burning Monolith inside the Fortress and face the Arbiter of Ash.',
      'Clear the new Citadels and follow the quest to the Arbiter of Divinity.',
      'Defeat the repeatable Arbiter of Divinity using the non-quest Origin Core. In 0.5.5 this completes the Fortress for the map owner.',
    ], items: ['Ancient Crisis Fragment', 'Faded Crisis Fragment', 'Weathered Crisis Fragment', 'Origin Core'],
    confirmInGame: 'The 0.5.5 notes confirm the non-quest Origin Core Fortress completion rule; confirm exact Gateway unlock counts and quest steps in game.' },
  { id: 'masters', name: 'Masters of the Atlas', glyph: 'shield', start: 'Three specialists unlock through early Atlas exploration.',
    steps: [
      'Clear a Corruption Nexus to begin Doryani’s Science.',
      'Visit Hilda’s Campsite southwest of the Atlas start to begin Hilda’s Hunting.',
      'Complete an anomaly map near the start to begin Jado’s Spycraft.',
      'Complete Master missions for more choices and pick which Master to use before opening a map.',
    ],
    confirmInGame: 'Hilda’s and Jado’s Campsites are in the 0.5.5.10 catalog and failed Corrupted Nexus maps can be retried in 0.5.5; confirm exact compass directions and unlock triggers in game.' },
  { id: 'ritual', name: 'Ritual', glyph: 'pulse', start: 'Travel west to Caer Tarth. Clear nearby Ritual maps for mechanic passives.',
    steps: [
      'Find Caer Tarth and begin the Ritual questline.',
      'Offer surplus Tribute to work toward an Audience with the King.',
      'Defeat the King in the Mists and bring his key to Caer Tarth.',
      'Plan and complete the five-map Rite of the Nameless. Enemies carry forward across maps.',
      'Collect the Rite’s key pieces and attempt the Ritual pinnacle encounter.',
    ], items: ['An Audience with the King', 'Head of the King', 'Sacred Bloom'],
    confirmInGame: 'Caer Tarth and listed entry items are in the 0.5.5.10 catalog; confirm the exact five-map Rite of the Nameless sequence and Tribute thresholds in game.' },
  { id: 'delirium', name: 'Delirium', glyph: 'pulse', start: 'Start southwest at The Withered Willow.',
    steps: [
      'Reach The Withered Willow and clear nearby Delirium maps.',
      'Finish Delirium Mirrors until a Grand Mirror appears. Defeat both bosses in its map.',
      'Begin the Trial of Madness and raise the fog to at least 100% to unlock the Simulacrum.',
      'Clear the seven-wave Simulacrum and take its key to the Delirium pinnacle encounter.',
    ], items: ['Simulacrum', "Raven's Reflection"],
    confirmInGame: 'The Withered Willow, Simulacrum, and Raven’s Reflection are in the 0.5.5.10 catalog; confirm exact Grand Mirror, 100% fog, and seven-wave requirements in game.' },
  { id: 'breach', name: 'Breach', glyph: 'bolt', start: 'Head south to the Monastery of the Keepers.',
    steps: [
      'Reach the Monastery of the Keepers and encounter the Genesis Tree.',
      'Fill the encounter bar and complete a Stabilised Breach.',
      'Use Wombgifts and Hiveblood at the Genesis Tree. Turn in a full set of splinters to work toward a Breachstone.',
      'Reveal a Breach Domain and clear its encounters.',
      'Defeat Tul and Esh in a Fortress to gain access to the Breach pinnacle boss.',
    ], items: ['Breachstone', 'Breach Splinter', 'Breachlord Sac', 'Hiveblood'],
    confirmInGame: 'Monastery of the Keepers, Wombgifts, Hiveblood, and Breach items are in the 0.5.5.10 catalog; confirm Breach Domain and Fortress entry requirements in game.' },
  { id: 'abyss', name: 'Abyss', glyph: 'shield', start: 'Look for Abyssal Ravines and Abysses on the Atlas.',
    steps: [
      'Complete an Abyss encounter.',
      'Traverse an Atlas Abyss to reach an Abyssal Depths boss.',
      'Find Kulemak’s Invitation and follow the Abyss questline.',
    ], items: ["Kulemak's Invitation"],
    confirmInGame: 'Kulemak’s Invitation and Vessel of Kulemak are in the 0.5.5.10 catalog; confirm the exact Abyssal Depths quest progression in game.' },
  { id: 'expedition', name: 'Expedition', glyph: 'map', start: 'Expedition returned to core in 0.5.5, including on Standard.',
    steps: [
      'Finish The Runeseeker in Act 4 to unlock the Verisium Anvil outside Runes of Aldur.',
      'Use the Atlas to run an Expedition. Expedition Tablets drop in Standard and Forbidden Rites in 0.5.5. Inspect Remnants before placing explosives.',
      'Open a Grand Expedition with a Logbook and explore the revealed islands.',
      'Find and defeat a faction leader in the Grand Expedition.',
    ], items: ['Expedition Logbook', 'Expedition Tablet'],
    confirmInGame: 'Core Expedition and Expedition Tablet drops are confirmed in 0.5.5 notes; confirm the exact Act 4 unlock quest and Grand Expedition steps in game.' },
  { id: 'vaal', name: 'Fate of the Vaal', glyph: 'map', start: 'Find Lira Vaal northeast of the Atlas start.',
    steps: [
      'Activate Vaal Beacons and collect Energised Crystals.',
      'Clear Lira Vaal maps for Temple passives.',
      'Connect rooms in the Temple and find the Architect.',
      'Open the path to Atziri and attempt her encounter.',
    ],
    confirmInGame: 'Atziri’s Temple and Vaal Beacons appear in the 0.5.5.10 catalog, while the Atlas hub name (Lira Vaal) and step order are not listed there and need in-game confirmation.' },
]

export function atlasMilestone(id: string) {
  return atlasRoutes.some(route => route.steps.some((_, index) => route.id + '-' + index === id))
}
