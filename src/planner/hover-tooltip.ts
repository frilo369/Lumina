import { parseItem } from '../items'
import type { PobGear } from '../intelligence'
import type { ModifierKind } from '../modifiers'
import { e } from '../ui'
import { plannerApi, type GemInfo, type GemInfoLine, type GemInfoProp, type GemInfoQuery, type PlannerItem } from './api'
import { gearVisual, gemVisual, resolveGemTone } from './gear-art'
import { withItemClass } from './items-model'

/** Returns a data-gem-tip value. Escape it with e() when writing HTML. */
export function gemTipAttr(query: GemInfoQuery): string {
  const { group, index, id, name, level, quality } = query
  return JSON.stringify({ group, index, id, name, level, quality })
}

export function parseGemTipAttr(value: string): GemInfoQuery | undefined {
  if (value.startsWith('slot:')) {
    const slot = /^slot:(\d+):(\d+)$/.exec(value)
    if (!slot) return
    value = gemTipAttr({ group: Number(slot[1]), index: Number(slot[2]) })
  } else if (value.startsWith('id:') || value.startsWith('name:')) {
    const split = value.indexOf(':')
    value = gemTipAttr({ [value.slice(0, split)]: value.slice(split + 1) })
  }
  let parsed: GemInfoQuery
  try {
    parsed = JSON.parse(value)
  } catch {
    return
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
  const { group, index, id, name, level, quality } = parsed
  const query: GemInfoQuery = {}
  if (typeof id === 'string' && id.trim()) query.id = id.trim()
  if (typeof name === 'string' && name.trim()) query.name = name.trim()
  if (group !== undefined || index !== undefined) {
    if (typeof group !== 'number' || !Number.isSafeInteger(group) || group < 1 ||
        typeof index !== 'number' || !Number.isSafeInteger(index) || index < 1) return
    Object.assign(query, { group, index })
  } else if (!query.id && !query.name) return
  if (level !== undefined) {
    if (!Number.isSafeInteger(level) || level < 1) return
    query.level = level
  }
  if (quality !== undefined) {
    if (!Number.isSafeInteger(quality) || quality < 0) return
    query.quality = quality
  }
  return query
}

function propertiesHtml(props: GemInfoProp[]): string {
  return props.length ? '<dl class="poe-hover-props">' + props.map(({ label, value }) =>
    '<div><dt>' + e(label) + '</dt><dd>' + e(value) + '</dd></div>',
  ).join('') + '</dl>' : ''
}

function linesHtml(lines: GemInfoLine[], label?: string, tone = ''): string {
  if (!lines.length) return ''
  return '<section class="poe-hover-lines' + tone + '">' +
    (label ? '<h4>' + e(label) + '</h4>' : '') + '<ul>' + lines.map(({ text, unsupported }) =>
      '<li>' + e(text) + (unsupported
        ? ' <small class="poe-hover-unsupported" aria-label="Not calculated by PoB2" title="Not calculated by PoB2">*</small>'
        : '') + '</li>',
    ).join('') + '</ul></section>'
}

export function renderGemTooltipHtml(info: GemInfo): string {
  const tone = info.color === 0 || info.gem_type === 'Spirit Gem' ? 'spirit' : resolveGemTone(info.name, info.lineage, info.color)
  const tier = !info.lineage && info.props.find(prop => prop.label === 'Tier')
  return '<article class="poe-hover-card tone-' + tone + '"><header class="poe-hover-header">' +
    gemVisual(info.name, info.support, 'md', { lineage: info.lineage, color: info.color }) +
    '<div class="poe-hover-heading"><div class="poe-hover-name" data-no-poe-terms>' + e(info.name) + '</div>' +
    '<div class="poe-hover-subtitle">' + e(info.gem_type) +
    (tier ? ' <span class="poe-hover-badge">Tier ' + e(tier.value) + '</span>' : '') + '</div></div></header>' +
    (info.tags.length ? '<div class="poe-hover-tags">' + info.tags.map(e).join(' · ') + '</div>' : '') +
    (info.legacy ? '<div class="poe-hover-notice">Legacy Gem</div>' : '') +
    propertiesHtml([
      ...(info.family ? [{ label: 'Category', value: info.family }] : []),
      ...info.props.filter(prop => prop.label !== 'Tier'),
    ]) +
    (info.description ? '<p class="poe-hover-description">' + e(info.description) + '</p>' : '') +
    info.sections.map(section => linesHtml(section.lines, info.sections.length > 1 ? section.label : undefined)).join('') +
    linesHtml(info.quality_lines.map(text => ({ text })), 'At +20% Quality', ' is-quality') +
    (info.flavour?.length ? '<p class="poe-hover-flavour">' + info.flavour.map(e).join('<br>') + '</p>' : '') +
    (info.corrupted ? '<div class="poe-hover-flags">Corrupted</div>' : '') + '</article>'
}

const itemProperties = ['Armour', 'Evasion Rating', 'Energy Shield', 'Spirit', 'Block Chance',
  'Physical Damage', 'Elemental Damage', 'Chaos Damage', 'Critical Hit Chance', 'Attacks per Second',
  'Quality', 'Item Level', 'Sockets', 'Charm Slots']
const requirementParts = [['Level', 'Level'], ['Strength', 'Str'], ['Dexterity', 'Dex'], ['Intelligence', 'Int']] as const
const modifierSections: { label: string; kinds: ModifierKind[]; tone?: string }[] = [
  { label: 'Enchant', kinds: ['enchant'], tone: ' is-enchant' },
  { label: 'Rune', kinds: ['rune', 'socketed'], tone: ' is-rune' },
  { label: 'Implicit', kinds: ['implicit'] },
  { label: 'Fractured', kinds: ['fractured'], tone: ' is-fractured' },
  { label: 'Explicit', kinds: ['explicit', 'unknown', 'special', 'crafted', 'desecrated', 'sanctified'] },
  { label: 'Corrupted', kinds: ['corrupted'], tone: ' is-corrupted' },
]

export function renderItemTooltipHtml(rawText: string, slotLabel?: string): string {
  const item = parseItem(rawText)
  const tone = item.rarity.toLowerCase()
  const corrupted = item.flags.includes('Corrupted')
  const base = item.base ?? item.itemClass
  const values: Record<string, string | undefined> = { ...item.properties, 'Item Level': item.itemLevel?.toString() }
  const props = itemProperties.flatMap(label => {
    const value = values[label]
    return value ? [{ label, value: value.replace(/\s*\(augmented\)/gi, '') }] : []
  })
  const requirements = requirementParts.flatMap(([key, label]) => {
    const value = item.requirements[key]
    return value > 0 ? [key === 'Level' ? label + ' ' + value : value + ' ' + label] : []
  })
  return '<article class="poe-hover-card tone-' + e(tone) + '"><header class="poe-hover-header">' +
    gearVisual({ ...item, type: item.itemClass, corrupted }, slotLabel, 'md') +
    '<div class="poe-hover-heading"><div class="poe-hover-name" data-no-poe-terms>' + e(item.name) + '</div>' +
    '<div class="poe-hover-subtitle">' + e(base === item.name ? item.itemClass : base) +
    (slotLabel ? ' <span class="poe-hover-badge">' + e(slotLabel) + '</span>' : '') + '</div></div></header>' +
    propertiesHtml(props) +
    (requirements.length ? '<p class="poe-hover-requires">Requires ' + e(requirements.join(', ')) + '</p>' : '') +
    modifierSections.map(({ label, kinds, tone }) => linesHtml(
      item.modifierGroups.filter(group => kinds.includes(group.kind)).flatMap(group => group.lines.map(text => ({ text }))),
      label, tone,
    )).join('') +
    (item.flags.length ? '<div class="poe-hover-flags">' + item.flags.map(e).join(' · ') + '</div>' : '') + '</article>'
}

/** Adapt PoB2's compact item serialization for the English clipboard parser. */
export function plannerItemTooltipText(item: Pick<PlannerItem, 'name' | 'base' | 'rarity' | 'type' | 'text'>): string {
  const text = withItemClass(item)
  const raw = text.trim().split(/\r?\n/)
  const classLine = raw[0]?.startsWith('Item Class:') ? raw.shift()! : 'Item Class: ' + item.type
  if (raw.some(line => /^-{5,}$/.test(line.trim()))) return [classLine, ...raw].join('\n')

  const selectedVariants = new Set(raw.flatMap(line => /^Selected (?:Alt )?Variant(?: \w+)?:\s*(\d+)$/.exec(line)?.[1] ?? []))
  const body: string[] = []
  let implicit = 0
  for (const line of raw.slice(raw[2] === item.base ? 3 : 2)) {
    const count = /^Implicits:\s*(\d+)$/.exec(line)
    if (count) {
      implicit = Number(count[1])
      continue
    }
    if (/^(?:Variant|Selected (?:Alt )?Variant[^:]*|Has Alt Variant[^:]*|Allow Duplicate Variants|Unique ID|League|Unreleased|Crafted|Prefix|Suffix|Rune):/.test(line)) continue
    const tags = /^(?:\{[^}]+\})+/.exec(line)?.[0] ?? ''
    const kind = /\{(rune|enchant|fractured|desecrated|crafted)\}/.exec(tags)?.[1] ?? (implicit > 0 ? 'implicit' : undefined)
    const variant = /\{variant:([\d,]+)\}/.exec(tags)?.[1]
    implicit = Math.max(0, implicit - 1)
    if (variant && !variant.split(',').some(id => selectedVariants.has(id))) continue
    const cleaned = line.slice(tags.length)
      .replace(/^LevelReq:\s*(\d+)$/, 'Requires: Level $1')
      .replace(/^Evasion:/, 'Evasion Rating:')
      .replace(/^Quality:\s*(\d+)$/, 'Quality: +$1%')
      .replace(/^Twice Corrupted$/, 'Corrupted')
    body.push(cleaned + (kind ? ' (' + kind + ')' : ''))
  }
  return [classLine, 'Rarity: ' + item.rarity[0] + item.rarity.slice(1).toLowerCase(),
    item.name, ...(item.base && item.base !== item.name ? [item.base] : []), '--------', ...body].join('\n')
}

export function equippedItemTooltipText(item: PobGear): string {
  const name = item.name || item.base
  const rarity = item.rarity || 'Normal'
  const type = item.slot.replace(/ \d+(?: (?:Swap|Set 3))?$/, '')
  const text = item.text || ['Rarity: ' + rarity, name, item.base, item.corrupted ? 'Corrupted' : ''].join('\n')
  return plannerItemTooltipText({ name, rarity, type, text, base: item.base })
}

const gemCache = new Map<string, GemInfo>()
const pendingGems = new Map<string, Promise<GemInfo>>()
let cacheBuild = ''
let cacheGeneration = 0

export function clearHoverTooltipCache() {
  gemCache.clear()
  pendingGems.clear()
  cacheGeneration++
}

function queryGem(buildId: string, query: GemInfoQuery): Promise<GemInfo> {
  if (cacheBuild !== buildId) {
    clearHoverTooltipCache()
    cacheBuild = buildId
  }
  const key = gemTipAttr(query)
  const cached = gemCache.get(key)
  if (cached) return Promise.resolve(cached)
  const pending = pendingGems.get(key)
  if (pending) return pending

  const generation = cacheGeneration
  const request = plannerApi.gemInfo(buildId, query).then(info => {
    if (generation === cacheGeneration) {
      if (gemCache.size >= 256) gemCache.delete(gemCache.keys().next().value!)
      gemCache.set(key, info)
    }
    return info
  }).finally(() => {
    if (pendingGems.get(key) === request) pendingGems.delete(key)
  })
  pendingGems.set(key, request)
  return request
}

const selector = '[data-gem-tip], [data-item-tip]'
const tipId = 'poe-hover-tooltip'
const margin = 8
const gap = 8

function placeTooltip(tip: HTMLElement, anchor: Element) {
  const viewport = tip.ownerDocument.documentElement
  const width = viewport.clientWidth
  const height = viewport.clientHeight
  const rect = anchor.getBoundingClientRect()
  const right = width - rect.right - gap - margin
  const left = rect.left - gap - margin
  const side = right >= Math.min(360, left) ? right : left
  const beside = side >= 220
  const below = height - rect.bottom - gap - margin
  const above = rect.top - gap - margin
  const clamp = (value: number, end: number) => Math.max(margin, Math.min(value, end))

  tip.style.maxWidth = (beside ? side : width - 2 * margin) + 'px'
  tip.style.maxHeight = Math.max(0, Math.min(height - 24, beside ? height - 24 : Math.max(above, below))) + 'px'
  tip.hidden = false
  const w = tip.offsetWidth
  const h = tip.offsetHeight
  tip.style.left = clamp(beside ? (side === right ? rect.right + gap : rect.left - gap - w) : rect.left, width - w - margin) + 'px'
  tip.style.top = clamp(beside ? rect.top : (below >= above ? rect.bottom + gap : rect.top - gap - h), height - h - margin) + 'px'
}

export function installHoverTooltips(opts: {
  root: HTMLElement
  getBuildId: () => string
  getItemText: (itemKey: string) => { text: string; slot?: string } | undefined
  desktop: boolean
}): () => void {
  const { root } = opts
  const tip = root.querySelector<HTMLElement>('#' + tipId) ?? root.ownerDocument.createElement('div')
  tip.id = tipId
  tip.className = 'poe-hover-tooltip'
  tip.setAttribute('role', 'tooltip')
  tip.hidden = true
  if (tip.parentElement !== root) root.append(tip)

  const events = new AbortController()
  const { signal } = events
  const view = root.ownerDocument.defaultView
  let anchor: Element | undefined
  let timer: number | undefined
  let serial = 0

  function dismiss() {
    serial++
    view?.clearTimeout(timer)
    if (anchor && !tip.hidden) {
      const ids = (anchor.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(id => id && id !== tipId)
      if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '))
      else anchor.removeAttribute('aria-describedby')
    }
    anchor = undefined
    tip.hidden = true
  }

  function target(node: EventTarget | null): Element | undefined {
    const match = node instanceof Element ? node.closest(selector) : null
    return match && root.contains(match) ? match : undefined
  }

  function schedule(next: Element | undefined, delay: number) {
    if (next === anchor) return
    dismiss()
    if (!next) return
    anchor = next
    const request = serial
    timer = view?.setTimeout(async () => {
      if (request !== serial || !root.contains(next)) return
      const key = next.getAttribute('data-gem-tip')
      try {
        let html
        if (key !== null) {
          const query = parseGemTipAttr(key)
          const build = opts.getBuildId()
          if (!opts.desktop || !build || !query) return
          const result = queryGem(build, query)
          const generation = cacheGeneration
          const info = await result
          if (request !== serial || generation !== cacheGeneration || build !== opts.getBuildId()) return
          html = renderGemTooltipHtml(info)
        } else {
          const item = opts.getItemText(next.getAttribute('data-item-tip') ?? '')
          if (!item?.text) return
          html = renderItemTooltipHtml(item.text, item.slot)
        }
        if (!root.contains(next)) return
        tip.innerHTML = html
        placeTooltip(tip, next)
        const ids = new Set((next.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean))
        ids.add(tipId)
        next.setAttribute('aria-describedby', [...ids].join(' '))
      } catch {
        // A missing gem, unavailable worker, or invalid item copy leaves the tooltip hidden.
      }
    }, delay)
  }

  root.addEventListener('pointerover', event => {
    if (event.pointerType !== 'touch') schedule(target(event.target), 110)
  }, { signal })
  root.addEventListener('pointerout', event => {
    if (anchor && target(event.target) === anchor && target(event.relatedTarget) !== anchor) dismiss()
  }, { signal })
  root.addEventListener('focusin', event => {
    if (event.target instanceof Element && event.target.matches(':focus-visible')) schedule(target(event.target), 0)
  }, { signal })
  root.addEventListener('focusout', event => {
    if (anchor && target(event.target) === anchor && target(event.relatedTarget) !== anchor) dismiss()
  }, { signal })
  root.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss() }, { signal, capture: true })
  root.addEventListener('pointerdown', dismiss, { signal, capture: true })
  root.addEventListener('scroll', dismiss, { signal, capture: true })
  view?.addEventListener('scroll', dismiss, { signal })
  view?.addEventListener('resize', dismiss, { signal })
  view?.addEventListener('blur', dismiss, { signal })

  // The dashboard replaces both whole pages and individual planner panels.
  const observer = new MutationObserver(() => {
    if (anchor && !root.contains(anchor)) dismiss()
    if (tip.parentElement !== root) root.append(tip)
  })
  observer.observe(root, { childList: true, subtree: true })
  return () => {
    events.abort()
    observer.disconnect()
    dismiss()
    tip.remove()
  }
}
