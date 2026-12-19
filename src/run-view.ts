import { activeMap, formatRunTime, mapName, mapRuns, type RunBoundary } from './map-runs'
import type { Session } from './state'
import { action, amount, e, icon, timeText } from './ui'

const boundaryLabel: Record<RunBoundary, string> = {
  live: 'Timing', next: 'Next map', session: 'Session ended', stopped: 'Stopped',
}

export function runClock(start: number) {
  return '<lumina-timer data-start="' + start + '" aria-live="off">' + formatRunTime(Date.now() - start) + '</lumina-timer>'
}

export function runControls(session?: Session) {
  if (!session || session.finishedAt) return ''
  const current = activeMap(session)
  return '<div class="run-controls">' + icon('clock', 17) +
    (current ? '<div><small>Timing map</small><strong>' + e(mapName(current)) + '</strong></div>' + runClock(current.at) +
      action('Stop', 'map-stop', 'check') : '<div><strong>Map timer</strong><small>Start when you enter a map.</small></div>') +
    action(current ? 'Next map' : 'Start map', 'map-event', 'map', !current) + '</div>'
}

export function runHistory(session: Session, query: string, renderEntry: (entry: Session['entries'][number], index: number) => string,
  matches: (entry: Session['entries'][number]) => boolean, limit: number) {
  const { runs, median, fastest, longest, outside } = mapRuns(session)
  if (!runs.length) return '<div class="run-intro">' + icon('map', 24) + '<strong>No timed maps</strong>' +
    '<p class="muted">Start a map from the Journal, Atlas Desk or overlay. The timer closes when you stop it, start the next map or end the session. Earlier untimed attempts stay in the timeline.</p></div>'
  const filtered = query ? runs.filter(r => session.entries.slice(r.first, r.last + 1).some(matches)) : runs
  const visible = filtered.slice(-limit).reverse()
  const pace = (label: string, value?: number) => '<div><small>' + label + '</small><b>' + (value == null ? '—' : formatRunTime(value)) + '</b></div>'
  const chart = runs.filter(r => r.boundary !== 'live').slice(-24)
  const peak = Math.max(1, ...chart.map(r => r.metrics.elapsedMs))
  return '<div class="run-review"><div class="run-stats">' + pace('Fastest', fastest) + pace('Median', median) + pace('Longest', longest) +
    (chart.length > 1 ? '<div class="run-chart" role="img" aria-label="Durations of the last ' + chart.length + ' closed timers, oldest first">' +
      chart.map(r => '<i title="' + e('#' + r.attempt + ' · ' + r.label + ' · ' + formatRunTime(r.metrics.elapsedMs)) +
        '" style="height:' + Math.max(6, Math.round(100 * r.metrics.elapsedMs / peak)) + '%"></i>').join('') + '</div>' : '') + '</div>' +
    '<p class="fine">Session times exclude the live timer. Runs group events in log order. Stopping a timer does not imply a clear.' +
    (outside ? ' ' + outside + ' event' + (outside === 1 ? '' : 's') + ' outside timed maps.' : '') + '</p>' +
    (!filtered.length ? '<p>No maps match your search.</p>' : '') +
    visible.map(r => {
      const { deaths, valuations, elapsedMs } = r.metrics
      const live = r.boundary === 'live'
      return '<details class="run-row' + (live ? ' is-running' : '') + '" data-run="' + r.start + '-' + r.first + '">' +
        '<summary><span class="run-no">#' + r.attempt + '</span><span class="run-title"><b>' + e(r.label) + '</b>' +
        '<small>' + e(timeText(r.start)) + ' · ' + boundaryLabel[r.boundary] + ' · ' + deaths + (deaths === 1 ? ' death' : ' deaths') + '</small></span>' +
        '<b class="run-elapsed">' + (live ? runClock(r.start) : formatRunTime(elapsedMs)) + '</b>' + icon('chevron', 15) +
        (valuations.length ? '<span class="run-net">' + valuations.map(v =>
          '<span class="' + (v.net < 0 ? 'negative' : 'positive') + '">≈ ' + (v.net >= 0 ? '+' : '') + e(amount(v.net)) + ' ' + e(v.currency) +
          ' <small>· ' + e(v.league) + '</small></span>').join('') + '</span>' : '') + '</summary>' +
        '<div class="run-events">' + session.entries.slice(r.first, r.last + 1).map((row, i) => renderEntry(row, r.first + i)).join('') + '</div></details>'
    }).join('') +
    (filtered.length > limit ? action('Show older maps (' + (filtered.length - limit) + ')', 'journal-more', 'plus') : '') + '</div>'
}
