import { version } from '../package.json'
import { atlasRoutes } from './atlas'
import { guides } from './guide'
import { desktop } from './native'
import { guideRow } from './reference-views'
import { activeCampaign, journalRetentionText, journalSession, sessionPaceMetrics, state, view, type JournalEntry, type Session } from './state'
import { e, icon, logo, eyebrow, action, title, panelTitle, empty, safeItem, timeText, amount } from './ui'
import { intel, preferences } from './intelligence'
import { recentItems } from './inspection-history'
import { currencyLabel } from './currency-view'
import { budgetCurrencies, isBudgetCurrency } from './craft-budget'
import { TRADE_CURRENCIES } from './market-valuation'

export const pages = [
  { id: 'home', label: 'Overview', icon: 'home' },
  { id: 'items', label: 'Item Workbench', icon: 'sword' },
  { id: 'database', label: 'Game Database', icon: 'search' },
  { id: 'craft', label: 'Crafting Bench', icon: 'flask' },
  { id: 'guides', label: 'Field Guide', icon: 'map' },
  { id: 'atlas', label: 'Atlas Desk', icon: 'compass' },
  { id: 'builds', label: 'Build Planner', icon: 'build' },
  { id: 'exchange', label: 'Exchange', icon: 'market' },
  { id: 'filters', label: 'Loot Filters', icon: 'crosshair' },
  { id: 'journal', label: 'Session Journal', icon: 'journal' },
  { id: 'account', label: 'PoE2 Account', icon: 'shield' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
] as const
export type Page = typeof pages[number]['id']

export function frame(page: Page, content: string) {
  const status = !desktop ? 'Browser preview' : view.logWatching ? 'Log connected' : 'Ready to inspect'
  const navButton = (link: typeof pages[number]) =>
    '<button class="nav-button' + (page === link.id ? ' active' : '') + '" data-nav="' + link.id + '"' +
    (page === link.id ? ' aria-current="page"' : '') + ' aria-label="' + e(link.label) + '">' +
    icon(link.icon, 20) + '<span>' + link.label + '</span></button>'
  return '<div class="shell"><aside class="sidebar"><a class="brand" href="#home" data-nav="home" aria-label="Lumina overview">' + logo +
    '<span>Lumina<small>Path of Exile 2</small></span></a><nav class="side-nav" aria-label="Workspace">' + pages.slice(0, -1).map(navButton).join('') +
    '</nav><div class="side-bottom">' + navButton(pages[pages.length - 1]) + '</div></aside>' +
    '<section class="surface"><header class="topbar"><div class="breadcrumb"><span>Lumina</span>' + icon('chevron', 13) + '<strong>' + e(pages.find(link => link.id === page)?.label) +
    '</strong></div><button class="quick-search" data-action="search" aria-label="Search references" aria-keyshortcuts="Control+K">' + icon('search', 17) + '<span>Search references</span><kbd>Ctrl K</kbd></button></header><main id="main">' +
    content + '</main></section><footer class="shell-footer"><div class="shell-status"><span class="status-dot' + (view.logWatching ? ' online' : '') +
    '"></span><span>' + status + '</span><small>v' + e(version) + '</small></div><small class="affiliation">Lumina is an independent companion and is not affiliated with Grinding Gear Games.</small></footer></div>' +
    '<dialog id="search-dialog" aria-label="Search Lumina"></dialog><dialog id="preview-dialog" aria-label="Item Inspector preview"></dialog>' +
    '<dialog id="confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-detail"></dialog>' +
    '<dialog id="shortcut-dialog" aria-labelledby="shortcut-title"></dialog>'
}

function featureCard(glyph: string, name: string, detail: string, target: Page) {
  return '<button class="feature-card" data-nav="' + target + '"><span class="tile-icon crest">' + icon(glyph, 24) + '</span><strong>' +
    e(name) + '</strong><span class="feature-description">' + e(detail) + '</span>' + icon('arrow', 18) + '</button>'
}

function activity(glyph: string, label: string, heading: string, detail: string, target: Page) {
  return '<button class="activity-card" data-nav="' + target + '"><span class="tile-icon">' + icon(glyph, 18) + '</span><span>' + eyebrow(label) +
    '<strong>' + e(heading) + '</strong><small>' + e(detail) + '</small></span>' + icon('chevron', 14) + '</button>'
}

export function homeSessionBar(session = state.session) {
  if (!session || session.finishedAt) return ''
  const maps = session.entries.filter(entry => entry.kind === 'map').length
  const deaths = session.entries.filter(entry => entry.kind === 'death').length
  const elapsedMs = Math.max(0, Date.now() - session.startedAt)
  const pace = maps > 0 && elapsedMs >= 60_000 ? ' (' + (maps / (elapsedMs / 3_600_000)).toFixed(1) + '/hr)' : ''
  return '<section class="live-session-bar" id="home-live-session" aria-label="Active session">' +
    '<div class="live-session-meta"><div class="live-session-head"><span class="live-session-dot" aria-hidden="true"></span>' +
    eyebrow('Active session') + '<strong>' + e(session.name) + '</strong></div>' +
    '<div class="pill-row"><span class="pill is-muted">' + e(durationText(elapsedMs)) + '</span>' +
    '<span class="pill is-accent">' + e(maps + (maps === 1 ? ' map' : ' maps') + pace) + '</span>' +
    '<span class="pill' + (deaths ? ' is-danger' : ' is-muted') + '">' + e(deaths + (deaths === 1 ? ' death' : ' deaths')) + '</span></div></div>' +
    '<div class="live-session-actions">' + action('+ Map', 'map-event', 'map', true) +
    '<button type="button" class="button" data-nav="journal">' + icon('journal', 16) + 'Open Journal</button></div></section>'
}

function quickStartPanel() {
  const card = (glyph: string, heading: string, detail: string, attr: string) =>
    '<button type="button" class="quickstart-card" ' + attr + '><span class="tile-icon">' + icon(glyph, 18) + '</span><span><strong>' +
    e(heading) + '</strong><small>' + e(detail) + '</small></span>' + icon('chevron', 15) + '</button>'
  return '<section class="quickstart-panel" aria-label="Quick start"><div class="quickstart-head"><div>' + eyebrow('New workspace') +
    '<h2>Quick start</h2></div><p>Try one of these to explore Lumina in seconds.</p></div><div class="quickstart-grid">' +
    card('sword', 'Try sample item', 'Open a ready-made gear comparison in Item Workbench.', 'data-action="quickstart-sample"') +
    card('compass', 'Browse Field Guide', 'Check boss notes and permanent campaign rewards.', 'data-nav="guides"') +
    card('monitor', 'Preview in-game inspector', 'Test the compact overlay before launching PoE2.', 'data-action="preview"') +
    '</div></section>'
}

export function home() {
  const previous = safeItem(state.inspected)
  const goal = state.build?.goals.find(entry => !entry.done)
  const pinned = guides.filter(guide => state.pinned.includes(guide.id))
  const character = activeCampaign(state)
  const rewardGuides = guides.filter(guide => guide.reward)
  const claimedRewards = rewardGuides.filter(guide => character.checked.includes(guide.id)).length
  const totalAtlas = atlasRoutes.reduce((sum, route) => sum + route.steps.length, 0)
  const doneAtlas = atlasRoutes.reduce((sum, route) => sum + route.steps.filter((_, i) => character.atlas?.includes(route.id + '-' + i)).length, 0)
  const freshProfile = !state.inspected && !state.gear.length && !state.session && !preferences.characters.length
  return '<section class="hero"><div class="hero-body">' + eyebrow('Path of Exile 2 companion') +
    '<h1>Lumina</h1><p>Plan a build, prepare your next map,<br class="desktop-break"> and make the most of your drops.</p><div class="actions">' +
    '<button class="button primary" data-nav="items">' + icon('sword', 17) + 'Open Workbench</button>' + action('Preview overlay', 'preview', 'monitor') +
    '</div></div><div class="hero-shortcut">' + icon('crosshair', 18) + '<span>Inspector</span><kbd>' + e(state.shortcut || 'Off') + '</kbd>' +
    (state.economyShortcut ? '<span>Economy</span><kbd>' + e(state.economyShortcut) + '</kbd>' : '') + '</div></section>' +
    (freshProfile ? quickStartPanel() : '') + homeSessionBar() +
    '<div class="section-header"><h2>Tools at a glance</h2></div><div class="feature-grid">' +
    featureCard('sword', 'Item Workbench', 'Compare equipment and prepare a trade search.', 'items') +
    featureCard('compass', 'Field Guide', 'Boss notes and permanent campaign rewards.', 'guides') +
    featureCard('build', 'Build Planner', 'Build characters with Path of Building 2 calculations.', 'builds') +
    featureCard('market', 'Currency Exchange', 'Compare completed-hour exchange activity.', 'exchange') +
    '</div><div class="tool-launchers">' +
    activity('search', 'Look up', 'Game Database', 'Gems, bases, mechanics, and natural affix pools.', 'database') +
    activity('flask', 'Budget', 'Crafting Bench', 'Price materials and calculate the cost of repeated attempts.', 'craft') +
    activity('compass', 'Progress', 'Atlas Desk', 'Endgame routes, map risk checks, and run logging.', 'atlas') +
    activity('crosshair', 'Customize', 'Loot Filter Workshop', 'Preview drop rules or extend an existing filter.', 'filters') +
    '</div><div class="section-header"><h2>Pick up where you left off</h2></div><div class="activity-grid">' +
    activity('sword', 'Last inspected', previous?.name ?? 'Inspect your first item', previous ? previous.base + ' · ' + previous.rarity : 'Paste a drop or load the example.', 'items') +
    activity('build', 'Next build checkpoint', goal?.label ?? 'Add a build checkpoint', goal ? (goal.level ? 'Level ' + goal.level : goal.category) : 'Import a .build file or enter a goal.', 'builds') +
    activity('journal', 'Session journal', state.session?.name ?? 'Start a play session', state.session ? state.session.entries.length + ' recorded events' : 'Record maps, deaths and observations.', 'journal') +
    activity('bolt', 'Campaign · ' + character.name, claimedRewards + ' / ' + rewardGuides.length + ' rewards', claimedRewards === rewardGuides.length ? 'All listed rewards claimed' : (rewardGuides.length - claimedRewards) + ' remaining to claim', 'guides') +
    activity('compass', 'Atlas · ' + character.name, doneAtlas + ' / ' + totalAtlas + ' milestones', doneAtlas ? Math.round((doneAtlas / totalAtlas) * 100) + '% of listed routes complete' : 'Track endgame routes and map readiness', 'atlas') +
    '</div>' + (pinned.length ? '<div class="section-header"><h2>Pinned references</h2></div><div class="panel">' + pinned.map(guideRow).join('') + '</div>' : '')
}

export function journalRetentionNotice(session: Session) {
  const message = journalRetentionText(session)
  return message ? '<p class="callout" role="status">' + e(message) + '</p>' : ''
}

function durationText(ms: number) {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? hours + 'h ' + (minutes % 60) + 'm' : minutes + 'm'
}

export function journalSummary(session: Session) {
  const total = session.entries.filter(entry => entry.kind === 'map').length
  const deaths = session.entries.filter(entry => entry.kind === 'death').length
  const status = session !== state.session ? 'Archived session' : session.finishedAt ? 'Last session' : 'Active session'
  const retained = session.dropped ? 'Retained events only' : ''
  const elapsedMs = Math.max(0, (session.finishedAt ?? Date.now()) - session.startedAt)
  const pace = total > 0 && elapsedMs >= 60_000 ? ' · ' + (total / (elapsedMs / 3_600_000)).toFixed(1) + '/hr' : ''
  const metric = (glyph: string, label: string, heading: string, detail: string) =>
    '<div class="activity-card"><span class="tile-icon">' + icon(glyph, 18) + '</span><span>' + eyebrow(label) +
    '<strong>' + e(heading) + '</strong><small>' + e(detail) + '</small></span></div>'
  return metric('clock', status, session.name, timeText(session.startedAt) +
    (session.finishedAt ? ' – ' + timeText(session.finishedAt) : '') + ' · ' + durationText(elapsedMs)) +
    metric('map', 'Map attempts', String(total), (retained || 'Manually recorded') + pace) + metric('shield', 'Deaths', String(deaths), retained || 'Manually recorded or observed')
}

export function journalSummaryText(session: Session) {
  const metrics = sessionPaceMetrics(session)
  const pace = metrics.mapsPerHour !== undefined ? ' (' + metrics.mapsPerHour.toFixed(1) + '/hr)' : ''
  return [
    session.name + ' · ' + durationText(metrics.elapsedMs),
    'Maps: ' + metrics.maps + pace + ' · Deaths: ' + metrics.deaths + ' · Retained events: ' + session.entries.length +
      (session.dropped ? ' (' + session.dropped + ' older dropped)' : ''),
    ...metrics.valuations.map(row => {
      const rateBits = [
        row.netPerHour !== undefined ? (row.netPerHour >= 0 ? '+' : '') + amount(row.netPerHour) + '/hr' : '',
        row.netPerMap !== undefined ? (row.netPerMap >= 0 ? '+' : '') + amount(row.netPerMap) + '/map' : '',
      ].filter(Boolean).join(' · ')
      return row.league + ' · ' + row.currency + ': ' + amount(row.loot) + ' loot − ' + amount(row.expense) + ' costs ≈ ' +
        amount(row.net) + (rateBits ? ' (' + rateBits + ')' : '')
    }),
  ].join('\n')
}

export function journalValuation(session: Session) {
  const { valuations } = sessionPaceMetrics(session)
  return valuations.length ? '<div class="stat-list timeline">' + valuations.map(row => {
    const paceBits = [
      row.netPerHour !== undefined ? (row.netPerHour >= 0 ? '+' : '') + amount(row.netPerHour) + '/hr' : '',
      row.netPerMap !== undefined ? (row.netPerMap >= 0 ? '+' : '') + amount(row.netPerMap) + '/map' : '',
    ].filter(Boolean)
    return '<div><span>' + e(row.league + ' · ') + currencyLabel(row.currency, true) + e(' · ' + row.count + ' priced entries') +
      '</span><small>' + e(amount(row.loot) + ' loot − ' + amount(row.expense) + ' costs ≈ ' + amount(row.net)) +
      (paceBits.length ? ' · <b>' + e(paceBits.join(' · ')) + '</b>' : '') + '</small></div>'
  }).join('') + '</div>' :
    '<p class="fine">' + (session.finishedAt ? 'This session has no recorded valuations.' : 'Record a priced item from Item Workbench or log drops in the overlay to start.') + '</p>'
}

const journalFilterKinds = [
  ['all', 'All'], ['maps', 'Maps'], ['deaths', 'Deaths'], ['valued', 'Loot & costs'], ['log', 'Zones & levels'], ['notes', 'Notes'],
] as const

function matchesJournalFilter(entry: Session['entries'][number], filter: typeof view.journalFilter) {
  if (filter === 'all') return true
  if (filter === 'maps') return entry.kind === 'map'
  if (filter === 'deaths') return entry.kind === 'death'
  if (filter === 'valued') return entry.kind === 'loot' || entry.kind === 'expense'
  if (filter === 'log') return entry.kind === 'zone' || entry.kind === 'level'
  return entry.kind === 'note'
}

const eventBadgeLabels: Record<JournalEntry['kind'], string> = {
  map: 'Map',
  death: 'Death',
  loot: 'Loot',
  expense: 'Cost',
  zone: 'Zone',
  level: 'Level',
  note: 'Note',
}

export function journalEntries(session: Session) {
  const canEdit = session === state.session && !session.finishedAt
  const filtered = session.entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => matchesJournalFilter(entry, view.journalFilter))
  const visible = filtered.slice(-75).reverse()
  const hiddenNote = filtered.length > 75
    ? '<p class="fine">Showing the latest 75 of ' + filtered.length.toLocaleString() + (view.journalFilter === 'all' ? ' retained events' : ' matching events') + '. Export CSV for all retained events.</p>'
    : ''
  return filtered.length ? hiddenNote + '<div class="stat-list timeline">' + visible.map(({ entry, index }) => {
    const loot = entry.kind === 'loot' && /^(Market estimate · \d+ × )(.+)$/.exec(entry.text)
    const badge = '<span class="event-badge kind-' + entry.kind + '">' + eventBadgeLabels[entry.kind] + '</span>'
    const del = canEdit && entry.kind !== 'zone' && entry.kind !== 'level'
      ? '<button type="button" class="icon-button" aria-label="Remove entry" data-action="journal-delete-entry:' + index + '">' + icon('close', 13) + '</button>'
      : ''
    return '<div class="timeline-row">' + badge + '<span>' + (loot ? e(loot[1]) + currencyLabel(loot[2]) : e(entry.text)) +
      (entry.value ? ' · ' + e(amount(entry.value.amount)) + ' ' + currencyLabel(entry.value.currency, true) : '') +
      '</span><small>' + e(timeText(entry.at)) + '</small>' + del + '</div>'
  }).join('') +
    '</div>' : empty('journal', session.entries.length ? 'No matching events' : 'No events yet',
      session.entries.length ? 'Try another filter chip above to see other recorded events.' :
      session.finishedAt ? 'This session has no recorded events.' : 'Add a note or connect Client.txt in Settings to record supported game events.')
}

function expenseForm(session: Session) {
  const last = session.entries.findLast(row => row.kind === 'expense' || row.kind === 'loot')?.value
  const league = last?.league ?? (view.market ? view.league : preferences.league)
  const currency = last?.currency ?? (intel.economy?.league === league && intel.economy.category === 'Currency' ? intel.economy.primary_name : undefined)
  const selected = isBudgetCurrency(currency) ? currency : budgetCurrencies[0]
  const leagues = [...new Set([league, 'Standard', ...intel.leagues.map(row => row.name), ...(view.market?.markets.map(row => row.league) ?? [])])]
    .filter(Boolean).sort()
  return '<form id="expense-form" class="tool-controls mt"><label>Type<select id="expense-kind" name="kind"><option value="expense">Expense</option><option value="loot">Loot</option></select></label>' +
    '<label>Description<input id="expense-note" name="expense" required maxlength="100" placeholder="Waystone, craft, or drop"></label>' +
    '<label>League<input id="expense-league" name="league" list="expense-leagues" maxlength="80" required value="' + e(league) + '"></label>' +
    '<datalist id="expense-leagues">' + leagues.map(name => '<option value="' + e(name) + '"></option>').join('') + '</datalist>' +
    '<label>Currency<select name="currency">' + budgetCurrencies.map(name => '<option' +
      (name === selected ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select></label>' +
    '<label>Amount<input id="expense-amount" name="amount" type="number" required min="0.000001" max="1000000000" step="any"></label>' +
    '<button class="button" type="submit">' + icon('plus', 16) + 'Record entry</button></form>'
}

export function journal() {
  const session = state.session
  const timeline = journalSession()
  return title('Session Journal', 'Track map attempts, deaths and observations while you play.', session && !session.finishedAt ? action('End session', 'end-session', 'clock') : '') +
    (timeline ? '<div class="metric-grid" id="journal-summary">' + journalSummary(timeline) + '</div><div id="journal-retention">' + journalRetentionNotice(timeline) + '</div>' : '') +
    '<section class="panel mt">' + (session && !session.finishedAt ? panelTitle('plus', timeline === session ? 'Record an event' : 'Record in active session · ' + session.name) + '<form id="journal-form"><label class="field" for="journal-note">Note</label>' +
      '<input id="journal-note" name="note" maxlength="240" placeholder="Stronger sustain after changing flasks"><div class="actions controls"><button type="submit" class="button primary">' + icon('plus') +
      'Add note</button>' + action('Map attempt', 'map-event', 'map') + action('Death', 'death-event', 'shield') +
      '<button type="button" id="journal-undo-btn" class="button" data-action="journal-undo-last"' +
      (session.entries.length ? '' : ' hidden') + '>' + icon('close', 16) + 'Undo last</button></div></form>' :
      panelTitle('clock', 'Start a session') + '<form id="session-form"><label class="field" for="session-name">Session name</label><input id="session-name" name="name" maxlength="80" placeholder="Evening maps"><div class="actions controls"><button class="button primary" type="submit">' + icon('pulse') + 'Start session</button></div></form>' +
      (session ? '<p class="fine">Lumina keeps up to ten previous sessions on this PC.</p>' : '')) + '</section>' +
    (timeline ? '<section class="panel mt">' + panelTitle('market', 'Session valuation') +
      '<p class="muted">Loot estimates use the saved quote at the time of recording. The subtotal covers recorded items and costs.</p>' +
      '<div id="journal-valuation">' + journalValuation(timeline) + '</div>' +
      (timeline === session && !session.finishedAt ? expenseForm(session) : '') + '</section>' : '') +
    (timeline ? '<section class="panel mt">' + panelTitle('journal', 'Timeline', '<div class="actions">' +
        action('Copy recap', 'copy-journal', 'copy') + action('Export CSV', 'export-journal', 'import') +
        (view.archiveIndex >= 0 && state.journalArchive[view.archiveIndex] ? action('Delete archived', 'delete-archive', 'close') : '') + '</div>') +
      (state.journalArchive.length ? '<label class="field" for="session-timeline">Session</label><select id="session-timeline"><option value="-1">Most recent</option>' +
        state.journalArchive.map((past, index) => '<option value="' + index + '"' + (view.archiveIndex === index ? ' selected' : '') + '>' + e(past.name) + ' · ' +
          e(new Date(past.startedAt).toLocaleString()) + '</option>').join('') + '</select>' : '') +
      '<div class="chips mt" role="group" aria-label="Filter timeline events">' + journalFilterKinds.map(([id, label]) =>
        '<button type="button" class="chip' + (view.journalFilter === id ? ' active' : '') + '" data-action="journal-filter:' + id + '" aria-pressed="' +
        (view.journalFilter === id) + '">' + label + '</button>').join('') + '</div>' +
      '<div id="journal-entries">' + journalEntries(timeline) + '</div></section>' : '')
}

export function settings() {
  const sizes = [
    ['small', 'Small · 960×640'],
    ['medium', 'Medium · 1120×740'],
    ['large', 'Large · 1280×840'],
  ] as const
  return title('Settings', 'Choose how Lumina fits into your game.') +
    '<section class="panel">' + panelTitle('crosshair', 'In-game overlay & shortcuts') +
    '<p class="muted">Click inside either shortcut box and press any key combination (like Ctrl+Shift+D, Alt+Space, or Win+F1) to register it automatically.</p>' +
    '<form id="shortcut-form"><label class="field" for="shortcut">Item Inspector shortcut</label>' +
    '<div class="shortcut-input-row"><input class="shortcut-recorder" data-record-target="capture" name="shortcut" id="shortcut" maxlength="35" value="' + e(state.shortcut) + '" placeholder="Click & press shortcut (e.g. Ctrl+Shift+D)">' +
    '<button class="button" type="button" data-action="record-shortcut:shortcut">' + icon('bolt', 14) + 'Record</button>' +
    (state.shortcut ? '<button class="button" type="button" data-action="clear-shortcut:capture">' + icon('close', 14) + 'Disable</button>' : '') + '</div>' +
    '<div class="quick-chips shortcut-presets" role="group" aria-label="Inspector shortcut presets"><span>Quick set</span>' +
    ['Ctrl+Shift+D', 'Win+F1', 'Alt+D', 'Alt+Space'].map(preset =>
      '<button type="button" class="' + (state.shortcut.toLowerCase() === preset.toLowerCase() ? 'active' : '') +
      '" data-action="preset-shortcut:capture:' + e(preset) + '">' + e(preset) + '</button>').join('') + '</div>' +
    (view.bindingError ? '<p class="error" role="alert">' + e(view.bindingError) + '</p>' : '') +
    '<div class="actions controls"><button class="button primary" type="submit">' + icon('check') + 'Save shortcut</button>' + action('Preview overlay', 'preview', 'monitor') + '</div></form>' +
    '<form id="economy-shortcut-form" class="mt"><label class="field" for="economy-shortcut">Currency &amp; Economy overlay shortcut</label>' +
    '<div class="shortcut-input-row"><input class="shortcut-recorder" data-record-target="economy" name="shortcut" id="economy-shortcut" maxlength="35" value="' + e(state.economyShortcut) + '" placeholder="Click & press shortcut (e.g. Ctrl+Shift+E)">' +
    '<button class="button" type="button" data-action="record-shortcut:economy-shortcut">' + icon('bolt', 14) + 'Record</button>' +
    (state.economyShortcut ? '<button class="button" type="button" data-action="clear-shortcut:economy">' + icon('close', 14) + 'Disable</button>' : '') + '</div>' +
    '<div class="quick-chips shortcut-presets" role="group" aria-label="Economy shortcut presets"><span>Quick set</span>' +
    ['Ctrl+Shift+E', 'Win+F2', 'Win+Space', 'Alt+E'].map(preset =>
      '<button type="button" class="' + (state.economyShortcut.toLowerCase() === preset.toLowerCase() ? 'active' : '') +
      '" data-action="preset-shortcut:economy:' + e(preset) + '">' + e(preset) + '</button>').join('') + '</div>' +
    '<p class="fine">Opens the overlay directly on the Currency &amp; Economy HUD without copying an item. Press Backspace while recording to disable.</p>' +
    (view.economyBindingError ? '<p class="error" role="alert">' + e(view.economyBindingError) + '</p>' : '') +
    '<div class="actions controls"><button class="button primary" type="submit">' + icon('check') + 'Save economy shortcut</button>' + action('Preview Economy overlay', 'preview-economy', 'market') + '</div></form>' +
    '<div class="quick-chips mt" role="group" aria-label="Overlay size"><span>Overlay size</span>' +
    sizes.map(([id, label]) => {
      const active = state.overlaySize === id
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="overlay-size:' + id + '" aria-pressed="' + active + '">' + e(label) + '</button>'
    }).join('') + '</div>' +
    '<div class="quick-chips mt" role="group" aria-label="Default trade currency"><span>Default trade currency</span>' +
    TRADE_CURRENCIES.map(tc => {
      const active = preferences.defaultCurrency === tc
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="default-currency:' + e(tc) + '" aria-pressed="' + active + '">' + e(tc.replace(' Orb', '')) + '</button>'
    }).join('') + '</div></section>' +
    '<section class="panel mt">' + panelTitle('bolt', 'Keyboard shortcuts') +
    '<p class="muted">Navigate Lumina and the in-game inspector without reaching for the mouse.</p>' +
    '<div class="shortcut-grid">' +
      '<div class="shortcut-group"><h3>Dashboard</h3><ul class="shortcut-list">' +
        '<li><span>Global search</span><span class="shortcut-keys"><kbd>Ctrl</kbd><kbd>K</kbd></span></li>' +
        '<li><span>Inspect item or save baseline in Workbench</span><span class="shortcut-keys"><kbd>Ctrl</kbd><kbd>Enter</kbd></span></li>' +
        '<li><span>Close dialogs or dismiss inspector</span><span class="shortcut-keys"><kbd>Esc</kbd></span></li>' +
      '</ul></div>' +
      '<div class="shortcut-group"><h3>In-game inspector</h3><ul class="shortcut-list">' +
        '<li><span>Switch tabs (Item, Currency, Field, Build)</span><span class="shortcut-keys"><kbd>1</kbd>–<kbd>4</kbd></span></li>' +
        '<li><span>Focus overlay search (Currency tab)</span><span class="shortcut-keys"><kbd>/</kbd></span></li>' +
        '<li><span>Open inspected item in Workbench</span><span class="shortcut-keys"><kbd>W</kbd></span></li>' +
        '<li><span>Copy trade criteria (Item tab)</span><span class="shortcut-keys"><kbd>C</kbd></span></li>' +
      '</ul></div>' +
    '</div>' +
    '<div class="key-hints mt"><span><kbd>' + e(state.shortcut || 'Off') + '</kbd> Capture after in-game Ctrl+C</span><span><kbd>' + e(state.economyShortcut || 'Off') + '</kbd> Open Economy overlay</span><span>Single-key inspector shortcuts pause while typing in search fields.</span></div></section>' +
    '<section class="panel mt">' + panelTitle('journal', 'Game log') + '<p class="muted">Select Path of Exile 2’s Client.txt to see supported zone, level and death events. Lumina keeps relevant events on this PC and skips existing log history when connecting.</p>' +
    '<p class="callout">' + e(state.logPath ? (view.logWatching ? 'Watching · ' : 'Saved · ') + state.logPath : 'No client log selected') + '</p>' +
    '<div class="actions controls">' + action('Select Client.txt', 'select-log', 'import', true) + (state.logPath ? action('Disconnect', 'disconnect-log', 'close') : '') + '</div></section>' +
    '<section class="panel mt">' + panelTitle('sword', 'Item Workbench') +
    '<label class="check-setting"><input type="checkbox" id="inspect-on-paste"' + (state.inspectOnPaste ? ' checked' : '') + '><span><b>Inspect on paste</b><small>Inspect a complete item when you paste over the field or into an empty field.</small></span></label>' +
    '<label class="check-setting"><input type="checkbox" id="keep-recent-items"' + (state.keepRecentItems ? ' checked' : '') + '><span><b>Save recent inspections</b><small>Keep up to 15 items on this PC for the Workbench and search.</small></span></label>' +
    (recentItems().length ? '<div class="actions controls">' + action('Clear recent inspections', 'clear-recent', 'close') + '</div>' : '') + '</section>' +
    (desktop ? '<section class="panel mt">' + panelTitle('market', 'Data sources') +
      '<p class="muted" id="catalog-source-label">' + e(intel.catalogInfo ? 'Local ExileData catalog · PoE2 ' + intel.catalogInfo.patch + ' · ' + intel.catalogInfo.records.toLocaleString() + ' records' : 'The catalog is bundled with the Windows app.') + '</p>' +
      '<div class="actions controls">' + action('Check live patch', 'catalog-live', 'refresh') +
      '<span class="muted" id="catalog-live-result" role="status">' + e(intel.catalogStatus) + '</span></div>' +
      '<form id="proxy-form"><label class="field" for="ninja-proxy">poe.ninja economy source (optional custom proxy)</label><input id="ninja-proxy" name="proxy" type="url" maxlength="253" placeholder="https://poe.ninja (Default)" value="' + e(preferences.proxy) + '">' +
      '<p class="fine">Connected directly to poe.ninja PoE2 by default. Leave blank for direct poe.ninja, or enter a custom HTTPS / local loopback proxy URL.</p><div class="actions controls"><button type="submit" class="button">' + icon('check', 16) + 'Save source</button>' +
      action('Test connection', 'test-price-proxy', 'refresh') + '</div><p class="fine" id="proxy-status" role="status">' + e(intel.proxyStatus) + '</p></form></section>' : '') +
    '<section class="panel mt">' + panelTitle('journal', 'Local data backup') +
    '<p class="muted">Export or restore your saved Lumina workspace as a local JSON file on this PC.</p>' +
    '<div class="actions controls">' + action('Export backup (.json)', 'backup-export', 'import') + '</div>' +
    '<label class="field" for="backup-import">Restore from backup</label><input id="backup-import" type="file" accept=".json">' +
    '<p class="fine">Includes gear baselines, thresholds, campaign and Atlas progress, craft budgets, filter settings, watchlists, journal history, and preferences. Export PoB2 builds separately as XML from Build Planner.</p></section>' +
    '<section class="panel mt">' + panelTitle('monitor', 'Desktop behavior') + '<p class="muted">Lumina stays in the Windows notification area after you close this window. The in-game overlay works cleanly over Windowed, Windowed Fullscreen, and Windows 10/11 DX12 Fullscreen Optimizations without injecting into Path of Exile 2; legacy exclusive fullscreen can hide standard desktop overlays.</p>' + (desktop ? '<div class="actions controls">' + action('Quit Lumina', 'quit', 'close') + '</div>' : '') + '</section>'
}
