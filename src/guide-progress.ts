import { CAMPAIGN_GROUPS, guides, guidesForZone, isTrackedReward, type Guide, type GuideGroup } from './guide'

export function campaignRewardCompass(checkedIds: readonly string[], zone?: string, selectedGroup?: GuideGroup) {
  const checked = new Set(checkedIds)
  const tracked = guides.filter(isTrackedReward)
  const matchedZone = zone?.trim() ? guidesForZone(zone) : []
  const areaRewards = matchedZone.filter(isTrackedReward)
  const missing = tracked.filter(guide => !checked.has(guide.id))
  const byGroup = CAMPAIGN_GROUPS.map(group => {
    const all = tracked.filter(item => item.group === group)
    const pending = all.filter(item => !checked.has(item.id))
    return { group, total: all.length, manual: all.length - pending.length, pending }
  }).filter(group => group.total > 0)
  let suggested: { guide: Guide; context: 'observed-area' | 'selected-act' | 'checklist' } | undefined
  const local = areaRewards.find(guide => !checked.has(guide.id))
  if (local) suggested = { guide: local, context: 'observed-area' }
  else if (selectedGroup && CAMPAIGN_GROUPS.includes(selectedGroup)) {
    const chosen = missing.find(guide => guide.group === selectedGroup)
    if (chosen) suggested = { guide: chosen, context: 'selected-act' }
  } else if (missing[0]) suggested = { guide: missing[0], context: 'checklist' }
  return { suggested, byGroup, missing: missing.length, manual: tracked.length - missing.length, total: tracked.length }
}

/** Recent locally observed system notice. It deliberately has no quest or character attribution. */
export type GuideRewardNotice = { signal: 'passivePoints' | 'weaponSetPoints'; points: 2; at: number }
let rewardNotice: GuideRewardNotice | undefined
export function noteGuideReward(notice?: GuideRewardNotice) {
  if (!notice) { rewardNotice = undefined; return }
  if (notice.points !== 2 || !['passivePoints', 'weaponSetPoints'].includes(notice.signal) ||
      !Number.isFinite(notice.at) || notice.at <= 0) return
  if (!rewardNotice || notice.at >= rewardNotice.at) rewardNotice = notice
}
export function latestGuideReward() { return rewardNotice }
