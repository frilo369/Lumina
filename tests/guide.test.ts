import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CAMPAIGN_GROUPS,
  formatRewardProgress,
  guideMatches,
  guides,
  guidesForZone,
  isTrackedReward,
  rewardProgress,
  searchGuides,
} from '../src/guide'
import { buildStashRegex, mapRiskRules, summarizeMapRisks } from '../src/map-risk'
import { atlasMilestone } from '../src/atlas'
import { atlasPage, atlasStashRegexPanel, atlasView } from '../src/atlas-view'
import { overlayFieldGuides, overlayFieldSummary } from '../src/overlay'
import { fieldGuide } from '../src/guide-view'
import { campaignRewardCompass } from '../src/guide-progress'
import { activeCampaign, addCampaign, decodeState, state, view } from '../src/state'
import { e } from '../src/ui'

test('guide search includes tips and handles punctuation around a name', () => {
  assert.equal(searchGuides('sapphire charm')[0]?.id, 'clearfell')
  assert.equal(searchGuides('/Clearfell.')[0]?.id, 'clearfell')
  const draft = { ...guides[0], tips: ['prototype phrase'] }
  assert.ok(guideMatches(draft, 'prototype phrase'))
  draft.tips = []
  assert.deepEqual(searchGuides('prototype phrase', [draft]), [])
})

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

test('reward classification excludes encounter drops and counts 20 tracked Act 1-4 rewards accurately', () => {
  const tracked = guides.filter(isTrackedReward)
  assert.equal(tracked.length, 20)
  assert.deepEqual(
    CAMPAIGN_GROUPS.map(group => rewardProgress([], group).total),
    [5, 4, 5, 6, 0, 0],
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
  assert.equal(formatRewardProgress(legacyChecked), '2 of 20 tracked campaign rewards claimed')

  // Every choice entry must state whether it is permanent or swappable and list options.
  const choices = guides.filter(g => g.rewardKind === 'choice')
  assert.equal(choices.length, 5)
  for (const entry of choices) {
    assert.ok(entry.choices && entry.choices.options.length >= 2, entry.id + ' missing choices')
    assert.ok(entry.choices.mode === 'permanent' || entry.choices.mode === 'swappable', entry.id + ' missing mode')
  }
})

test('search ranking handles real player queries, punctuation differences, and multi-entry zones', () => {
  const king = searchGuides('King in the Mists')
  assert.equal(king[0]?.id, 'king')

  const spirit = searchGuides('Spirit')
  assert.deepEqual(spirit.slice(0, 2).map(g => g.id), ['king', 'ignagduk'])

  const oriath = searchGuides('Square of the Saviour')
  assert.equal(oriath[0]?.id, 'lumerius')

  assert.equal(searchGuides('unas lute')[0]?.id, 'lost-lute')
  assert.equal(searchGuides('jiquanis')[0]?.id, 'blackjaw')
  assert.equal(searchGuides('shark fin')[0]?.id, 'tribal-medicine')
  assert.equal(searchGuides('the beast')[0]?.id, 'the-beast')
  assert.equal(searchGuides('conquerors')[0]?.id, 'conquerors-strongholds')
  assert.equal(searchGuides('cold res')[0]?.id, 'clearfell')

  // Multi-zone and multi-entry zone matching.
  assert.deepEqual(guidesForZone('Ogham Manor').map(g => g.id).sort(), ['candlemass', 'geonor'])
  assert.deepEqual(guidesForZone('Square of the Saviour').map(g => g.id), ['lumerius'])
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
    view.zone = 'Ogham Manor'
    view.guide = guides.find(g => g.id === 'tribal-medicine')

    const html = fieldGuide()
    assert.match(html, /1 of 20 tracked campaign rewards claimed/)
    assert.match(html, /Last observed area/)
    assert.match(html, /Candlemass, the Living Rite/)
    assert.match(html, /Count Geonor/)
    assert.match(html, /Kaom&#39;s Lesson|Kaom's Lesson/)
    assert.match(html, /Rakiata&#39;s Lesson|Rakiata's Lesson/)
    assert.match(html, /aria-pressed="false" aria-label="Reward claimed: Choice of permanent Karui defensive lesson for Aurelia"/)
    assert.match(html, /Checked 2026-12-12/)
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
    pinned: ['candlemass', 'king'],
  }))

  // Current zone matches candlemass (also pinned!) and geonor -> neither card may appear twice.
  const defaultHtml = overlayFieldGuides('Ogham Manor', saved, '', 'all', false)
  assert.equal(defaultHtml.match(/<h2>Candlemass, the Living Rite<\/h2>/g)?.length, 1)
  assert.equal(defaultHtml.match(/<h2>Count Geonor<\/h2>/g)?.length, 1)
  assert.equal(defaultHtml.match(/<h2>The King in the Mists<\/h2>/g)?.length, 1)

  const summaryHtml = overlayFieldSummary('Ogham Manor', saved)
  assert.match(summaryHtml, /0 \/ 20 claimed · 20 left/)
  assert.match(summaryHtml, /Area: Ogham Manor/)

  const truncated = overlayFieldGuides(null, saved, '', 'unclaimed', false)
  assert.equal(truncated.match(/<article/g)?.length, 9)
  assert.match(truncated, /data-action="overlay-field-more"/)

  const expanded = overlayFieldGuides(null, saved, '', 'unclaimed', true)
  assert.equal(expanded.match(/<article/g)?.length, 20)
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

test('release routes and side areas remain separate from permanent rewards', () => {
  assert.equal(guidesForZone('Blighted Crypt')[0]?.id, 'oriath-side-areas')
  assert.equal(searchGuides('Pruvius')[0]?.id, 'oriath-side-areas')
  assert.equal(guidesForZone('Nexus of Nightmare')[0]?.id, 'the-beast')
  assert.equal(atlasMilestone('conquerors-4'), true)
  const previous = atlasView.route
  try {
    atlasView.route = 'conquerors'
    const html = atlasPage()
    assert.match(html, /data-action="directory-feature:conquerors"/)
    assert.match(html, /aria-label="Atlas milestones completed"[^>]*aria-valuemax="34"/)
    assert.match(html, /data-atlas-step="conquerors-4"/)
  } finally {
    atlasView.route = previous
  }
})


test('campaign compass separates observed area, manual checks, and suggested fallback', () => {
  const checked: string[] = []
  const observed = campaignRewardCompass(checked, 'Clearfell', 'Act 2')
  assert.equal(observed.suggested?.guide.id, 'clearfell')
  assert.equal(observed.suggested?.context, 'observed-area')
  assert.equal(observed.manual, 0)
  assert.equal(observed.total, observed.missing)
  assert.deepEqual(checked, [])
  const manuallyChecked = campaignRewardCompass(['clearfell', 'unknown-id', 'clearfell'], 'Clearfell', 'Act 2')
  assert.equal(manuallyChecked.manual, 1)
  assert.equal(manuallyChecked.missing, observed.total - 1)
  assert.equal(manuallyChecked.suggested?.context, 'selected-act')
  assert.equal(manuallyChecked.suggested?.guide.group, 'Act 2')
  assert.equal(campaignRewardCompass([], 'Some Unknown Area').suggested?.context, 'checklist')
  const all = campaignRewardCompass(guides.filter(isTrackedReward).map(guide => guide.id), 'Clearfell')
  assert.equal(all.missing, 0)
  assert.equal(all.suggested, undefined)
})
