import { comparisonProblem, isComparableGear, isCorruptedItem, itemDifference, type Item } from './items'
import { countAffixes, type ModGroup, type ModifierKind } from './modifiers'
import { preferredBaseline, type AppState } from './state'
import { baselineLabel, matchingBaselines, sameItemText, type BaselineSlot } from './gear'
import { checkUpgrade } from './upgrade'
import { e, empty, eyebrow, safeItem } from './ui'
import { isMapItem, summarizeMapRisks } from './map-risk'
import { currencyIconHtml, currencyLabel } from './currency-view'
import { lookupGemSprite, lookupItemSprite } from './item-art'
import { gearVisual, gemVisual } from './planner/gear-art'

type PillTone = '' | 'is-accent' | 'is-good' | 'is-warn' | 'is-danger' | 'is-muted'

function pill(label: string, tone: PillTone = '') {
  return '<span class="pill' + (tone ? ' ' + tone : '') + '">' + e(label) + '</span>'
}

function parseQuality(value?: string) {
  const match = value?.match(/([+-]?\d+)%/)
  const parsed = match ? Number(match[1]) : 0
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

function parseSocketCount(value?: string) {
  const cleaned = value?.replace(/\s*\(augmented\)/gi, '').trim()
  if (!cleaned) return undefined
  if (/^\d+$/.test(cleaned)) {
    const count = Number(cleaned)
    return count > 0 ? count : undefined
  }
  if (/^[A-Z](?:[\s-]+[A-Z])*$/i.test(cleaned)) return cleaned.match(/[A-Z]/gi)?.length
  return undefined
}

function flagTone(flag: string): PillTone {
  if (flag === 'Corrupted' || flag === 'Twice Corrupted' || flag === 'Unmodifiable') return 'is-danger'
  if (flag === 'Unidentified') return 'is-warn'
  if (flag === 'Fractured Item' || flag === 'Desecrated' || flag === 'Sanctified') return 'is-accent'
  return 'is-muted'
}

export interface OpenAffixSummary {
  prefixes: number
  suffixes: number
  openPrefixes: number
  openSuffixes: number
}

export function openAffixSummary(item: Item): OpenAffixSummary | undefined {
  if (item.rarity !== 'Rare' || item.flags.includes('Unidentified')) return undefined
  const { prefixes, suffixes } = countAffixes(item.modifierGroups)
  if (prefixes === 0 && suffixes === 0) return undefined
  const maxPerSide = /\bjewels?\b/i.test(item.itemClass) ? 2 : 3
  return {
    prefixes,
    suffixes,
    openPrefixes: Math.max(0, maxPerSide - prefixes),
    openSuffixes: Math.max(0, maxPerSide - suffixes),
  }
}

function formatOpenAffixPill(summary: OpenAffixSummary, locked: boolean): string {
  const { prefixes, suffixes, openPrefixes, openSuffixes } = summary
  if (openPrefixes === 0 && openSuffixes === 0) {
    return pill('Full ' + prefixes + 'P/' + suffixes + 'S', 'is-muted')
  }
  const suffix = openPrefixes > 0 && openSuffixes > 0
    ? openPrefixes + 'P/' + openSuffixes + 'S open'
    : openPrefixes > 0
      ? openPrefixes + ' open P'
      : openSuffixes + ' open S'
  return pill(prefixes + 'P/' + suffixes + 'S · ' + suffix, locked ? 'is-muted' : 'is-accent')
}

function itemSummaryPills(item: Item, dpsParts: string[], compact: boolean) {
  const pills: string[] = []
  if (item.itemLevel) pills.push(pill('iLvl ' + item.itemLevel, 'is-muted'))
  const quality = parseQuality(item.properties.Quality)
  if (quality) pills.push(pill(quality + '% Qual', 'is-muted'))
  const sockets = parseSocketCount(item.properties.Sockets)
  if (sockets) pills.push(pill(sockets + (sockets === 1 ? ' Socket' : ' Sockets'), 'is-muted'))
  const affixes = openAffixSummary(item)
  if (affixes) {
    const locked = isCorruptedItem(item) || item.flags.some(f => f === 'Unmodifiable' || f === 'Mirrored')
    pills.push(formatOpenAffixPill(affixes, locked))
  }
  if (item.weaponDps !== undefined) {
    pills.push(pill(Number(item.weaponDps.toFixed(1)) + ' DPS', 'is-accent'))
    if (dpsParts.length > 1 && !compact) pills.push(pill(dpsParts.join(' · '), 'is-muted'))
  }
  if (item.totalElementalResistance) {
    pills.push(pill((item.totalElementalResistance > 0 ? '+' : '') + item.totalElementalResistance + '% Ele Res', item.totalElementalResistance > 0 ? 'is-good' : 'is-danger'))
  }
  const life = item.stats['Maximum Life']
  if (life && !item.uncertainStats.has('Maximum Life')) {
    pills.push(pill((life > 0 ? '+' : '') + life + ' Life', life > 0 ? 'is-good' : 'is-danger'))
  }
  const spirit = item.stats.Spirit
  if (spirit && !item.uncertainStats.has('Spirit')) {
    pills.push(pill((spirit > 0 ? '+' : '') + spirit + ' Spirit', spirit > 0 ? 'is-accent' : 'is-danger'))
  }
  const movement = item.stats['Movement Speed']
  if (movement && !item.uncertainStats.has('Movement Speed')) {
    pills.push(pill((movement > 0 ? '+' : '') + movement + '% MS', movement > 0 ? 'is-good' : 'is-warn'))
  }
  for (const flag of item.flags) pills.push(pill(flag, flagTone(flag)))
  return pills.length ? '<div class="item-meta"><div class="pill-row">' + pills.join('') + '</div></div>' : ''
}

const modKindBadge: Partial<Record<ModifierKind, [string, PillTone]>> = {
  fractured: ['Fractured', 'is-accent'],
  implicit: ['Implicit', 'is-muted'],
  enchant: ['Enchant', 'is-accent'],
  rune: ['Rune', 'is-accent'],
  socketed: ['Socketed', 'is-accent'],
  corrupted: ['Corrupted', 'is-danger'],
  crafted: ['Crafted', 'is-good'],
  desecrated: ['Desecrated', 'is-warn'],
  sanctified: ['Sanctified', 'is-accent'],
}

function rollTierClass(rolled: number, low: number, high: number): 'is-roll-high' | 'is-roll-mid' | 'is-roll-low' {
  const min = Math.min(low, high)
  const max = Math.max(low, high)
  const value = rolled < 0 && min >= 0 && max >= 0 ? Math.abs(rolled) : rolled
  const ratio = max === min ? (value >= min ? 1 : 0) : (value - min) / (max - min)
  if (ratio >= 0.85) return 'is-roll-high'
  if (ratio >= 0.45) return 'is-roll-mid'
  return 'is-roll-low'
}

const ROLL_OR_NUMBER_RE = /([+-]?\d+(?:\.\d+)?)(\s*\(\s*([+-]?\d+(?:\.\d+)?)\s*[-–]\s*([+-]?\d+(?:\.\d+)?)\s*\))(%?)|([+-]?\d+(?:\.\d+)?%?)/g

function highlightModNumbers(line: string) {
  let out = ''
  let lastIndex = 0
  ROLL_OR_NUMBER_RE.lastIndex = 0
  for (let match = ROLL_OR_NUMBER_RE.exec(line); match; match = ROLL_OR_NUMBER_RE.exec(line)) {
    if (match.index > lastIndex) out += e(line.slice(lastIndex, match.index))
    if (match[1] !== undefined) {
      const rolled = Number(match[1])
      const low = Number(match[3])
      const high = Number(match[4])
      const tier = Number.isFinite(rolled) && Number.isFinite(low) && Number.isFinite(high)
        ? ' ' + rollTierClass(rolled, low, high)
        : ''
      out += '<span class="mod-num' + tier + '">' + e(match[1]) + '</span><span class="mod-range">' + e(match[2]) + '</span>' + e(match[5] ?? '')
    } else {
      out += '<span class="mod-num">' + e(match[6]) + '</span>'
    }
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < line.length) out += e(line.slice(lastIndex))
  return out
}

function renderModifierGroup(group: ModGroup) {
  const badges: string[] = []
  const kindInfo = modKindBadge[group.kind]
  if (kindInfo) badges.push(pill(kindInfo[0], kindInfo[1]))
  if (group.affix === 'prefix') badges.push(pill('P', 'is-muted'))
  if (group.affix === 'suffix') badges.push(pill('S', 'is-muted'))
  if (group.tier !== undefined) badges.push(pill('T' + group.tier, 'is-accent'))
  const titleAttr = group.name ? ' title="' + e(group.name) + '"' : ''
  const text = group.lines.map(highlightModNumbers).join('<br>')
  return '<li class="mod-kind-' + e(group.kind) + '"' + titleAttr + '><span class="mod-text">' + text + '</span>' +
    (badges.length ? '<span class="mod-badges">' + badges.join('') + '</span>' : '') + '</li>'
}

export interface StatHighlight {
  label: string
  value: string
  glyph: 'pulse' | 'shield' | 'bolt' | 'sword' | 'coins'
}

function cleanModRollRanges(line: string) {
  return line.replace(/(\d)\s*\([+-]?\d+(?:\.\d+)?\s*[-–]\s*[+-]?\d+(?:\.\d+)?\)/g, '$1').trim()
}

function parseMapMetric(
  item: Item,
  propKeys: readonly string[],
  headerRe: RegExp,
  modRe?: RegExp,
): number | undefined {
  for (const key of propKeys) {
    const raw = item.properties[key]
    if (!raw) continue
    const match = raw.match(/([+-]?\d+(?:\.\d+)?)/)
    if (match) {
      const num = Number(match[1])
      if (Number.isFinite(num)) return num
    }
  }
  for (const raw of item.modifiers) {
    const line = cleanModRollRanges(raw.replace(/\s*\(augmented\)/gi, ''))
    const match = headerRe.exec(line)
    if (match) {
      const num = Number(match[1])
      if (Number.isFinite(num)) return num
    }
  }
  if (!modRe) return undefined
  let total = 0
  let found = false
  for (const raw of item.modifiers) {
    const line = cleanModRollRanges(raw.replace(/\s*\((?:explicit|implicit|fractured|desecrated|crafted|corrupted|sanctified|rune|augmented)\)/gi, ''))
    const match = modRe.exec(line)
    if (match) {
      const num = Number(match[1])
      if (Number.isFinite(num)) {
        total += num
        found = true
      }
    }
  }
  return found ? total : undefined
}

function parseMapTier(item: Item): number | undefined {
  const fromPropOrMod = parseMapMetric(item, ['Waystone Tier', 'Map Tier'], /^(?:Waystone|Map) Tier:\s*(\d+)$/i)
  if (fromPropOrMod !== undefined && fromPropOrMod > 0) return Math.round(fromPropOrMod)
  const fromBase = /\bWaystone\s*\(Tier\s*(\d+)\)/i.exec(item.base ?? item.name)?.[1]
  return fromBase ? Number(fromBase) : undefined
}

export function waystoneName(item?: Item) {
  if (!item || !/^waystones?$/i.test(item.itemClass) || item.flags.includes('Unidentified')) return ''
  const tier = parseMapTier(item)
  return (tier && !/\bTier\s+\d+/i.test(item.name) ? 'T' + tier + ' · ' : '') + item.name
}

export function itemStatHighlights(item: Item): StatHighlight[] {
  const out: StatHighlight[] = []
  const push = (label: string, value: string, glyph: StatHighlight['glyph']) => {
    if (out.length < 3) out.push({ label, value, glyph })
  }
  if (isMapItem(item)) {
    const tier = parseMapTier(item)
    if (tier !== undefined) push('Waystone Tier', 'T' + tier, 'bolt')
    const rarity = parseMapMetric(
      item,
      ['Item Rarity'],
      /^Item Rarity:\s*([+-]?\d+(?:\.\d+)?)%/i,
      /^([+-]?\d+(?:\.\d+)?)% increased Rarity of Items found(?: in (?:this )?Area)?$/i,
    )
    if (rarity !== undefined && rarity !== 0) {
      push('Item Rarity', (rarity > 0 ? '+' : '') + Number(rarity.toFixed(1)) + '%', 'coins')
    }
    const waystoneDrop = parseMapMetric(
      item,
      ['Waystone Drop Chance'],
      /^Waystone Drop Chance:\s*([+-]?\d+(?:\.\d+)?)%/i,
      /^([+-]?\d+(?:\.\d+)?)% increased Waystones? (?:Drop Chance|found in (?:this )?Area)$/i,
    )
    if (waystoneDrop !== undefined && waystoneDrop !== 0) {
      push('Waystone Drop', (waystoneDrop > 0 ? '+' : '') + Number(waystoneDrop.toFixed(1)) + '%', 'coins')
    }
    const packSize = parseMapMetric(
      item,
      ['Monster Pack Size', 'Pack Size'],
      /^(?:Monster )?Pack Size:\s*([+-]?\d+(?:\.\d+)?)%/i,
      /^([+-]?\d+(?:\.\d+)?)% increased (?:Monster )?Pack Size$/i,
    )
    if (packSize !== undefined && packSize !== 0) {
      push('Pack Size', (packSize > 0 ? '+' : '') + Number(packSize.toFixed(1)) + '%', 'pulse')
    }
    const revives = parseMapMetric(item, ['Revives Available', 'Revives'], /^Revives(?: Available)?:\s*(\d+)$/i)
    if (revives !== undefined && revives >= 0) {
      push('Revives', String(Math.round(revives)), 'shield')
    }
    return out
  }
  if (item.weaponDps !== undefined) push('Weapon DPS', String(Number(item.weaponDps.toFixed(1))), 'sword')
  const life = item.stats['Maximum Life']
  if (life && !item.uncertainStats.has('Maximum Life')) push('Life', (life > 0 ? '+' : '') + life, 'pulse')
  const parsePropNum = (raw?: string) => {
    const m = raw?.match(/(?:\d{1,3}(?:,\d{3})+|\d+)/)
    return m ? Number(m[0].replace(/,/g, '')) : undefined
  }
  const esProp = parsePropNum(item.properties['Energy Shield'])
  if (esProp) push('Energy Shield', '+' + esProp.toLocaleString(), 'shield')
  const wardProp = parsePropNum(item.properties['Runic Ward'])
  if (wardProp) push('Runic Ward', '+' + wardProp.toLocaleString(), 'shield')
  const armourProp = parsePropNum(item.properties.Armour)
  if (armourProp) push('Armour', armourProp.toLocaleString(), 'shield')
  const evasionProp = parsePropNum(item.properties['Evasion Rating'])
  if (evasionProp) push('Evasion', evasionProp.toLocaleString(), 'shield')
  if (item.totalElementalResistance) {
    push('Elemental Res', (item.totalElementalResistance > 0 ? '+' : '') + item.totalElementalResistance + '%', 'shield')
  }
  const move = item.stats['Movement Speed']
  if (move && !item.uncertainStats.has('Movement Speed')) push('Move Speed', (move > 0 ? '+' : '') + move + '%', 'bolt')
  const spirit = item.stats.Spirit
  if (spirit && !item.uncertainStats.has('Spirit')) push('Spirit', (spirit > 0 ? '+' : '') + spirit, 'bolt')
  const iasMatch = item.modifierGroups.flatMap(g => g.lines).reduce((sum, line) => {
    const m = /^(\d+(?:\.\d+)?)(?:\([^)]*\))?% increased Attack Speed$/i.exec(line.trim())
    return sum + (m ? Number(m[1]) : 0)
  }, 0)
  if (iasMatch > 0) push('Attack Speed', '+' + Number(iasMatch.toFixed(1)) + '%', 'bolt')
  const tier = item.properties['Waystone Tier'] ?? item.properties['Map Tier']
  if (tier) push('Waystone Tier', 'T' + tier, 'bolt')
  const stack = item.properties['Stack Size']
  if (stack) push('Stack Size', stack, 'coins')
  const gemLevel = item.properties.Level
  if (gemLevel) push('Gem Level', 'Lv ' + gemLevel, 'bolt')
  return out
}

function itemArtClass(item: Item) {
  if (isComparableGear(item)) return 'art-gear'
  if (isMapItem(item)) return 'art-map'
  if (item.rarity === 'Currency' || /currency|fragment|rune|omen|catalyst|essence|soul core/i.test(item.itemClass)) return 'art-currency'
  return 'art-neutral'
}

export function itemArtwork(
  item: Pick<Item, 'name' | 'base' | 'rarity' | 'itemClass'>,
  size: 'sm' | 'md' | 'lg',
  corrupted = false,
  includeCurrency = true,
) {
  const { name, base, rarity, itemClass } = item
  const currency = currencyIconHtml(name) || (base ? currencyIconHtml(base) : '')
  if (currency) return includeCurrency ? '<span class="gear-art is-' + size + ' rarity-currency has-currency-sprite" aria-hidden="true">' + currency + '</span>' : ''
  if (lookupGemSprite(base ?? name) || rarity === 'Gem' || /gems/i.test(itemClass)) {
    return gemVisual(base ?? name, /support/i.test(itemClass + ' ' + name), size)
  }
  const gear = { type: itemClass, base, name, rarity, corrupted }
  if (lookupItemSprite(gear) || /^(?:normal|magic|rare|unique)$/i.test(rarity) ||
      /flask|charm|jewel|waystone|tablet|logbook|breachstone|relic|key/i.test(itemClass)) {
    return gearVisual(gear, '', size)
  }
  return rarity === 'Currency' && includeCurrency
    ? '<span class="gear-art is-' + size + ' rarity-currency" aria-hidden="true">' + currencyIconHtml(name, true) + '</span>'
    : ''
}

/** Flat bonuses on the item itself. Never present conditional rolls as guaranteed. */
export function itemResistances(item: Item) {
  if (!isComparableGear(item) || item.flags.includes('Unidentified')) return ''
  const types = ['Fire', 'Cold', 'Lightning', 'Chaos']
  const keys = types.map(type => type + ' Resistance')
  if (!keys.some(key => key in item.stats || item.uncertainStats.has(key))) return ''
  const check = keys.some(key => item.uncertainStats.has(key))
  return '<div class="item-resists" role="group" aria-label="Item resistances">' +
    keys.map((key, i) => {
      const value = item.stats[key] ?? 0
      const uncertain = item.uncertainStats.has(key)
      const label = uncertain ? 'Check' : value === 0 ? '—' : (value > 0 ? '+' : '') + value + '%'
      return '<div data-element="' + types[i] + '" title="' + key + (uncertain ? ' · Review modifiers' : ' on this item') + '">' +
        '<span>' + types[i] + '</span><strong>' + label + '</strong></div>'
    }).join('') + (check ? '<small>Check the conditions on the marked modifiers.</small>' : '') + '</div>'
}

export function itemCard(item: Item, compact = false, illustrated = false) {
  const props = Object.entries(item.properties).slice(0, compact ? 3 : 16)
  const requirements = Object.entries(item.requirements).map(([key, value]) => e(key) + ' <b>' + e(value) + '</b>').join(' · ')
  const dpsParts = [
    item.physicalDps ? 'Phys ' + Number(item.physicalDps.toFixed(1)) : '',
    item.elementalDps ? 'Ele ' + Number(item.elementalDps.toFixed(1)) : '',
    item.chaosDps ? 'Chaos ' + Number(item.chaosDps.toFixed(1)) : '',
  ].filter(Boolean)
  const modItems = item.modifierGroups.length
    ? item.modifierGroups.slice(0, compact ? 10 : 40).map(renderModifierGroup).join('')
    : item.modifiers.slice(0, compact ? 10 : 40).map(modifier => '<li><span class="mod-text">' + highlightModNumbers(modifier) + '</span></li>').join('')
  const artHeader = illustrated
    ? '<div class="wb-item-art ' + itemArtClass(item) + '" aria-hidden="true"><span class="wb-item-art-badge">' + e(item.rarity + ' · ' + item.itemClass) + '</span></div>'
    : ''
  const itemVisual = itemArtwork(item, compact ? 'lg' : 'md', item.flags.includes('Corrupted'), compact)
  return '<article class="item-card' + (illustrated ? ' is-armory' : '') + '">' + artHeader +
    '<div class="item-title ' + e(item.rarity.toLowerCase()) + (itemVisual ? ' has-visual' : '') + '">' +
    itemVisual +
    '<div class="item-title-copy">' +
    (illustrated ? '' : eyebrow(item.rarity + ' · ' + item.itemClass)) + '<h2>' +
    (compact ? e(item.name) : currencyLabel(item.name, item.rarity === 'Currency')) + '</h2>' + (item.base && item.name !== item.base ? '<p>' + (compact ? e(item.base) : currencyLabel(item.base)) + '</p>' : '') + '</div></div>' +
    itemSummaryPills(item, dpsParts, compact) + itemResistances(item) +
    (props.length || item.weaponDps ? '<div class="item-props' + (compact ? ' is-strip' : '') + '">' + props.map(([key, value]) => '<div><span>' + e(key) + '</span><b>' + e(value) + '</b></div>').join('') +
      (item.weaponDps && (!compact || props.length < 3) ? '<div class="is-highlight"><span>' + (item.properties['Reload Time'] ? 'DPS (pre-reload)' : 'Weapon DPS') + '</span><b>' + e(Number(item.weaponDps.toFixed(1))) +
        (dpsParts.length > 1 && !compact ? ' <small>(' + e(dpsParts.join(' · ')) + ')</small>' : '') + '</b></div>' : '') + '</div>' : '') +
    (modItems ? (compact ? '<div class="item-mods-head">Modifiers</div>' : '') + '<ul class="mod-list">' + modItems + '</ul>' : '') +
    (requirements ? '<div class="item-meta item-reqs"><span>Requires ' + requirements + '</span></div>' : '') + '</article>'
}

export function mapRiskDetails(lines: string[], ignored: readonly string[] = []) {
  const summary = summarizeMapRisks(lines, ignored)
  const bannerClass = summary.level === 'high' ? 'is-danger' : summary.level === 'caution' ? 'is-warn' : 'is-good'
  const counts = summary.risks.length
    ? '<div class="pill-row">' +
      (summary.highCount ? pill(summary.highCount + ' High risk', 'is-danger') : '') +
      (summary.cautionCount ? pill(summary.cautionCount + ' Caution', 'is-warn') : '') +
      '</div>'
    : ''
  const ignoredNote = summary.ignoredRisks.length
    ? '<p class="fine mt">Ignored for your build: ' + e(summary.ignoredRisks.map(r => r.text).join(' · ')) + '</p>'
    : ''
  const banner = '<div class="verdict-banner ' + bannerClass + '"><div><strong>' + e(summary.level === 'safe' ? 'No active flags' : summary.verdict) + '</strong><p>' + e(summary.detail) + '</p>' + counts + '</div></div>'
  if (!summary.risks.length) return banner + ignoredNote
  return banner + '<div class="risk-list">' + summary.risks.map(rule =>
    '<article><div class="pill-row">' + pill(rule.severity === 'high' ? 'High risk' : 'Caution', rule.severity === 'high' ? 'is-danger' : 'is-warn') +
    '<strong>' + e(rule.text) + '</strong></div>' +
    rule.lines.map(matched => '<small>' + e(matched) + '</small>').join('') +
    '<p>' + e(rule.explanation) + '</p></article>').join('') + '</div>' + ignoredNote
}

export function itemInspection(text: string | null, saved: AppState, slot?: BaselineSlot) {
  const item = text ? safeItem(text) : undefined
  if (!item) return { body: empty('crosshair', 'Copy an item first', 'Hover an item and press Ctrl+C in Path of Exile 2, then press your Lumina shortcut.') }
  const summary = isMapItem(item) ? summarizeMapRisks(item.modifiers, saved.ignoredMapRisks) : undefined
  const risks = summary?.risks.length
    ? '<section class="overlay-card map-risk-warning"><div class="overlay-card-label"><strong>Map Risks</strong><span class="pill ' +
      (summary.level === 'high' ? 'is-danger' : 'is-warn') + ' is-compact">' + e(summary.verdict) + '</span></div><div class="overlay-risk-rows">' +
      summary.risks.slice(0, 6).map(risk => '<div class="overlay-risk-row">' +
        pill(risk.severity === 'high' ? 'High' : 'Caution', risk.severity === 'high' ? 'is-danger' : 'is-warn') +
        '<span>' + e(risk.text) + '</span></div>').join('') + '</div></section>'
    : ''
  const card = itemCard(item, true)
  const comparison = overlayComparison(item, saved, slot)
  return { item, card, risks, comparison, body: risks + card + '<div id="overlay-baseline">' + comparison + '</div>' }
}

export function overlayComparison(item: Item, saved: AppState, slot?: BaselineSlot) {
  if (!isComparableGear(item)) return ''
  const choices = matchingBaselines(saved.gear, item)
  const match = choices.find(entry => entry.slot === slot) ?? preferredBaseline(saved, item)
  const baseline = match && safeItem(match.text)
  if (!match || !baseline) return ''
  const controls = choices.length > 1 ? '<div class="quick-chips overlay-slot-pills" role="group" aria-label="Compare with saved gear">' + choices.map(entry =>
    '<button type="button" class="' + (entry === match ? 'active' : '') + '" data-action="overlay-baseline:' + entry.slot +
    '" aria-pressed="' + (entry === match) + '" aria-label="Compare with ' + e(baselineLabel(entry)) + '">Slot ' + entry.slot + '</button>').join('') + '</div>' : ''
  const header = '<section class="overlay-card overlay-compare-card"><div class="overlay-card-label"><strong>vs ' +
    e(baselineLabel(match)) + '</strong>' + controls + '</div>'
  const problem = comparisonProblem(item, baseline)
  if (problem || sameItemText(baseline.raw, item.raw)) {
    return header + '<p class="fine mt-xs">' + e(problem ?? 'Copied item matches this saved baseline.') + '</p></section>'
  }
  const gaps = checkUpgrade(item, baseline, match.thresholds).filter(row => row.gap === undefined || row.gap > 0 || (row.equipGap ?? 0) > 0)
  const differences = itemDifference(item, baseline).filter(row => row.delta !== 0).slice(0, 6)
  const gapHtml = gaps.length
    ? '<div class="overlay-gap-list">' + gaps.slice(0, 4).map(row => {
      const label = row.equipGap
        ? row.key + ' equip short ' + row.equipGap
        : row.gap === undefined
          ? row.key + ' uncertain'
          : row.key + ' short ' + row.gap + row.unit
      return '<span class="pill ' + (row.gap === undefined ? 'is-warn' : 'is-danger') + ' is-compact">' + e(label) + '</span>'
    }).join('') + '</div>'
    : ''
  const deltaHtml = differences.length
    ? '<div class="overlay-delta-grid">' + differences.map(row => {
      const positive = row.delta > 0
      const absNum = Number(Math.abs(row.delta).toFixed(1)).toLocaleString()
      const isResist = row.key.endsWith('Resistance')
      const unit = isResist ? ' pp' : row.unit
      const formatted = (positive ? '▲ +' : '▼ −') + absNum + unit
      const spoken = row.key + ' ' + (positive ? 'up ' : 'down ') + absNum + (isResist ? ' percentage points' : row.unit)
      return '<div class="overlay-delta-tile ' + (positive ? 'is-gain' : 'is-loss') + '" aria-label="' + e(spoken) + '"><span>' + e(row.key) + '</span><strong>' + e(formatted) + '</strong></div>'
    }).join('') + '</div>'
    : '<p class="fine mt-xs">No numeric changes across comparable stats.</p>'
  return header + gapHtml + deltaHtml + '</section>'
}
