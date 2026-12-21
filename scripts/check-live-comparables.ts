/** Explicit opt-in. Rebuild modifier sections from public Trade rows, then re-search a real
 * roll in each class. Replay saved item evidence offline without an account or clipboard. */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import type { TradeListing } from '../src/native'
import bases from '../src/price-bases.json'
import listingPhrases from '../src/listing-phrases.json'
import { listingTextRule } from '../src/listing-text'
import { parseItem } from '../src/items'
import { listingStatIdentity, type TradeStatPool } from '../src/trade-stats'
import { buildPriceCheckDraft, compilePriceCheckQuery } from '../src/trade-search'

const live = process.argv.includes('--live')
const audit = process.argv.includes('--audit')
assert.ok(!live || !audit, 'The item evidence audit is offline. Omit --live.')
const resume = process.argv.includes('--resume')
const variants = process.argv.includes('--variants')
const dir = 'test-results/comparables'
const league = 'Conquerors of Wraeclast'
type Row = {base: string; rarity: string; corrupted: boolean; unidentified: boolean; hashes: string[]; mods: Record<string,string[]>}
type Page = {total: number; rows: Row[]}
const probes = [
  ['Rings', '+45 to maximum Life', 3299347043, /^\+?(\d+) to maximum Life$/i],
  ['Gloves', '7% increased Attack Speed', 681332047, /^(\d+)% increased Attack Speed$/i],
  ['Bows', '8% increased Attack Speed', 210067635, /^(\d+)% increased Attack Speed$/i],
  ['Belts', '+15 to Strength', 4080418644, /^\+?(\d+) to Strength$/i],
  ['Amulets', '+15% to Fire Resistance', 3372524247, /^\+?(\d+)% to Fire Resistance$/i],
] as const
const child = live ? spawn('cargo', ['test','--locked','--manifest-path','src-tauri/Cargo.toml','--bin','lumina',
  'live_comparable_items','--','--ignored','--nocapture','--test-threads=1'], {stdio:['pipe','pipe','inherit']}) : null
const lines = child && createInterface({input:child.stdout})[Symbol.asyncIterator]()
async function search(name: string, payload: unknown): Promise<Page> {
  const file = dir + '/' + name + '.json'
  if (!child || !lines || (resume && existsSync(file))) {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(saved.payload, JSON.parse(JSON.stringify(payload)), 'Replay query changed for ' + name)
    return saved.page
  }
  child.stdin.write(JSON.stringify(payload) + '\n')
  while (true) {
    const next = await lines.next()
    assert.ok(!next.done, 'Native check stopped before ' + name)
    const match = next.value.match(/LUMINA_ITEMS (.*)$/)
    if (!match) { console.log(next.value); continue }
    const page = JSON.parse(match[1])
    mkdirSync(dir,{recursive:true})
    writeFileSync(file, JSON.stringify({payload,page}, null, 2))
    return page
  }
}
function copy(cls:string, row:Row, uniqueName?: string) {
  const sections = Object.entries(row.mods).flatMap(([kind, mods]) => mods.map(line =>
    line + (kind === 'explicit' || kind === 'skill' ? '' : ' (' + kind + ')')))
  return draft(cls, row.base, sections.join('\n--------\n'), row.rarity, uniqueName)
}
function draft(cls:string, base:string, mods:string, rarity = 'Rare', uniqueName = 'Mageblood') {
  const name = rarity === 'Magic' ? [base] : [rarity === 'Unique' ? uniqueName : 'Sample', base]
  return buildPriceCheckDraft(parseItem(['Item Class: ' + cls, 'Rarity: ' + rarity, ...name, '--------', mods].join('\n')),league)
}
async function checkVariants() {
  const cases = [
    ['Charms','Silver Charm','51% increased Charges','Magic','explicit.stat_1366840608',/^(\d+)% increased (?:maximum )?Charges$/i],
    ['Crossbows','Siege Crossbow','Loads 2 additional bolts','Rare','explicit.stat_1967051901',/^Loads (?:an|\d+) additional bolts?$/i],
    ['Belts','Utility Belt','Legacy of Gold(...)','Unique','explicit.stat_264262054|5',/^Legacy of Gold(?:\s*\(.*\))?$/i],
  ] as const
  let failures = 0
  for (const [cls,base,text,rarity,id,pattern] of cases) {
    const d = draft(cls, base, text, rarity)
    const row = d.stats.find(s => s.exactIds.includes(id))
    assert.ok(row, text)
    d.properties.forEach(p => p.enabled = false)
    d.stats.forEach(s => s.enabled = s === row)
    Object.assign(row,{ids:[id],matchMode:'exact',min:row.rolled,max:undefined,edited:true})
    const page = await search(cls + '-variant',compilePriceCheckQuery(d).payload)
    const visible = page.rows.filter(r => r.mods[id.split('.')[0]].some(line => {
      const match = line.match(pattern)
      return match && (row.rolled === undefined || Number(match[1]) >= row.rolled)
    })).length
    const hashes = page.rows.filter(r => r.hashes.includes(id)).length
    console.log(cls,id,'matches',page.total,'visible',visible,'hashes',hashes,'of',page.rows.length)
    if (!page.rows.length || visible !== page.rows.length || hashes !== page.rows.length) failures++
  }
  assert.equal(failures,0,'Inspect missing or unconfirmed variant evidence')
}
async function controls() {
  const gloves = JSON.parse(readFileSync(dir + '/Gloves-discover.json','utf8')).page as Page
  const seed = gloves.rows.find(r => r.rarity === 'Rare' && r.mods.explicit.some(m => /^\+\d+ to maximum Life$/.test(m)))
  assert.ok(seed)
  const d = copy('Gloves',seed)
  const ids = ['explicit.stat_3299347043','explicit.stat_681332047']
  d.stats.forEach(s => s.enabled = ids.includes(s.exactIds[0]))
  d.properties.forEach(p => p.enabled = false)
  const selected = ids.map(id => d.stats.find(s => s.enabled && s.exactIds.includes(id))!)
  assert.ok(selected.every(s => s?.rolled && s.min && s.max))
  const wanted = selected.map(s => ({min:s.min!,max:s.max!}))
  const smart = compilePriceCheckQuery(d).payload
  for (const s of selected) Object.assign(s,{ids:s.exactIds,matchMode:'exact'})
  const page = await search('Gloves-pair',compilePriceCheckQuery(d).payload)
  const good = page.rows.filter(r => ids.every((id,i) => r.hashes.includes(id) &&
    r.mods.explicit.some(m => {
      const hit = m.match(probes[i][3])
      return hit && Number(hit[1]) >= wanted[i].min && Number(hit[1]) <= wanted[i].max
    })))
  console.log('Gloves life and attack speed',wanted,page.total,'verified',good.length,'of',page.rows.length)
  assert.ok(good.length && good.length === page.rows.length)
  const comparison = await search('Gloves-smart',smart)
  const verified = comparison.rows.filter(r => wanted.every(({min,max},i) =>
    Object.entries(r.mods).some(([origin, mods]) => {
      const id = ids[i].replace('explicit.',origin + '.')
      if (!selected[i].comparableIds.includes(id) || !r.hashes.includes(id)) return false
      return mods.some(m => {
        const hit = m.match(probes[i][3])
        return hit && Number(hit[1]) >= min && Number(hit[1]) <= max
      })
    })))
  console.log('Smart gloves',comparison.total,'verified',verified.length,'of',comparison.rows.length)
  assert.ok(verified.length && verified.length === comparison.rows.length)
  const belt = draft('Belts','Utility Belt','Legacy of Gold(...)\nLegacy of Jade(...)','Unique')
  const legacies = ['explicit.stat_264262054|5','explicit.stat_264262054|7']
  belt.stats.forEach(s => s.enabled = legacies.includes(s.exactIds[0]))
  assert.equal(belt.stats.filter(s => s.enabled).length,2)
  const belts = await search('Belts-pair',compilePriceCheckQuery(belt).payload)
  const matches = belts.rows.filter(r => legacies.every(id => r.hashes.includes(id)) &&
    ['Legacy of Gold','Legacy of Jade'].every(text => r.mods.explicit.includes(text)))
  console.log('Smart Gold + Jade',belts.total,'verified',matches.length,'of',belts.rows.length)
  assert.ok(matches.length && matches.length === belts.rows.length)
}
async function skills() {
  for (const [cls, base, name] of [['Targes','Polished Targe','Parry'],['Tower Shields','Splintered Tower Shield','Raise Shield']]) {
    const d = draft(cls,base,'Grants Skill: ' + name)
    for (const row of d.stats) row.enabled = row.pool === 'skill'
    assert.deepEqual(d.unindexedSkills, ['Grants Skill: ' + name])
    assert.ok(!d.stats.some(s => s.pool === 'skill'))
    const page = await search(cls + '-base-skill',compilePriceCheckQuery(d).payload)
    const visible = page.rows.filter(r => r.mods.skill.includes('Grants Skill: ' + name)).length
    console.log(cls,name,'matches',page.total,'visible',visible,'of',page.rows.length)
    assert.ok(visible > 0 && visible === page.rows.length)
  }
}
// Replay every modifier, not just the search term. A listing hash proves that
// an origin and ID exist on the item. It cannot establish the value on its own.
async function auditSavedRows() {
  let rows = 0, supported = 0, unindexed = 0
  const unresolved = new Set<string>()
  const files = probes.flatMap(([cls]) => [cls + '-discover',cls + '-repeat'])
  files.push('Charms-variant','Crossbows-variant','Belts-variant','Gloves-pair','Gloves-smart',
    'Belts-pair','Targes-base-skill','Tower Shields-base-skill')
  for (const file of files) {
    const cls = file.split('-')[0]
    const page = JSON.parse(readFileSync(dir + '/' + file + '.json','utf8')).page as Page
    assert.ok(page.rows.length, 'No evidence for ' + file)
    for (const row of page.rows) {
      rows++
      for (const [kind,mods] of Object.entries(row.mods)) {
        for (const raw of mods) {
          const text = raw + (kind === 'skill' ? '' : ' (' + kind + ')')
          const parsed = draft(cls,row.base,text,row.rarity)
          if (parsed.stats.some(s => s.exactIds.some(id => row.hashes.includes(id)))) supported++
          else if (kind === 'skill' && parsed.unindexedSkills?.includes(raw)) unindexed++
          else unresolved.add(cls + ' ' + text)
        }
      }
    }
  }
  console.log({rows, supported, unindexed, unresolved:[...unresolved]})
  assert.ok(rows > 0 && !unresolved.size, 'Review missing or unverified modifier origins')
}
async function run() {
  let checked = 0, missing = 0, mismatches = 0, roundTrips = 0, hashed = 0
  const unsupported = new Set<string>()
  for (const [cls, text, suffix, pattern] of probes) {
    const id = 'explicit.stat_' + suffix
    let source = draft(cls, 'Sample Base', text)
    for (const stage of ['discover','repeat']) {
      const selected = source.stats.find(s => s.exactIds.includes(id))
      assert.ok(selected?.rolled && selected.exactIds.length === 1)
      const min = selected.rolled
      source.properties.forEach(p => p.enabled = false)
      source.stats.forEach(s => s.enabled = s === selected)
      Object.assign(selected, {ids:[id],matchMode:'exact',min,max:undefined,edited:true})
      const {payload} = compilePriceCheckQuery(source)
      const page = await search(cls + '-' + stage,payload)
      let seed: typeof source | undefined
      let confirmed = 0
      for (const row of [...page.rows].sort((a,b) => Number(b.rarity === 'Rare') - Number(a.rarity === 'Rare'))) {
        const values = row.mods.explicit.map(s => s.match(pattern)).filter(Boolean).map(m => Number(m![1]))
        if (row.hashes.includes(id)) hashed++
        if (!values.length) missing++
        else if (!values.some(v => v >= min)) mismatches++
        else confirmed++
        if (!['Rare','Magic'].includes(row.rarity) || row.unidentified || row.corrupted) continue
        const parsed = copy(cls,row)
        for (const line of parsed.unmatchedModifiers) unsupported.add(line)
        if (values.length === 1 && values[0] >= min) {
          assert.equal(parsed.stats.find(s => s.exactIds.includes(id))?.rolled, values[0], cls + ' parsed roll')
          if (!seed && values[0] !== min) seed = parsed
        }
      }
      checked += page.rows.length
      console.log(cls,stage,id,'min',min,'matches',page.total,'verified',confirmed + '/' + page.rows.length)
      if (stage === 'repeat' && confirmed) roundTrips++
      if (!seed) break
      source = seed
    }
  }
  console.log({checked, hashed, missing, mismatches, roundTrips, unsupported:[...unsupported]})
  assert.equal(mismatches,0)
  assert.equal(missing,0)
  assert.equal(hashed,checked)
  assert.equal(roundTrips, probes.length)
}
// Probe the reference IDs without assuming the class or the roll format.
// A zero-result search is inconclusive. Inspect both the text and the hash.
async function phraseEvidence() {
  const bounds: Record<string,number> = {'explicit.stat_3987691524':4.6,'explicit.stat_2323782229':3,
    'implicit.stat_4077843608':2,'explicit.stat_664606484':11}
  const bounded = process.argv.includes('--bounded')
  if (process.argv.includes('--secondary')) {
    assert.ok(bounded)
    for (const id of Object.keys(bounds)) delete bounds[id]
    bounds['rune.stat_967155385'] = 5
    bounds['explicit.stat_3069759106'] = 10
  }
  for (const id of bounded ? Object.keys(bounds) : ['explicit.stat_853326030','explicit.stat_664606484','implicit.stat_4077843608',
    'explicit.stat_3987691524','explicit.stat_2323782229','explicit.stat_3571024603',
    'explicit.stat_3005701891','explicit.stat_1710200734','explicit.stat_2875218423']) {
    const filter = bounded ? {id,value:{min:bounds[id],max:bounds[id]}} : {id}
    const page = await search((bounded ? 'bounded-' : 'phrase-') + id, {query:{status:{option:'securable'},
      stats:[{type:'and',filters:[filter]}],filters:{trade_filters:{filters:{collapse:{option:'true'}}}}},
      sort:{price:'asc'}})
    if (!page.rows.length) {
      console.log(id,'inconclusive, no rows')
      continue
    }
    const [pool, suffix] = id.split('.')
    const cls = ['stat_664606484','stat_1710200734','stat_2323782229'].includes(suffix)
      ? 'Precursor Tablets' : pool === 'rune' ? 'Body Armours' : 'Helmets'
    const matches = page.rows.filter(row => {
      // Trade can present a desecrated or fractured hash in the explicit text list.
      const actual = row.hashes.filter(hash => hash.split('.')[1] === suffix)
      return actual.some(hash => {
        const origin = hash.split('.')[0] as TradeStatPool
        const lines = [...(row.mods[origin] ?? []),...(origin === 'desecrated' || origin === 'fractured' ? row.mods.explicit : [])]
        return lines.some(line => {
          const stat = listingStatIdentity(line,cls,origin)
          return stat?.id === hash && (!bounded || (stat.rolled === bounds[id] &&
            Number(line.match(/\d+(?:\.\d+)?/)?.[0]) === bounds[id]))
        })
      })
    })
    console.log(id,page.total,'same origin',page.rows.filter(row => row.hashes.includes(id)).length,
      'visible effect and hash',matches.length,'of',page.rows.length)
    assert.equal(matches.length,page.rows.length,id)
  }
}
// Diagnostic probe of the ambiguous IDs only. Never send these as substitutes
// for local player filters. Check the observed text separately.
const itemClasses = new Map(Object.entries(bases).flatMap(([cls, names]) =>
  names.map(name => [name, cls.replace(/\b\w/g, c => c.toUpperCase())] as const)))

function verifyLocal(page: Page, label: string, uniqueName?: string) {
  const listings = page.rows.map(row => Object.fromEntries(Object.entries(row.mods)
    .map(([key, lines]) => [key + '_mods', lines])) as unknown as TradeListing)
  const hits: string[] = []
  for (const phrase of listingPhrases) {
    const text = phrase.replaceAll('#', '16')
    const filter = { text, enabled: true, exact: false }
    const loose = listingTextRule([filter])!
    const exact = listingTextRule([{ ...filter, exact: true }])!
    const candidates = listings.filter(loose.matches)
    const strict = listings.filter(exact.matches)
    assert.ok(strict.every(row => candidates.includes(row)))
    for (const [i, row] of page.rows.entries()) {
      const observed = Object.values(row.mods).flat()
      const identical = observed.some(line => line.trim().replace(/\s+/g, ' ').toLowerCase() ===
        text.replace(/\s+/g, ' ').toLowerCase())
      assert.equal(strict.includes(listings[i]), identical, label + ' literal ' + text)
      // Independent check on the positive integer rolls in this sample.
      const shape = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
      const expected = observed.some(line => shape(line).replace(/\+?\d+(?:\.\d+)?/g, '#') ===
        shape(phrase).replace(/\d+/g, '#') && (!phrase.includes('4 additional Pits') || line.includes('4 additional Pits')))
      assert.equal(candidates.includes(listings[i]), expected, label + ' wrong roll family ' + phrase)
      if (candidates.includes(listings[i])) {
        const cls = itemClasses.get(row.base)
        assert.ok(cls, 'Missing class for ' + row.base)
        const copyDraft = copy(cls, row, uniqueName)
        assert.ok(copyDraft.listingFilters?.some(f => listingTextRule([{ ...f, enabled: true }])!.matches(listings[i]) &&
          loose.matches({ explicit_mods: [f.text] } as TradeListing)), label + ' copy failed ' + text)
      }
    }
    if (candidates.length) hits.push(phrase + ' ' + candidates.length + (phrase.includes('#') ? ' any / ' + strict.length + ' exact at 16' : ' exact'))
  }
  console.log(label, page.total, page.rows.length, hits)
  return listings
}

// Compare exact submitted Chilled wording against independently read text,
// including mixed-ground and missing rows that carry the same search hash.
async function reviewCarriers() {
  assert.ok(!live, 'Use --review offline')
  // Recheck older, positive hash matches in the reverse direction. The
  // selected indexed wording must be present even on a matching Trade page.
  for (const [key, text] of [
    ['2424163939', 'Physical Damage of Enemies Hitting you is Lucky'],
    ['explicit.stat_4224965099', 'Lightning Damage of Enemies Hitting you is Lucky'],
    ['explicit.stat_3246948616', 'Lightning Damage of Enemies Hitting you is Lucky during effect'],
    ['266106022', 'Cannot cause Immobilisation buildup'],
    ['939568070', 'Cursed Enemies you kill have a 6% chance to explode, dealing a quarter of their maximum Life as Chaos damage'],
    ['explicit.stat_1555892157', 'Wind Skills which can be boosted by Elemental Ground Surfaces have 40% chance\nto count as being boosted by Ignited Ground'],
  ]) {
    const page = JSON.parse(readFileSync(dir + '/text-' + key + '.json', 'utf8')).page as Page
    const expectedId = key.startsWith('explicit.') ? key : 'explicit.stat_' + key
    const stat = draft('Rings', 'Gold Ring', text).stats.find(s => s.ids.includes(expectedId))
    assert.ok(stat)
    const rule = listingTextRule(undefined, [{ ...stat, enabled: true }])!
    const accepted = page.rows.filter(row => rule.matches({ explicit_mods: row.mods.explicit } as TradeListing))
    const shape = (s: string) => s.replace(/\s+/g, ' ').replace(/\d+/g, '#')
    assert.deepEqual(accepted, page.rows.filter(row => row.mods.explicit.some(s => shape(s) === shape(text))))
    console.log(key, accepted.length, 'indexed wording matches of', page.rows.length)
  }
  const ground = 'Wind Skills which can be boosted by Elemental Ground Surfaces count\nas being boosted by Chilled Ground'
  const target = draft('Body Armours', 'Ornate Ringmail', ground, 'Unique', 'Loreweave')
  const stat = target.stats.find(s => s.ids.includes('explicit.stat_2626360934'))
  assert.ok(stat)
  const rule = listingTextRule(undefined, [{ ...stat, enabled: true }])!
  const observed = new Map<string,number>()
  let count = 0, pages = 0, empty = 0
  for (const file of readdirSync(dir).filter(f => /^(carrier|standard)-.*\.json$/.test(f))) {
    const { page, payload } = JSON.parse(readFileSync(dir + '/' + file, 'utf8')) as {
      page: Page; payload: {query: {name?: string}}
    }
    pages++
    count += page.rows.length
    if (!page.rows.length) empty++
    const listings = verifyLocal(page, file, payload.query.name)
    if (file.includes('lore-') && listings.length) {
      const matches = listings.filter(rule.matches)
      for (const [i, row] of page.rows.entries()) {
        assert.equal(matches.includes(listings[i]), row.mods.explicit.includes(ground), file)
      }
      console.log(file, matches.length, 'pure Chilled of', listings.length)
    }
    for (const phrase of listingPhrases) {
      const loose = listingTextRule([{ text: phrase.replaceAll('#','16'), enabled: true, exact: false }])!
      const n = listings.filter(loose.matches).length
      if (n) observed.set(phrase, (observed.get(phrase) ?? 0) + n)
    }
  }
  assert.ok(count, 'No carrier rows saved')
  console.log({ pages, empty, count, observed: Object.fromEntries(observed) })
}
// Search by carrier and alternate origin to avoid sampling only the cheapest
// variant of a shared hash. These queries are diagnostic only.
async function carriers() {
  const probes: [string, string?, string?, {min?: number; max?: number}?][] = [
    ['grip', "Berek's Grip"],
    ['taming', 'The Taming'],
    ['lore-ground', 'Loreweave', 'explicit.stat_2626360934'],
    ['lore-chance', 'Loreweave', 'explicit.stat_1555892157'],
    ['lore-jewel', 'Loreweave', 'explicit.stat_853326030'],
    ['fire', undefined, 'explicit.stat_1955786041', { min: 11 }],
    ['less', undefined, 'explicit.stat_266106022', { max: -1 }],
    ['pits', undefined, 'desecrated.stat_4256531808'],
    ['projectiles', undefined, 'desecrated.stat_1309819744'],
    ['block', undefined, 'rune.stat_2957287092'],
  ]
  const deep = process.argv.includes('--pages')
  const standard = process.argv.includes('--standard')
  assert.ok(!deep || !standard, 'Run --pages and --standard separately')
  if (deep || standard) probes.splice(0)
  if (deep) probes.push(
    ['lore-wind', 'Loreweave', 'explicit.stat_2626360934'],
    ['lore-high', 'Loreweave', 'explicit.stat_2626360934'],
    ['lore-new', 'Loreweave', 'explicit.stat_2626360934'],
    ['unarmed', undefined, 'explicit.stat_1955786041'],
    ['abyss', undefined, 'explicit.stat_4256531808', { max: -1 }],
    ['players', undefined, 'explicit.stat_1309819744'],
    ['allies', undefined, 'explicit.stat_939568070', { max: 0 }],
  )
  if (standard) probes.push(
    ['lore-wind', 'Loreweave', 'explicit.stat_2626360934'],
    ['lore-jewel', 'Loreweave', 'explicit.stat_853326030'],
    ['lore-chance', 'Loreweave', 'explicit.stat_1555892157'],
    ['taming', 'The Taming', 'explicit.stat_2626360934'],
    ['players', undefined, 'explicit.stat_1309819744'],
    ['abyss', undefined, 'explicit.stat_4256531808'],
    ['pits', undefined, 'explicit.stat_2890355696'],
    ['shards', undefined, 'explicit.stat_3962960008'],
    ['unarmed', undefined, 'explicit.stat_1955786041'],
    ['bleed', undefined, 'implicit.stat_2055966527'],
  )
  for (const [label, name, id, value] of probes) {
    const pages = ['lore-wind', 'lore-new', 'lore-high'].includes(label) ? 10 : 1
    const stats = id ? [{type: 'and', filters: [{id, value}]}] : undefined
    // Exclude the ordinary Strength variant of Facebreaker without assuming
    // how the server reduces four damage values to one searchable roll.
    if (label === 'unarmed') stats?.push({type: 'not', filters: [{id: 'explicit.stat_3452816629', value: undefined}]})
    const page = await search((standard ? 'standard-' : 'carrier-') + label, {
      _audit: (standard || deep) ? {standard, pages} : undefined,
      query: {status: {option: 'any'}, name, stats},
      sort: label === 'lore-new' ? {indexed: 'desc'} : {price: label === 'lore-high' ? 'desc' : 'asc'}})
    verifyLocal(page, label, name)
  }
}
async function localEvidence() {
  if (process.argv.includes('--unique')) {
    for (const [cls, name, base, mod] of [
      ['Body Armours', 'The Sunken Vessel', 'Knight Armour', 'Physical Damage of Enemies Hitting you is Unlucky'],
      ['Charms', 'The Black Cat', 'Grounding Charm', 'Lightning Damage of Enemies Hitting you is Unlucky during effect'],
    ]) {
      const item = buildPriceCheckDraft(parseItem(['Item Class: ' + cls, 'Rarity: Unique', name, base,
        '--------', mod].join('\n')), league)
      assert.equal(item.listingFilters?.length, 1)
      item.listingFilters![0].enabled = true
      const payload = compilePriceCheckQuery(item).payload
      assert.equal((payload.query as {name: string}).name, name)
      assert.ok(!Object.hasOwn(payload.query as object, 'stats'))
      const page = await search('text-' + base, payload)
      verifyLocal(page, name)
      const rule = listingTextRule(item.listingFilters)!
      const observed = page.rows.filter(row => rule.matches({ explicit_mods: row.mods.explicit } as TradeListing))
      assert.equal(observed.length, page.rows.filter(row => row.mods.explicit.includes(mod)).length)
      console.log(name, observed.length, 'of', page.rows.length, 'with submitted text')
    }
    return
  }
  if (process.argv.includes('--extra')) {
    const item = draft('Coin', "Prospero's Coin", '16% more Immobilisation buildup', 'Magic')
    assert.equal(item.listingFilters?.length, 1)
    item.listingFilters![0].enabled = true
    item.matchBase = true
    const payload = compilePriceCheckQuery(item).payload
    console.log(JSON.stringify(payload))
    const base = await search('text-base', payload)
    verifyLocal(base, 'base')
    for (const id of ['implicit.stat_2055966527','rune.stat_935518591','explicit.stat_3753748365',
      'explicit.stat_1955786041','explicit.stat_4224965099','explicit.stat_3246948616',
      'explicit.stat_2626360934','explicit.stat_1555892157','explicit.stat_853326030']) {
      const page = await search('text-' + id, {query:{status:{option:'securable'},
        stats:[{type:'and',filters:[{id}]}]},sort:{price:'asc'}})
      verifyLocal(page, id)
    }
    return
  }
  for (const suffix of ['1309819744','4256531808','2957287092','2424163939','266106022','3962960008','2890355696','939568070']) {
    const page = await search('text-' + suffix,{query:{status:{option:'securable'},
      stats:[{type:'and',filters:[{id:'explicit.stat_' + suffix}]}]},sort:{price:'asc'}})
    verifyLocal(page, suffix)
  }
}
const task = process.argv.includes('--review') ? reviewCarriers : process.argv.includes('--carriers') ? carriers : process.argv.includes('--text') ? localEvidence : audit ? auditSavedRows : process.argv.includes('--phrases') ? phraseEvidence : process.argv.includes('--skills') ? skills :
  process.argv.includes('--controls') ? controls : variants ? checkVariants : run
task().finally(() => child?.stdin.end()).catch(e => { console.error(e); process.exitCode = 1 })
