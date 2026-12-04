import { version } from '../package.json'
import { guides } from './guide'
import { desktop } from './native'
import { guideRow } from './reference-views'
import { journalSession, state, view, type Session } from './state'
import { e, icon, logo, eyebrow, action, title, panelTitle, empty, safeItem, timeText, amount } from './ui'
import { intel, preferences } from './intelligence'
import { recentItems } from './inspection-history'
import { currencyLabel } from './currency-view'
import { budgetCurrencies, isBudgetCurrency } from './craft-budget'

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
    '<dialog id="confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-detail"></dialog>'
}

function featureCard(glyph: string, name: string, detail: string, target: Page) {
  return '<button class="feature-card" data-nav="' + target + '"><span class="tile-icon crest">' + icon(glyph, 24) + '</span><strong>' +
    e(name) + '</strong><span class="feature-description">' + e(detail) + '</span>' + icon('arrow', 18) + '</button>'
}

function activity(glyph: string, label: string, heading: string, detail: string, target: Page) {
  return '<button class="activity-card" data-nav="' + target + '"><span class="tile-icon">' + icon(glyph, 18) + '</span><span>' + eyebrow(label) +
    '<strong>' + e(heading) + '</strong><small>' + e(detail) + '</small></span>' + icon('chevron', 14) + '</button>'
}

export function home() {
  const previous = safeItem(state.inspected)
  const goal = state.build?.goals.find(entry => !entry.done)
  const pinned = guides.filter(guide => state.pinned.includes(guide.id))
  return '<section class="hero"><div class="hero-body">' + eyebrow('Path of Exile 2 companion') +
    '<h1>Lumina</h1><p>Plan a build, prepare your next map,<br class="desktop-break"> and make the most of your drops.</p><div class="actions">' +
    '<button class="button primary" data-nav="items">' + icon('sword', 17) + 'Open Workbench</button>' + action('Preview overlay', 'preview', 'monitor') +
    '</div></div><div class="hero-shortcut">' + icon('crosshair', 18) + '<span>In-game inspector</span><kbd>' + e(state.shortcut || 'Off') + '</kbd></div></section>' +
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
    '</div>' + (pinned.length ? '<div class="section-header"><h2>Pinned references</h2></div><div class="panel">' + pinned.map(guideRow).join('') + '</div>' : '')
}

export function journalSummary(session: Session) {
  const total = session.entries.filter(entry => entry.kind === 'map').length
  const deaths = session.entries.filter(entry => entry.kind === 'death').length
  const status = session !== state.session ? 'Archived session' : session.finishedAt ? 'Last session' : 'Active session'
  const metric = (glyph: string, label: string, heading: string, detail: string) =>
    '<div class="activity-card"><span class="tile-icon">' + icon(glyph, 18) + '</span><span>' + eyebrow(label) +
    '<strong>' + e(heading) + '</strong><small>' + e(detail) + '</small></span></div>'
  return metric('clock', status, session.name, timeText(session.startedAt) +
    (session.finishedAt ? ' – ' + timeText(session.finishedAt) : '')) +
    metric('map', 'Map attempts', String(total), 'Manually recorded') + metric('shield', 'Deaths', String(deaths), 'Manually recorded or observed')
}

export function journalValuation(session: Session) {
  const valuation = new Map<string, { loot: number; expense: number; count: number; league: string; currency: string }>()
  for (const entry of session.entries) {
    if (!entry.value) continue
    const { league, currency, amount: value } = entry.value
    const key = JSON.stringify([league, currency])
    const group = valuation.get(key) ?? { loot: 0, expense: 0, count: 0, league, currency }
    if (entry.kind === 'loot') { group.loot += value; group.count++ }
    if (entry.kind === 'expense') group.expense += value
    valuation.set(key, group)
  }
  return valuation.size ? '<div class="stat-list timeline">' + [...valuation.values()].map(row => '<div><span>' +
    e(row.league + ' · ') + currencyLabel(row.currency, true) + e(' · ' + row.count + ' priced entries') +
    '<small>' + e(amount(row.loot) + ' loot − ' + amount(row.expense) + ' costs ≈ ' + amount(row.loot - row.expense)) + '</small></div>').join('') + '</div>' :
    '<p class="fine">' + (session.finishedAt ? 'This session has no recorded valuations.' : 'Record a priced item from Item Workbench to start.') + '</p>'
}

export function journalEntries(session: Session) {
  return session.entries.length ? '<div class="stat-list timeline">' + session.entries.slice(-75).reverse().map(entry => {
    const loot = entry.kind === 'loot' && /^(Market estimate · \d+ × )(.+)$/.exec(entry.text)
    return '<div><span>' + (loot ? e(loot[1]) + currencyLabel(loot[2]) : e(entry.text)) +
      (entry.value ? ' · ' + e(amount(entry.value.amount)) + ' ' + currencyLabel(entry.value.currency, true) : '') +
      '</span><small>' + e(timeText(entry.at)) + '</small></div>'
  }).join('') +
    '</div>' : empty('journal', 'No events yet', session.finishedAt ? 'This session has no recorded events.' : 'Add a note or connect Client.txt in Settings to record supported game events.')
}

function expenseForm(session: Session) {
  const last = session.entries.findLast(row => row.kind === 'expense')?.value
  const league = last?.league ?? (view.market ? view.league : preferences.league)
  const currency = last?.currency ?? (intel.economy?.league === league && intel.economy.category === 'Currency' ? intel.economy.primary_name : undefined)
  const selected = isBudgetCurrency(currency) ? currency : budgetCurrencies[0]
  const leagues = [...new Set([league, 'Standard', ...intel.leagues.map(row => row.name), ...(view.market?.markets.map(row => row.league) ?? [])])]
    .filter(Boolean).sort()
  return '<form id="expense-form" class="tool-controls mt"><label>Expense<input id="expense-note" name="expense" required maxlength="100" placeholder="Waystone or crafting cost"></label>' +
    '<label>League<input id="expense-league" name="league" list="expense-leagues" maxlength="80" required value="' + e(league) + '"></label>' +
    '<datalist id="expense-leagues">' + leagues.map(name => '<option value="' + e(name) + '"></option>').join('') + '</datalist>' +
    '<label>Currency<select name="currency">' + budgetCurrencies.map(name => '<option' +
      (name === selected ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select></label>' +
    '<label>Amount<input id="expense-amount" name="amount" type="number" required min="0.000001" max="1000000000" step="any"></label>' +
    '<button class="button" type="submit">' + icon('plus', 16) + 'Record cost</button></form>'
}

export function journal() {
  const session = state.session
  const timeline = journalSession()
  return title('Session Journal', 'Track map attempts, deaths and observations while you play.', session && !session.finishedAt ? action('End session', 'end-session', 'clock') : '') +
    (timeline ? '<div class="metric-grid" id="journal-summary">' + journalSummary(timeline) + '</div>' : '') +
    '<section class="panel mt">' + (session && !session.finishedAt ? panelTitle('plus', timeline === session ? 'Record an event' : 'Record in active session · ' + session.name) + '<form id="journal-form"><label class="field" for="journal-note">Note</label>' +
      '<input id="journal-note" name="note" maxlength="240" placeholder="Stronger sustain after changing flasks"><div class="actions controls"><button type="submit" class="button primary">' + icon('plus') +
      'Add note</button>' + action('Map attempt', 'map-event', 'map') + action('Death', 'death-event', 'shield') + '</div></form>' :
      panelTitle('clock', 'Start a session') + '<form id="session-form"><label class="field" for="session-name">Session name</label><input id="session-name" name="name" maxlength="80" placeholder="Evening maps"><div class="actions controls"><button class="button primary" type="submit">' + icon('pulse') + 'Start session</button></div></form>' +
      (session ? '<p class="fine">Lumina keeps up to ten previous sessions on this PC.</p>' : '')) + '</section>' +
    (timeline ? '<section class="panel mt">' + panelTitle('market', 'Session valuation') +
      '<p class="muted">Loot estimates use the saved quote at the time of recording. The subtotal covers recorded items and costs.</p>' +
      '<div id="journal-valuation">' + journalValuation(timeline) + '</div>' +
      (timeline === session && !session.finishedAt ? expenseForm(session) : '') + '</section>' : '') +
    (timeline ? '<section class="panel mt">' + panelTitle('journal', 'Timeline', action('Export CSV', 'export-journal', 'import')) +
      (state.journalArchive.length ? '<label class="field" for="session-timeline">Session</label><select id="session-timeline"><option value="-1">Most recent</option>' +
        state.journalArchive.map((past, index) => '<option value="' + index + '"' + (view.archiveIndex === index ? ' selected' : '') + '>' + e(past.name) + ' · ' +
          e(new Date(past.startedAt).toLocaleString()) + '</option>').join('') + '</select>' : '') +
      '<div id="journal-entries">' + journalEntries(timeline) + '</div></section>' : '')
}

export function settings() {
  return title('Settings', 'Choose how Lumina fits into your game.') +
    '<section class="panel">' + panelTitle('crosshair', 'Inspector shortcut') + '<p class="muted">Hover an item, use the game’s Ctrl+C, then press this shortcut. Lumina reads the clipboard once when Path of Exile 2 is in front.</p>' +
    '<form id="shortcut-form"><label class="field" for="shortcut">Keyboard shortcut</label><input name="shortcut" id="shortcut" maxlength="35" value="' + e(state.shortcut) + '" placeholder="Ctrl+Shift+D">' +
    '<p class="fine">Leave the field blank to disable the global shortcut.</p>' +
    (view.bindingError ? '<p class="error" role="alert">' + e(view.bindingError) + '</p>' : '') +
    '<div class="actions controls"><button class="button primary" type="submit">' + icon('check') + 'Save shortcut</button>' + action('Preview overlay', 'preview', 'monitor') + '</div></form></section>' +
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
      '<form id="proxy-form"><label class="field" for="ninja-proxy">poe.ninja proxy URL</label><input id="ninja-proxy" name="proxy" type="url" maxlength="253" placeholder="https://your-economy-proxy.example" value="' + e(preferences.proxy) + '">' +
      '<p class="fine">Use the Lumina economy proxy. For local setup, use http://127.0.0.1:4388.</p><div class="actions controls"><button type="submit" class="button">' + icon('check', 16) + 'Save proxy</button>' +
      (preferences.proxy ? action('Test saved proxy', 'test-price-proxy', 'refresh') : '') + '</div><p class="fine" id="proxy-status" role="status">' + e(intel.proxyStatus) + '</p></form></section>' : '') +
    '<section class="panel mt">' + panelTitle('monitor', 'Desktop behavior') + '<p class="muted">Lumina stays in the Windows notification area after you close this window. Use windowed or borderless mode for the in-game panel.</p>' + (desktop ? '<div class="actions controls">' + action('Quit Lumina', 'quit', 'close') + '</div>' : '') + '</section>'
}
