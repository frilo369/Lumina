import { sessionPaceMetrics, type JournalEntry, type Session } from './state'

export type RunBoundary = 'live' | 'stopped' | 'next' | 'session'
export interface MapRun {
  attempt: number
  label: string
  start: number
  end: number
  boundary: RunBoundary
  first: number
  last: number
  metrics: ReturnType<typeof sessionPaceMetrics>
}

export function mapStart(label = '', at = Date.now()): JournalEntry {
  const name = label.trim().slice(0, 160)
  return { kind: 'map', timed: true, at, text: 'Map attempt' + (name ? ' · ' + name : '') }
}

export function activeMap(session?: Session) {
  if (!session || session.finishedAt) return
  const marker = session.entries.findLast(row => row.kind === 'map' || row.kind === 'map-end')
  return marker?.kind === 'map' && marker.timed ? marker : undefined
}

export function mapStop(session?: Session, at = Date.now()): JournalEntry | undefined {
  const current = activeMap(session)
  if (current) return { kind: 'map-end', at: Math.max(at, current.at), text: 'Map timer stopped' }
}

export function mapName(entry: JournalEntry) {
  return entry.text.replace(/^Map attempt(?: · )?/, '') || 'Untitled map'
}

// Journal order is authoritative. A zone change (including a hideout visit)
// is not proof a map ended, and an old attempt count is not a start time.
export function mapRuns(session: Session, now = Date.now()) {
  const runs: MapRun[] = []
  const byEntry = new Map<number, MapRun>()
  let first = -1
  let attempt = 0
  function close(last: number, at: number, boundary: RunBoundary) {
    if (first < 0) return
    const entry = session.entries[first]
    const start = entry.at
    const end = Math.max(start, at)
    const label = mapName(entry)
    const entries = session.entries.slice(first, last + 1)
    const metrics = sessionPaceMetrics({ name: label, startedAt: start, finishedAt: end, entries })
    const run = { attempt, label, start, end, first, last, boundary, metrics }
    runs.push(run)
    for (let i = first; i <= last; i++) byEntry.set(i, run)
    first = -1
  }
  session.entries.forEach((entry, index) => {
    if (entry.kind === 'map') {
      close(index - 1, entry.at, 'next')
      attempt++
      if (entry.timed) first = index
    } else if (entry.kind === 'map-end') close(index, entry.at, 'stopped')
  })
  close(session.entries.length - 1, session.finishedAt ?? now, session.finishedAt ? 'session' : 'live')
  const durations = runs.filter(run => run.boundary !== 'live').map(run => run.end - run.start).sort((a,b) => a - b)
  const middle = Math.floor(durations.length / 2)
  const median = !durations.length ? undefined : (durations[middle] + durations[Math.floor((durations.length - 1) / 2)]) / 2
  return { runs, byEntry, median, fastest: durations[0], longest: durations.at(-1), outside: session.entries.length - byEntry.size }
}

export function formatRunTime(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') + two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60)
}

export function journalCsv(session: Session) {
  const { byEntry } = mapRuns(session)
  const literal = (value: string) => '"' + (/^\s*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"'
  const rows = session.entries.map((entry, index) => {
    const run = byEntry.get(index)
    return [
      new Date(entry.at).toISOString(), entry.kind, entry.text,
      entry.value?.league ?? '', entry.value?.currency ?? '', String(entry.value?.amount ?? ''),
      entry.value?.source ?? '', entry.value ? new Date(entry.value.observedAt).toISOString() : '',
      run ? String(run.attempt) : '', run?.label ?? '', run?.boundary ?? '',
      run && run.first === index && run.boundary !== 'live' ? String(Math.floor((run.end - run.start) / 1000)) : '',
    ].map(literal).join(',')
  })
  return ['Time (UTC),Type,Event,League,Currency,Amount,Basis,Valuation timestamp (UTC),Run,Map,Boundary,Duration seconds (start row)', ...rows].join('\r\n')
}
