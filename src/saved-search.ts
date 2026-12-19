import type { CraftLibrary } from './craft-budget'
import { baselineKey } from './gear'
import type { AppState } from './state'

export interface SavedShortcut {
  type: string
  name: string
  action: string
  glyph: string
  facts: string[]
  terms?: string
}

// Snapshot only the labels and destinations for this opening of the palette.
// Never send personal search terms or raw build and journal text to a service.
export function savedShortcuts(state: AppState, builds: readonly {id: string; name: string}[], crafts: CraftLibrary): SavedShortcut[] {
  const rows: SavedShortcut[] = []
  for (const build of builds) {
    rows.push({ type: 'Build', name: build.name, action: 'saved-build:' + encodeURIComponent(build.id),
      glyph: 'build', facts: ['Open in Build Planner. The current build keeps its draft.'] })
  }
  for (const plan of crafts.budgets) {
    if (!plan.id) continue
    const materials = plan.materials.map(m => m.name)
    rows.push({ type: 'Craft budget', name: plan.name, action: 'saved-craft:' + encodeURIComponent(plan.id),
      glyph: 'flask', terms: materials.join(' '), facts: [
        [plan.league, plan.currency].filter(Boolean).join(' · '),
        plan.attempts + (plan.attempts === 1 ? ' attempt' : ' attempts') + ' · ' + materials.length + ' materials',
        materials.slice(0, 4).join(' · '), 'Open on Lumina Craft.',
      ].filter(Boolean) })
  }
  for (const gear of state.gear) {
    rows.push({ type: 'Gear baseline', name: gear.name, glyph: 'sword', action: 'saved-gear:' + encodeURIComponent(baselineKey(gear)),
      facts: [gear.itemClass + ' · Slot ' + gear.slot, 'Review the equipped baseline and thresholds in Item Price Check.'] })
  }
  for (const s of [state.session, ...state.journalArchive]) {
    if (!s) continue
    const status = s !== state.session ? 'Archived' : s.finishedAt ? 'Finished' : 'Active'
    const maps = s.entries.filter(row => row.kind === 'map').length
    const deaths = s.entries.filter(row => row.kind === 'death').length
    rows.push({ type: 'Session', name: s.name, action: 'saved-session:' + s.startedAt, glyph: 'journal',
      facts: [status + ' · ' + new Date(s.startedAt).toLocaleString(),
        maps + (maps === 1 ? ' map' : ' maps') + ' · ' + deaths + (deaths === 1 ? ' death' : ' deaths'),
        s.dropped ? 'Counts cover retained events.' : '', 'Open the Session Journal.'].filter(Boolean) })
  }
  return rows
}
