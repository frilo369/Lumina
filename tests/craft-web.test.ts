import test from 'node:test'
import assert from 'node:assert/strict'
import { craftWeb } from '../src/economy-web'
import { frame, home, visiblePages } from '../src/dashboard'
import { searchMatches } from '../src/quick-search'
import { database, databaseDetails, affixPoolRows } from '../src/database-view'
import { renderPriceCheckReferences } from '../src/price-check-references'
import { economyLookup, economyLookupCard } from '../src/exchange-view'
import { buyVsCraftPanel } from '../src/workbench-decision'
import { directory } from '../src/currency-directory'
import { OPTIONAL_BACKUP_KEYS } from '../src/backup'
import type { PriceCheckDraft } from '../src/trade-search'

test('craftWeb renders isolated native Craft of Exile slot with recovery controls', () => {
  assert.equal(craftWeb.name, 'Craft of Exile')
  const html = craftWeb.page()
  assert.match(html, /class="web-workspace craft-web-workspace"/)
  assert.match(html, /aria-label="Craft of Exile"/)
  assert.match(html, /data-no-poe-terms/)
  assert.match(html, /id="craft-web-slot"/)
  assert.match(html, /id="craft-web-status"/)
  assert.match(html, /id="craft-web-retry"/)
  assert.match(html, /id="craft-web-fallback"/)
  assert.match(html, /Open Craft of Exile in browser/)
  assert.doesNotMatch(html, /lumina-craft-studio/)
})

test('dashboard frame and overview use Craft of Exile navigation without local bench controls', () => {
  const craftEntry = visiblePages.find(p => p.id === 'craft')
  assert.ok(craftEntry)
  assert.equal(craftEntry.label, 'Craft of Exile')

  const shell = frame('craft', craftWeb.page())
  assert.match(shell, /data-workspace="craft"/)
  assert.match(shell, /class="craft-navigation"/)
  assert.match(shell, /class="craft-web-host"/)
  for (const action of ['back', 'forward', 'reload', 'home']) {
    assert.match(shell, new RegExp(`data-craft-web="${action}"`))
  }
  assert.doesNotMatch(shell, /craft-studio-tab/)
  assert.doesNotMatch(shell, /Lumina Craft/)

  const overview = home()
  assert.match(overview, /data-nav="craft"/)
  assert.match(overview, /Craft of Exile/)
  assert.doesNotMatch(overview, /Lumina Craft/)
})

test('quick search resolves Craft of Exile via craft aliases', () => {
  const ctx = {
    pages: visiblePages,
    includeRetiredTools: false,
    recent: [],
    commands: [],
  }
  assert.equal(searchMatches('craft of exile', 'Tools', ctx)[0]?.value, 'craft')
  assert.ok(searchMatches('emulator', 'Tools', ctx).some(r => r.target === 'nav' && r.value === 'craft'))
})

test('obsolete craft bench handoff buttons are removed from active views', () => {
  database.entry = { id: 'ring-1', name: 'Iron Ring', category: 'Rings', kind: 'base', facts: [], has_pool: true }
  database.pool = [
    { name: 'of the Brute', lines: ['+20 to Strength'], level: 1, weight: 1000, groups: ['Strength'] },
    { name: 'of the Mind', lines: ['+20 to Intelligence'], level: 1, weight: 1000, groups: ['Intelligence'] },
  ]
  database.modQuery = 'Strength'
  const dbHtml = databaseDetails() + affixPoolRows()
  assert.doesNotMatch(dbHtml, /database-craft-odds:/)
  assert.doesNotMatch(dbHtml, /craft-for:/)
  assert.doesNotMatch(dbHtml, /Send odds to Craft Bench/)
  assert.match(dbHtml, /Filtered pool odds/)

  const draft = {
    itemKey: 'Item Class: Rings\nRarity: Rare\nTest Ring',
    league: 'Standard',
    mode: 'equipment',
    rarity: 'Rare',
    itemName: 'Test Ring',
    itemBase: 'Iron Ring',
    itemClass: 'Rings',
    status: 'online',
    corrupted: 'any',
    unidentified: false,
    currency: 'exalted',
    matchBase: true,
    collapseByAccount: true,
    properties: [],
    mods: [],
    filters: [],
    tolerance: 20,
    boundMode: 'min',
    useItemLevel: false,
    itemLevel: 1,
    areaLevel: 0,
    bulkPay: 'exalted',
    tradeOptions: {},
  } as unknown as PriceCheckDraft
  const refsHtml = renderPriceCheckReferences(draft, 'wb-pc')
  assert.doesNotMatch(refsHtml, /wb-pc-craft-snapshot/)
  assert.doesNotMatch(refsHtml, /Save copy to Craft Inventory/)
  assert.match(refsHtml, /Open item on PoE2DB/)

  economyLookup.selected = 'Exalted Orb'
  const exCard = economyLookupCard()
  assert.doesNotMatch(exCard, /craft-for:/)
  assert.doesNotMatch(exCard, /Plan craft/)

  const decisionHtml = buyVsCraftPanel({
    buildId: 'b1',
    buildName: 'Test Build',
    loadout: 'Default',
    slot: 'Ring',
    goalSlot: 'Ring',
    league: 'Standard',
    sourceRequested: 'saved',
    sourceUsed: 'saved',
    hasDraft: false,
    revision: 'r1',
  }, '')
  assert.doesNotMatch(decisionHtml, /wb-plan-craft/)
  assert.doesNotMatch(decisionHtml, /wb-open-linked-craft/)
  assert.match(decisionHtml, /Craft of Exile/)

  // Ensure backup schema keys remain intact for compatibility.
  assert.equal(OPTIONAL_BACKUP_KEYS.craftInventory, 'lumina.craft-inventory.v1')
  assert.equal(OPTIONAL_BACKUP_KEYS.craftPreviewPlans, 'lumina.craft-preview-plans.v1')
  assert.equal(OPTIONAL_BACKUP_KEYS.craftBranchingRoutes, 'lumina.craft-branching-routes.v1')
  assert.equal(OPTIONAL_BACKUP_KEYS.craftAffixArchive, 'lumina.craft-affix-archive.v1')
  assert.equal(OPTIONAL_BACKUP_KEYS.pricePreviewRunes, 'lumina.price-preview-runes.v1')
  assert.ok(directory.selected)
})
