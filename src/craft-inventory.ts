import { parseItem, type Item } from './items'
import { localCollection } from './storage'
import { e, icon, panelTitle } from './ui'

const key = 'lumina.craft-inventory.v1'
export const CRAFT_INVENTORY_MAX = 30
const RAW_MAX = 12000
export const CRAFT_INVENTORY_IMPORT_MAX = 900000
type InventoryEntry = { id: string; raw: string; note: string; savedAt: number }
type Imported = Pick<InventoryEntry, 'raw' | 'note'>

function exactCopy(input: unknown): { raw: string; item: Item } {
  if (typeof input !== 'string' || input.length > RAW_MAX) throw new Error('Paste one complete item copy (up to 12,000 characters).')
  const raw = input.replace(/\r\n?/g, '\n').trim()
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(raw) ||
      !/^Item Class: [^\n]+\nRarity: [^\n]+\n/i.test(raw) ||
      (raw.match(/^Item Class:/gmi) ?? []).length !== 1) throw new Error('Paste one complete in-game item with Item Class and Rarity headers.')
  return { raw, item: parseItem(raw) }
}
function exactNote(note: unknown) {
  if (note === undefined) return ''
  if (typeof note !== 'string' || note.length > 120 || /[\u0000-\u001f\u007f]/u.test(note)) throw new Error('Keep a snapshot note to 120 characters on one line.')
  return note.trim()
}
export function decodeCraftInventoryImport(text: string): Imported[] {
  if (text.length > CRAFT_INVENTORY_IMPORT_MAX) throw new Error('The inventory file is too large.')
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('Choose a valid Lumina Craft inventory JSON file.') }
  if (!data || typeof data !== 'object') throw new Error('No Lumina Craft inventory data found.')
  const doc = data as { kind?: unknown; version?: unknown; items?: unknown }
  if (doc.kind !== 'lumina-craft-inventory' || doc.version !== 1 || !Array.isArray(doc.items) ||
      doc.items.length > CRAFT_INVENTORY_MAX) throw new Error('This file is not a supported Lumina Craft inventory export.')
  const items = new Map<string, Imported>()
  for (const row of doc.items) {
    if (!row || typeof row !== 'object') throw new Error('An item snapshot is invalid. Nothing was imported.')
    const { raw } = exactCopy(row.raw)
    const note = exactNote(row.note)
    if (!items.has(raw)) items.set(raw, { raw, note })
  }
  return [...items.values()]
}
export function decodeInventoryRows(stored: unknown) {
    if (!Array.isArray(stored) || stored.length > CRAFT_INVENTORY_MAX) throw new Error()
    const ids = new Set<string>()
    return stored.map((row): InventoryEntry => {
      if (typeof row?.id !== 'string' || !/^[\da-f-]{36}$/i.test(row.id) || ids.has(row.id) ||
          !Number.isSafeInteger(row.savedAt) || row.savedAt <= 0) throw new Error()
      ids.add(row.id)
      return { id: row.id, raw: exactCopy(row.raw).raw, note: exactNote(row.note), savedAt: row.savedAt }
    })
}
let inventory = localCollection(key, 'craft inventory', decodeInventoryRows)
let entries = inventory.rows
let selected = entries[0]?.id
let inventoryQuery = ''
export function reloadCraftInventory() {
  inventory = localCollection(key, 'craft inventory', decodeInventoryRows)
  entries = inventory.rows
  selected = entries[0]?.id
  inventoryQuery = ''
}
function save(next: InventoryEntry[]) {
  if (next.length > CRAFT_INVENTORY_MAX) throw new Error('Keep up to 30 snapshots. Export or remove an older item first.')
  inventory.write(JSON.stringify(next))
  entries = next
}
export function addCraftInventory(rawInput: unknown, noteInput: unknown) {
  const { raw } = exactCopy(rawInput)
  const note = exactNote(noteInput)
  const existing = entries.find(row => row.raw === raw)
  if (existing) { selected = existing.id; inventoryQuery = ''; return false }
  const id = crypto.randomUUID()
  save([{ id, raw, note, savedAt: Date.now() }, ...entries])
  selected = id
  inventoryQuery = ''
  return true
}
export function importCraftInventory(text: string) {
  const known = new Set(entries.map(row => row.raw))
  const imported = decodeCraftInventoryImport(text).filter(row => !known.has(row.raw))
  if (!imported.length) return 0
  const at = Date.now()
  const newEntries = imported.map(row => ({ ...row, id: crypto.randomUUID(), savedAt: at }))
  save([...newEntries, ...entries])
  selected = newEntries[0].id
  inventoryQuery = ''
  return newEntries.length
}
export function exportCraftInventory() {
  return JSON.stringify({ kind: 'lumina-craft-inventory', version: 1, items: entries.map(({ raw, note }) => ({ raw, note })) }, null, 2) + '\n'
}
export function selectCraftInventory(id: string) {
  if (!entries.some(row => row.id === id)) return false
  selected = id
  return true
}
/** Author-documented external handoff. Never used until explicit user confirmation. */
export function craftOfExileInventoryLink(raw: string) {
  const copy = exactCopy(raw).raw
  const url = 'https://beta.craftofexile.com/?game=poe2&eimport=' + encodeURIComponent(copy)
  return url.length <= 7000 ? url : undefined
}
export function craftInventoryEntry(id: string) { return entries.find(row => row.id === id) }
export function removeCraftInventory(id: string) {
  if (!craftInventoryEntry(id)) return false
  save(entries.filter(row => row.id !== id))
  if (selected === id) selected = entries[0]?.id
  return true
}

export function updateCraftInventoryNote(id: string, value: unknown) {
  const row = craftInventoryEntry(id)
  if (!row) return false
  const note = exactNote(value)
  if (note === row.note) return false
  save(entries.map(entry => entry.id === id ? { ...entry, note } : entry))
  return true
}

export function renderCraftInventoryList(query?: string) {
  if (query !== undefined) inventoryQuery = query.slice(0, 100)
  const terms = inventoryQuery.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const rows = entries.map(row => ({ row, item: exactCopy(row.raw).item })).filter(({ row, item }) => {
    const haystack = [item.name, item.base, item.rarity, item.itemClass, row.note].join(' ').toLowerCase()
    return terms.every(term => haystack.includes(term))
  })
  return rows.length ? rows.map(({ row, item }) =>
    '<div class="craft-inventory-row"><button type="button" class="button" aria-pressed="' + (row.id === selected) +
    '" data-action="craft-inventory-select:' + e(row.id) + '" data-focus-key="craft-inventory-row-' + e(row.id) + '">' +
    e(item.name) + '</button><p class="fine">' + e([item.base && item.base !== item.name ? item.base : '',
      item.itemLevel === undefined ? '' : 'Item level ' + item.itemLevel, row.note].filter(Boolean).join(' / ')) + '</p></div>'
  ).join('') : '<p class="fine">' + (entries.length ? 'No saved items match this search.' : 'No copied items saved yet.') + '</p>'
}

export function renderCraftInventory() {
  if (inventory.error) return '<p role="alert" class="error">' + e(inventory.error) + '</p>'
  const current = selected ? craftInventoryEntry(selected) : undefined
  const card = current && exactCopy(current.raw).item
  const command = (label: string, id: string, action: string, glyph: string) =>
    '<button type="button" class="button" data-action="' + action + ':' + e(id) + '">' + icon(glyph, 14) + e(label) + '</button>'
  return '<div class="craft-inventory-grid"><section class="panel">' + panelTitle('plus', 'Save a copied item') +
    '<p class="fine">Snapshots stay on this computer. This is not a read of your game stash.</p>' +
    '<form id="craft-inventory-form"><label for="craft-inventory-copy" class="field">Full item copy</label><textarea id="craft-inventory-copy" name="item" maxlength="' + RAW_MAX + '" rows="5" required></textarea>' +
    '<label class="field" for="craft-inventory-note">Note (optional)</label><input id="craft-inventory-note" name="note" maxlength="120">' +
    '<div class="actions controls"><button type="submit" class="button primary">Save item snapshot</button></div></form>' +
    '<details data-details-key="craft-inventory-portable"><summary>Import or export snapshots</summary>' +
    '<label class="field" for="craft-inventory-import">Append snapshots from Lumina Craft JSON</label><input type="file" accept=".json,application/json" id="craft-inventory-import">' +
    (entries.length ? '<div class="actions controls"><button type="button" class="button" data-action="craft-inventory-export">Export snapshots</button></div>' : '') + '</details></section>' +
    '<section class="panel">' + panelTitle('journal', 'Saved snapshots (' + entries.length + '/' + CRAFT_INVENTORY_MAX + ')') +
    (entries.length ? '<label class="field" for="craft-inventory-search">Find a saved item</label><input id="craft-inventory-search" type="search" maxlength="100" value="' +
      e(inventoryQuery) + '" placeholder="Name, base, rarity, class, or note">' : '') +
    '<div id="craft-inventory-results" aria-live="polite">' + renderCraftInventoryList() + '</div>' +
    (current && card ? '<div class="tool-divider"><h3>' + e(card.name) + '</h3><div class="actions controls">' +
      command('Copy item text', current.id, 'craft-inventory-copy', 'copy') +
      command('Open in emulator', current.id, 'craft-inventory-emulate', 'flask') +
      command('Compare on Craft of Exile', current.id, 'craft-inventory-reference', 'external') +
      command('Remove snapshot', current.id, 'craft-inventory-remove', 'close') + '</div>' +
      '<form id="craft-inventory-note-form"><input type="hidden" name="snapshotId" value="' + e(current.id) +
      '"><label class="field" for="craft-inventory-edit-note">Snapshot note</label>' +
      '<input id="craft-inventory-edit-note" name="note" maxlength="120" value="' + e(current.note) + '">' +
      '<div class="actions controls"><button class="button" type="submit">Save note</button></div></form>' +
      '<details data-details-key="craft-inventory-item"><summary>Inspect saved item text</summary><pre class="fine" style="white-space:pre-wrap">' + e(current.raw) + '</pre></details></div>' : '') +
    '</section></div>'
}
