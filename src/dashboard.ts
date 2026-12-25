import { legacyWorkspaces } from './workspace-policy'
import { activeMap, formatRunTime, mapRuns } from './map-runs'
import { runClock, runControls, runHistory } from './run-view'
import { currencyPatch } from './currency-catalog'
import { version } from '../package.json'
import { atlasRoutes } from './atlas'
import { guides, guidesForZone, isTrackedReward, type Guide } from './guide'
import { desktop } from './native'
import { guideRow } from './guide-view'
import { activeCampaign, journalRetentionText, journalSession, sessionPaceMetrics, state, view, type JournalEntry, type Session, type ValuationSource } from './state'
import { e, icon, logo, eyebrow, action, title, panelTitle, empty, safeItem, timeText, amount, formatRelativeAge } from './ui'
import { intel, isStale, preferences } from './intelligence'
import { recentItems } from './inspection-history'
import { currencyIconHtml, currencyLabel } from './currency-view'
import { budgetCurrencies, isBudgetCurrency } from './craft-budget'
import { TRADE_CURRENCIES } from './market-valuation'
import { formatSyncTime, isPlannerReport, metaDetail, planner, sourceLabel } from './planner/store'
import { buildCompassFromReport, getBuildCompass, renderResistanceRingsSvg, type BuildCompassSnapshot } from './build-compass'
import { activeEconomyLeague, activeEconomySnapshots } from './exchange-view'
import { rateObservationIsStale } from './market-valuation'
import { isPrivateLeague, leagueRank } from './market'
import { snapshotTime } from './item-insight-lines'
import { fmt } from './planner/settings'
import { normalizeItemRaw, SHORTLIST_LIMIT, workbenchBuild } from './workbench-build'
import { formatBudgetBadge } from './workbench-decision'

export const pages = [
  { id: 'home', label: 'Overview', icon: 'home' },
  { id: 'database', label: 'Game Database', icon: 'search' },
  { id: 'craft', label: 'Craft of Exile', icon: 'flask' },
  { id: 'guides', label: 'Field Guide', icon: 'map' },
  { id: 'atlas', label: 'Atlas Desk', icon: 'compass' },
  { id: 'builds', label: 'Build Planner', icon: 'build' },
  { id: 'solved', label: 'SolvedExile', icon: 'sparkle' },
  { id: 'exchange', label: 'Exchange', icon: 'market' },
  { id: 'economy', label: 'PoE Ninja', icon: 'market' },
  { id: 'journal', label: 'Session Journal', icon: 'journal' },
  { id: 'account', label: 'PoE2 Account', icon: 'shield' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
] as const
export type Page = typeof pages[number]['id']
export const visiblePages = pages.filter(entry =>
  (entry.id !== 'atlas' || legacyWorkspaces.atlas) &&
  (entry.id !== 'journal' || legacyWorkspaces.journal) &&
  (entry.id !== 'exchange' || legacyWorkspaces.exchange))

const navGroups: readonly { label: string; ids: readonly Page[] }[] = [
  { label: 'Workspace', ids: ['home', 'builds', 'solved'] },
  { label: 'Economy & Craft', ids: ['exchange', 'economy', 'craft'] },
  { label: 'World', ids: [...(legacyWorkspaces.atlas ? ['atlas' as const] : []), 'guides', 'database'] },
  { label: 'Player', ids: [...(legacyWorkspaces.journal ? ['journal' as const] : []), 'account'] },
]

const pageById = new Map<Page, typeof pages[number]>(pages.map(entry => [entry.id, entry]))
const workspaceLeague = () => preferences.league || view.league || activeEconomyLeague() || 'Standard'

export function exchangeContextLabel() {
  return currencyIconHtml(preferences.defaultCurrency, true) +
    '<span>' + e(workspaceLeague() + ' · ' + preferences.defaultCurrency.replace(' Orb', '')) + '</span>'
}

export function frame(page: Page, content: string) {
  const status = !desktop
    ? 'Browser preview'
    : view.logStatus === 'watching'
      ? 'Log connected'
      : view.logStatus === 'waiting'
        ? 'Waiting for log'
        : view.logStatus === 'retrying'
          ? 'Reconnecting log…'
          : view.logStatus === 'error'
            ? 'Log unavailable'
            : 'Ready to inspect'
  const checkingPrice = page === 'exchange' && (!legacyWorkspaces.exchange || view.exchangeTab === 'price-check')
  const navButton = (link: typeof pages[number]) =>
    '<button type="button" class="nav-button' + (page === link.id && !checkingPrice ? ' active' : '') + '" data-nav="' + link.id + '"' +
    (page === link.id && !checkingPrice ? ' aria-current="page"' : '') + ' aria-label="' + e(link.label) + '" title="' + e(link.label) + '">' +
    icon(link.icon, 16) + '<span>' + link.label + '</span></button>'

  const ninjaNavigation = page !== 'economy' ? '' :
    '<div class="poe-ninja-navigation" role="group" aria-label="PoE Ninja pages">' +
    '<div class="ninja-tools">' +
      ([['back','Back','arrow'],['reload','Reload','refresh'],['focus-search','Search','search']] as const)
        .map(([id, label, symbol]) => '<button type="button" class="button" data-poe-ninja="' + id +
          '" title="' + label + ' on PoE Ninja" aria-label="' + label + ' on PoE Ninja">' + icon(symbol, 14) + '</button>').join('') +
    '</div>' +
    '<div class="ninja-tools ninja-orbs" role="group" aria-label="Quick currency jump" data-no-poe-terms>' +
      TRADE_CURRENCIES.map(name => '<button type="button" class="button" data-action="search-currency:' +
        encodeURIComponent(name) + '" title="Open ' + e(name) + ' on PoE Ninja" aria-label="Open ' + e(name) +
        ' on PoE Ninja">' + currencyIconHtml(name, true) + '</button>').join('') +
    '</div>' +
    ([['economy','Economy','market'],['builds','Builds','build'],['tree','Passive Tree','compass'],
      ['account','Account / Sign in','shield'],['menu','Site menu','settings']] as const)
      .map(([id, label, symbol]) => '<button type="button" class="nav-button" data-poe-ninja="' + id +
        '" title="' + label + '" aria-label="' + label + '">' + icon(symbol, 14) + '<span>' + label + '</span></button>').join('') +
    '</div>'
  const solvedNavigation = page !== 'solved' ? '' :
    '<div class="solved-navigation" role="group" aria-label="SolvedExile controls">' +
      '<span class="solved-host" data-no-poe-terms></span>' +
      '<div class="ninja-tools">' +
      ([['back','Back','arrow'],['forward','Forward','arrow'],['reload','Reload','refresh'],['home','PoE 2 home','home']] as const)
        .map(([id, label, symbol]) => '<button type="button" class="button" data-solved="' + id +
          '" title="' + label + ' on SolvedExile" aria-label="' + label + ' on SolvedExile">' + icon(symbol, 15) + '</button>').join('') +
      '</div>' +
      '<button type="button" class="nav-button" data-solved="manual" title="SolvedExile manual" aria-label="SolvedExile manual">' +
        icon('book', 15) + '<span>Manual</span></button>' +
      '<button type="button" class="nav-button" data-solved="account" title="Sign in &amp; import" aria-label="Sign in &amp; import" aria-haspopup="dialog">' +
        icon('shield', 15) + '<span>Sign in &amp; import</span></button>' +
    '</div>'
  const craftNavigation = page !== 'craft' ? '' :
    '<div class="craft-navigation" role="group" aria-label="Craft of Exile controls">' +
      '<span class="craft-web-host" data-no-poe-terms></span>' +
      '<div class="ninja-tools">' +
      ([['back','Back','arrow'],['forward','Forward','arrow'],['reload','Reload','refresh'],['home','PoE 2 home','home']] as const)
        .map(([id, label, symbol]) => '<button type="button" class="button" data-craft-web="' + id +
          '" title="' + label + ' on Craft of Exile" aria-label="' + label + ' on Craft of Exile">' + icon(symbol, 15) + '</button>').join('') +
      '</div>' +
    '</div>'
  const groupedNav = navGroups.map(group =>
    '<div class="nav-group"><div class="nav-group-label">' + e(group.label) + '</div>' +
    group.ids.map(id => (id === 'exchange'
      ? '<button type="button" class="nav-button price-shortcut' + (checkingPrice ? ' active" aria-current="page' : '') + '" title="Item Price Check" aria-label="Item Price Check" data-action="open-item-price-check">' + icon('sword', 16) + '<span>Item Price Check</span></button>'
      : '') + (id === 'exchange' && !legacyWorkspaces.exchange ? '' : navButton(pageById.get(id)!)) + (id === 'economy' ? ninjaNavigation : id === 'solved' ? solvedNavigation : id === 'craft' ? craftNavigation : '')).join('') + '</div>').join('')

  const collapsed = view.sidebarCollapsed

  return '<div class="shell' + (collapsed ? ' is-rail-collapsed' : '') + '" data-workspace="' + (checkingPrice ? 'price' : page) + '">' +
    '<a class="skip-link" href="#main">Skip to main content</a>' +
    '<aside class="sidebar">' +
      '<div class="sidebar-head">' +
        '<a class="brand" href="#home" data-nav="home" title="Lumina Overview">' + logo +
          '<span>Lumina<small>Path of Exile 2</small></span></a>' +
        '<button type="button" class="rail-toggle" data-action="toggle-sidebar" aria-label="' + (collapsed ? 'Expand sidebar' : 'Collapse sidebar') +
          '" title="' + (collapsed ? 'Expand sidebar' : 'Collapse sidebar') + '" aria-controls="workspace-navigation" aria-expanded="' +
          !collapsed + '">' + icon('chevron', 14) + '</button>' +
      '</div>' +
      '<nav id="workspace-navigation" class="side-nav" data-scroll-key="nav-sidebar" aria-label="Workspace">' + groupedNav + '</nav>' +
      '<div class="side-bottom">' +
        navButton(pageById.get('settings')!) +
        '<div class="shell-status" title="' + e(status + ' · v' + version) + '"><span class="status-dot' + (view.logWatching ? ' online' : '') +
          '"></span><span>' + status + '</span><small>v' + e(version) + '</small></div>' +
      '</div>' +
    '</aside>' +
    '<section class="surface">' +
      '<header class="topbar">' +
        '<details class="shell-mobile-menu" data-details-key="workspace-menu-' + (checkingPrice ? 'item-price-check' : page) + '"><summary aria-label="Workspace menu">' +
          '<span class="mobile-menu-bars" aria-hidden="true"></span></summary>' +
          '<nav class="mobile-workspace-links" aria-label="Workspace" data-scroll-key="nav-mobile">' + groupedNav +
          navButton(pageById.get('settings')!) + '</nav></details>' +
        '<div class="breadcrumb"><span>' + e(navGroups.find(group => group.ids.includes(page))?.label ?? 'Lumina') + '</span>' + icon('chevron', 12) + '<strong>' + e(checkingPrice ? 'Item Price Check' : pageById.get(page)?.label) + '</strong></div>' +
        '<div class="topbar-right">' +
          (legacyWorkspaces.journal ? sessionChip() : '') +
          '<button type="button" class="topbar-chip is-context-league" data-nav="economy" title="Open PoE Ninja">' +
            exchangeContextLabel() + '</button>' +
          '<button type="button" class="topbar-chip is-preview-btn" data-action="preview" aria-label="Preview overlay" title="Preview in-game overlay">' +
            icon('monitor', 13) + '<span>Preview overlay</span></button>' +
          '<button type="button" class="quick-search" data-action="search" title="Search Lumina" aria-keyshortcuts="Control+K">' +
            icon('search', 15) + '<span>Search Lumina</span><kbd aria-hidden="true">Ctrl K</kbd></button>' +
        '</div>' +
      '</header>' +
      '<main id="main" tabindex="-1" data-scroll-key="main">' + content + '</main>' +
    '</section>' +
    '<footer class="shell-footer"><small class="affiliation">Lumina is an independent Path of Exile 2 companion and is not affiliated with Grinding Gear Games.</small>' +
      '<button class="patch-link" type="button" data-nav="database" title="Open offline game database">' + icon('book', 13) + 'PoE2 ' + e(currencyPatch) + '</button></footer>' +
    '</div>' +
    '<dialog id="search-dialog" aria-label="Search Lumina"></dialog><dialog id="preview-dialog" aria-label="Item Inspector preview"></dialog>' +
    '<dialog id="confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-detail"></dialog>' +
    '<dialog id="shortcut-dialog" aria-labelledby="shortcut-title"></dialog>'
}

export function sessionChip() {
  const session = state.session
  if (!session || session.finishedAt) return ''
  const maps = session.entries.filter(row => row.kind === 'map').length
  const timing = activeMap(session)
  return '<button type="button" class="topbar-chip is-live" data-action="journal-active" title="Open active session · ' + e(session.name) + '">' +
    '<span class="status-dot online" aria-hidden="true"></span><span>' + maps + (maps === 1 ? ' map' : ' maps') + '</span>' +
    (timing ? runClock(timing.at) : '') + '</button>'
}

export function homeSessionMetrics(session: Session) {
  const maps = session.entries.filter(entry => entry.kind === 'map').length
  const deaths = session.entries.filter(entry => entry.kind === 'death').length
  const elapsedMs = Math.max(0, Date.now() - session.startedAt)
  const pace = maps > 0 && elapsedMs >= 60_000 ? ' (' + (maps / (elapsedMs / 3_600_000)).toFixed(1) + '/hr)' : ''
  return '<span class="pill is-muted">' + e(durationText(elapsedMs)) + '</span>' +
    '<span class="pill is-accent">' + e(maps + (maps === 1 ? ' map' : ' maps') + pace) + '</span>' +
    '<span class="pill' + (deaths ? ' is-danger' : ' is-muted') + '">' + e(deaths + (deaths === 1 ? ' death' : ' deaths')) + '</span>'
}

export function homeSessionBar(session = state.session) {
  if (!session || session.finishedAt) return ''
  const timing = activeMap(session)
  return '<section class="live-session-bar" id="home-live-session" aria-label="Active session">' +
    '<div class="live-session-meta"><div class="live-session-head"><span class="live-session-dot" aria-hidden="true"></span>' +
    eyebrow('Active session') + '<strong>' + e(session.name) + '</strong></div>' +
    '<div class="pill-row" id="home-session-metrics">' + homeSessionMetrics(session) + '</div></div>' +
    '<div class="live-session-actions">' + (timing ? runClock(timing.at) + action('Stop map', 'map-stop', 'check') : '') +
    action(timing ? 'Next map' : 'Start map', 'map-event', 'map', true) +
    '<button type="button" class="button" data-nav="journal">' + icon('journal', 15) + 'Open Journal</button></div></section>'
}

function inGameLoop() {
  const shortcut = state.shortcut && !view.bindingError
    ? 'Press <kbd>' + e(state.shortcut) + '</kbd>.' : 'Enable the item shortcut in Settings.'
  return '<ol class="overview-game-loop" aria-label="In-game loop">' +
    '<li><strong>Copy an item</strong><small>Hover it in PoE2 and press <kbd>Ctrl+C</kbd>.</small></li>' +
    '<li><strong>Open the overlay</strong><small>' + shortcut + '</small></li>' +
    '<li><strong>Check price and gear fit</strong><small>Press <kbd>Esc</kbd> to close the overlay.</small></li></ol>'
}

function marketReadiness(league: string) {
  const official = view.market
  const lastHour = official?.markets.reduce((latest, row) =>
    row.league.toLowerCase() === league.toLowerCase() ? Math.max(latest, row.hour) : latest, 0) ?? 0
  const ninja = activeEconomySnapshots()
    .filter(row => row.league.toLowerCase() === league.toLowerCase() && row.quotes.length)
    .sort((a, b) => b.observed_at - a.observed_at)[0]
  const useExchange = lastHour > 0 && lastHour * 1000 >= (ninja?.observed_at ?? 0)
  const observedAt = useExchange ? lastHour * 1000 : ninja?.observed_at
  if (observedAt === undefined) {
    return { label: view.marketBusy ? 'Loading rates…' : view.marketError ? 'Rates unavailable' : 'Not loaded yet', detail: league }
  }
  const stale = rateObservationIsStale(observedAt, Boolean(useExchange ? official?.warning : ninja && isStale(ninja)), useExchange ? 'exchange' : 'poe.ninja')
  const offline = Boolean(useExchange ? view.marketError || (official?.saved && official.warning) : intel.economyError || ninja?.warning)
  const status = offline ? '' : stale ? ' (Stale)' : useExchange && !official?.saved ? ' (Live)' : ' (Cached)'
  return {
    label: offline ? 'Offline cache' : league + ' · ' + formatRelativeAge(observedAt) + status,
    detail: offline ? league + ' · ' + formatRelativeAge(observedAt) + status : useExchange ? 'GGG completed trades' : 'poe.ninja historical estimates',
    tone: stale || offline ? 'is-warn' : '',
    badge: stale ? 'Stale' : '',
  }
}

function companionReadiness(league: string, activeChar: { name: string } | undefined, hasDraft: boolean) {
  const tile = (label: string, glyph: string, status: string, detail: string, link: string, tone = '', badge = '') =>
    '<button type="button" class="readiness-tile ' + tone + '" ' + link +
    (badge ? ' title="' + e(status + ' (' + badge + ') · ' + detail) + '"' : '') + '>' +
    '<span class="readiness-tile-title">' + icon(glyph, 18) + '<strong>' + label + '</strong>' + icon('chevron', 13) + '</span>' +
    '<span class="readiness-status">' + e(status) + (badge ? '<span class="pill is-warn is-compact">' + e(badge) + '</span>' : '') +
    '</span><small>' + e(detail) + '</small></button>'
  const keys = [view.bindingError ? 'Off' : state.shortcut || 'Off', view.economyBindingError ? 'Off' : state.economyShortcut || 'Off']
  const log = !state.logPath ? 'Off (optional)' : view.logWatching ? 'Watching' : view.logStatus === 'retrying' ? 'Reconnecting…' : view.logStatus === 'error' ? 'Unavailable' : 'Waiting'
  const market = marketReadiness(league)
  return '<details class="overview-disclosure overview-readiness" data-details-key="overview-setup">' +
    '<summary><span>' + icon('shield', 15) + '<strong>Setup &amp; status</strong></span><small>Shortcuts, log and rates</small></summary>' +
    '<div class="overview-readiness-grid">' +
    tile('Overlay shortcuts', 'crosshair', keys.every(key => key === 'Off') ? 'Off' : keys.join(' / '), 'Inspect / Currency', 'data-action="settings-open-overlay"') +
    tile('Build', 'build', 'Path of Building 2', 'Open the bundled editor', 'data-nav="builds"') +
    tile('Game log', 'map', log, 'Area highlights and reward cues', 'data-action="settings-open-log"', log === 'Unavailable' ? 'is-warn' : '') +
    tile('Rates', 'market', market.label, market.detail, 'data-action="home-open-market-rates"', market.tone, market.badge) +
    '</div></details>'
}

function runCompass(
  id: string, compass: BuildCompassSnapshot | undefined, live: boolean,
  meta: { dps: number; life: number; es: number; ehp: number } | undefined, reward: Guide | undefined,
) {
  const jump = (tab: string, label: string, glyph = '', focus?: string) =>
    '<button type="button" class="button" data-action="home-build-tab:' + e(encodeURIComponent(id) + ':' + tab) + '"' +
    (focus ? ' data-compass-focus="' + e(focus) + '"' : '') + '>' + (glyph ? icon(glyph, 15) : '') + e(label) + '</button>'
  const summary = compass ?? meta
  const format = (value: number | undefined) => Number.isFinite(value) ? fmt(value!) : 'Unknown'
  const vitals = [
    ['DPS', format(summary?.dps)], ['Life', format(summary?.life)], ['ES', format(summary?.es)], ['EHP', format(summary?.ehp)],
    ['Spirit free', format(compass?.spiritFree)],
    ['Equipped slots', compass ? compass.equippedCount + '/' + compass.totalCoreSlots : 'Unknown'],
    ['Unspent passives', format(compass?.unspentPassives)], ['Unspent ascendancy', format(compass?.unspentAscendancy)],
  ]
  const calculated = compass?.calculatedAt ? formatRelativeAge(compass.calculatedAt) : ''
  const provenance = !compass ? 'Summary only — open build to calculate full readiness'
    : live ? (compass.dirty ? 'Live draft' : 'Saved build') + (calculated ? ' · calculated ' + calculated : ' · PoB2 calculation')
    : compass.dirty ? 'Last calculated draft snapshot' + (calculated ? ' · ' + calculated : '')
    : 'Last saved snapshot · ' + snapshotTime(compass.updatedAt)
  const priorities = (compass?.alerts ?? []).slice(0, 3).map(alert =>
    '<li class="compass-priority ' + e(alert.tone) + '"><div><strong>' + e(alert.title) + '</strong><small>' + e(alert.detail) + '</small></div>' +
    (alert.tab && alert.actionLabel ? jump(alert.tab, alert.actionLabel, '', alert.slot ?? alert.treeQuery) : '') + '</li>')
  if (reward && priorities.length < 3) {
    priorities.push('<li class="compass-priority is-warn"><div><strong>' + e(reward.name) + '</strong><small>' +
      e([reward.zone, reward.reward, 'Unclaimed on your checklist'].filter(Boolean).join(' · ')) + '</small></div>' +
      action('Open Field Guide', 'home-open-reward:' + reward.id, 'map') + '</li>')
  }
  return '<section class="run-compass-panel" aria-labelledby="run-compass-title">' +
    '<div class="run-compass-head">' + icon('compass', 19) + '<h2 id="run-compass-title">Run Compass</h2>' +
    '<span class="pill ' + (compass && live ? 'is-accent' : 'is-muted') + '">' + e(provenance) + '</span></div>' +
    '<div class="run-compass-grid"><div class="compass-readiness"><h3>Build Readiness</h3>' +
    (compass ? renderResistanceRingsSvg(compass.resistances) : '<p class="fine">Resistances are ready after a PoB2 calculation.</p>') +
    '<dl class="compass-vitals">' + vitals.map(([label, value]) => '<div><dt>' + label + '</dt><dd' +
      (value === 'Unknown' ? ' class="is-unknown"' : '') + '>' + e(value) + '</dd></div>').join('') +
    '</dl></div><div class="compass-next"><h3>Where You Left Off</h3>' +
    (compass?.noteExcerpt ? '<div class="compass-note"><div><strong>' + icon('pin', 13) + ' Pinned Note</strong><blockquote>' +
      e(compass.noteExcerpt) + '</blockquote></div>' + jump('notes', 'Open Notes', 'notes') + '</div>' : '') +
    '<h4>Next Priorities</h4>' +
    (priorities.length ? '<ul class="compass-priorities">' + priorities.join('') + '</ul>'
      : '<p class="fine">' + (compass ? 'No readiness alerts in this calculation.' : 'Open the build to check gear, skills, and passive points.') + '</p>') +
    '</div></div></section>'
}

export function home() {
  const previous = safeItem(state.inspected)
  const goal = state.build?.goals.find(entry => !entry.done)
  const pinned = guides.filter(guide => state.pinned.includes(guide.id))
  const character = activeCampaign(state)
  const rewardGuides = guides.filter(isTrackedReward)
  const claimedRewards = rewardGuides.filter(guide => character.checked.includes(guide.id)).length
  const permanentRoutes = atlasRoutes.filter(route => !route.leagueOnly)
  const totalAtlas = permanentRoutes.reduce((sum, route) => sum + route.steps.length, 0)
  const doneAtlas = permanentRoutes.reduce((sum, route) => sum + route.steps.filter((_, i) => character.atlas?.includes(route.id + '-' + i)).length, 0)
  const league = workspaceLeague()

  // Pick the active build (or most recent draft/library build) so a returning player can resume in 1 click.
  const activeMeta = planner.metas.find(row => row.id === preferences.character)
    ?? planner.metas.find(row => row.dirty)
    ?? planner.metas[0]
  const activeChar = activeMeta
    ? { id: activeMeta.id, name: activeMeta.name }
    : preferences.characters.find(row => row.id === preferences.character) ?? preferences.characters[0]
  const draftCount = planner.metas.filter(row => row.dirty).length
  const freshProfile = !state.inspected && !state.gear.length && !state.session && !preferences.characters.length && !planner.metas.length
  const liveBuildReport = activeChar && intel.report?.id === activeChar.id ? intel.report.data : undefined
  const cached = activeChar ? getBuildCompass(activeChar.id) : undefined
  const hasDraft = activeMeta?.dirty ?? cached?.dirty ?? false
  const validCache = cached && (!activeMeta || (cached.updatedAt === activeMeta.updated && cached.dirty === activeMeta.dirty))
    ? cached : undefined
  const liveCompass = activeMeta && isPlannerReport(liveBuildReport)
    ? { ...buildCompassFromReport(activeMeta, liveBuildReport, validCache?.noteExcerpt), calculatedAt: validCache?.calculatedAt }
    : undefined
  const compass = liveCompass ?? validCache

  const recent = recentItems()

  let heroHtml = ''
  if (freshProfile) {
    heroHtml = '<section class="overview-hero is-fresh" aria-label="Welcome to Lumina">' +
      '<div class="overview-hero-copy">' +
        '<div class="overview-hero-eyebrow">Path of Exile 2 Companion · ' + e(league) + '</div>' +
        '<h1>Lumina</h1>' +
        '<p class="overview-hero-lead">Check drops, compare asking prices, and test gear before you equip it.</p>' +
        '<div class="overview-hero-actions">' +
          action('Inspect an item', 'open-item-price-check', 'crosshair', true) +
          '<button type="button" class="text-button" data-action="quickstart-sample">Try sample gear ' + icon('arrow', 14) + '</button>' +
        '</div>' +
      '</div>' +
    '</section>'
  } else if (activeChar && legacyWorkspaces.planner) {
    const liveLevel = liveBuildReport?.level ?? compass?.level ?? activeMeta?.level ?? 0
    const liveClass = liveBuildReport?.ascendancy && liveBuildReport.ascendancy !== 'None'
      ? liveBuildReport.ascendancy
      : (liveBuildReport?.class || (activeMeta?.ascendancy && activeMeta.ascendancy !== 'None' ? activeMeta.ascendancy : activeMeta?.class) || '')
    const liveSkill = liveBuildReport?.skill_groups.find(g => g.active)?.name || compass?.mainSkill || activeMeta?.skill || ''
    const buildSummary = [liveLevel ? 'Level ' + liveLevel : '', liveClass, liveSkill].filter(Boolean).join(' · ') || (activeMeta ? metaDetail(activeMeta) : '')
    const syncedSource = activeMeta?.source ? sourceLabel(activeMeta.source) : ''
    const syncedWhen = activeMeta?.synced_at ? formatSyncTime(activeMeta.synced_at) : ''
    heroHtml = '<section class="overview-hero is-returning" aria-label="Return to your build">' +
      '<div class="overview-hero-copy">' +
        '<div class="overview-hero-eyebrow">' + (hasDraft ? 'Return to your build' : 'Active build · ' + e(league)) + '</div>' +
        '<h1>' + e(activeChar.name) + '</h1>' +
        '<div class="overview-hero-status">' +
          (buildSummary ? '<span>' + e(buildSummary) + '</span>' : '') +
          '<span class="pill ' + (hasDraft ? 'is-warn' : 'is-good') + '">' + (hasDraft ? 'Unsaved draft' : 'Saved') + '</span>' +
          (activeMeta?.versions.length ? '<span class="pill is-muted">' + e(activeMeta.versions.length + (activeMeta.versions.length === 1 ? ' version' : ' versions')) + '</span>' : '') +
          (syncedSource ? '<span class="pill is-muted" title="' + e(syncedSource + (syncedWhen ? ' · Last synced ' + syncedWhen : '')) + '">Linked · ' + e(syncedWhen || 'Synced') + '</span>' : '') +
        '</div>' +
        '<div class="overview-hero-actions">' +
          '<button type="button" class="button primary" data-action="home-resume-build:' + e(activeChar.id) + '">' +
            icon('build', 15) + (hasDraft ? 'Resume draft' : 'Open build') + '</button>' +
          (desktop ? action('Build Library', 'open-build-library', 'home') : '') +
          (hasDraft ? '<button type="button" class="button" data-action="home-compare-draft:' + e(activeChar.id) + '">' +
            icon('compare', 15) + 'Compare with last save</button>' : '') +
          (activeMeta?.source && desktop
            ? '<button type="button" class="button" data-action="home-resync-build:' + e(activeChar.id) + '" title="' + e('Update from ' + syncedSource) + '">' + icon('refresh', 15) + 'Re-sync</button>'
            : '') +
        '</div>' +
      '</div>' +
    '</section>'
  } else {
    heroHtml = '<section class="overview-hero" aria-label="Lumina workspace">' +
      '<div class="overview-hero-copy">' +
        '<div class="overview-hero-eyebrow">' + e(character.name + ' · ' + league) + '</div>' +
        '<h1>Lumina</h1>' +
        '<p class="overview-hero-lead">' + (previous ? 'Last inspected ' + e(previous.name) + '. Check live Trade prices or preview swaps in Build Planner.' : 'Check a drop’s price, compare it with your gear, or plan your next upgrade.') + '</p>' +
        '<div class="overview-hero-actions">' +
          '<button type="button" class="button primary" data-action="open-item-price-check">' + icon('sword', 15) + (previous ? 'Open Item Price Check' : 'Price Check an item') + '</button>' +
        '</div>' +
      '</div>' +
    '</section>'
  }

  const activeSummary = (() => {
    if (!activeChar) return ''
    const lv = liveBuildReport?.level ?? activeMeta?.level ?? 0
    const cls = liveBuildReport?.ascendancy && liveBuildReport.ascendancy !== 'None'
      ? liveBuildReport.ascendancy
      : (liveBuildReport?.class || (activeMeta?.ascendancy && activeMeta.ascendancy !== 'None' ? activeMeta.ascendancy : activeMeta?.class) || '')
    const sk = liveBuildReport?.skill_groups.find(g => g.active)?.name || activeMeta?.skill || ''
    return [cls, lv ? 'Lv. ' + lv : '', sk].filter(Boolean).join(' · ') || (activeMeta ? metaDetail(activeMeta) : '')
  })()

  const tool = (label: string, detail: string, glyph: string, target: string) =>
    '<button type="button" class="overview-shortcut-card overview-tool" ' + target + '>' +
    '<span class="tile-icon crest">' + icon(glyph, 17) + '</span>' +
    '<span class="overview-shortcut-body"><strong>' + e(label) + '</strong><small>' + e(detail) + '</small></span>' +
    '<span class="overview-shortcut-arrow">' + icon('arrow', 15) + '</span></button>'

  const shortcutCards = '<div class="overview-shortcuts overview-tools-grid">' +
    tool('Item Price Check', [previous ? 'Last inspected: ' + previous.name : 'Compare asking prices for a drop.',
      workbenchBuild.shortlist.length ? workbenchBuild.shortlist.length + '/' + SHORTLIST_LIMIT + ' shortlisted' : ''].filter(Boolean).join(' · '), 'sword', 'data-action="open-item-price-check"') +
    (!legacyWorkspaces.planner ? tool('Build Planner', 'Plan in Path of Building 2.', 'build', 'data-nav="builds"') : tool('Build Planner', activeChar ? [activeSummary || activeChar.name, draftCount > 1 ? draftCount + ' drafts' : ''].filter(Boolean).join(' · ') :
      goal ? 'Next checkpoint: ' + goal.label : 'Create or import a PoB2 build.', 'build',
      activeChar ? 'data-action="home-resume-build:' + e(activeChar.id) + '"' : 'data-nav="builds"')) +
    tool('PoE Ninja', 'Explore prices and builds.', 'market', 'data-nav="economy"') +
    tool('Craft of Exile', 'Open PoE 2 crafting tools and emulator.', 'flask', 'data-nav="craft"') +
    tool('Field Guide', 'Track rewards and check Waystones.', 'map', 'data-nav="guides"') +
    tool('Game Database', 'Find gear, gems and modifiers offline.', 'search', 'data-nav="database"') +
    (legacyWorkspaces.atlas ? tool('Atlas Desk', 'Track maps and permanent milestones.', 'compass', 'data-nav="atlas"') : '') + '</div>'

  const recentSection = recent.length
    ? '<section class="overview-recent"><div class="section-header"><h2>Recent inspections</h2></div>' +
      '<div class="overview-recent-box">' + recent.slice(0, 4).map((entry, idx) => {
        const parsed = safeItem(entry.text)
        const rarityCls = parsed ? 'pob-rarity-' + e(parsed.rarity.toLowerCase()) : ''
        const entryNorm = normalizeItemRaw(entry.text)
        const shortlisted = workbenchBuild.shortlist.find(c => normalizeItemRaw(c.raw) === entryNorm)
        return '<button type="button" class="overview-recent-row" data-action="recent-item:' + idx + '">' +
          icon('search', 15) +
          '<span class="overview-recent-copy"><strong class="' + rarityCls + '">' + currencyLabel(entry.name) + '</strong>' +
          '<small>' + e(entry.itemClass) + (entry.base && entry.base !== entry.name ? ' · ' + e(entry.base) : '') + '</small>' +
          '</span>' +
          (shortlisted ? '<span class="overview-recent-badges"><span class="pill is-accent">Shortlisted</span>' +
            formatBudgetBadge(shortlisted, undefined) + '</span>' : '') +
          icon('arrow', 15) + '</button>'
      }).join('') + '</div></section>'
    : ''

  const zoneMatches = view.zone ? guidesForZone(view.zone) : []
  const unclaimed = (entry: Guide) => isTrackedReward(entry) && !character.checked.includes(entry.id)
  const nextReward = zoneMatches.find(unclaimed) ?? rewardGuides.find(unclaimed)
  const zoneCard = zoneMatches.length
    ? '<section class="overview-zone-card" aria-label="Current area highlights">' +
        '<div class="overview-zone-meta">' +
          '<div class="overview-zone-head">' + icon('map', 16) +
            '<span class="eyebrow">Current area</span><strong>' + e(view.zone) + '</strong></div>' +
          '<div class="pill-row">' + zoneMatches.slice(0, 3).map(entry => {
            const reward = isTrackedReward(entry)
            const claimed = reward && character.checked.includes(entry.id)
            const tone = reward ? (claimed ? 'is-good' : 'is-warn') : 'is-muted'
            const stateText = reward ? (claimed ? 'Claimed' : 'Unclaimed') : entry.kindLabel
            return '<span class="pill ' + tone + '">' + e(entry.name + ' · ' + stateText) + '</span>'
          }).join('') +
          (zoneMatches.length > 3 ? '<span class="pill is-muted">+' + (zoneMatches.length - 3) + ' more</span>' : '') +
          '</div></div>' +
        '<div class="actions"><button type="button" class="button" data-action="home-open-zone-guide">' +
          icon('map', 15) + 'Open in Field Guide</button></div></section>'
    : ''

  const help = '<details class="overview-disclosure overview-help" data-details-key="overview-help"><summary>' +
    '<span>' + icon('crosshair', 15) + '<strong>Using the overlay in-game</strong></span>' +
    '<small>' + e(state.shortcut && !view.bindingError ? state.shortcut : 'Shortcut off') + '</small></summary>' +
    inGameLoop() + '</details>'
  const journey = '<details class="overview-disclosure overview-journey" data-details-key="overview-progress" open>' +
    '<summary><span>' + icon('compass', 15) + '<strong>Character progress</strong></span><small>' + e(character.name) + '</small></summary>' +
    '<div class="journey-strip">' +
    journeyLink('guides', 'Campaign rewards', claimedRewards, rewardGuides.length) +
    (nextReward ? '<button type="button" class="overview-next" data-guide="' + e(nextReward.id) + '">' +
      '<span>Suggested reward<b>' + e(nextReward.name) + '</b></span>' +
      '<small>' + e(nextReward.zone + ' · ' + (nextReward.reward ?? nextReward.group)) + '</small></button>' : '') +
    (legacyWorkspaces.atlas ? journeyLink('atlas', 'Atlas milestones', doneAtlas, totalAtlas) : '') +
    (legacyWorkspaces.journal ? '<button type="button" data-nav="journal">' + icon('journal', 17) + 'Session Journal' + icon('arrow', 15) + '</button>' : '') +
    '</div></details>'

  const compassSection = legacyWorkspaces.planner && !freshProfile && activeChar
    ? '<details class="overview-disclosure overview-compass" data-details-key="overview-compass"' + (compass?.alerts.length ? ' open' : '') + '>' +
      '<summary><span>' + icon('compass', 15) + '<strong>Build readiness</strong></span><small>' +
      (compass?.alerts.length ? e(compass.alerts.length + (compass.alerts.length === 1 ? ' priority' : ' priorities')) : 'Open Run Compass') +
      '</small></summary>' + runCompass(activeChar.id, compass, Boolean(liveCompass), activeMeta, nextReward) + '</details>' : ''

  return '<div class="overview-workspace">' + heroHtml + (legacyWorkspaces.journal ? homeSessionBar() : '') +
    '<div class="overview-bento"><div class="overview-col-main">' +
      '<section class="home-tools"><div class="section-header"><h2>Workspaces</h2></div>' + shortcutCards + '</section>' + compassSection + zoneCard +
      (pinned.length ? '<section class="overview-pinned"><div class="section-header"><h2>Pinned references</h2></div>' +
        '<div class="panel">' + pinned.map(guideRow).join('') + '</div></section>' : '') +
    '</div><div class="overview-col-side"><div class="section-header"><h2>My character</h2></div>' +
      journey + recentSection + help + companionReadiness(league, activeChar, hasDraft) +
    '</div></div></div>'
}

function journeyLink(page: Page, label: string, value: number, max: number) {
  return '<button type="button" data-nav="' + page + '"><span>' + label + '<b>' + value + ' / ' + max +
    '</b></span><progress aria-label="' + label + '" value="' + value + '" max="' + max + '"></progress></button>'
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
  const metrics = sessionPaceMetrics(session)
  const total = metrics.maps
  const deaths = metrics.deaths
  const status = session !== state.session ? 'Archived session' : session.finishedAt ? 'Last session' : 'Active session'
  const retained = session.dropped ? 'Retained events only' : ''
  const pace = metrics.mapsPerHour !== undefined ? ' · ' + metrics.mapsPerHour.toFixed(1) + '/hr' : ''
  const primaryVal = metrics.valuations.find(row => row.currency === preferences.defaultCurrency && row.league === preferences.league)
    ?? metrics.valuations.find(row => row.currency === preferences.defaultCurrency) ?? metrics.valuations[0]
  const netHeading = primaryVal ? (primaryVal.net >= 0 ? '+' : '') + amount(primaryVal.net) + ' ' + primaryVal.currency.replace(' Orb', '') : '—'
  const netDetail = primaryVal
    ? (primaryVal.netPerHour !== undefined ? (primaryVal.netPerHour >= 0 ? '+' : '') + amount(primaryVal.netPerHour) + '/hr · ' : '') + primaryVal.league + (metrics.valuations.length > 1 ? ' · +' + (metrics.valuations.length - 1) + ' groups' : '')
    : 'No priced entries yet'
  const metric = (glyph: string, label: string, heading: string, detail: string) =>
    '<div class="activity-card"><span class="tile-icon">' + icon(glyph, 17) + '</span><span>' + eyebrow(label) +
    '<strong>' + e(heading) + '</strong><small>' + e(detail) + '</small></span></div>'
  return metric('clock', status, session.name, durationText(metrics.elapsedMs) + ' · ' + timeText(session.startedAt)) +
    metric('map', 'Maps', String(total), (retained || 'Recorded') + pace) +
    metric('shield', 'Deaths', String(deaths), retained || 'Manual or Client.txt') +
    metric('market', 'Est. net', netHeading, netDetail)
}

export function journalSummaryText(session: Session) {
  const metrics = sessionPaceMetrics(session)
  const { median, fastest } = mapRuns(session)
  const pace = metrics.mapsPerHour !== undefined ? ' (' + metrics.mapsPerHour.toFixed(1) + '/hr)' : ''
  return [
    session.name + ' · ' + durationText(metrics.elapsedMs),
    'Maps: ' + metrics.maps + pace + ' · Deaths: ' + metrics.deaths + ' · Retained events: ' + session.entries.length +
      (session.dropped ? ' (' + session.dropped + ' older dropped)' : ''),
    ...(median == null ? [] : ['Timed maps · median ' + formatRunTime(median) + ' · fastest ' + formatRunTime(fastest)]),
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

const valuationSourceLabels: Record<ValuationSource | 'saved', string> = {
  exchange: 'Exchange',
  'poe.ninja': 'poe.ninja',
  'trade-asking': 'Trade asking',
  manual: 'Manual',
  mixed: 'Mixed market',
  saved: 'Saved',
}

export function journalValuation(session: Session) {
  const { valuations } = sessionPaceMetrics(session)
  return valuations.length ? '<div class="stat-list timeline">' + valuations.map(row => {
    const paceBits = [
      row.netPerHour !== undefined ? (row.netPerHour >= 0 ? '+' : '') + amount(row.netPerHour) + '/hr' : '',
      row.netPerMap !== undefined ? (row.netPerMap >= 0 ? '+' : '') + amount(row.netPerMap) + '/map' : '',
    ].filter(Boolean)
    const sourceEntries = Object.entries(row.bySource).filter(([, b]) => b && b.count > 0)
    const basisHtml = sourceEntries.length
      ? '<span class="journal-basis-row">' + sourceEntries.map(([src, b]) =>
          '<span class="pill is-muted is-compact">' + e(valuationSourceLabels[src as ValuationSource | 'saved']) + ': ' +
          e((b!.net >= 0 && b!.loot > 0 ? '+' : '') + amount(b!.net)) + ' (' + b!.count + ')</span>').join('') + '</span>'
      : ''
    return '<div><span>' + e(row.league + ' · ') + currencyLabel(row.currency, true) + e(' · ' + row.count + (row.count === 1 ? ' priced entry' : ' priced entries')) +
      '</span><small><strong>' + e(amount(row.loot)) + '</strong> loot − <strong>' + e(amount(row.expense)) +
      '</strong> costs ≈ <strong>' + e(amount(row.net)) + '</strong>' +
      (paceBits.length ? ' · <b>' + e(paceBits.join(' · ')) + '</b>' : '') + '</small>' + basisHtml + '</div>'
  }).join('') + '</div>' :
    '<p class="fine">' + (session.finishedAt ? 'This session has no recorded valuations.' : 'Record a priced item in Exchange or log drops in the overlay to start.') + '</p>'
}

const journalFilterKinds = [
  ['all', 'All'], ['runs', 'Map runs'], ['maps', 'Maps'], ['deaths', 'Deaths'], ['valued', 'Loot & costs'], ['log', 'Zones & levels'], ['notes', 'Notes'],
] as const

function matchesJournalFilter(entry: Session['entries'][number], filter: typeof view.journalFilter) {
  if (filter === 'all') return true
  if (filter === 'maps') return entry.kind === 'map' || entry.kind === 'map-end'
  if (filter === 'deaths') return entry.kind === 'death'
  if (filter === 'valued') return entry.kind === 'loot' || entry.kind === 'expense'
  if (filter === 'log') return entry.kind === 'zone' || entry.kind === 'level'
  return entry.kind === 'note'
}

const eventBadgeLabels: Record<JournalEntry['kind'], string> = {
  map: 'Map',
  'map-end': 'Stop',
  death: 'Death',
  loot: 'Loot',
  expense: 'Cost',
  zone: 'Zone',
  level: 'Level',
  note: 'Note',
}

export function journalEntries(session: Session) {
  const canEdit = session === state.session && !session.finishedAt
  const query = view.journalQuery.trim().toLowerCase()
  const matches = (row: JournalEntry) => !query || [row.text, row.kind, row.value?.league, row.value?.currency, row.value?.source]
    .join(' ').toLowerCase().includes(query)
  function renderEntry(entry: JournalEntry, index: number) {
    const loot = entry.kind === 'loot' && /^(Market estimate · \d+ × )(.+)$/.exec(entry.text)
    const badge = '<span class="event-badge kind-' + entry.kind + '">' + eventBadgeLabels[entry.kind] + '</span>'
    const del = canEdit && entry.kind !== 'zone' && entry.kind !== 'level'
      ? '<button type="button" class="icon-button" aria-label="Remove entry" data-action="journal-delete-entry:' + index + '">' + icon('close', 13) + '</button>'
      : ''
    const basisBadge = entry.value?.source
      ? ' <span class="pill is-muted is-compact">' + e(valuationSourceLabels[entry.value.source]) + '</span>'
      : ''
    return '<div class="timeline-row">' + badge + '<span>' + (loot ? e(loot[1]) + currencyLabel(loot[2]) : e(entry.text)) +
      (entry.value ? ' · ' + e(amount(entry.value.amount)) + ' ' + currencyLabel(entry.value.currency, true) + basisBadge : '') +
      '</span><small>' + e(timeText(entry.at)) + '</small>' + del + '</div>'
  }
  if (view.journalFilter === 'runs') return runHistory(session, query, renderEntry, matches, view.journalLimit)
  const filtered = session.entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => matchesJournalFilter(entry, view.journalFilter) && matches(entry))
  const visible = filtered.slice(-view.journalLimit).reverse()
  return filtered.length ? '<div class="stat-list timeline">' + visible.map(({ entry, index }) => renderEntry(entry, index)).join('') +
    '</div>' + (filtered.length > visible.length ? action('Show older events (' + (filtered.length - visible.length) + ')', 'journal-more', 'plus') : '') : empty('journal', session.entries.length ? 'No matching events' : 'No events yet',
      session.entries.length ? 'Try another search or filter.' :
      session.finishedAt ? 'This session has no recorded events.' : 'Add a note or connect Client.txt in Settings to record supported game events.')
}

function expenseForm(session: Session) {
  const last = session.entries.findLast(row => row.kind === 'expense' || row.kind === 'loot')?.value
  const league = last?.league ?? (preferences.league || (view.market ? view.league : ''))
  const currency = last?.currency ?? (intel.economy?.league === league && intel.economy.category === 'Currency' ? intel.economy.primary_name : undefined)
  const selected = isBudgetCurrency(currency) ? currency : budgetCurrencies[0]
  const leagues = [...new Set([league, 'Standard', ...intel.leagues.map(row => row.name), ...(view.market?.markets.map(row => row.league) ?? [])])]
    .filter(name => Boolean(name) && (!isPrivateLeague(name) || name === league))
    .sort((a, b) => leagueRank(a) - leagueRank(b) || a.localeCompare(b))
  return '<form id="expense-form" class="tool-controls mt"><label>Type<select id="expense-kind" name="kind"><option value="expense">Expense</option><option value="loot">Loot</option></select></label>' +
    '<label>Description<input id="expense-note" name="expense" required maxlength="100" placeholder="Waystone, craft, or drop"></label>' +
    '<label>League<input id="expense-league" name="league" list="expense-leagues" maxlength="80" required value="' + e(league) + '"></label>' +
    '<datalist id="expense-leagues">' + leagues.map(name => '<option value="' + e(name) + '"></option>').join('') + '</datalist>' +
    '<label>Currency<select name="currency">' + budgetCurrencies.map(name => '<option' +
      (name === selected ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select></label>' +
    '<label>Amount<input id="expense-amount" name="amount" type="number" required min="0.000001" max="1000000000" step="any"></label>' +
    '<button class="button primary" type="submit">' + icon('plus', 15) + 'Record</button></form>'
}

export function journal() {
  const session = state.session
  const timeline = journalSession()
  const isLive = Boolean(session && !session.finishedAt)
  const archived = timeline && session !== timeline
  const logPanel = archived ? '<section class="panel">' + panelTitle('clock', 'Archived session') +
    '<p class="muted">Viewing ' + e(timeline.name) + '. This session is read-only.</p>' +
    action('Back to latest', 'journal-latest', 'arrow') + '</section>' : '<section class="panel">' +
    (isLive && session
      ? panelTitle('pulse', 'Quick log') + '<div id="journal-run-controls">' + runControls(session) + '</div>' + '<form id="journal-form" class="compact-inline-form">' +
          '<input id="journal-note" name="note" maxlength="240" aria-label="Session note" placeholder="Add a note…">' +
          '<button type="submit" class="button primary">' + icon('plus', 14) + 'Add note</button></form>' + '<div class="journal-quick-actions" role="group" aria-label="Other session actions">' +
          action('Log death', 'death-event', 'shield') +
          '<button type="button" class="button' + (view.journalCostOpen ? ' active' : '') + '" data-action="journal-cost-toggle" aria-pressed="' + view.journalCostOpen + '">' +
            icon('coins', 14) + 'Loot or cost</button>' +
          '<button type="button" id="journal-undo-btn" class="button" data-action="journal-undo-last"' +
            (session.entries.length ? '' : ' hidden') + '>' + icon('close', 14) + 'Undo</button>' +
        '</div>' +
        (view.journalCostOpen ? '<div class="tool-divider"><h3>Log entry</h3>' + expenseForm(session) + '</div>' : '')
      : panelTitle('clock', 'Start a session') +
        '<form id="session-form" class="compact-inline-form"><input id="session-name" name="name" maxlength="80" aria-label="Session name" placeholder="Evening maps">' +
        '<button class="button primary" type="submit">' + icon('pulse', 15) + 'Start session</button></form>' +
        '<div class="quick-chips mt" role="group" aria-label="Quick start session presets"><span>Quick start</span>' +
        ['T15 Mapping', 'Boss Rush', 'Campaign Push', 'Crafting & Trade'].map(label =>
          '<button type="button" class="chip" data-action="journal-quick-start:' + e(encodeURIComponent(label)) + '">' + icon('plus', 13) + e(label) + '</button>').join('') + '</div>' +
        (session ? '<p class="fine mt">Lumina keeps up to ten archived sessions on this PC.</p>' : '')) +
    '</section>'

  const archivePanel = state.journalArchive.length ? '<section class="panel">' + panelTitle('clock', 'Session archive') +
    '<div class="compact-inline-row"><label class="muted" for="session-timeline">Session</label><select id="session-timeline"><option value="-1">Most recent</option>' +
      state.journalArchive.map((past, index) => '<option value="' + index + '"' + (view.archiveIndex === index ? ' selected' : '') + '>' + e(past.name) + ' · ' +
        e(new Date(past.startedAt).toLocaleString()) + '</option>').join('') + '</select>' +
      (view.archiveIndex >= 0 && state.journalArchive[view.archiveIndex] ? '<button type="button" class="button danger" data-action="delete-archive">' + icon('close', 14) + 'Delete session</button>' : '') +
    '</div></section>' : ''

  const logStatus = view.logWatching
    ? 'Connected. Zone changes, level-ups, and deaths are recorded automatically.'
    : state.logPath && view.logStatus === 'waiting'
      ? 'Waiting for Client.txt to appear. Tracking will resume automatically.'
      : state.logPath && view.logStatus === 'retrying'
        ? 'Client.txt is temporarily locked. Lumina is retrying.'
        : state.logPath && view.logStatus === 'error'
          ? 'Could not read Client.txt. ' + (view.logStatusNote || 'Check Settings.')
          : 'Optional. Connect Client.txt to record supported game events automatically.'
  const emptyTimeline = !timeline ? '<div class="run-intro">' + icon('journal', 24) + '<strong>No session yet</strong>' +
    '<p class="muted">Start a session to record map pace, notes, and loot. You can copy a recap or export CSV later.</p>' +
    '<details class="tool-divider" data-details-key="journal-empty-log"><summary>Game log · ' + (view.logWatching ? 'Connected' : 'Optional') + '</summary>' +
    '<p class="fine mt">' + e(logStatus) + '</p>' +
    (!view.logWatching ? '<div class="actions controls">' +
      (state.logPath && desktop ? action('Reconnect log', 'reconnect-log', 'search') : '') +
      '<button type="button" class="button" data-action="settings-open-log">' + icon('settings', 14) +
      (state.logPath ? 'Log settings' : 'Connect Client.txt') + '</button></div>' : '') + '</details></div>' : ''

  return '<div class="journal-workspace">' +
    title('Session Journal', 'Track maps, deaths, loot value, and pace across your runs.',
      isLive && !archived ? '<button type="button" class="button danger" data-action="end-session">' + icon('clock', 15) + 'End session</button>' : '') +
    (timeline ? '<div class="metric-grid" id="journal-summary">' + journalSummary(timeline) + '</div><div id="journal-retention">' + journalRetentionNotice(timeline) + '</div>' : '') +
    '<div class="journal-split"><div class="journal-log-col" data-scroll-key="journal-log" tabindex="0" role="region" aria-label="Journal controls">' +
      logPanel +
      (timeline ? '<details class="panel" data-details-key="journal-valuation-details">' + '<summary>Valuation breakdown</summary>' +
        '<p class="fine mt">Subtotals use the quote saved with each drop or cost.</p>' +
        '<div id="journal-valuation">' + journalValuation(timeline) + '</div></details>' : '') +
      archivePanel + '</div>' +
      '<section class="panel journal-timeline">' + panelTitle('journal', 'Event timeline', timeline
        ? '<div class="actions">' + action('Copy recap', 'copy-journal', 'copy') + action('Export CSV', 'export-journal', 'import') + '</div>' : '') +
      (timeline ?
        '<div class="journal-search">' + icon('search', 15) + '<input type="search" id="journal-search" maxlength="120" placeholder="Search events, maps, leagues or currency" aria-label="Search recorded events" value="' + e(view.journalQuery) + '"></div>' +
        '<div class="chips" role="group" aria-label="Filter timeline events">' + journalFilterKinds.map(([id, label]) =>
          '<button type="button" class="chip' + (view.journalFilter === id ? ' active' : '') + '" data-action="journal-filter:' + id + '" aria-pressed="' +
          (view.journalFilter === id) + '">' + label + '</button>').join('') + '</div>' +
        '<div id="journal-entries" data-scroll-key="journal-entries" tabindex="0" role="region" aria-label="Recorded events">' +
          journalEntries(timeline) + '</div>'
        : emptyTimeline) +
      '</section></div></div>'
}

const settingsTabs = [
  { id: 'overlay', label: 'Overlay & Shortcuts', glyph: 'crosshair' },
  { id: 'log', label: 'Log & Inspector', glyph: 'sword' },
  { id: 'market', label: 'Market & Data', glyph: 'market' },
  { id: 'backup', label: 'Backup & Keys', glyph: 'journal' },
] as const

export function settings() {
  const activeTab = view.settingsTab

  const tabBar = '<div class="sub-tabs" role="tablist" aria-label="Settings sections">' +
    settingsTabs.map(tab => {
      const selected = activeTab === tab.id
      return '<button type="button" role="tab" id="settings-tab-' + tab.id + '" class="sub-tab' + (selected ? ' active' : '') +
        '" aria-controls="settings-section-' + tab.id + '" data-action="settings-tab:' + tab.id + '" aria-selected="' + selected + '" tabindex="' + (selected ? 0 : -1) + '">' +
        icon(tab.glyph, 14) + '<span>' + e(tab.label) + '</span></button>'
    }).join('') + '</div>'

  let body = ''
  if (activeTab === 'overlay') {
    body = '<div class="two-cols">' +
      '<section class="panel">' + panelTitle('crosshair', 'Global hotkeys') +
        '<p class="muted">Select a shortcut field and press the new keys. Changes take effect immediately.</p>' +
        '<form id="shortcut-form"><label class="field" for="shortcut">Item Inspector shortcut</label>' +
        '<div class="shortcut-input-row"><input class="shortcut-recorder" data-record-target="capture" name="shortcut" id="shortcut" maxlength="35" value="' + e(state.shortcut) + '" placeholder="Press a shortcut">' +
        '<button class="button" type="button" data-action="record-shortcut:shortcut">' + icon('bolt', 14) + 'Record</button>' +
        (state.shortcut ? '<button class="button" type="button" data-action="clear-shortcut:capture">' + icon('close', 14) + 'Disable</button>' : '') + '</div>' +
        '<div class="quick-chips shortcut-presets" role="group" aria-label="Inspector shortcut presets"><span>Presets</span>' +
        ['Ctrl+Q', 'Ctrl+Shift+D', 'Alt+D', 'Win+F1'].map(preset =>
          '<button type="button" class="' + (state.shortcut.toLowerCase() === preset.toLowerCase() ? 'active' : '') +
          '" data-action="preset-shortcut:capture:' + e(preset) + '">' + e(preset) + '</button>').join('') + '</div>' +
        (view.bindingError ? '<p class="error" role="alert">' + e(view.bindingError) + '</p>' : '') +
        '<div class="actions controls"><button class="button primary" type="submit">' + icon('check', 15) + 'Save shortcut</button>' + action('Preview overlay', 'preview', 'monitor') + '</div></form>' +
        '<form id="economy-shortcut-form" class="tool-divider"><label class="field" for="economy-shortcut">Currency &amp; Economy overlay shortcut</label>' +
        '<div class="shortcut-input-row"><input class="shortcut-recorder" data-record-target="economy" name="shortcut" id="economy-shortcut" maxlength="35" value="' + e(state.economyShortcut) + '" placeholder="Click & press shortcut (e.g. Ctrl+E)">' +
        '<button class="button" type="button" data-action="record-shortcut:economy-shortcut">' + icon('bolt', 14) + 'Record</button>' +
        (state.economyShortcut ? '<button class="button" type="button" data-action="clear-shortcut:economy">' + icon('close', 14) + 'Disable</button>' : '') + '</div>' +
        '<div class="quick-chips shortcut-presets" role="group" aria-label="Economy shortcut presets"><span>Presets</span>' +
        ['Ctrl+E', 'Ctrl+Shift+E', 'Alt+E', 'Win+F2'].map(preset =>
          '<button type="button" class="' + (state.economyShortcut.toLowerCase() === preset.toLowerCase() ? 'active' : '') +
          '" data-action="preset-shortcut:economy:' + e(preset) + '">' + e(preset) + '</button>').join('') + '</div>' +
        '<p class="fine">Opens directly on the Currency HUD without reading the clipboard. Press Backspace while recording to disable.</p>' +
        (view.economyBindingError ? '<p class="error" role="alert">' + e(view.economyBindingError) + '</p>' : '') +
        '<div class="actions controls"><button class="button primary" type="submit">' + icon('check', 15) + 'Save economy shortcut</button>' + action('Preview Economy', 'preview-economy', 'market') + '</div></form>' +
        (desktop ? '<label class="check-setting"><input type="checkbox" id="ninja-on-currency-copy"' + (state.ninjaOnCurrencyCopy ? ' checked' : '') +
          '><span><b>Open PoE Ninja when I copy a currency in PoE2</b><small>Opens the copied currency on PoE Ninja inside the in-game overlay without leaving PoE2. Normal copying is unchanged.</small></span></label>' +
          '<label class="check-setting"><input type="checkbox" id="price-check-on-game-copy"' + (state.priceCheckOnGameCopy ? ' checked' : '') +
          '><span><b>Open Price Check when I copy an item in PoE2</b><small>Shows the overlay without taking keyboard focus. The separate auto-price setting controls whether to search Trade.</small></span></label>' : '') +
        '</section>' +
      '<section class="panel">' + panelTitle('monitor', 'Display & defaults') +
        '<label class="field">Default trade currency</label>' +
        '<div class="quick-chips" role="group" aria-label="Default trade currency">' +
        TRADE_CURRENCIES.map(tc => {
          const active = preferences.defaultCurrency === tc
          return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="default-currency:' + e(tc) + '" aria-pressed="' + active + '">' +
            currencyIconHtml(tc, true) + '<span>' + e(tc.replace(' Orb', '')) + '</span></button>'
        }).join('') + '</div>' +
        '<label class="check-setting mt-xs"><input type="checkbox" id="auto-price-check"' + (preferences.autoPriceCheck ? ' checked' : '') + '><span><b>Auto live price check on capture</b><small>Automatically query PoE2 Trade listings when inspecting items in the overlay (respects GGG rate limits).</small></span></label>' +
        '<div class="tool-divider"><h3>Desktop window and overlay</h3>' +
        '<p class="muted">Lumina starts maximized. Use the Windows title bar to restore or minimize it. Lumina stays in the Windows tray after you close this window. The overlay works cleanly over Windowed, Windowed Fullscreen, and DX12 Fullscreen Optimizations without injecting into Path of Exile 2.</p>' +
        (desktop ? '<div class="actions controls"><button type="button" class="button danger" data-action="quit">' + icon('close', 15) + 'Quit Lumina</button></div>' : '') + '</div></section>' +
    '</div>'
  } else if (activeTab === 'log') {
    body = '<div class="two-cols">' +
      '<section class="panel">' + panelTitle('journal', 'Game log (Client.txt)') +
        '<p class="muted">Connect Path of Exile 2’s Client.txt to record zone changes, level-ups, and deaths. Lumina stays local and skips old log history when connecting.</p>' +
        '<p class="callout">' + e(state.logPath
          ? (view.logStatus === 'watching'
              ? 'Watching · '
              : view.logStatus === 'waiting'
                ? 'Waiting for Client.txt · '
                : view.logStatus === 'retrying'
                  ? 'Busy (retrying…) · '
                  : view.logStatus === 'error'
                    ? 'Unavailable · '
                    : 'Saved · ') + state.logPath + (view.logStatus === 'error' && view.logStatusNote ? ' — ' + view.logStatusNote : '')
          : 'No client log selected') + '</p>' +
        '<p class="fine">Typically located in <code>…\\Path of Exile 2\\logs\\Client.txt</code> inside your Standalone or Steam install folder.</p>' +
        '<div class="actions controls">' +
        (desktop ? action('Auto-detect Client.txt', 'detect-log', 'search', !state.logPath) : '') +
        action('Select Client.txt', 'select-log', 'import', !desktop || Boolean(state.logPath)) +
        (desktop && state.logPath && !view.logWatching ? action('Reconnect', 'reconnect-log', 'refresh') : '') +
        (state.logPath ? action('Disconnect', 'disconnect-log', 'close') : '') + '</div></section>' +
      '<section class="panel">' + panelTitle('sword', 'Item Inspector') +
        '<label class="check-setting"><input type="checkbox" id="inspect-on-paste"' + (state.inspectOnPaste ? ' checked' : '') + '><span><b>Inspect on paste</b><small>Automatically inspect a complete item when pasted into Item Price Check.</small></span></label>' +
        '<label class="check-setting"><input type="checkbox" id="keep-recent-items"' + (state.keepRecentItems ? ' checked' : '') + '><span><b>Save recent inspections</b><small>Keep up to 15 copied items on this PC for Item Price Check and global search.</small></span></label>' +
        (recentItems().length ? '<div class="actions controls">' + action('Clear recent inspections', 'clear-recent', 'close') + '</div>' : '<p class="fine">No recent inspections saved yet.</p>') + '</section>' +
    '</div>'
  } else if (activeTab === 'market') {
    body = desktop
      ? '<div class="two-cols">' +
          '<section class="panel">' + panelTitle('market', 'Economy data source') +
            '<form id="proxy-form"><label class="field" for="ninja-proxy">Economy proxy URL (optional)</label>' +
            '<input id="ninja-proxy" name="proxy" type="url" maxlength="253" placeholder="https://your-proxy.example" value="' + e(preferences.proxy) + '">' +
            '<p class="fine">The PoE Ninja website works separately. For live converter estimates, save an HTTPS or local loopback proxy. Test connection loads currency prices from the saved source. Without a proxy, completed GGG trades and compatible saved estimates still work.</p>' +
            '<div class="actions controls"><button type="submit" class="button primary">' + icon('check', 15) + 'Save source</button>' +
            action('Test connection', 'test-price-proxy', 'refresh') + '</div>' +
            '<p class="fine" id="proxy-status" role="status">' + e(intel.proxyStatus) + '</p></form></section>' +
          '<section class="panel">' + panelTitle('search', 'Bundled game catalog') +
            '<p class="muted" id="catalog-source-label">' + e(intel.catalogInfo ? 'Local ExileData catalog · PoE2 ' + intel.catalogInfo.patch + ' · ' + intel.catalogInfo.records.toLocaleString() + ' records' : 'The catalog is bundled with the Windows app.') + '</p>' +
            '<div class="actions controls">' + action('Check live patch', 'catalog-live', 'refresh') +
            '<span class="muted" id="catalog-live-result" role="status">' + e(intel.catalogStatus) + '</span></div></section>' +
        '</div>'
      : '<section class="panel">' + panelTitle('market', 'Data sources') + '<p class="muted">Live market sources and the bundled ExileData catalog run inside the Windows desktop app.</p></section>'
  } else {
    body = '<div class="two-cols">' +
      '<section class="panel">' + panelTitle('journal', 'Local data backup') +
        '<p class="muted">Export or restore your Lumina workspace as a local JSON file on this PC.</p>' +
        '<div class="actions controls">' + action('Export backup (.json)', 'backup-export', 'import', true) + '</div>' +
        '<label class="field" for="backup-import">Restore from backup</label><input id="backup-import" type="file" accept=".json">' +
        '<p class="fine">Includes gear baselines, thresholds, upgrade goals, saved candidates, asking prices, campaign progress, legacy Craft budgets and collections, Rune presets, watchlists, and preferences. Restoring keeps this PC’s in-game copy settings. Craft of Exile and SolvedExile store their own data separately. Export PoB2 builds from Build Planner.</p>' +
      '</section>' +
      '<section class="panel">' + panelTitle('bolt', 'Keyboard shortcuts') +
        '<div class="shortcut-grid">' +
          '<div class="shortcut-col">' +
            '<div class="shortcut-group"><h3>Dashboard</h3><ul class="shortcut-list">' +
              '<li><span>Global search</span><span class="shortcut-keys"><kbd>Ctrl</kbd><kbd>K</kbd></span></li>' +
              '<li><span>Inspect / save baseline</span><span class="shortcut-keys"><kbd>Ctrl</kbd><kbd>Enter</kbd></span></li>' +
              '<li><span>Close dialog / overlay</span><span class="shortcut-keys"><kbd>Esc</kbd></span></li>' +
            '</ul></div>' +
            (legacyWorkspaces.planner ? '<div class="shortcut-group"><h3>Build Planner</h3><ul class="shortcut-list">' +
              '<li><span>Save draft build</span><span class="shortcut-keys"><kbd>Ctrl</kbd><kbd>S</kbd></span></li>' +
              '<li><span>Undo / Redo edit</span><span class="shortcut-keys"><kbd>Ctrl</kbd><kbd>Z</kbd><kbd>Ctrl</kbd><kbd>Y</kbd></span></li>' +
              '<li><span>All Planner shortcuts</span><span class="shortcut-keys"><kbd>?</kbd></span></li>' +
            '</ul></div>' : '') +
          '</div>' +
          '<div class="shortcut-col">' +
            '<div class="shortcut-group"><h3>In-game overlay</h3><ul class="shortcut-list">' +
              '<li><span>Switch HUD tabs</span><span class="shortcut-keys"><kbd>1</kbd>–<kbd>4</kbd></span></li>' +
              '<li><span>Focus Currency or Field Guide search</span><span class="shortcut-keys"><kbd>/</kbd></span></li>' +
              '<li><span>Pin / unpin overlay</span><span class="shortcut-keys"><kbd>L</kbd></span></li>' +
              '<li><span>Previous / next captured item</span><span class="shortcut-keys"><kbd>[</kbd><kbd>]</kbd></span></li>' +
              '<li><span>Open in Lumina</span><span class="shortcut-keys"><kbd>W</kbd></span></li>' +
              '<li><span>Smart Trade search</span><span class="shortcut-keys"><kbd>T</kbd></span></li>' +
              '<li><span>Live price check</span><span class="shortcut-keys"><kbd>P</kbd></span></li>' +
              '<li><span>Price check filters</span><span class="shortcut-keys"><kbd>F</kbd></span></li>' +
              '<li><span>Copy criteria / value</span><span class="shortcut-keys"><kbd>C</kbd></span></li>' +
              '<li><span>Refresh live rates</span><span class="shortcut-keys"><kbd>R</kbd></span></li>' +
            '</ul></div>' +
          '</div>' +
        '</div></section>' +
    '</div>'
  }

  return title('Settings', 'Configure shortcuts, overlay display, game logs, and data sources.') + tabBar +
    '<section id="settings-section-' + activeTab + '" role="tabpanel" aria-labelledby="settings-tab-' + activeTab + '">' + body + '</section>'
}
