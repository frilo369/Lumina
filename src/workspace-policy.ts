// Maintainer decision: do not re-enable these workspaces without the owner's request.
// Their source, archives, and shared engines remain intact.
export const legacyWorkspaces = {
  exchange: false,
  atlas: false,
  journal: false,
  planner: false,
}

const journalActions = new Set([
  'track-stone',
  'overlay-start-session', 'overlay-track-stone', 'overlay-stop-map', 'overlay-log-map',
  'overlay-log-drop', 'overlay-log-item-drop', 'overlay-bag-log', 'ov-pc-log', 'wb-pc-log',
])

export function retiredJournalAction(action: string) {
  return !legacyWorkspaces.journal && journalActions.has(action)
}
