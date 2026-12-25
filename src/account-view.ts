import { account } from './account'
import { desktop } from './native'
import { formatSyncTime, planner } from './planner/store'
import { action, e, icon, panelTitle, referenceAction, title } from './ui'
import { currencyLabel } from './currency-view'
import { legacyWorkspaces } from './workspace-policy'

const docs = 'https://www.pathofexile.com/developer/docs/authorization'
const manage = 'https://www.pathofexile.com/my-account/applications'

function checked(at: number) {
  return '<p class="fine">Checked ' + e(new Date(at).toLocaleString()) + ' · GGG account snapshot</p>'
}

function itemList(items: NonNullable<NonNullable<typeof account.data.character>['data']['character']['equipment']>, nested = false): string {
  return '<ul class="intelligence-list">' + items.slice(0, 80).map(item => {
    const name = item.name || item.typeLine || item.baseType || 'Unnamed item'
    const detail = [item.inventoryId, item.name && item.baseType !== name ? item.baseType : '', item.ilvl ? 'Item level ' + item.ilvl : '', item.corrupted ? 'Corrupted' : ''].filter(Boolean).join(' · ')
    const properties = [...(item.properties ?? []), ...(item.requirements ?? []), ...(item.grantedSkills ?? [])].slice(0, 60).flatMap(row => {
      if (row.displayMode === 4) return []
      const values = row.values?.map(value => value[0]) ?? []
      if (row.displayMode === 3) return [row.name.replace(/\{(\d+)\}/g, (_, index) => values[Number(index)] ?? '')]
      const parts = row.displayMode === 1 ? [...values, row.name] : [row.name, ...values]
      return [parts.filter(Boolean).join(' · ')]
    })
    const mods = [
      ...(item.implicitMods ?? []), ...(item.fracturedMods ?? []), ...(item.desecratedMods ?? []),
      ...(item.mutatedMods ?? []), ...(item.craftedMods ?? []), ...(item.explicitMods ?? []),
      ...(item.runeMods ?? []), ...(item.enchantMods ?? []), ...(item.bondedMods ?? []),
    ]
      .slice(0, 55).map(mod => typeof mod === 'string' ? mod : mod?.description)
    const lines = [...properties, ...mods].filter(Boolean)
    const sockets = !nested && item.socketedItems?.length ? itemList(item.socketedItems, true) : ''
    const heading = '<b>' + currencyLabel(name) + '</b>' + (detail ? '<small>' + e(detail) + '</small>' : '')
    return '<li>' + (lines.length || sockets ? '<details><summary>' + heading + '</summary>' +
      '<ul class="mod-list">' + lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' + sockets + '</details>' : heading) + '</li>'
  }).join('') + '</ul>'
}

export function accountPanel() {
  const { status, data, busy } = account
  const connected = Boolean(status?.scopes.length)
  const profile = data.profile?.data
  const detail = data.character?.data.character
  const wait = busy ? ' disabled' : ''
  const redirectUri = status?.redirect_uri || 'http://127.0.0.1:17691/callback'
  const port = status?.callback_port ?? 17691
  const connectionMessage = connected
    ? 'Your account is connected. Choose a character to view its snapshot.'
    : !desktop ? 'Use Lumina for Windows to connect. The browser preview does not sign in.'
      : status?.pending ? 'Finish signing in on the official Path of Exile website.'
        : status?.configured ? 'Sign in to view your PoE2 characters and leagues.'
          : status ? 'Set up an approved public Client ID below to connect.' : account.error ? 'Unable to check account setup.' : 'Checking account setup…'
  const connectionStatus = connected ? 'Connected' : status?.pending ? 'Waiting for sign-in' : 'Not connected'
  const header = '<section class="panel account-connection">' + panelTitle('shield', 'Account connection',
    '<span class="pill' + (connected ? ' is-good' : '') + '">' + connectionStatus + '</span>') +
    (connected && profile?.name ? '<p><strong>' + e(profile.name) + '</strong></p>' : '') +
    '<p class="muted">' + connectionMessage + '</p>' +
    (!connected && status?.configured ? '<label class="check-setting"><input type="checkbox" id="account-include-filters"' + (account.includeFilters ? ' checked' : '') + wait +
      '><span><b>Include online item filters</b><small>Optional permission to read your PoE2 filters.</small></span></label>' : '') +
    '<div class="actions controls account-connection-actions">' + (connected ? action('Refresh account', 'account:refresh', 'refresh', true) + action('Disconnect', 'account:disconnect', 'close') :
      (busy || status?.pending ? action('Cancel sign-in', 'account:disconnect', 'close') : status?.configured ? action('Connect GGG account', 'account:connect', 'shield', true) : '')) +
    '</div>' +
    (busy ? '<p class="fine" role="status">' + e(busy) + '</p>' : '') +
    (account.error ? '<p class="error" role="alert">' + e(account.error) + '</p>' : '') +
    '<details class="tool-divider"><summary>Privacy and access</summary>' +
    '<p class="fine mt">Lumina uses GGG’s official OAuth sign-in. Tokens stay in memory until you disconnect or quit. No client secret is needed.</p>' +
    '<div class="actions controls">' + referenceAction(connected ? 'Manage GGG access' : 'GGG authorization docs', connected ? manage : docs) + '</div></details>' +
    (desktop && !connected ? '<details class="tool-divider" data-details-key="account-oauth-setup"' + (status && !status.configured ? ' open' : '') + '><summary>Advanced setup · Configure GGG OAuth public client</summary>' +
      '<p class="muted mt">Register a Public OAuth client with Grinding Gear Games using the exact redirect URI below, then enter your approved Client ID here.</p>' +
      '<div class="callout oauth-uri-row"><span>Redirect URI: <code id="oauth-redirect-uri">' + e(redirectUri) + '</code></span>' +
      '<button type="button" class="button" data-action="copy-oauth-redirect">' + icon('copy', 14) + 'Copy URI</button></div>' +
      '<p class="fine">Scopes requested: <code>account:profile</code> · <code>account:characters</code> · <code>account:leagues</code> (optional: <code>account:item_filter</code>)</p>' +
      '<form id="account-oauth-form" class="mt">' +
      '<div class="campaign-controls"><div><label class="field" for="oauth-client-id">GGG Public Client ID</label>' +
      '<input id="oauth-client-id" name="clientId" maxlength="100" placeholder="your-approved-client-id" value="' + e(status?.client_id ?? '') + '"' + wait + '></div>' +
      '<div><label class="field" for="oauth-port">Callback port</label>' +
      '<input id="oauth-port" name="port" type="number" min="1024" max="65535" value="' + e(port) + '"' + wait + '></div></div>' +
      '<div class="actions controls"><button type="submit" class="button primary"' + wait + '>Save OAuth client</button>' +
      (status?.client_id && !status.from_env ? '<button type="button" class="button" data-action="clear-oauth-config"' + wait + '>Clear saved client</button>' : '') +
      '</div></form></details>' : '') + '</section>'
  if (!connected) return header
  const characters = data.characters?.data.characters ?? []
  const characterPanel = status?.scopes.includes('account:characters') ? '<section class="panel mt">' + panelTitle('sword', 'PoE2 characters') +
    (characters.length ? '<label class="field" for="account-character">Character</label><select id="account-character"' + wait + '>' +
      characters.map(row => '<option value="' + e(row.name) + '"' + (row.deleted ? ' disabled' : '') + (row.name === account.character ? ' selected' : '') + '>' +
        e([row.name, row.class, 'Level ' + row.level, row.league, row.current ? 'Current in GGG' : '', row.expired ? 'Expired' : '', row.deleted ? 'Deleted' : ''].filter(Boolean).join(' · ')) + '</option>').join('') + '</select>' :
      '<p class="muted">' + (data.characters ? 'GGG returned no PoE2 characters.' : 'Refresh account to load your characters.') + '</p>') +
    (detail && data.character ? (() => {
      const linked = legacyWorkspaces.planner ? planner.metas.find(row => row.source?.kind === 'ggg_account' && row.source.character.toLowerCase() === detail.name.toLowerCase()) : undefined
      const syncTime = linked?.synced_at ? formatSyncTime(linked.synced_at) : ''
      return '<div class="mt"><h3>' + e(detail.name) + '</h3><p class="muted">' + e([detail.class, 'Level ' + detail.level, detail.league, detail.metadata?.version ? 'Patch ' + detail.metadata.version : ''].filter(Boolean).join(' · ')) + '</p>' +
        checked(data.character.checked_at) + '<div class="actions controls">' +
        (legacyWorkspaces.planner
          ? action(linked ? 'Re-sync in Build Planner' : 'Sync to Build Planner', 'account-sync-build', 'refresh', true)
          : action('Import in Build Planner', 'account-import-pob', 'build', true)) +
        action('Open campaign checklist', 'account-checklist', 'journal') +
        (linked ? '<span class="fine">Linked to ' + e(linked.name) + (syncTime ? ' · Last synced ' + e(syncTime) : '') + '</span>' : '') + '</div>'
    })() +
      '<div class="two-cols equal mt"><div><h3>Equipped gear</h3>' + (detail.equipment?.length ? itemList(detail.equipment) : '<p class="fine">No equipment returned.</p>') +
      (detail.jewels?.length ? '<h3 class="mt">Jewels</h3>' + itemList(detail.jewels) : '') + '</div><div><h3>Skills and supports</h3>' +
      (detail.skills?.length ? itemList(detail.skills) : '<p class="fine">No skills returned.</p>') + '</div></div>' +
      (detail.passives ? '<details class="mt"><summary>Allocated passives and quest bonuses</summary><p class="muted">' + e(detail.passives.hashes?.length ?? 0) + ' allocated passives</p>' +
        (detail.passives.quest_stats?.length ? '<ul class="mod-list">' + detail.passives.quest_stats.slice(0, 120).map(stat => '<li>' + e(stat) + '</li>').join('') + '</ul>' : '') +
        (Object.entries(detail.passives.specialisations ?? {}).map(([set, nodes]) => '<p class="fine">' + e(set + ' · ' + nodes.length + ' specialised nodes') + '</p>').join('')) + '</details>' : '') + '</div>' : '') + '</section>' : ''
  const leagues = data.leagues?.data.leagues
  const filters = data.filters?.data.filters
  const filter = data.filter?.data.filter
  return header + characterPanel + '<div class="two-cols equal mt">' +
    (status?.scopes.includes('account:leagues') ? '<section class="panel">' + panelTitle('map', 'Available leagues', action(leagues ? 'Refresh leagues' : 'Load leagues', 'account:leagues')) +
      (data.leagues ? checked(data.leagues.checked_at) : '') + (leagues ? (leagues.length ? '<ul class="intelligence-list">' + leagues.map(row => '<li><b>' + e(row.name ?? row.id) + '</b><small>' +
        e(row.rules?.map(rule => rule.name).join(' · ') || row.description || '') + '</small></li>').join('') + '</ul>' : '<p class="muted">GGG returned no leagues.</p>') : '') + '</section>' : '') +
    (status?.scopes.includes('account:item_filter') ? '<section class="panel">' + panelTitle('journal', 'Online PoE2 filters', action(filters ? 'Refresh filters' : 'Load filters', 'account:filters')) +
      (data.filters ? checked(data.filters.checked_at) : '') + (filters?.length ? '<label class="field" for="account-filter">Inspect a filter</label><select id="account-filter"' + wait + '><option value="">Choose filter</option>' +
        filters.map(row => '<option value="' + e(row.id) + '"' + (row.id === account.filter ? ' selected' : '') + '>' + e(row.filter_name) + '</option>').join('') + '</select>' : filters ? '<p class="muted">No online PoE2 filters on this account.</p>' : '') +
      (filter && account.filter ? '<h3 class="mt">' + e(filter.filter_name) + '</h3><p class="muted">' + e([filter.version, filter.public ? 'Public' : 'Private', filter.validation ? filter.validation.valid ? 'Valid for ' + (filter.validation.version || 'reported patch') : 'GGG reports validation issues' : '', filter.description].filter(Boolean).join(' · ')) + '</p>' +
       (filter.filter ? '<div class="actions controls"><button type="button" class="button" data-action="copy-account-filter">' + icon('copy', 14) + 'Copy filter</button></div><details class="mt"><summary>Filter text</summary><textarea readonly aria-label="Filter text" rows="8">' + e(filter.filter) + '</textarea></details>' : '') : '') + '</section>' : '') + '</div>'
}

export function accountPage() {
  return title('PoE2 Account', 'Review your connected characters, gear, and leagues.') + '<div id="account-panel">' + accountPanel() + '</div>'
}
