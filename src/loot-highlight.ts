import { parseItem } from './items'
import { e } from './ui'

const itemRarity = ['Normal', 'Magic', 'Rare', 'Unique'] as const
const classes = ['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Bows', 'Quivers', 'Rings', 'Amulets', 'Waystones', 'Stackable Currency'] as const
const palettes = {
  amber: { text: '255 222 153', border: '209 146 52', background: '27 21 14', css: '#ffde99', surface: '#1b150e' },
  jade: { text: '177 255 214', border: '89 168 128', background: '15 31 26', css: '#b1ffd6', surface: '#0f1f1a' },
  violet: { text: '236 211 255', border: '154 109 203', background: '30 20 43', css: '#ecd3ff', surface: '#1e142b' },
} as const
type Fields = { itemClass: string; rarity: string; level: string; style: string; text: string }
type Sample = { name: string; verdict: 'Highlighted' | 'Unchanged' | 'Not enough item data' }
type Preview = { rule?: string; sample?: Sample; css?: string; surface?: string; hint?: string }

export function previewLootHighlight({ itemClass, rarity, level, style, text }: Fields): Preview {
  if (itemClass && !classes.some(value => value === itemClass) ||
      rarity && !itemRarity.some(value => value === rarity) ||
      level && (!/^\d{1,3}$/.test(level) || Number(level) < 1 || Number(level) > 100) ||
      !Object.hasOwn(palettes, style)) return { hint: 'Choose a supported class, rarity, item level and style.' }
  if (!itemClass && !rarity && !level) return { hint: 'Add at least one condition so the rule does not highlight everything.' }
  const palette = palettes[style as keyof typeof palettes]
  const lines = ['# Lumina highlight block; no Hide rules', 'Show',
    ...(itemClass ? ['    Class == "' + itemClass + '"'] : []),
    ...(rarity ? ['    Rarity == ' + rarity] : []),
    ...(level ? ['    ItemLevel >= ' + String(Number(level))] : []),
    '    SetTextColor ' + palette.text + ' 255', '    SetBorderColor ' + palette.border + ' 255',
    '    SetBackgroundColor ' + palette.background + ' 235']
  let sample: Sample | undefined
  let hint: string | undefined
  if (text.trim()) {
    try {
      if (text.trim().length > 16000 || (text.match(/^Item Class:/gmi) ?? []).length !== 1) throw Error('Expected one item')
      const item = parseItem(text)
      const checks: Array<boolean | undefined> = []
      if (itemClass) checks.push(item.itemClass ? item.itemClass.toLowerCase() === itemClass.toLowerCase() : undefined)
      if (rarity) checks.push(itemRarity.some(value => value === item.rarity) ? item.rarity === rarity : undefined)
      if (level) checks.push(item.itemLevel === undefined ? undefined : item.itemLevel >= Number(level))
      sample = { name: item.name, verdict: checks.includes(false) ? 'Unchanged' :
        checks.includes(undefined) ? 'Not enough item data' : 'Highlighted' }
    } catch {
      hint = 'Paste one full item copy to preview it. The highlight block is still available.'
    }
  }
  return { rule: lines.join('\n') + '\n', sample, css: palette.css, surface: palette.surface, hint }
}

const blank: Fields = { itemClass: '', rarity: '', level: '', style: 'amber', text: '' }
let draft = blank
let result = previewLootHighlight(draft)

export function lootHighlightRule() { return result.rule }
function readFields(data: FormData): Fields {
  return {
    itemClass: String(data.get('class') ?? ''),
    rarity: String(data.get('rarity') ?? ''),
    level: String(data.get('itemLevel') ?? '').trim(),
    style: String(data.get('style') ?? ''),
    text: String(data.get('sample') ?? '').slice(0, 16001),
  }
}
export function applyLootHighlight(data: FormData) {
  draft = readFields(data)
  result = previewLootHighlight(draft)
  return lootHighlightOutput()
}
export function invalidateLootHighlight(data: FormData) { draft = readFields(data); result = {} }

function lootHighlightOutput() {
  const sample = result.sample
  return (result.hint ? '<p class="fine">' + e(result.hint) + '</p>' : '') +
    (sample ? '<p class="fine loot-preview-verdict">' + e(sample.verdict) + ': ' +
      (sample.verdict === 'Highlighted'
        ? '<b class="loot-preview-label" style="color:' + result.css + ';background:' + result.surface + '">' + e(sample.name) + '</b>'
        : e(sample.name)) + '</p>' : '') +
    (result.rule ? '<label class="field" for="loot-highlight-block">Highlight block</label>' +
      '<textarea id="loot-highlight-block" rows="5" readonly spellcheck="false">' + e(result.rule) + '</textarea>' +
      '<div class="actions controls"><button class="button" type="button" data-action="copy-loot-highlight">Copy highlight block</button></div>' : '')
}

export function renderLootHighlight() {
  const options = (choices: readonly string[], value: string, empty?: string) =>
    (empty ? '<option value="">' + e(empty) + '</option>' : '') +
    choices.map(name => '<option value="' + e(name) + '"' + (name === value ? ' selected' : '') + '>' +
      e(name.charAt(0).toUpperCase() + name.slice(1)) + '</option>').join('')
  return '<details class="panel loot-preview" data-details-key="loot-highlight"><summary>Loot highlight preview</summary>' +
    '<div class="loot-preview-body"><p class="fine">Preview one highlight rule on an item you copy. Nothing is hidden or installed. If you use the block in an existing filter, rule order can affect the result.</p>' +
    '<form id="loot-highlight-form"><div class="tool-controls">' +
    '<label>Item class<select name="class">' + options(classes, draft.itemClass, 'Any class') + '</select></label>' +
    '<label>Rarity<select name="rarity">' + options(itemRarity, draft.rarity, 'Any rarity') + '</select></label>' +
    '<label>Minimum item level<input name="itemLevel" type="number" min="1" max="100" step="1" value="' + e(draft.level) + '"></label>' +
    '<label>Highlight style<select name="style">' + options(Object.keys(palettes), draft.style) + '</select></label></div>' +
    '<label class="field" for="loot-highlight-sample">Copied item (optional)</label><textarea id="loot-highlight-sample" name="sample" rows="3" maxlength="16000" spellcheck="false">' + e(draft.text) + '</textarea>' +
    '<div class="actions controls"><button class="button primary" type="submit">Preview highlight</button></div></form>' +
    '<div id="loot-highlight-result" aria-live="polite">' + lootHighlightOutput() + '</div></div></details>'
}
