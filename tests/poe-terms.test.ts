import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { type TestContext } from 'node:test'
import { applyPoeTermColors, formatPoeTermsHtml, observePoeTermColors, tokenizePoeTerms, type PoeTermKind } from '../src/poe-terms'

const matched = (text: string) => tokenizePoeTerms(text).filter(segment => segment.kind)

test('recognizes each PoE2 term category and keeps the full longest phrase', () => {
  const examples: Record<PoeTermKind, string[]> = {
    life: ['maximum Life', 'Life Regeneration', 'Life Flask', 'Life'],
    mana: ['Max Mana', 'Mana Cost', 'Mana'],
    es: ['Maximum Energy Shield', 'Energy Shield Recharge', 'Energy Shield', 'ES'],
    spirit: ['Spirit Reservation', 'Spirit Free', 'Spirit'],
    armour: ['Armour Break', 'Armour', 'Armor'],
    evasion: ['Evasion Rating', 'Evasion', 'Evade Chance', 'Deflect'],
    block: ['Block Chance'],
    ward: ['Ward'],
    fire: ['Fire Resistance', 'Fire Damage', 'Ignited', 'Burning', 'Fire'],
    cold: ['Cold Resistance', 'Cold Res', 'Frozen', 'Chilling', 'Cold'],
    lightning: ['Lightning Resistance', 'Light Res', 'Lightning Damage', 'Electrocuted', 'Shocked', 'Lightning'],
    chaos: ['Chaos Resistance', 'Chaos Damage', 'Poisoned', 'Withering', 'Chaos'],
    phys: ['Physical Damage', 'Physical Reduction', 'Physical', 'Bleeding', 'Impaled', 'Phys'],
    elemental: ['Elemental Resistances', 'Elemental Resistance', 'Ele Res', 'Elemental Ailments', 'Elemental'],
    str: ['Strength', 'Str', 'STR'],
    dex: ['Dexterity', 'Dex', 'DEX'],
    int: ['Intelligence', 'Int', 'INT'],
    crit: ['Critical Hit Chance', 'Critical Strike Chance', 'Crit Multiplier', 'Crit Multi', 'Crit'],
    speed: ['Movement Speed', 'Move Speed', 'Attack Speed', 'Action Speed'],
    corrupted: ['Corrupted'],
    honour: ['Maximum Honour', 'Honour Restored', 'Honour'],
  }
  for (const [kind, names] of Object.entries(examples)) {
    for (const text of names) assert.deepEqual(tokenizePoeTerms(text), [{ text, kind }])
  }

  const modifiers = '+54 to maximum Life, +29% to Cold Resistance, +25% increased Movement Speed, +30 Spirit'
  const segments = tokenizePoeTerms(modifiers)
  assert.deepEqual(segments, [
    { text: '+54 to ' }, { text: 'maximum Life', kind: 'life' },
    { text: ', +29% to ' }, { text: 'Cold Resistance', kind: 'cold' },
    { text: ', +25% increased ' }, { text: 'Movement Speed', kind: 'speed' },
    { text: ', +30 ' }, { text: 'Spirit', kind: 'spirit' },
  ])
  assert.equal(segments.map(segment => segment.text).join(''), modifiers)
  assert.deepEqual(tokenizePoeTerms(modifiers), segments)
  assert.deepEqual(tokenizePoeTerms(''), [])
  assert.deepEqual(matched('Energy\u00a0Shield\tRecharge'), [{ text: 'Energy\u00a0Shield\tRecharge', kind: 'es' }])
})

test('only colors whole words and context-appropriate shorthand', () => {
  for (const text of ['Light', ' Light ', 'Light -50%', 'Light 50%', 'Light +40', 'Light %', 'Light: 50%', 'Light −12%']) {
    assert.deepEqual(matched(text), [{ text: 'Light', kind: 'lightning' }], text)
  }
  for (const text of [
    'lightweight', 'light theme', 'Light theme', 'a bright light', 'Light 12 lamps', 'Light -50th',
    'es Es eS str sTr dex dEx int InT', 'int32', 'Life2', 'firefly', 'shockingness', 'critic', 'frozenly',
    'life_leech', 'überLife', 'Fire光', 'MS', 'request took 25 ms', '+25% ms', 'physics', 'phys lab',
  ]) {
    assert.deepEqual(tokenizePoeTerms(text), [{ text }], text)
  }

  for (const text of ['+25% MS', '25% MS', '-2.5% MS', '−3% MS', '+MS', '- MS']) {
    assert.deepEqual(matched(text), [{ text: 'MS', kind: 'speed' }], text)
  }
  assert.deepEqual(matched('phys DPS / phys damage / Phys'), ['phys', 'phys', 'Phys'].map(text => ({ text, kind: 'phys' })))
  assert.deepEqual(matched('Life/ES; Str+Dex+Int').map(segment => segment.kind), ['life', 'es', 'str', 'dex', 'int'])
})

test('currency and storage suffixes keep ordinary names and errors plain', () => {
  for (const suffix of ['Orb', 'Orbs', 'Shard', 'Shards', 'Splinter', 'Splinters', 'ORB']) {
    assert.deepEqual(matched('Purchased a Chaos ' + suffix + '.'), [])
  }
  for (const noun of ['save', 'draft', 'file', 'backup', 'data', 'json', 'meta', 'cache', 'drafts', 'metadata', 'caches']) {
    assert.deepEqual(matched('A corrupted ' + noun + ' was recovered.'), [])
  }
  assert.deepEqual(matched('Chaos Orb and Chaos Resistance; corrupted draft and Corrupted'), [
    { text: 'Chaos Resistance', kind: 'chaos' }, { text: 'Corrupted', kind: 'corrupted' },
  ])
})

test('formatter escapes arbitrary input and only emits the fixed semantic markup', () => {
  assert.equal(formatPoeTermsHtml('<img alt="Life" src=x> & \'Cold Resistance\''), (
    '&lt;img alt=&quot;<span class="poe-term is-life">Life</span>&quot; src=x&gt; &amp; &#39;' +
    '<span class="poe-term is-cold">Cold Resistance</span>&#39;'
  ))
  assert.equal(formatPoeTermsHtml('Chaos Orb & Light theme'), 'Chaos Orb &amp; Light theme')
  assert.equal(formatPoeTermsHtml(''), '')
})

test('every semantic color meets WCAG AA on Lumina’s three obsidian backgrounds', () => {
  const css = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8')
  function luminance(hex: string) {
    const [r, g, b] = hex.match(/../g)!.map(pair => {
      const channel = Number.parseInt(pair, 16) / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return r * 0.2126 + g * 0.7152 + b * 0.0722
  }
  const palette = [...css.matchAll(/--poe-(\w+): #([a-f0-9]{6});/g)]
  assert.equal(palette.length, 21)
  for (const [, kind, color] of palette) {
    for (const bg of ['0b0a09', '141210', '1c1814']) {
      assert.ok((luminance(color) + 0.05) / (luminance(bg) + 0.05) >= 4.5, kind + ' on #' + bg)
    }
  }
})

// The fixture implements the small DOM surface used by the annotator, so Node tests need no DOM package.
const nodeTypes = { ELEMENT_NODE: 1, TEXT_NODE: 3, DOCUMENT_FRAGMENT_NODE: 11 }
const nodeFilters = { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 }

class FixtureNode {
  parentNode: FixtureNode | null = null
  children: FixtureNode[] = []
  className = ''

  constructor(
    readonly ownerDocument: FixtureDocument,
    readonly nodeType: number,
    public data = '',
    readonly selectors: readonly string[] = [],
  ) {}

  get parentElement(): FixtureNode | null { return this.parentNode?.nodeType === nodeTypes.ELEMENT_NODE ? this.parentNode : null }
  get textContent(): string { return this.nodeType === nodeTypes.TEXT_NODE ? this.data : this.children.map(node => node.textContent).join('') }
  set textContent(value: string) { this.append(this.ownerDocument.createTextNode(value)) }

  matches(selector: string) {
    const actual = [...this.selectors, ...this.className.split(' ').map(name => '.' + name)]
    return selector.split(', ').some(part => actual.includes(part))
  }

  closest(selector: string): FixtureNode | null {
    return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null
  }

  contains(node: FixtureNode): boolean { return node === this || this.children.some(child => child.contains(node)) }

  append(...nodes: FixtureNode[]) {
    this.children.push(...nodes)
    for (const node of nodes) node.parentNode = this
  }

  replaceChild(fragment: FixtureNode, old: FixtureNode) {
    const addedNodes = fragment.children.splice(0)
    this.children.splice(this.children.indexOf(old), 1, ...addedNodes)
    for (const node of addedNodes) node.parentNode = this
    old.parentNode = null
    this.ownerDocument.replacements.push({ type: 'childList', target: this, addedNodes })
  }
}

type FixtureRecord =
  | { type: 'childList'; target: FixtureNode; addedNodes: FixtureNode[] }
  | { type: 'characterData'; target: FixtureNode }

class FixtureDocument {
  walked: FixtureNode[] = []
  replacements: FixtureRecord[] = []

  createTextNode(text: string) { return new FixtureNode(this, nodeTypes.TEXT_NODE, text) }
  createElement(...selectors: string[]) { return new FixtureNode(this, nodeTypes.ELEMENT_NODE, '', selectors) }
  createDocumentFragment() { return new FixtureNode(this, nodeTypes.DOCUMENT_FRAGMENT_NODE) }

  createTreeWalker(root: FixtureNode, mask: number, filter: { acceptNode(node: FixtureNode): number }) {
    assert.equal(mask, nodeFilters.SHOW_ELEMENT | nodeFilters.SHOW_TEXT)
    this.walked.push(root)
    function* walk(node: FixtureNode): Generator<FixtureNode> {
      for (const child of node.children) {
        const outcome = filter.acceptNode(child)
        if (outcome === nodeFilters.FILTER_ACCEPT) yield child
        if (outcome !== nodeFilters.FILTER_REJECT) yield* walk(child)
      }
    }
    const accepted = [...walk(root)]
    let index = 0
    return { nextNode: () => accepted[index++] ?? null }
  }
}

function installGlobal(t: TestContext, name: string, value: object) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else Reflect.deleteProperty(globalThis, name)
  })
}

const dom = (node: FixtureNode) => node as unknown as Element

function fixture(t: TestContext) {
  installGlobal(t, 'Node', nodeTypes)
  installGlobal(t, 'NodeFilter', nodeFilters)
  const doc = new FixtureDocument()
  return { doc, root: doc.createElement() }
}

test('DOM pass preserves text, skips excluded subtrees and is idempotent', t => {
  const { doc, root } = fixture(t)
  const excluded = [
    'script', 'style', 'textarea', 'input', 'select', 'option', 'optgroup', 'kbd', 'svg', 'math', 'code', 'pre',
    'noscript', 'template', 'canvas', 'title', '[contenteditable="true"]', '[contenteditable=""]',
    '[contenteditable="plaintext-only"]', '.poe-term', '[data-no-poe-terms]', '.sr-only', 'h1', '.side-nav', '.topbar',
    '.shell-footer', '.brand', '.overlay-brand', '.overlay-tabs', '.overlay-footer', '.button.primary',
    '.item-card h3', '.item-title', '.item-name', '.overlay-history-name', '.planner-build-switch',
    '.overlay-compass-head h3', '.currency-label', '.eco-item-name', '.overlay-cur-name', '.overlay-cur-title',
    '.overlay-ninja-orb', '.hud-item-copy', '.pc-detail-title', '.pc-seller-line', '.pc-detail-foot',
    '.pc-league-wrap', '.overlay-conv-picker', '.overlay-conv-menu', '.conv-source', '.conv-target',
    '.pob-editbar-delta', '[data-action^="craft-template:"]', '[data-action^="default-currency:"]',
  ]
  for (const selector of excluded) {
    const wrapper = doc.createElement(selector)
    const nested = doc.createElement()
    nested.append(doc.createTextNode('Cold Resistance'))
    wrapper.append(nested)
    root.append(wrapper)
    assert.equal(applyPoeTermColors(dom(nested)), 0, selector)
  }

  const property = doc.createElement('.item-props')
  const modifier = doc.createElement('.mod-text')
  const roll = doc.createElement('.mod-num')
  roll.append(doc.createTextNode('+42%'))
  property.append(doc.createTextNode('Armour'))
  modifier.append(roll, doc.createTextNode(' to Cold Resistance and Maximum Life'))
  root.append(property, modifier, doc.createTextNode('No change'), doc.createTextNode('MS'))
  const before = root.textContent

  assert.equal(applyPoeTermColors(dom(root)), 2)
  assert.equal(property.children[0].className, 'poe-term is-armour')
  assert.equal(modifier.children[0], roll)
  assert.deepEqual(modifier.children.map(node => node.className), ['', '', 'poe-term is-cold', '', 'poe-term is-life'])
  assert.equal(root.textContent, before)
  const inserted = modifier.children[2]
  assert.equal(applyPoeTermColors(dom(root)), 0)
  assert.equal(modifier.children[2], inserted)
  for (const wrapper of root.children.slice(0, excluded.length)) {
    assert.equal(wrapper.children[0].children[0].nodeType, nodeTypes.TEXT_NODE)
  }
})

test('observer colors initial content, batches overlapping updates, and disconnects', t => {
  const { doc, root } = fixture(t)
  let deliver: ((records: FixtureRecord[]) => void) | undefined
  let observed = false
  installGlobal(t, 'MutationObserver', class {
    constructor(callback: typeof deliver) { deliver = callback }
    observe(target: FixtureNode, options: MutationObserverInit) {
      assert.equal(target, root)
      assert.deepEqual(options, { childList: true, subtree: true, characterData: true })
      observed = true
    }
    takeRecords() { return doc.replacements.splice(0) }
    disconnect() { deliver = undefined }
  })

  const update = doc.createTextNode('Pending')
  root.append(doc.createTextNode('Life'), update)
  const disconnect = observePoeTermColors(dom(root))
  assert.equal(root.children[0].className, 'poe-term is-life')
  assert.equal(observed, true)
  doc.replacements.length = 0
  doc.walked.length = 0

  const subtree = doc.createElement()
  const nested = doc.createElement()
  const text = doc.createTextNode('Cold')
  nested.append(text)
  subtree.append(nested)
  const separate = doc.createTextNode('+25% MS')
  const detached = doc.createTextNode('Spirit')
  root.append(subtree, separate)
  text.data = 'Mana'
  update.data = 'Evasion'
  deliver?.([
    { type: 'characterData', target: text },
    { type: 'childList', target: subtree, addedNodes: [nested] },
    { type: 'childList', target: root, addedNodes: [subtree, separate, detached] },
    { type: 'characterData', target: update },
  ])
  assert.deepEqual(doc.walked, [subtree])
  assert.equal(root.children[1].className, 'poe-term is-evasion')
  assert.equal(nested.children[0].className, 'poe-term is-mana')
  assert.equal(root.children.at(-1)?.className, 'poe-term is-speed')
  assert.equal(doc.replacements.length, 0)

  disconnect()
  assert.equal(deliver, undefined)
})
