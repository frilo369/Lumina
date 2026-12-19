import uniqueNames from './price-reference-uniques.json'
import dropGroups from './price-reference-drops.json'
import { poe2dbItemReference, tradeSiteReference } from './references'
import type { PriceCheckDraft } from './trade-search'
import { e } from './ui'

// Exact English base/name records and drop relations, not inferred item identities.
const namesByBase = new Map<string, string[]>(Object.entries(uniqueNames))
const byDropInput = new Map<string, string[]>()
for (const [inputs, outputs] of dropGroups) for (const id of inputs) {
  const group = [...(byDropInput.get(id) ?? []), ...inputs.filter(input => input !== id), ...outputs.filter(output => output !== id)]
  byDropInput.set(id, [...new Set(group)])
}

function exactBase(draft: PriceCheckDraft) {
  return draft.itemBase?.trim() || draft.itemName.trim()
}

export function unidentifiedPriceCandidates(draft: PriceCheckDraft) {
  return draft.rarity === 'Unique' && draft.unidentified
    ? (namesByBase.get(exactBase(draft)) ?? []).filter(name => !/^INCOMPLETE$/i.test(name))
    : []
}

function itemReference(name: string, base: string, rarity: string, itemClass: string, unidentified = false) {
  return poe2dbItemReference({ name, base, rarity, itemClass, flags: unidentified ? ['Unidentified'] : [] })
}

function relatedPriceItems(draft: PriceCheckDraft) {
  if (draft.unidentified) return []
  const namespace = draft.rarity === 'Unique' ? 'UNIQUE' : draft.mode === 'gem' ? 'GEM' :
    (draft.rarity === 'Currency' || draft.mode === 'currency') ? 'ITEM' : undefined
  if (!namespace) return []
  const key = namespace + '::' + draft.itemName + (namespace === 'UNIQUE' ? ' // ' + exactBase(draft) : '')
  return (byDropInput.get(key) ?? []).map(id => {
    const [kind, identity] = id.split('::')
    const [name, base] = identity.split(' // ')
    return { name, base, kind }
  }).filter(({ name }) => Boolean(name))
}

export function priceCheckReferenceUrl(draft: PriceCheckDraft, target: string) {
  if (target === 'item') return itemReference(draft.itemName, exactBase(draft), draft.rarity, draft.itemClass, draft.unidentified)
  const match = /^(unique|related):(\d{1,3})$/.exec(target)
  if (!match) return undefined
  const index = Number(match[2])
  if (match[1] === 'unique') {
    const name = unidentifiedPriceCandidates(draft)[index]
    if (!name || !draft.league.trim()) return undefined
    const filters = {
      type_filters: { filters: { rarity: { option: 'unique' } } },
      misc_filters: { filters: { identified: { option: 'true' },
        ...(draft.corrupted === 'any' ? {} : { corrupted: { option: draft.corrupted === 'yes' ? 'true' : 'false' } }) } },
    }
    const query = { query: { status: { option: draft.status }, name, type: exactBase(draft), filters }, sort: { price: 'asc' } }
    return tradeSiteReference(draft.league) + '?q=' + encodeURIComponent(JSON.stringify(query))
  }
  const row = relatedPriceItems(draft)[index]
  if (!row) return undefined
  return itemReference(row.name, row.base || row.name, row.kind === 'UNIQUE' ? 'Unique' : 'Normal', '')
}

export function renderPriceCheckReferences(draft: PriceCheckDraft, prefix: string) {
  const candidates = unidentifiedPriceCandidates(draft)
  const related = relatedPriceItems(draft)
  const button = (caption: string, target: string, label?: string) => '<button type="button" class="button pc-mini-btn" data-action="' +
    prefix + '-item-reference:' + e(target) + '"' + (label ? ' aria-label="' + e(label) + '"' : '') + '>' +
    e(caption) + '</button>'
  return '<details class="pc-disclosure" data-details-key="' + prefix +
    '-item-references"><summary><span>Item references' + (candidates.length ? ' (' + candidates.length + ' possible uniques)' : '') +
    '</span></summary><div class="pc-disclosure-body">' +
    button('Open item on PoE2DB', 'item') +
    (prefix === 'wb-pc' && !draft.unidentified && !draft.itemKey.includes('PoB2 Base Comparison') && ['equipment', 'jewel', 'flask', 'unique'].includes(draft.mode)
      ? '<button type="button" class="button pc-mini-btn" data-action="wb-pc-craft-snapshot">Save copy to Craft Inventory</button>' : '') +
    (draft.unidentified && draft.rarity === 'Unique'
      ? '<p class="fine">' + (candidates.length
        ? 'Possible matches for this exact base. Opens an identified comparison on Trade without changing this item or its price check.'
        : 'The saved catalog has no named match for this exact base. The unidentified search still uses the original base.') + '</p>' +
        '<div class="pc-chip-group" role="group" aria-label="Possible unique identities">' +
        candidates.map((name, i) => button(name, 'unique:' + i, 'Check ' + name + ' on Trade')).join('') + '</div>'
      : '') +
    (related.length ? '<p class="fine">Related drops and entry items from the saved reference. They are not price estimates or guaranteed drops.</p>' +
      '<div class="pc-chip-group" role="group" aria-label="Related items">' +
      related.map(({ name, base }, i) => button(name + (base ? ' (' + base + ')' : ''), 'related:' + i, 'Open ' + name + (base ? ' (' + base + ')' : '') + ' on PoE2DB')).join('') +
      '</div>' : '') + '</div></details>'
}
