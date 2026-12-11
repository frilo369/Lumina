import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CAMPAIGN_GROUPS,
  formatRewardProgress,
  guides,
  guidesForZone,
  isTrackedReward,
  rewardProgress,
  searchGuides,
} from '../src/guide'
import { buildStashRegex, mapRiskRules, summarizeMapRisks } from '../src/map-risk'
import { atlasStashRegexPanel, atlasView } from '../src/atlas-view'
import { overlayFieldGuides, overlayFieldSummary } from '../src/overlay'
import { fieldGuide } from '../src/guide-view'
import { activeCampaign, addCampaign, decodeState, state, view } from '../src/state'
import { e } from '../src/ui'

test('Waystone Checker prioritizes the input action and shares Atlas stash regex controls', () => {
  const previousView = { ...view }
  const previousMode = atlasView.regexMode
  const previousIgnored = state.ignoredMapRisks
  try {
    view.guideTab = 'risk'
    view.riskChecked = false
    state.ignoredMapRisks = mapRiskRules.slice(1).map(rule => rule.id)
    view.riskDraft = ' \n '
    atlasView.regexMode = 'avoid'
    const empty = fieldGuide()
    assert.match(empty, /class="button primary" data-action="guide-risk-paste"/)
    assert.match(empty, /class="button" data-action="risk"/)

    view.riskDraft = 'Monsters have increased Critical Hit Chance'
    assert.match(fieldGuide(), /class="button primary" data-action="risk"/)
    assert.match(fieldGuide(), /class="button" data-action="guide-risk-paste"/)

    for (const mode of ['avoid', 'match'] as const) {
      atlasView.regexMode = mode
      const built = buildStashRegex([mapRiskRules[0].id], mode)
      const guideDrawer = fieldGuide().match(/<details[^>]*data-details-key="guide-risk-rules">.*?<\/details>/)?.[0]
      assert.ok(guideDrawer)
      for (const [html, id] of [[guideDrawer, 'guide-stash-regex'], [atlasStashRegexPanel(), 'atlas-stash-regex']]) {
        assert.ok(html.includes('data-action="atlas-regex-mode:' + mode + '" aria-pressed="true"'))
        assert.ok(html.includes('id="' + id + '" type="text" readonly value="' + e(built.regex) + '"'))
        assert.ok(html.includes(built.length + ' / 250 chars'))
        assert.match(html, /data-action="atlas-copy-regex"[^>]*>.*Copy stash regex/)
      }
    }
  } finally {
    Object.assign(view, previousView)
    atlasView.regexMode = previousMode
    state.ignoredMapRisks = previousIgnored
  }
})

test('reward classification excludes encounter drops and counts 27 tracked campaign rewards accurately', () => {
  const tracked = guides.filter(isTrackedReward)
  assert.equal(tracked.length, 27)
  assert.deepEqual(
    CAMPAIGN_GROUPS.map(group => rewardProgress([], group).total),
    [5, 4, 5, 6, 7],
  )
  assert.equal(rewardProgress([], 'Endgame').total, 0)

  const blindBeast = guides.find(g => g.id === 'blind-beast')
  assert.ok(blindBeast)
  assert.equal(blindBeast.rewardKind, 'encounter')
  assert.equal(isTrackedReward(blindBeast), false)

  // Legacy saved ID 'blind-beast' must not inflate Act 4 or total tracked reward counts.
  const legacyChecked = ['blind-beast', 'clearfell', 'king']
  const act1 = rewardProgress(legacyChecked, 'Act 1')
  const act4 = rewardProgress(legacyChecked, 'Act 4')
  const total = rewardProgress(legacyChecked)
  assert.equal(act1.claimed, 2)
  assert.equal(act4.claimed, 0)
  assert.equal(total.claimed, 2)
  assert.equal(formatRewardProgress(legacyChecked, 'Act 1'), '2 of 5 tracked rewards claimed in Act 1')
  assert.equal(formatRewardProgress(legacyChecked), '2 of 27 tracked campaign rewards claimed')

  // Every choice entry must state whether it is permanent or swappable and list options.
  const choices = guides.filter(g => g.rewardKind === 'choice')
  assert.equal(choices.length, 6)
  for (const entry of choices) {
    assert.ok(entry.choices && entry.choices.options.length >= 2, entry.id + ' missing choices')
    assert.ok(entry.choices.mode === 'permanent' || entry.choices.mode === 'swappable', entry.id + ' missing mode')
  }
})

test('search ranking handles real player queries, punctuation differences, and multi-entry zones', () => {
  const king = searchGuides('King in the Mists')
  assert.equal(king[0]?.id, 'king')

  const spirit = searchGuides('Spirit')
  assert.deepEqual(spirit.slice(0, 3).map(g => g.id), ['king', 'ignagduk', 'lythara'])

  const khari = searchGuides('Khari Crossing')
  assert.deepEqual(new Set(khari.slice(0, 2).map(g => g.id)), new Set(['khari-life', 'khari-points']))

  assert.equal(searchGuides('unas lute')[0]?.id, 'lost-lute')
  assert.equal(searchGuides('jiquanis')[0]?.id, 'blackjaw')
  assert.equal(searchGuides('shark fin')[0]?.id, 'tribal-medicine')
  assert.equal(searchGuides('molten shrine')[0]?.id, 'khari-life')
  assert.equal(searchGuides('seven pillars')[0]?.id, 'orbala-boon')
  assert.equal(searchGuides('cold res')[0]?.id, 'clearfell')

  // Multi-zone and multi-entry zone matching.
  assert.deepEqual(new Set(guidesForZone('The Khari Crossing').map(g => g.id)), new Set(['khari-life', 'khari-points']))
  assert.deepEqual(new Set(guidesForZone('Ogham Manor').map(g => g.id)), new Set(['candlemass', 'geonor']))
  assert.deepEqual(guidesForZone('Whakapanu Island').map(g => g.id), ['tribal-medicine'])
  assert.deepEqual(guidesForZone('Ngakanu').map(g => g.id), ['tribal-medicine'])
  assert.deepEqual(guidesForZone('Kedge Bay').map(g => g.id), ['dark-mists'])
  assert.deepEqual(guidesForZone("Journey's End").map(g => g.id), ['dark-mists'])
})

test('character isolation and snapshot preservation keep unrelated data intact', () => {
  const base = decodeState(JSON.stringify({
    campaigns: [
      { id: 'c1', name: 'Char A', checked: ['clearfell'] },
      { id: 'c2', name: 'Char B', checked: [] },
    ],
    campaignId: 'c1',
    pinned: ['king', 'blind-beast'],
    gear: [{ text: 'Item Class: Boots\nRarity: Rare\nAsh Walk\nWrapped Sandals\n--------\n+20% to Fire Resistance', slot: 1 }],
  }))
  assert.deepEqual(activeCampaign(base).checked, ['clearfell'])
  assert.deepEqual(base.pinned, ['king', 'blind-beast'])

  // Simulate overlay mutating Char A's checked list from fresh snapshot without losing Char B or gear.
  const copy = decodeState(JSON.stringify(base))
  activeCampaign(copy).checked.push('king')
  const roundTrip = decodeState(JSON.stringify(copy))
  assert.deepEqual(roundTrip.campaigns.find(c => c.id === 'c1')?.checked, ['clearfell', 'king'])
  assert.deepEqual(roundTrip.campaigns.find(c => c.id === 'c2')?.checked, [])
  assert.equal(roundTrip.gear.length, 1)
  assert.equal(roundTrip.gear[0].name, 'Ash Walk')

  addCampaign(roundTrip, 'Char C', 'c3')
  assert.deepEqual(activeCampaign(roundTrip).checked, [])
})

test('dashboard Field Guide and Waystone Checker render structured answers and shared risk rules', () => {
  const prevState = JSON.stringify(state)
  const prevView = { ...view }
  try {
    state.campaigns = [
      { id: 'c1', name: 'Aurelia', checked: ['clearfell'] },
      { id: 'c2', name: 'Vael', checked: [] },
    ]
    state.campaignId = 'c1'
    state.pinned = ['king']
    view.guideTab = 'guides'
    view.guideGroup = 'All'
    view.guideScope = 'all'
    view.guideQuery = ''
    view.zone = 'The Khari Crossing'
    view.guide = guides.find(g => g.id === 'tribal-medicine')

    const html = fieldGuide()
    assert.match(html, /1 of 27 tracked campaign rewards claimed/)
    assert.match(html, /Last observed area/)
    assert.match(html, /Skullmaw Stairway/)
    assert.match(html, /Clearing the Way/)
    assert.match(html, /Kaom&#39;s Lesson|Kaom's Lesson/)
    assert.match(html, /Rakiata&#39;s Lesson|Rakiata's Lesson/)
    assert.match(html, /Mark Choice of permanent Karui defensive lesson claimed for Aurelia/)
    assert.match(html, /Checked 2026-12-06/)
    // Roving tabindex: only one guide row has tabindex="0".
    assert.equal(html.match(/class="guide-row[^"]*"[^>]*tabindex="0"/g)?.length, 1)

    // Waystone checker uses shared map-risk rules.
    view.guideTab = 'risk'
    view.riskDraft = 'Monsters have 80% increased Critical Hit Chance\nPlayers have -12% to all maximum Resistances'
    view.riskChecked = true
    const riskHtml = fieldGuide()
    const summary = summarizeMapRisks(view.riskDraft.split(/\r?\n/), state.ignoredMapRisks)
    assert.ok(riskHtml.includes(summary.verdict))
    assert.ok(riskHtml.includes(summary.detail))
  } finally {
    const restored = decodeState(prevState)
    state.campaigns = restored.campaigns
    state.campaignId = restored.campaignId
    state.pinned = restored.pinned
    Object.assign(view, prevView)
  }
})

test('overlay Field Guide deduplicates cards, surfaces multi-reward zones, and reveals all truncated matches', () => {
  const saved = decodeState(JSON.stringify({
    campaigns: [{ id: 'c1', name: 'Ranger', checked: [] }],
    campaignId: 'c1',
    pinned: ['khari-life', 'king'],
  }))

  // Current zone matches khari-life (also pinned!) and khari-points -> neither card may appear twice.
  const defaultHtml = overlayFieldGuides('The Khari Crossing', saved, '', 'all', false)
  assert.equal(defaultHtml.match(/<h2>Skullmaw Stairway<\/h2>/g)?.length, 1)
  assert.equal(defaultHtml.match(/<h2>Clearing the Way<\/h2>/g)?.length, 1)
  assert.equal(defaultHtml.match(/<h2>The King in the Mists<\/h2>/g)?.length, 1)

  const summaryHtml = overlayFieldSummary('The Khari Crossing', saved)
  assert.match(summaryHtml, /0 \/ 27 claimed · 27 left/)
  assert.match(summaryHtml, /Area: The Khari Crossing/)

  const truncated = overlayFieldGuides(null, saved, '', 'unclaimed', false)
  assert.equal(truncated.match(/<article/g)?.length, 9)
  assert.match(truncated, /data-action="overlay-field-more"/)

  const expanded = overlayFieldGuides(null, saved, '', 'unclaimed', true)
  assert.equal(expanded.match(/<article/g)?.length, 27)
  assert.match(expanded, /data-action="overlay-field-less"/)
})

test('Field Guide Unclaimed filter provides clear empty state with Show all entries and Undo when last entry is claimed', () => {
  const prevState = JSON.stringify({ campaigns: state.campaigns, campaignId: state.campaignId, pinned: state.pinned })
  const prevView = { guideScope: view.guideScope, guideGroup: view.guideGroup, guideQuery: view.guideQuery, guide: view.guide, guideTab: view.guideTab, guideUndo: view.guideUndo }
  try {
    const campaign = activeCampaign(state)
    campaign.checked = guides.filter(isTrackedReward).map(g => g.id)
    view.guideTab = 'guides'
    view.guideScope = 'unclaimed'
    view.guideGroup = 'All'
    view.guideQuery = ''
    view.guide = undefined
    view.guideUndo = { id: 'sister-garukhan', name: 'Sisters of Garukhan', campaignId: campaign.id, campaignName: campaign.name, claimed: true }

    const html = fieldGuide()
    assert.match(html, /All tracked rewards claimed/)
    assert.match(html, /data-action="guide-scope:all"/)
    assert.match(html, /data-action="guide-undo"/)
    assert.doesNotMatch(html, /Choose an entry/)
  } finally {
    const restored = decodeState(prevState)
    state.campaigns = restored.campaigns
    state.campaignId = restored.campaignId
    state.pinned = restored.pinned
    Object.assign(view, prevView)
  }
})
