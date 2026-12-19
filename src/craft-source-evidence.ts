import audit from './craft-source-audit.json'
import { e, referenceAction } from './ui'

export function renderCraftSourceEvidence() {
  return '<details class="panel mt" data-details-key="craft-source-evidence"><summary>Where modifier data and odds come from</summary>' +
    '<p class="fine">Pinned catalog audit: PoE 2 ' + e(audit.patch) + '. ' + e(audit.equipmentDefinitions.toLocaleString()) +
    ' equipment prefix/suffix definitions (excluding Essence definitions); ' + e(audit.withNumericMetadata.toLocaleString()) +
    ' with numeric metadata.</p>' +
    (audit.onlyBinaryWeights ? '<p>This catalog contains only 0 and 1 in the audited equipment weight fields. These values help enumerate candidates; they do not tell us relative in-game roll chances.</p>' :
      '<p>The audited catalog contains raw modifier weights. Its fields are not verified in-game probabilities.</p>') +
    '<p class="fine">PoE2DB is a separate reference for bases, tiers, tags, and ranges. Its higher weight values are community estimates, including recombinator observations and trade listings for some classes, not server weights from the client.</p>' +
    '<div class="actions controls">' + referenceAction('PoE2DB modifier catalog', 'https://poe2db.tw/us/Modifiers') +
    referenceAction('PoE2DB weighting notes', 'https://poe2db.tw/us/weightings') + '</div></details>'
}
