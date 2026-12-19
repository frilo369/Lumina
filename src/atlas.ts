interface Route {
  id: string
  name: string
  glyph: string
  start: string
  steps: string[]
  items?: string[]
  leagueOnly?: boolean
  confirmInGame?: string
}

export const atlasRoutes: Route[] = [
  { id: 'fortress', name: 'Origins of Divinity', glyph: 'compass', start: 'Your first Precursor Tower opens the Fortress.',
    steps: [
      'Complete your first tower and locate the Precursor Fortress.',
      'Open Fortress sections through Gateways. Earn Core Atlas points from marked Fortress maps and quest objectives.',
      'Find the Burning Monolith inside the Fortress and face the Arbiter of Ash.',
      'Clear the new Citadels and follow the quest to the Arbiter of Divinity.',
      'Defeat the repeatable Arbiter of Divinity using the non-quest Origin Core to complete the Fortress for the map owner.',
    ], items: ['Ancient Crisis Fragment', 'Faded Crisis Fragment', 'Weathered Crisis Fragment', 'Origin Core'],
  },
  { id: 'conquerors', leagueOnly: true, name: 'Conquerors of Wraeclast', glyph: 'sword', start: 'League only · Speak to Varric and gather supplies during the campaign.',
    steps: [
      'Recover supplies from guarded caches and recruit troops at points of interest.',
      'Choose a faction and establish a stronghold with Varric in the endgame.',
      'Capture a castle and search its treasury for materials that reforge modifiers into fractured modifiers.',
      'Assign troops and Waystones to a commander to run maps.',
      'Complete the league storyline and join your faction in the castle campaign.',
    ], items: ['Crimson Copper'] },
  { id: 'masters', name: 'Masters of the Atlas', glyph: 'shield', start: 'Three specialists unlock through early Atlas exploration.',
    steps: [
      'Clear a Corruption Nexus to begin Doryani’s Science.',
      'Visit Hilda’s Campsite southwest of the Atlas start to begin Hilda’s Hunting.',
      'Complete an anomaly map near the start to begin Jado’s Spycraft.',
      'Complete Master missions for more choices and pick which Master to use before opening a map.',
    ],
    confirmInGame: 'Hilda’s and Jado’s Campsites are in the 1.0 catalog; confirm exact compass directions and unlock triggers in game.' },
  { id: 'ritual', name: 'Ritual', glyph: 'pulse', start: 'Travel west to Caer Tarth. Clear nearby Ritual maps for mechanic passives.',
    steps: [
      'Find Caer Tarth and begin the Ritual questline.',
      'Offer surplus Tribute to work toward an Audience with the King.',
      'Defeat the King in the Mists and bring his key to Caer Tarth.',
      'Plan and complete the five-map Rite of the Nameless. Enemies carry forward across maps.',
      'Collect the Rite’s key pieces and attempt the Ritual pinnacle encounter.',
    ], items: ['An Audience with the King', 'Head of the King', 'Sacred Bloom'],
    confirmInGame: 'Caer Tarth and listed entry items are in the 1.0 catalog; confirm the exact five-map Rite of the Nameless sequence and Tribute thresholds in game.' },
  { id: 'delirium', name: 'Delirium', glyph: 'pulse', start: 'Start southwest at The Withered Willow.',
    steps: [
      'Reach The Withered Willow and clear nearby Delirium maps.',
      'Finish Delirium Mirrors until a Grand Mirror appears. Defeat both bosses in its map.',
      'Begin the Trial of Madness and raise the fog to at least 100% to unlock the Simulacrum.',
      'Clear the seven-wave Simulacrum and take its key to the Delirium pinnacle encounter.',
    ], items: ['Simulacrum', "Raven's Reflection"],
    confirmInGame: 'The Withered Willow, Simulacrum, and Raven’s Reflection are in the 1.0 catalog; confirm exact Grand Mirror, 100% fog, and seven-wave requirements in game.' },
  { id: 'breach', name: 'Breach', glyph: 'bolt', start: 'Head south to the Monastery of the Keepers.',
    steps: [
      'Reach the Monastery of the Keepers and encounter the Genesis Tree.',
      'Fill the encounter bar and complete a Stabilised Breach.',
      'Use Wombgifts and Hiveblood at the Genesis Tree. Turn in a full set of splinters to work toward a Breachstone.',
      'Reveal a Breach Domain and clear its encounters.',
      'Defeat Tul and Esh in a Fortress to gain access to the Breach pinnacle boss.',
    ], items: ['Breachstone', 'Breach Splinter', 'Breachlord Sac', 'Hiveblood'],
    confirmInGame: 'Monastery of the Keepers, Wombgifts, Hiveblood, and Breach items are in the 1.0 catalog; confirm Breach Domain and Fortress entry requirements in game.' },
  { id: 'abyss', name: 'Abyss', glyph: 'shield', start: 'Look for Abyssal Ravines and Abysses on the Atlas.',
    steps: [
      'Complete an Abyss encounter.',
      'Traverse an Atlas Abyss to reach an Abyssal Depths boss.',
      'Find Kulemak’s Invitation and follow the Abyss questline.',
    ], items: ["Kulemak's Invitation"],
    confirmInGame: 'Kulemak’s Invitation and Vessel of Kulemak are in the 1.0 catalog; confirm the exact Abyssal Depths quest progression in game.' },
  { id: 'expedition', name: 'Expedition', glyph: 'map', start: 'Expedition is core across 1.0 leagues and Standard.',
    steps: [
      'Finish The Runeseeker in Act 4 to unlock the Verisium Anvil outside Runes of Aldur.',
      'Use the Atlas to run an Expedition. Expedition Tablets drop in Standard and Conquerors of Wraeclast. Inspect Remnants before placing explosives.',
      'Open a Grand Expedition with a Logbook and explore the revealed islands.',
      'Find and defeat a faction leader in the Grand Expedition.',
    ], items: ['Expedition Logbook', 'Expedition Tablet'],
    confirmInGame: 'Expedition items and Tablets are in the 1.0 catalog; confirm the exact Act 4 unlock quest and Grand Expedition steps in game.' },
  { id: 'vaal', name: 'Fate of the Vaal', glyph: 'map', start: 'Find Lira Vaal northeast of the Atlas start.',
    steps: [
      'Activate Vaal Beacons and collect Energised Crystals.',
      'Clear Lira Vaal maps for Temple passives.',
      'Connect rooms in the Temple and find the Architect.',
      'Open the path to Atziri and attempt her encounter.',
    ],
    confirmInGame: 'Atziri’s Temple and Vaal Beacons appear in the 1.0 catalog, while the Atlas hub name (Lira Vaal) and step order are not listed there and need in-game confirmation.' },
]

export function atlasMilestone(id: string) {
  return atlasRoutes.some(route => route.steps.some((_, index) => route.id + '-' + index === id))
}
