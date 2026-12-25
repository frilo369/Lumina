import { desktop, native } from './native'
import {
  buildCompassFromReport,
  getBuildCompass,
  pruneBuildCompassStore,
  removeBuildCompassSnapshot,
  renameBuildCompassSnapshot,
  saveBuildCompassSnapshot,
  setActiveBuildCompass,
  updateBuildCompassNotes,
} from './build-compass'
import { effectiveEconomySource, intel, isStale, itemQuantity, preferences, priceCategory, priceLookup, quoteFor, readPreferences, replacePreferences, savePreferences, type EconomySnapshot, type ItemMarket, type PobScenario, type PobSet, type PobValue } from './intelligence'
import { safeItem } from './ui'
import { loadItem, readItemMarket } from './item-insight'
import { plannerApi, type PlannerMeta, type PlannerOp, type PlannerOpened, type PlannerReport, type SyncedBuild } from './planner/api'
import { defaultBuildName, isPlannerReport, legacyBuildId, opLabel, planner, sourceLabel } from './planner/store'
import {
  baseScopeKey,
  comparisonTargetKey,
  invalidateWorkbenchBuild,
  matchingCachedResult,
  rememberWorkbenchSlot,
  resolveWorkbenchSlot,
  runWorkbenchPreview,
  storePreviewBase,
  storePreviewResult,
  workbenchBuild,
  type BuildComparisonSource,
} from './workbench-build'

let itemRequest = 0
let priceRevision = 0

let inspectedKey = ''
function itemKey(raw: string) { return [raw, preferences.proxy, preferences.league].join('\0') }

export async function enrichItem(raw: string, refresh: () => void) {
  const key = itemKey(raw)
  if (!raw || key === inspectedKey) return
  inspectedKey = key
  const token = ++itemRequest
  const previousPrice = priceRevision
  const result = await loadItem(raw, { proxy: preferences.proxy, league: preferences.league })
  if (token === itemRequest) {
    if (result && previousPrice !== priceRevision && intel.item?.raw === raw) result.market = intel.item.market
    intel.item = result
    refresh()
  }
}

export function invalidateItem() { inspectedKey = ''; itemRequest++; intel.item = undefined }

export async function refreshItemPrice(raw: string, refresh: () => void) {
  const item = safeItem(raw)
  const lookup = item && priceLookup(item)
  const proxy = effectiveEconomySource(preferences.proxy)
  if (!item || !lookup || !lookup.name || intel.itemPriceBusy) return
  const token = itemRequest
  let league = preferences.league
  const currentScope = () => token === itemRequest && proxy === effectiveEconomySource(preferences.proxy)
  const current = () => currentScope() && league === preferences.league
  const apply = (market: ItemMarket) => {
    if (!current()) return
    const previous = intel.item?.raw === raw ? intel.item : undefined
    priceRevision++
    inspectedKey = itemKey(raw)
    intel.item = { ...previous, raw, market }
  }
  intel.itemPriceBusy = true
  refresh()
  try {
    if (!league) {
      const leagues = await native.marketLeagues(proxy, true)
      if (!currentScope()) return
      league = preferences.league || leagues[0]?.id || ''
      if (league && !preferences.league) {
        const fresh = readPreferences()
        if (!fresh.league && effectiveEconomySource(fresh.proxy) === proxy) {
          replacePreferences({ ...fresh, league })
        }
      }
      intel.leagues = leagues
      inspectedKey = itemKey(raw)
    }
    apply(await readItemMarket(item, { proxy, league }, true))
  } catch (error) {
    apply({ status: 'unavailable', category: lookup.category, league, warning: String(error) })
  } finally {
    intel.itemPriceBusy = false
    refresh()
  }
}

let economyRequest = 0
export async function loadEconomy(online: boolean, refresh: () => void, select?: string) {
  if (intel.economyBusy && online) return
  const request = ++economyRequest
  const config = effectiveEconomySource(preferences.proxy)
  const category = preferences.category
  let changed = online
  if (online) {
    intel.economyBusy = true
    intel.economyError = ''
    refresh()
  }
  try {
    const leagues = await native.marketLeagues(config, online).catch(error => {
      if (online) throw error
      return []
    })
    if (request !== economyRequest || effectiveEconomySource(preferences.proxy) !== config || preferences.category !== category) return
    if (leagues.length || intel.leagues.length) {
      intel.leagues = leagues
      changed = true
    }
    let fetchPrices = online
    if (online) {
      if (!preferences.league) {
        const firstLeague = leagues[0]?.id ?? ''
        if (firstLeague) {
          const fresh = readPreferences()
          if (!fresh.league && effectiveEconomySource(fresh.proxy) === config) {
            replacePreferences({ ...fresh, league: firstLeague })
          }
          invalidateItem()
        }
      } else if (!leagues.some(row => row.id === preferences.league)) {
        fetchPrices = false
        intel.economyError = 'This league is absent from the current feed. Saved estimates remain available.'
      }
    }
    const league = preferences.league
    if (!league) return
    const data = await native.marketSnapshot(config, league, category, fetchPrices)
    if (request === economyRequest && effectiveEconomySource(preferences.proxy) === config && preferences.league === league && preferences.category === category) {
      intel.economy = data ?? undefined
      intel.selectedPrice = data?.quotes.some(row => row.id === (select ?? intel.selectedPrice)) ? select ?? intel.selectedPrice : ''
      if (online) invalidateItem()
      changed = true
    }
  } catch (error) {
    if (online && request === economyRequest && effectiveEconomySource(preferences.proxy) === config && preferences.category === category) intel.economyError = String(error)
  } finally {
    if (online) intel.economyBusy = false
    if (online || (changed && request === economyRequest)) refresh()
  }
}

export async function runPob(work: () => Promise<void>, refresh: () => void) {
  if (intel.characterBusy) return
  intel.characterBusy = true
  intel.characterError = ''
  refresh()
  try { await work() }
  catch (error) { intel.characterError = String(error instanceof Error ? error.message : error) }
  finally { intel.characterBusy = false; refresh() }
}

function resetCharacterViews() {
  intel.compare = undefined
  intel.compareBuild = undefined
  intel.comparisonSlot = ''
  intel.scenario = undefined
  intel.scenarioDrafts = {}
}

function mirrorLibrary() {
  preferences.characters = planner.metas.map(meta => ({ id: meta.id, name: meta.name }))
  if (preferences.character && !preferences.characters.some(row => row.id === preferences.character)) preferences.character = ''
}

function rememberMeta(meta: PlannerMeta) {
  const index = planner.metas.findIndex(row => row.id === meta.id)
  if (index >= 0) planner.metas[index] = meta
  else planner.metas.unshift(meta)
  if (planner.meta?.id === meta.id || !planner.meta) planner.meta = meta
  mirrorLibrary()
}

export async function refreshLibraryDiagnostics() {
  try {
    planner.issues = await plannerApi.diagnose()
  } catch {
    planner.issues = []
  }
}

let libraryLoad: Promise<void> | undefined
let libraryRevision = 0

/** Startup and navigation share a load. Restore needs a fresh migration of its own saved IDs. */
export function ensureLibrary(reload = false): Promise<void> {
  if (!reload && libraryLoad) return libraryLoad
  if (!reload && planner.listed) return Promise.resolve()
  planner.listed = false
  const revision = ++libraryRevision
  libraryLoad = loadLibrary(revision).finally(() => {
    if (revision === libraryRevision) libraryLoad = undefined
  })
  return libraryLoad
}

async function loadLibrary(revision: number) {
  const legacy = preferences.characters.filter(row => legacyBuildId(row.id))
  if (legacy.length) {
    // Older Lumina versions only read hash ids; keep their list so a downgrade can restore it.
    try { localStorage.setItem('lumina.planner.legacy-v1', JSON.stringify(legacy)) } catch { /* optional backup */ }
  }
  try {
    const metas = await plannerApi.list(legacy)
    if (revision !== libraryRevision) return libraryLoad
    const issues = await plannerApi.diagnose().catch(() => [])
    if (revision !== libraryRevision) return libraryLoad
    planner.metas = metas
    planner.issues = issues
    planner.listError = ''
  } catch (error) {
    if (revision !== libraryRevision) return libraryLoad
    planner.listError = String(error instanceof Error ? error.message : error)
    planner.issues = []
    throw error
  }
  planner.listed = true
  const beforeCharacter = preferences.character
  const beforeCharacters = JSON.stringify(preferences.characters)
  if (legacyBuildId(beforeCharacter)) preferences.character = planner.metas.find(meta => meta.legacy === beforeCharacter)?.id ?? ''
  mirrorLibrary()
  pruneBuildCompassStore(planner.metas.map(meta => meta.id), preferences.character)
  if (preferences.character !== beforeCharacter || JSON.stringify(preferences.characters) !== beforeCharacters) {
    savePreferences()
  }
}

export async function recoverDamagedMeta(id: string, name?: string) {
  const meta = await plannerApi.recoverMeta(id, name)
  rememberMeta(meta)
  await refreshLibraryDiagnostics()
  savePreferences()
  const opened = await plannerApi.open(meta.id)
  installOpened(opened)
  return opened
}

export async function quarantineCorruptDraft(id: string) {
  const meta = await plannerApi.quarantineDraft(id)
  if (meta) rememberMeta(meta)
  await refreshLibraryDiagnostics()
  savePreferences()
  const opened = await plannerApi.open(id)
  installOpened(opened, true)
  return opened
}

const compassNoteRequests = new Map<string, symbol>()

function loadCompassNotes(id: string) {
  if (!desktop) return
  const token = Symbol()
  compassNoteRequests.set(id, token)
  void plannerApi.notes(id).then(({ text }) => {
    if (compassNoteRequests.get(id) !== token) return
    updateBuildCompassNotes(id, text)
    window.dispatchEvent(new Event('lumina:compass-notes'))
  }).catch(() => { /* Opening a build does not depend on its cached note. */ }).finally(() => {
    if (compassNoteRequests.get(id) === token) compassNoteRequests.delete(id)
  })
}

function installOpened(opened: PlannerOpened, replaceNotes = false) {
  rememberMeta(opened.meta)
  planner.meta = opened.meta
  preferences.character = opened.meta.id
  intel.report = { id: opened.meta.id, data: opened.report }
  const { id, updated, dirty } = opened.meta
  const cached = getBuildCompass(id)
  const note = !replaceNotes && cached?.updatedAt === updated && cached.dirty === dirty ? cached.noteExcerpt : ''
  saveBuildCompassSnapshot(buildCompassFromReport(opened.meta, opened.report, note))
  if (!note) loadCompassNotes(id)
  planner.syncMode = 'new'
  if (planner.syncNotice && planner.syncNotice.buildId !== opened.meta.id) {
    planner.syncNotice = undefined
  }
  resetCharacterViews()
}

function summarizeSync(synced: SyncedBuild, wasUpdate: boolean): string {
  const { opened, previous_version, summary } = synced
  const meta = opened.meta
  const base = summary
    ? [
        wasUpdate ? 'Updated' : 'Synced',
        meta.name,
        `(${[
          meta.level ? 'Lv. ' + meta.level : '',
          meta.ascendancy && meta.ascendancy !== 'None' ? meta.ascendancy : meta.class,
          summary.equipped + ' items',
          summary.skill_groups + ' skills',
          summary.passives + ' passives',
        ].filter(Boolean).join(' · ')})`,
      ].join(' ')
    : (wasUpdate ? 'Updated ' : 'Synced ') + meta.name +
      (meta.source ? ' from ' + sourceLabel(meta.source) : '')
  return previous_version
    ? base + '. Saved a "Before sync" snapshot so you can compare or restore anytime.'
    : base + '.'
}

function applySyncedResult(synced: SyncedBuild, wasUpdate: boolean) {
  installOpened(synced.opened, wasUpdate)
  invalidateWorkbenchBuild(synced.opened.meta.id)
  planner.syncNotice = {
    buildId: synced.opened.meta.id,
    text: summarizeSync(synced, wasUpdate),
    previousVersion: synced.previous_version,
  }
  savePreferences()
}

export async function syncFromAccount(character: string, targetId?: string, refresh = true) {
  await ensureLibrary()
  const synced = await plannerApi.syncAccount(character, targetId, refresh)
  applySyncedResult(synced, Boolean(targetId))
  return synced
}

export async function importFromPobFile(path: string, targetId?: string, name?: string) {
  await ensureLibrary()
  const synced = await plannerApi.importPobFile(path, targetId, name)
  applySyncedResult(synced, Boolean(targetId))
  return synced
}

export async function resyncCurrentBuild() {
  await ensureLibrary()
  const id = preferences.character
  if (!id) throw new Error('Open a linked build first.')
  const synced = await plannerApi.syncSource(id)
  applySyncedResult(synced, true)
  return synced
}

export async function importOrUpdateText(text: string, name = '', targetId?: string) {
  await ensureLibrary()
  const trimmedName = name.trim()
  let synced = await plannerApi.importSync(text, trimmedName, targetId)
  if (!targetId && !trimmedName && !synced.summary && synced.opened.meta.name === 'Imported build') {
    const derived = defaultBuildName(synced.opened.meta)
    if (derived && derived !== synced.opened.meta.name) {
      const renamed = await plannerApi.rename(synced.opened.meta.id, derived)
      if (renamed) synced = { ...synced, opened: { ...synced.opened, meta: { ...synced.opened.meta, name: renamed.name } } }
    }
  }
  applySyncedResult(synced, Boolean(targetId))
  return synced
}

let pobScanSerial = 0
export async function scanLocalPobBuilds(refresh: () => void) {
  const token = ++pobScanSerial
  planner.pobFilesBusy = true
  planner.pobFilesError = ''
  refresh()
  try {
    const files = await plannerApi.scanPobBuilds()
    if (token !== pobScanSerial) return
    planner.pobFiles = files
    planner.pobFilesLoaded = true
  } catch (error) {
    if (token !== pobScanSerial) return
    planner.pobFilesError = String(error instanceof Error ? error.message : error)
  } finally {
    if (token === pobScanSerial) {
      planner.pobFilesBusy = false
      refresh()
    }
  }
}

export async function importCharacter(text: string, name = '') {
  await ensureLibrary()
  const meta = await plannerApi.import(text, name.trim() || 'Imported build')
  const opened = await plannerApi.open(meta.id)
  if (!name.trim()) {
    const named = await plannerApi.rename(meta.id, defaultBuildName(opened.meta))
    if (named) opened.meta = { ...opened.meta, name: named.name }
  }
  installOpened(opened)
  savePreferences()
}

export async function createCharacter(data: FormData) {
  await ensureLibrary()
  const characterClass = String(data.get('class') ?? '')
  const level = Number(data.get('level'))
  const name = String(data.get('name') ?? '').trim() || characterClass + ' · Lv. ' + level
  installOpened(await plannerApi.create(characterClass, level, name))
  savePreferences()
}

/** Saves the previewed change as a new library build, leaving the current build untouched. */
export async function saveVariant(name: string) {
  const preview = intel.scenario
  if (!preview || preview.id !== preferences.character) throw new Error('Preview a change first.')
  if (!name.trim()) throw new Error('Enter a name for this variant.')
  const copy = await plannerApi.duplicate(preview.id, name.trim())
  if (!copy) throw new Error('Could not copy this build.')
  installOpened(await plannerApi.open(copy.id))
  const report = await plannerApi.apply(copy.id, [preview.change], opLabel(preview.change, preview.data))
  installReport(copy.id, report)
  await saveBuild(copy.id)
  savePreferences()
}

export async function readCharacter() {
  await ensureLibrary()
  const id = preferences.character
  if (!id || intel.report?.id === id) return
  const opened = await plannerApi.open(id)
  if (preferences.character === id) {
    installOpened(opened)
    if (opened.restarted) planner.notice = 'The PoB2 engine restarted. Earlier undo steps are no longer available.'
  }
}

function installReport(id: string, report: PlannerReport) {
  if (preferences.character !== id) return
  intel.report = { id, data: report }
  const dirty = report.clean !== true
  if (planner.meta?.id === id) planner.meta = { ...planner.meta, dirty }
  const idx = planner.metas.findIndex(row => row.id === id)
  if (idx >= 0) planner.metas[idx] = { ...planner.metas[idx], dirty }
  const meta = planner.metas[idx] ?? (planner.meta?.id === id ? planner.meta : undefined)
  if (meta) saveBuildCompassSnapshot(buildCompassFromReport(meta, report, getBuildCompass(id)?.noteExcerpt))
  invalidateWorkbenchBuild(id)
  if (report.restarted) planner.notice = 'The PoB2 engine restarted. Earlier undo steps are no longer available.'
}

/** Commits planner operations to the open build as one undo step. */
export async function applyOps(ops: PlannerOp[], label?: string) {
  const id = preferences.character
  const report = currentPlannerReport()
  if (!id || !report) throw new Error('Open a build first.')
  installReport(id, await plannerApi.apply(id, ops, label ?? opLabel(ops[0], report)))
  const notes = ops.findLast(op => op.kind === 'notes')
  if (notes?.kind === 'notes') {
    compassNoteRequests.delete(id)
    updateBuildCompassNotes(id, notes.text)
  }
  intel.scenario = undefined
}

/** Commits the previewed what-if change to the build. */
export async function applyScenario() {
  const preview = intel.scenario
  if (!preview || preview.id !== preferences.character) throw new Error('Preview a change first.')
  await applyOps([preview.change], opLabel(preview.change, currentPlannerReport()))
}

export async function stepHistory(redo: boolean, steps = 1) {
  const id = preferences.character
  const report = currentPlannerReport()
  if (!id || !report || !(redo ? report.history.redo : report.history.undo).length) return ''
  const count = !redo && steps > 1 ? Math.min(steps, report.history.undo.length) : undefined
  const result = await plannerApi.history(id, redo, count)
  installReport(id, result)
  if (preferences.character === id) {
    updateBuildCompassNotes(id, '')
    loadCompassNotes(id)
  }
  intel.scenario = undefined
  return result.label ?? ''
}

export async function saveBuild(id = preferences.character) {
  if (!id) throw new Error('Open a build first.')
  const report = preferences.character === id ? currentPlannerReport() : undefined
  const meta = await plannerApi.save(id)
  rememberMeta(meta)
  if (preferences.character === id) planner.meta = meta
  invalidateWorkbenchBuild(id)
  if (report) {
    report.history.original = { ...report.stats }
    saveBuildCompassSnapshot(buildCompassFromReport(meta, report, getBuildCompass(id)?.noteExcerpt))
  }
}

export async function discardBuild() {
  const id = preferences.character
  if (!id) throw new Error('Open a build first.')
  invalidateWorkbenchBuild(id)
  installOpened(await plannerApi.discard(id), true)
}

export async function saveBuildVersion(label: string) {
  const id = preferences.character
  if (!id) throw new Error('Open a build first.')
  rememberMeta((await plannerApi.saveVersion(id, label.trim() || 'Version')).meta)
  planner.versionLabel = ''
}

export async function restoreBuildVersion(version: string) {
  const id = preferences.character
  if (!id) throw new Error('Open a build first.')
  invalidateWorkbenchBuild(id)
  installOpened(await plannerApi.restoreVersion(id, version), true)
}

export async function deleteBuildVersion(version: string) {
  const id = preferences.character
  if (!id) throw new Error('Open a build first.')
  rememberMeta((await plannerApi.deleteVersion(id, version)).meta)
}

export async function renameBuild(id: string, name: string) {
  const meta = await plannerApi.rename(id, name)
  if (meta) {
    rememberMeta(meta)
    renameBuildCompassSnapshot(id, meta.name)
  }
  savePreferences()
}

export async function duplicateBuild(id: string) {
  const copy = await plannerApi.duplicate(id)
  if (!copy) throw new Error('Could not copy this build.')
  installOpened(await plannerApi.open(copy.id))
  savePreferences()
  return copy.name
}

export async function deleteBuild(id: string) {
  await plannerApi.remove(id)
  compassNoteRequests.delete(id)
  removeBuildCompassSnapshot(id)
  const index = planner.metas.findIndex(row => row.id === id)
  if (index >= 0) planner.metas.splice(index, 1)
  if (planner.meta?.id === id) planner.meta = undefined
  if (planner.syncNotice?.buildId === id) planner.syncNotice = undefined
  if (intel.report?.id === id) intel.report = undefined
  mirrorLibrary()
  if (preferences.character === id || !preferences.character) preferences.character = planner.metas[Math.min(Math.max(index, 0), planner.metas.length - 1)]?.id ?? ''
  setActiveBuildCompass(preferences.character)
  invalidateWorkbenchBuild(id)
  resetCharacterViews()
  savePreferences()
}

export function currentPlannerReport(): PlannerReport | undefined {
  const report = intel.report?.id === preferences.character ? intel.report.data : undefined
  return isPlannerReport(report) ? report : undefined
}

export async function compareCharacter(raw: string, slot: string) {
  const id = preferences.character
  if (!id || !slot || !raw) throw new Error('Choose a character and equipment slot first.')
  const item = safeItem(raw)
  if (!item || item.flags.includes('Unidentified')) throw new Error('Identify the candidate before comparing it in PoB2.')
  const data = await native.calculatePob(id, raw, slot)
  if (preferences.character === id) intel.compare = { id, raw, slot, data }
}

export async function compareSavedBuild(otherId: string) {
  const id = preferences.character
  if (!id || !otherId || id === otherId) throw new Error('Choose a different saved build to compare.')
  const data = await native.calculatePob(otherId)
  if (preferences.character === id) intel.compareBuild = { id, otherId, kind: 'saved-build', data }
}

/**
 * Read-only comparison of the currently open build against its own last save (`current.xml`)
 * or a named saved version (`versions/<id>.xml`). Never mutates draft, undo, loadout or versions.
 */
export async function compareSelfSnapshot(target: 'saved' | 'version', versionId?: string, label?: string) {
  const id = preferences.character
  if (!id) throw new Error('Open a build first.')
  if (target === 'version' && !versionId) throw new Error('Choose a saved version first.')
  const data = await plannerApi.compareSnapshot(id, target, versionId)
  if (preferences.character === id) {
    intel.compareBuild = {
      id,
      otherId: target === 'saved' ? '__last_save__' : 'version:' + versionId,
      kind: target === 'saved' ? 'last-save' : 'version',
      versionId,
      name: label ?? (target === 'saved' ? 'Last save' : 'Saved version'),
      data,
    }
  }
}

/**
 * Loads the selected build's base snapshot (for slots, active loadout and draft status) and
 * calculates the inspected item swap in the chosen slot as a pure read-only operation.
 * Stale responses from earlier targets never take over the screen.
 */
export function syncWorkbenchBuildPreview(
  raw: string,
  refresh: () => void,
  opts?: { buildId?: string; source?: BuildComparisonSource; slot?: string; force?: boolean },
) {
  const buildId = opts?.buildId ?? preferences.character
  const source = opts?.source ?? workbenchBuild.source
  const item = safeItem(raw)
  if (!buildId) return

  const cachedBase = workbenchBuild.bases.get(baseScopeKey(buildId, source))
  const resolvedSlot = item && cachedBase
    ? resolveWorkbenchSlot(item, cachedBase.report.slots, buildId, opts?.slot)
    : (opts?.slot ?? '')

  // If we already have both base and matching cached swap result and not forcing, nothing to run.
  if (!opts?.force && cachedBase && item && !item.flags.includes('Unidentified') && resolvedSlot) {
    const existing = matchingCachedResult({
      itemRaw: item.raw,
      buildId,
      source: cachedBase.sourceUsed,
      slot: resolvedSlot,
      revision: cachedBase.revision,
      loadout: cachedBase.report.loadout,
    })
    if (existing) {
      rememberWorkbenchSlot(buildId, item.itemClass, resolvedSlot)
      intel.comparisonSlot = resolvedSlot
      workbenchBuild.error = ''
      refresh()
      return
    }
  }

  const requestScope = JSON.stringify([buildId, source, resolvedSlot, item ? item.raw : ''])
  void runWorkbenchPreview(requestScope, async serial => {
    await ensureLibrary()
    if (serial !== workbenchBuild.serial) return
    let base = workbenchBuild.bases.get(baseScopeKey(buildId, source))
    if (!base || opts?.force) {
      const baseRes = await plannerApi.gearPreview(buildId, source)
      if (serial !== workbenchBuild.serial) return
      base = storePreviewBase(buildId, source, baseRes)
    }
    if (!item || item.flags.includes('Unidentified')) return
    const slot = resolveWorkbenchSlot(item, base.report.slots, buildId, opts?.slot)
    if (!slot) return
    rememberWorkbenchSlot(buildId, item.itemClass, slot)
    intel.comparisonSlot = slot

    const key = comparisonTargetKey({
      itemRaw: item.raw,
      buildId,
      source: base.sourceUsed,
      slot,
      revision: base.revision,
      loadout: base.report.loadout,
    })
    if (!opts?.force && matchingCachedResult({
      itemRaw: item.raw,
      buildId,
      source: base.sourceUsed,
      slot,
      revision: base.revision,
      loadout: base.report.loadout,
    })) {
      return
    }

    const previewRes = await plannerApi.gearPreview(buildId, base.sourceUsed, item.raw, slot)
    if (serial !== workbenchBuild.serial) return
    // Cache under the exact revision & target it was calculated for, even if user moved on.
    const actualKey = comparisonTargetKey({
      itemRaw: item.raw,
      buildId,
      source: previewRes.source_used,
      slot,
      revision: previewRes.revision,
      loadout: previewRes.report.loadout,
    })
    storePreviewBase(buildId, source, {
      ...previewRes,
      report: { ...previewRes.report, replacement: undefined, comparison_base: undefined, pre_equip_shortfalls: undefined, unsupported: undefined },
    })
    storePreviewResult({
      key: actualKey,
      itemRaw: item.raw,
      buildId,
      sourceRequested: source,
      sourceUsed: previewRes.source_used,
      hasDraft: previewRes.has_draft,
      sameAsSaved: previewRes.same_as_saved,
      slot,
      revision: previewRes.revision,
      loadout: previewRes.report.loadout,
      report: previewRes.report,
    })
    if (key !== actualKey) workbenchBuild.error = ''
  }, refresh)
}

/**
 * Evaluates a batch of candidate items (e.g., saved goal candidates when reopening a goal)
 * sequentially against the active build/source/slot, skipping any already cached.
 */
export function syncGoalCandidatesPreview(
  raws: readonly string[],
  refresh: () => void,
  opts?: { buildId?: string; source?: BuildComparisonSource; slot?: string },
) {
  const buildId = opts?.buildId ?? preferences.character
  const source = opts?.source ?? workbenchBuild.source
  if (!buildId) return
  const uniqueRaws = [...new Set(raws.filter(r => Boolean(safeItem(r))))]
  if (!uniqueRaws.length) return

  const cachedBase = workbenchBuild.bases.get(baseScopeKey(buildId, source))
  if (cachedBase && opts?.slot) {
    const allCached = uniqueRaws.every(raw => Boolean(matchingCachedResult({
      itemRaw: raw,
      buildId,
      source: cachedBase.sourceUsed,
      slot: opts.slot!,
      revision: cachedBase.revision,
      loadout: cachedBase.report.loadout,
    })))
    if (allCached) return
  }

  const requestScope = JSON.stringify(['goal-batch', buildId, source, opts?.slot ?? '', uniqueRaws.length])
  void runWorkbenchPreview(requestScope, async serial => {
    await ensureLibrary()
    if (serial !== workbenchBuild.serial) return
    let base = workbenchBuild.bases.get(baseScopeKey(buildId, source))
    if (!base) {
      const baseRes = await plannerApi.gearPreview(buildId, source)
      if (serial !== workbenchBuild.serial) return
      base = storePreviewBase(buildId, source, baseRes)
      refresh()
    }
    for (const raw of uniqueRaws) {
      if (serial !== workbenchBuild.serial) return
      const item = safeItem(raw)
      if (!item || item.flags.includes('Unidentified')) continue
      const slot = resolveWorkbenchSlot(item, base.report.slots, buildId, opts?.slot)
      if (!slot) continue
      if (matchingCachedResult({
        itemRaw: item.raw,
        buildId,
        source: base.sourceUsed,
        slot,
        revision: base.revision,
        loadout: base.report.loadout,
      })) continue
      const previewRes = await plannerApi.gearPreview(buildId, base.sourceUsed, item.raw, slot)
      if (serial !== workbenchBuild.serial) return
      const actualKey = comparisonTargetKey({
        itemRaw: item.raw,
        buildId,
        source: previewRes.source_used,
        slot,
        revision: previewRes.revision,
        loadout: previewRes.report.loadout,
      })
      base = storePreviewBase(buildId, source, {
        ...previewRes,
        report: { ...previewRes.report, replacement: undefined, comparison_base: undefined, pre_equip_shortfalls: undefined, unsupported: undefined },
      })
      storePreviewResult({
        key: actualKey,
        itemRaw: item.raw,
        buildId,
        sourceRequested: source,
        sourceUsed: previewRes.source_used,
        hasDraft: previewRes.has_draft,
        sameAsSaved: previewRes.same_as_saved,
        slot,
        revision: previewRes.revision,
        loadout: previewRes.report.loadout,
        report: previewRes.report,
      })
      refresh()
    }
  }, refresh)
}

/**
 * Resolves the actual current draft target (equipment, active loadout, and pre-equip check)
 * before confirming "Try in Planner draft", even when the player previewed against Last save.
 * Strictly read-only: leaves both `current.xml` and `draft.xml` untouched.
 */
export async function resolveDraftApplyTarget(buildId: string, itemRaw: string, slot: string) {
  await ensureLibrary()
  const previewRes = await plannerApi.gearPreview(buildId, 'draft', itemRaw, slot)
  storePreviewBase(buildId, 'draft', {
    ...previewRes,
    report: { ...previewRes.report, replacement: undefined, comparison_base: undefined, pre_equip_shortfalls: undefined, unsupported: undefined },
  })
  const key = comparisonTargetKey({
    itemRaw,
    buildId,
    source: previewRes.source_used,
    slot,
    revision: previewRes.revision,
    loadout: previewRes.report.loadout,
  })
  storePreviewResult({
    key,
    itemRaw,
    buildId,
    sourceRequested: 'draft',
    sourceUsed: previewRes.source_used,
    hasDraft: previewRes.has_draft,
    sameAsSaved: previewRes.same_as_saved,
    slot,
    revision: previewRes.revision,
    loadout: previewRes.report.loadout,
    report: previewRes.report,
  })
  const live = preferences.character === buildId ? currentPlannerReport() : undefined
  const loadout = live?.character?.loadout || live?.loadout || previewRes.report.loadout
  return {
    report: {
      ...previewRes.report,
      equipment: live ? live.equipment : previewRes.report.equipment,
      slots: live ? live.slots : previewRes.report.slots,
      loadout,
      character: live?.character,
    },
    hasDraft: previewRes.has_draft || Boolean(live && planner.meta?.dirty),
  }
}

/**
 * Applies a Workbench candidate to the target build's live Planner draft as one undoable edit.
 * Leaves the build's last saved file (`current.xml`) completely untouched.
 */
export async function applyWorkbenchCandidateToDraft(raw: string, buildId: string, slot: string) {
  const item = safeItem(raw)
  if (!item || item.flags.includes('Unidentified')) throw new Error('Choose an identified item first.')
  if (!buildId || !slot) throw new Error('Choose a target build and equipment slot first.')
  await ensureLibrary()
  if (preferences.character !== buildId || !currentPlannerReport()) {
    preferences.character = buildId
    savePreferences()
    const opened = await plannerApi.open(buildId)
    installOpened(opened)
  }
  const beforeIds = new Set(currentPlannerReport()?.items.map(row => row.id) ?? [])
  const label = 'Try ' + item.name + ' · ' + slot
  await applyOps([{ kind: 'add_item', text: item.raw, slot }], label)
  const after = currentPlannerReport()
  const added = after?.items.find(row => !beforeIds.has(row.id))
  return { addedId: added?.id ?? 0, report: after }
}

export async function simulateCharacter(data: FormData) {
  const id = preferences.character
  if (!id) throw new Error('Choose a character build.')
  const kind = data.get('kind')
  let scenario: PobScenario
  if (kind === 'gem') {
    const [group, index] = String(data.get('gem')).split(':').map(Number)
    scenario = { kind, group, index, level: Number(data.get('level')), quality: Number(data.get('quality')), enabled: data.has('enabled') }
  } else if (kind === 'passive') {
    scenario = { kind, node: Number(data.get('node')), allocate: data.get('operation') === 'allocate' }
  } else if (kind === 'config') {
    scenario = { kind: 'config', enemy: String(data.get('enemy')), power: data.has('power'), frenzy: data.has('frenzy'), endurance: data.has('endurance') }
  } else if (kind === 'settings') {
    const report = intel.report?.id === id ? intel.report.data : undefined
    const setting = report?.settings.find(option => option.key === data.get('setting'))
    if (!setting) throw new Error('Choose a configuration option.')
    const raw = String(data.get('value') ?? '')
    let value: PobValue | undefined
    if (raw !== '') {
      if (setting.kind === 'list') value = setting.choices?.[Number(raw)]?.value
      else if (setting.kind === 'check') value = raw === 'on'
      else value = setting.kind === 'text' ? raw : Number(raw)
    }
    scenario = { kind, changes: [{ key: setting.key, value }] }
  } else if (kind === 'set') {
    scenario = { kind, section: String(data.get('section')) as PobSet, id: Number(data.get('set')) }
  } else if (kind === 'skill') {
    scenario = { kind, group: Number(data.get('group')) }
  } else if (kind === 'add_gem') {
    scenario = { kind, id: String(data.get('gem-id') ?? ''), group: Number(data.get('group')) || undefined,
      level: Number(data.get('level')), quality: Number(data.get('quality')) }
  } else if (kind === 'ascendancy') {
    scenario = { kind, id: Number(data.get('ascendancy')) }
  } else if (kind === 'gear') {
    const item = safeItem(String(data.get('item') ?? ''))
    if (!item || item.flags.includes('Unidentified')) throw new Error('Paste an identified item copied from PoE2.')
    scenario = { kind, slot: String(data.get('slot') ?? ''), item: item.raw }
  } else if (kind === 'level') {
    scenario = { kind, level: Number(data.get('level')) }
  } else {
    throw new Error('Choose a what-if change.')
  }
  intel.scenarioDrafts = { ...intel.scenarioDrafts, [scenario.kind]: scenario }
  intel.scenario = undefined
  const base = currentPlannerReport()
  if (!base) throw new Error('Open the build first.')
  const preview = await plannerApi.preview(id, scenario)
  if (preferences.character === id) intel.scenario = { id, change: scenario, data: { ...base,
    replacement: preview.replacement ?? preview.stats, comparison_base: preview.comparison_base ?? base.stats,
    pre_equip_shortfalls: preview.pre_equip_shortfalls, unsupported: preview.unsupported } }
}

export async function priceBuild() {
  const { character, league } = preferences
  const proxy = effectiveEconomySource(preferences.proxy)
  const report = intel.report?.id === character ? intel.report?.data : undefined
  if (!report || !league) return 'Select a character and load prices for its league in Exchange.'
  const pricedSlots = report.equipment.filter(row => row.rarity.toLowerCase() === 'unique')
  const byCategory = new Map<string, Promise<EconomySnapshot | null>>()
  const totals = new Map<string, number>()
  let counted = 0
  const now = Date.now()
  for (const gear of pricedSlots) {
    const match = ['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueCharms', 'UniqueJewels', 'UniqueSanctumRelics', 'UniqueTablets']
    for (const category of match) {
      let load = byCategory.get(category)
      if (!load) {
        load = native.marketSnapshot(proxy, league, category, false).catch(() => null)
        byCategory.set(category, load)
      }
      const snapshot = await load
      if (!snapshot || isStale(snapshot, now)) continue
      const estimate = quoteFor({ name: gear.name, base: gear.base, rarity: 'Unique', flags: gear.corrupted ? ['Corrupted'] : [] }, snapshot)
      if (!estimate) continue
      totals.set(snapshot.primary_name, (totals.get(snapshot.primary_name) ?? 0) + estimate.quote.price)
      counted++
      break
    }
  }
  if (character !== preferences.character || proxy !== effectiveEconomySource(preferences.proxy) || league !== preferences.league) {
    return 'The character or market changed. Estimate the build again.'
  }
  if (!counted) return 'No fresh, exact prices for this build’s equipped items in the saved league snapshots.'
  return { totals, detail: ' across ' + counted + ' of ' + report.equipment.length + ' equipped items in ' + league + '. Partial market estimate.' }
}
