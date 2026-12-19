const terms = {
  life: ['Maximum Life', 'Max Life', 'Life Regeneration', 'Life Recovery', 'Life Leech', 'Life Flask', 'Life'],
  mana: ['Maximum Mana', 'Max Mana', 'Mana Regeneration', 'Mana Recovery', 'Mana Leech', 'Mana Cost', 'Mana Flask', 'Mana'],
  es: ['Maximum Energy Shield', 'Max Energy Shield', 'Energy Shield Recharge', 'Energy Shield', 'ES'],
  spirit: ['Maximum Spirit', 'Spirit Reservation', 'Spirit Reserved', 'Spirit Free', 'Spirit'],
  armour: ['Armour Break', 'Armour', 'Armor'],
  evasion: ['Evasion Rating', 'Evasion', 'Evade Chance', 'Evade', 'Deflect'],
  block: ['Block Chance'],
  ward: ['Ward'],
  fire: ['Fire Resistance', 'Fire Res', 'Fire Damage', 'Ignite', 'Ignited', 'Igniting', 'Burning', 'Burn', 'Flammability', 'Fire'],
  cold: ['Cold Resistance', 'Cold Res', 'Cold Damage', 'Freeze', 'Frozen', 'Freezing', 'Chill', 'Chilled', 'Chilling', 'Frostbite', 'Cold'],
  lightning: ['Lightning Resistance', 'Lightning Res', 'Light Res', 'Lightning Damage', 'Electrocute', 'Electrocuted', 'Shock', 'Shocked', 'Shocking', 'Lightning', 'Light'],
  chaos: ['Chaos Resistance', 'Chaos Res', 'Chaos Damage', 'Poison', 'Poisoned', 'Poisoning', 'Wither', 'Withered', 'Withering', 'Chaos'],
  phys: ['Physical Damage', 'Physical Reduction', 'Physical', 'Bleed', 'Bleeding', 'Impale', 'Impaled', 'Phys'],
  elemental: ['Elemental Resistances', 'Elemental Resistance', 'Elemental Res', 'Ele Res', 'Elemental Damage', 'Elemental Ailments', 'Elemental'],
  str: ['Strength', 'Str'],
  dex: ['Dexterity', 'Dex'],
  int: ['Intelligence', 'Int'],
  crit: ['Critical Hit Chance', 'Critical Hit', 'Critical Strike Chance', 'Critical Strike', 'Critical Damage', 'Crit Chance', 'Crit Multiplier', 'Crit Multi', 'Crit'],
  speed: ['Movement Speed', 'Move Speed', 'Attack Speed', 'Cast Speed', 'Skill Speed', 'Action Speed', 'MS'],
  corrupted: ['Corrupted'],
  honour: ['Maximum Honour', 'Honour Restored', 'Honour'],
} as const

export type PoeTermKind = keyof typeof terms
export type PoeTermSegment = { text: string; kind?: PoeTermKind }

const kindByTerm = new Map<string, PoeTermKind>()
for (const kind of Object.keys(terms) as PoeTermKind[]) {
  for (const term of terms[kind]) kindByTerm.set(term.toLowerCase(), kind)
}

// Whole Unicode words, allowing horizontal whitespace within a phrase.
const wordChar = '[\\p{L}\\p{M}\\p{N}\\p{Pc}]'
const phrasePattern = [...kindByTerm.keys()]
  .sort((a, b) => b.length - a.length)
  .map(term => term.replaceAll(' ', '[^\\S\\r\\n]+'))
  .join('|')
const termPattern = new RegExp('(?<!' + wordChar + ')(?:' + phrasePattern + ')(?!' + wordChar + ')', 'giu')
const abbreviations = new Set(['es', 'str', 'dex', 'int'])
const exactAbbreviations = new Set(['ES', 'Str', 'STR', 'Dex', 'DEX', 'Int', 'INT'])
const currencySuffix = /^\s+(?:orbs?|shards?|splinters?)\b/i
const storageSuffix = /^\s+(?:saves?|drafts?|files?|backups?|data|json|meta(?:data)?|cache(?:s)?)\b/i
const lightValue = /^(?::|[^\S\r\n]+(?:%|[+\-\u2212]\d+(?:\.\d+)?(?=%|\s|$)|\d+(?:\.\d+)?%))/
const speedPrefix = /(?:[+\-\u2212]|\d[^\S\r\n]*%)[^\S\r\n]*$/

export function tokenizePoeTerms(text: string): PoeTermSegment[] {
  const segments: PoeTermSegment[] = []
  let end = 0
  for (const match of text.matchAll(termPattern)) {
    const word = match[0]
    const key = word.toLowerCase().replace(/\s+/g, ' ')
    const kind = kindByTerm.get(key)
    if (!kind) continue
    const start = match.index!
    const next = start + word.length
    if (abbreviations.has(key) && !exactAbbreviations.has(word)) continue
    if (key === 'light' && (word !== 'Light' || (text.trim() !== word && !lightValue.test(text.slice(next))))) continue
    if (key === 'chaos' && currencySuffix.test(text.slice(next))) continue
    if (key === 'phys' && !word.startsWith('P') && !/^[^\S\r\n]+(?:dps|damage)\b/i.test(text.slice(next))) continue
    if (key === 'ms' && (word !== 'MS' || !speedPrefix.test(text.slice(0, start)))) continue
    if (key === 'corrupted' && storageSuffix.test(text.slice(next))) continue
    if (start > end) segments.push({ text: text.slice(end, start) })
    segments.push({ text: word, kind })
    end = next
  }
  if (end < text.length) segments.push({ text: text.slice(end) })
  return segments
}

const htmlEscapes: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}

export function formatPoeTermsHtml(text: string): string {
  return tokenizePoeTerms(text).map(segment => {
    const escaped = segment.text.replace(/[&<>"']/g, char => htmlEscapes[char])
    return segment.kind ? '<span class="poe-term is-' + segment.kind + '">' + escaped + '</span>' : escaped
  }).join('')
}

const skipSelector = [
  'script', 'style', 'textarea', 'input', 'select', 'option', 'optgroup', 'kbd', 'svg', 'math', 'code', 'pre',
  'noscript', 'template', 'canvas', 'title', '[contenteditable="true"]', '[contenteditable=""]',
  '[contenteditable="plaintext-only"]', '.poe-term', '[data-no-poe-terms]', '.sr-only',
  'h1', '.side-nav', '.topbar', '.shell-footer', '.brand', '.overlay-brand', '.overlay-topbar',
  '.overlay-tabs', '.overlay-start-tabs', '.overlay-footer', '.sub-tabs', '.pob-tabs',
  '.button.primary', '.planner-build-switch', '.pob-editbar-delta', '.note-colour',
  '.item-card h3', '.item-title', '.item-name', '.overlay-history-name', '.overlay-compass-head h3',
  '.overlay-build-hero > h2', '.pob-overview-title-row > h3', '.planner-inspector-copy > h4',
  '.planner-slot-copy > b', '.planner-stash-copy > b', '.planner-unique-copy > b', '.planner-pool-swap-copy > b',
  'strong[class^="rarity-"]', '[class^="pob-rarity-"]', '.pc-detail-title > strong', '.pc-detail-title', '.pc-seller-line',
  '.pc-detail-foot', '.pc-league-wrap', '.wb-shortlist-copy > strong',
  '.currency-label', '.eco-item-name', '.overlay-cur-name', '.overlay-cur-title', '.overlay-ninja-orb',
  '.overlay-pop-name', '.overlay-result-info > strong', '.overlay-hero-title > h2', '.overlay-info-name', '.hud-item-copy',
  '.overlay-defaults-bar .quick-chips', '.overlay-history-meta', '.overlay-recent-chip', '.overlay-bag-chip',
  '.overlay-conv-picker', '.overlay-conv-menu', '.conv-source', '.conv-target',
  '.tri-label', '.conv-inverse', '[data-action^="craft-quick-material:"]', '[data-action^="craft-template:"]',
  '[data-action^="default-currency:"]',
].join(', ')

function colorText(text: Text): number {
  if (!text.data.trim() || !text.parentNode) return 0
  const segments = tokenizePoeTerms(text.data)
  if (!segments.some(segment => segment.kind)) return 0
  const doc = text.ownerDocument
  const fragment = doc.createDocumentFragment()
  for (const segment of segments) {
    if (segment.kind) {
      const span = doc.createElement('span')
      span.className = 'poe-term is-' + segment.kind
      span.textContent = segment.text
      fragment.append(span)
    } else {
      fragment.append(doc.createTextNode(segment.text))
    }
  }
  text.parentNode.replaceChild(fragment, text)
  return 1
}

export function applyPoeTermColors(root: Node): number {
  const parent = root.nodeType === Node.ELEMENT_NODE ? root as Element : root.parentElement
  if (parent?.closest(skipSelector)) return 0
  if (root.nodeType === Node.TEXT_NODE) return colorText(root as Text)
  const doc = root.ownerDocument ?? root as Document
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT
      return (node as Element).matches(skipSelector) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP
    },
  })
  let replaced = 0
  for (let text = walker.nextNode(); text;) {
    // Advance while the current text still has its original parent.
    const next = walker.nextNode()
    replaced += colorText(text as Text)
    text = next
  }
  return replaced
}

export function observePoeTermColors(root: Element): () => void {
  applyPoeTermColors(root)
  let applying = false
  const observer = new MutationObserver(records => {
    if (applying) return
    applying = true
    try {
      const pending = new Set<Node>()
      for (const record of records) {
        if (record.type === 'characterData') pending.add(record.target)
        else for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) pending.add(node)
        }
      }
      // MutationObserver delivers a microtask batch. Walk a newly added subtree only once.
      for (const node of pending) {
        if (!root.contains(node)) continue
        let parent = node.parentNode
        while (parent && parent !== root && !pending.has(parent)) parent = parent.parentNode
        if (parent === root) applyPoeTermColors(node)
      }
    } finally {
      observer.takeRecords()
      applying = false
    }
  })
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  return () => observer.disconnect()
}
