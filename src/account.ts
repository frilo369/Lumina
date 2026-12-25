import { invoke } from '@tauri-apps/api/core'

type Status = {
  configured: boolean
  pending: boolean
  scopes: string[]
  client_id?: string | null
  callback_port?: number
  redirect_uri?: string
  from_env?: boolean
}
interface Character { id: string; name: string; class: string; league?: string; level: number; current?: boolean; deleted?: boolean; expired?: boolean }
interface Property { name: string; values: [string, number][]; displayMode?: number }
interface AccountItem {
  inventoryId?: string; name?: string; typeLine?: string; baseType?: string; rarity?: string; ilvl?: number; corrupted?: boolean;
  properties?: Property[]; requirements?: Property[]; grantedSkills?: Property[];
  implicitMods?: ({ description: string } | string)[]; explicitMods?: ({ description: string } | string)[];
  fracturedMods?: ({ description: string } | string)[]; desecratedMods?: ({ description: string } | string)[];
  craftedMods?: ({ description: string } | string)[]; mutatedMods?: ({ description: string } | string)[];
  runeMods?: string[]; enchantMods?: string[]; bondedMods?: string[]; socketedItems?: AccountItem[]
}
interface CharacterDetail extends Character {
  experience?: number; equipment?: AccountItem[]; skills?: AccountItem[]; jewels?: AccountItem[];
  passives?: { hashes?: number[]; specialisations?: Record<string, number[]>; quest_stats?: string[] }; metadata?: { version?: string }
}
interface AccountFilter { id: string; filter_name: string; description?: string; version?: string; public?: boolean; filter?: string; validation?: { valid: boolean; version?: string } }
type AccountData = {
  profile: { name: string; locale?: string }
  characters: { characters: Character[] }
  character: { character: CharacterDetail }
  leagues: { leagues: { id: string; name?: string; description?: string; rules?: { name: string }[] }[] }
  filters: { filters: AccountFilter[] }
  filter: { filter: AccountFilter }
}
export type Section = keyof AccountData
type Snapshot<T> = { checked_at: number; data: T }
type Data = { [K in Section]?: Snapshot<AccountData[K]> }

export const account = {
  status: undefined as Status | undefined,
  data: {} as Data,
  busy: '', error: '', character: '', filter: '', includeFilters: false,
}
let revision = 0
let statusRevision = 0
let saving = false

export async function readAccountStatus(): Promise<boolean> {
  if (account.busy || saving) return false
  const applied = await refreshStatus()
  if (applied) account.error = ''
  return applied
}

async function refreshStatus(): Promise<boolean> {
  const token = revision
  const read = ++statusRevision
  try {
    const status = await invoke<Status>('account_status')
    if (token === revision && read === statusRevision) {
      applyStatus(status)
      return true
    }
    return false
  } catch (error) {
    if (token === revision && read === statusRevision) throw error
    return false
  }
}

function applyStatus(status: Status) {
  if (!Array.isArray(status?.scopes)) throw new Error('Account status is unavailable. Reopen the account page to try again.')
  account.status = status
  if (!status.scopes.length && !status.pending) clearAccountData()
}

export async function saveAccountConfig(clientId: string, port?: number) {
  if (saving) throw new Error('OAuth settings are already being saved.')
  if (account.busy || account.status?.pending) {
    throw new Error('Cancel or finish the active sign-in before changing OAuth settings.')
  }
  ++revision
  saving = true
  try {
    applyStatus(await invoke<Status>('account_save_config', { clientId, port }))
    account.error = ''
  } finally {
    saving = false
  }
}

function clearAccountData() {
  account.data = {}
  account.character = ''
  account.filter = ''
}

async function request<K extends Section>(section: K, refresh: boolean, name?: string) {
  const token = revision
  const snapshot = await invoke<Data[K]>('account_read', { section, name, refresh })
  if (token !== revision) return
  account.data[section] = snapshot
}

async function loadCharacters(refresh: boolean) {
  const token = revision
  await request('characters', refresh)
  if (token !== revision) return
  const rows = account.data.characters?.data.characters ?? []
  const selected = rows.find(row => row.name === account.character && !row.deleted)
    ?? rows.find(row => row.current && !row.deleted) ?? rows.find(row => !row.deleted)
  if (!selected) { account.character = ''; account.data.character = undefined; return }
  if (account.character !== selected.name) account.data.character = undefined
  account.character = selected.name
  await request('character', refresh, selected.name)
}

export async function accountAction(action: string, refresh: () => void, selection?: string) {
  if (saving) return
  if (action === 'disconnect') {
    if (account.busy === 'Disconnecting…') return
    ++revision
    clearAccountData()
    account.busy = 'Disconnecting…'
    account.error = ''
    if (account.status) account.status = { ...account.status, pending: false, scopes: [] }
    refresh()
    try { await invoke('account_disconnect') }
    catch (error) {
      account.error = String(error)
      await refreshStatus().catch(() => undefined)
    }
    finally { account.busy = ''; refresh() }
    return
  }
  if (account.busy) return
  const token = ++revision
  account.busy = action === 'connect' ? 'Waiting for authorization in your browser…' : 'Checking with GGG…'
  account.error = ''
  refresh()
  try {
    if (action === 'connect') {
      const status = await invoke<Status>('account_connect', { filters: account.includeFilters })
      if (token !== revision) return
      clearAccountData()
      applyStatus(status)
      account.busy = 'Loading your PoE2 character…'
      refresh()
    }
    if (action === 'connect' || action === 'refresh') {
      const scopes = account.status?.scopes ?? []
      const refreshData = action === 'refresh'
      if (scopes.includes('account:profile')) await request('profile', refreshData).catch(error => { if (token === revision) account.error = String(error) })
      if (token === revision && scopes.includes('account:characters')) await loadCharacters(refreshData)
      if (token === revision && account.error) await refreshStatus()
    }
    if (action === 'character' && selection) {
      if (account.character !== selection) account.data.character = undefined
      account.character = selection
      await request('character', false, selection)
    }
    if (action === 'leagues') await request('leagues', true)
    if (action === 'filters') {
      await request('filters', true)
      if (token === revision && !account.data.filters?.data.filters.some(row => row.id === account.filter)) {
        account.filter = ''
        account.data.filter = undefined
      }
    }
    if (action === 'filter' && selection) {
      if (account.filter !== selection) account.data.filter = undefined
      account.filter = selection
      await request('filter', false, selection)
    }
  } catch (error) {
    if (token !== revision) return
    account.error = String(error)
    await refreshStatus().catch(() => undefined)
  } finally {
    if (token === revision) { account.busy = ''; refresh() }
  }
}
