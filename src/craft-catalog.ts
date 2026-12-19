import type { CatalogEntry, CatalogPage, CatalogPoolRow } from './intelligence'

export type CraftAffixSide = 'prefix' | 'suffix'
export interface CraftCatalogInfo { patch: string; generated: string; records: number }
export interface CraftCatalogReader {
  catalogInfo(): Promise<CraftCatalogInfo>
  catalogBrowse(query: string, kind: string, offset: number): Promise<CatalogPage>
  catalogPool(id: string, level: number, side: CraftAffixSide): Promise<CatalogPoolRow[]>
}

export const catalogBasePage = 24
export const catalogAffixPage = 40
const catalogMaxOffset = 30_000
export const craftNativePoolCap = 600

export type WeightState = { kind: 'positive'; value: number } | { kind: 'zero' | 'unknown' }
export function catalogWeight(value: unknown): WeightState {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return { kind: 'unknown' }
  return value === 0 ? { kind: 'zero' } : { kind: 'positive', value }
}

export function catalogPoolCoverage(rows: CatalogPoolRow[]) {
  const counts = { positive: 0, zero: 0, unknown: 0, mayBeCapped: rows.length >= craftNativePoolCap }
  for (const row of rows) counts[catalogWeight(row.weight).kind]++
  return counts
}

export function filterCatalogPool(rows: CatalogPoolRow[], query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return terms.length ? rows.filter(row => {
    const candidate = [row.name, ...row.lines, ...row.groups].join(' ').toLowerCase()
    return terms.every(term => candidate.includes(term))
  }) : rows
}

const nativeBase = (entry: CatalogEntry) => entry.kind === 'base' && /^base:.{1,345}$/.test(entry.id)

export function createCraftCatalog(reader: CraftCatalogReader) {
  const state = {
    info: undefined as CraftCatalogInfo | undefined, infoError: false, infoBusy: false,
    query: '', searched: false, offset: 0, total: 0, bases: [] as CatalogEntry[],
    searchBusy: false, searchError: false, selected: undefined as CatalogEntry | undefined,
    level: 82, side: 'prefix' as CraftAffixSide, pool: undefined as CatalogPoolRow[] | undefined,
    poolBusy: false, poolError: '', filter: '', shown: catalogAffixPage,
  }
  let searchId = 0, poolId = 0
  async function loadInfo(update: () => void) {
    if (state.info || state.infoBusy) return
    state.infoBusy = true
    state.infoError = false
    try { state.info = await reader.catalogInfo() }
    catch { state.infoError = true }
    finally { state.infoBusy = false; update() }
  }

  async function browse(query: string, offset: number, update: () => void) {
    // Native bounds the UTF-8 query and offset as well.
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > catalogMaxOffset) return
    const revision = ++searchId
    ++poolId
    Object.assign(state, {
      query: Array.from(query.trim()).slice(0, 120).join(''), searched: true, offset, searchBusy: true, searchError: false,
      bases: [], total: 0, selected: undefined, pool: undefined, poolBusy: false, poolError: '', filter: '', shown: catalogAffixPage,
    })
    update()
    try {
      const page = await reader.catalogBrowse(state.query, 'base', offset)
      if (revision === searchId) Object.assign(state, { total: page.total, bases: page.rows.filter(nativeBase) })
    } catch { if (revision === searchId) state.searchError = true }
    finally {
      if (revision === searchId) {
        state.searchBusy = false
        update()
      }
    }
  }

  async function loadPool(id: string, level: number, side: string, update: () => void) {
    const base = state.bases.find(candidate => candidate.id === id)
    const validLevel = Number.isSafeInteger(level) && level >= 1 && level <= 100
    if (!base || !validLevel || (side !== 'prefix' && side !== 'suffix')) {
      ++poolId
      state.poolBusy = false
      state.pool = undefined
      state.poolError = 'Choose a listed base, a whole item level from 1 to 100, and prefixes or suffixes.'
      update()
      return
    }
    const revision = ++poolId
    Object.assign(state, {
      selected: base, level, side, pool: undefined, poolBusy: true, poolError: '', filter: '', shown: catalogAffixPage,
    })
    update()
    try {
      const rows = await reader.catalogPool(base.id, level, side)
      if (revision === poolId) state.pool = rows
    } catch {
      if (revision === poolId) state.poolError = 'The bundled catalog could not load this modifier pool. Try again.'
    } finally {
      if (revision === poolId) {
        state.poolBusy = false
        update()
      }
    }
  }

  function page(action: string, update: () => void) {
    if (state.searchBusy) return
    if (action === 'prev' && state.offset) return browse(state.query, Math.max(0, state.offset - catalogBasePage), update)
    if (action === 'next' && state.offset + catalogBasePage < state.total) return browse(state.query, state.offset + catalogBasePage, update)
    if (action === 'more' && state.pool) {
      state.shown += catalogAffixPage
      update()
    }
  }
  function applyFilter(filter: string, update: () => void) {
    state.filter = filter
    state.shown = catalogAffixPage
    update()
  }
  return { state, browse, loadInfo, loadPool, page, applyFilter }
}
