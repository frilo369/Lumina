/** Offline, read-only audit of EE2 English parser examples against Lumina's active Trade2 dictionary.
 * Pass the path to an EE2 v1.0.104 checkout. Read fixture strings without running upstream code.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { itemIdentity, parseItem } from '../src/items'
import { applyPriceCheckDraftControl, buildPriceCheckDraft, compilePriceCheckQuery, type PriceCheckDraft } from '../src/trade-search'
import { draftProblem } from '../src/price-desk'
import { matchItemModifiers } from '../src/trade-stats'
import listingPhrases from '../src/listing-phrases.json'
import data from '../src/trade-stats-data.json'

const root = process.argv[2]
assert.ok(root, 'Pass the path to an Exiled Exchange 2 v1.0.104 checkout')
const fixtures = readFileSync(join(root, 'renderer/specs/Parser/items.ts'), 'utf8')
const origins = { explicit: 'e', implicit: 'i', fractured: 'f', crafted: 'c', enchant: 'n',
  desecrated: 'd', rune: 'r', sanctum: 's', skill: 'k' }
const valid = new Set(data.pseudo.map(([id]) => id))
for (const [, suffix, mask] of data.stats) {
  for (const [pool, code] of Object.entries(origins)) {
    if (String(mask).includes(code)) valid.add(pool + '.' + suffix)
  }
}
let copies = 0, drafts = 0, checks = 0
type Bounds = {min?: number; max?: number}
type Request = {type?: string; name?: string; filters: Record<string, {filters: Record<string, Bounds>}>
  stats?: {type: string; filters: {id: string; value?: Bounds}[]}[]}

function verify(draft: PriceCheckDraft, fixture: string) {
  assert.equal(draftProblem(draft), '', fixture)
  const {payload, fallbackUrl, compactedStatKeys} = compilePriceCheckQuery(draft)
  assert.deepEqual(JSON.parse(new URL(fallbackUrl).searchParams.get('q')!), payload, fixture)
  const query = payload.query as Request
  assert.ok(query.type || query.name || query.filters.type_filters?.filters.category, fixture)
  const filters = (query.stats ?? []).filter(group => group.type !== 'not').flatMap(group => group.filters)
  for (const row of filters) assert.ok(valid.has(row.id), fixture + ' unknown ID ' + row.id)
  for (const row of draft.stats.filter(s => s.enabled)) {
    const ids = compactedStatKeys.includes(row.key) ? row.exactIds : row.ids
    assert.ok(ids.length, fixture + ' ' + row.label)
    for (const id of ids) {
      assert.ok(filters.some(f => f.id === id && f.value?.min === row.min && f.value?.max === row.max),
        fixture + ' ' + id + ' ' + row.label)
      checks++
    }
  }
  for (const prop of draft.properties.filter(p => p.enabled)) {
    const bounds = query.filters[prop.group]?.filters[prop.key]
    assert.ok(bounds && bounds.min === prop.min && bounds.max === prop.max, fixture + ' ' + prop.key)
    checks++
  }
  drafts++
}

for (const [, fixture, raw] of fixtures.matchAll(/const (\w+) = new TestItem\(`([^`]+)`/g)) {
  const item = parseItem(raw)
  assert.equal(itemIdentity(raw).name, item.name)
  const draft = buildPriceCheckDraft(item)
  verify(draft, fixture)
  const exact = applyPriceCheckDraftControl(draft, item, 'bulk', 'exact-modifiers')!.draft
  verify(exact, fixture)
  const restored = applyPriceCheckDraftControl(exact, item, 'bulk', 'exact-modifiers')!.draft
  assert.deepEqual(compilePriceCheckQuery(restored).payload, compilePriceCheckQuery(draft).payload, fixture)
  for (const row of draft.stats) {
    verify({...draft, stats: draft.stats.map(s => ({...s, enabled: s === row}))}, fixture)
  }
  if (draft.unmatchedModifiers.length) console.log(fixture, 'unmatched text:', draft.unmatchedModifiers.join(' / '))
  copies++
}
assert.equal(copies, 32, 'Check fixture coverage after an upstream version change')
console.log('PASS', copies, 'copies,', drafts, 'drafts,', checks, 'submitted bounds and IDs')

// Diagnostic only. Generated text exercises phrasing and origin selection. Neither
// the artificial roll nor the inferred item class proves an item exists in game.
if (process.argv.includes('--matrix')) {
  type Reference = {
    id?: string
    fromAreaMods?: boolean
    matchers?: {string: string; value?: number}[]
    trade?: {ids?: Record<string,string[]>; option?: boolean}
  }
  const source = readFileSync(join(root, 'renderer/public/data/en/stats.ndjson'), 'utf8')
  const missing = new Set<string>()
  let eligible = 0, matched = 0, presence = 0
  for (const line of source.trim().split(/\r?\n/)) {
    const ref: Reference = JSON.parse(line)
    for (const m of ref.matchers ?? []) {
      for (const [pool, ids] of Object.entries(ref.trade?.ids ?? {})) {
        if (!Object.hasOwn(origins, pool)) continue
        const expected = ids.map(id => ref.trade?.option ? id + '|' + m.value : id).filter(id => valid.has(id))
        if (!expected.length) continue
        eligible++
        const cls = pool === 'sanctum' ? 'Relics'
          : expected.includes('explicit.stat_3069759106') ? 'Life Flasks'
          : ref.fromAreaMods || ref.id?.startsWith('map_') ? 'Waystones'
          : ref.id?.startsWith('local_') ? (/armour|energy_shield|evasion/.test(ref.id) ? 'Body Armours' : 'Bows')
          : 'Rings'
        const header = ['Item Class: ' + cls,'Rarity: Rare','Test','Base','--------']
        if (pool !== 'skill' && pool !== 'sanctum') header.push('{ ' + pool + ' Modifier }')
        const item = parseItem([...header,m.string.replaceAll('#','17')].join('\n'))
        const result = matchItemModifiers(item).find(s => s.exactIds.some(id => expected.includes(id)))
        if (result) {
          matched++
          if (result.presenceOnly) presence++
        } else {
          if (!missing.has(m.string)) console.log('Unresolved',expected.join(','),JSON.stringify(m.string))
          const local = buildPriceCheckDraft(item, 'Standard').listingFilters
          assert.ok(local?.some(f => f.text === m.string.replaceAll('#', '17').replaceAll('\n', ' ')), pool + ' ' + m.string)
          missing.add(m.string)
        }
      }
    }
  }
  assert.deepEqual(missing, new Set(listingPhrases))
  console.log({eligible,matched,presence,unresolved:eligible-matched,distinctPhrases:missing.size})
}
