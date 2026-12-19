import { currencyLabel } from './currency-view'
import { snapshotTime } from './item-insight-lines'
import { anointmentMaterialEstimate, observedAnointment } from './price-anointment'
import { formatCompactPrice, type MarketRateSource } from './price-check'
import type { PriceCheckDraft } from './trade-search'
import { e, safeItem } from './ui'

/** A collapsed, read-only evidence card. No mutation of the draft, no request. */
export function renderObservedAnointment(draft: PriceCheckDraft, prefix: string, bundle?: MarketRateSource | null) {
  if (draft.itemClass.toLowerCase() !== 'amulets') return ''
  const copied = safeItem(draft.itemKey)
  const recipe = copied && observedAnointment(copied)
  if (!recipe) return ''
  const estimate = anointmentMaterialEstimate(recipe, draft.league, bundle)
  const contents = !recipe.sequence || !recipe.materials
    ? '<p class="fine">Recipe unavailable: no unambiguous match in the saved recipe data.</p>'
    : '<p class="fine">Recipe order</p><ol class="craft-anoint-materials">' +
      recipe.sequence.map(liquid => '<li>' + currencyLabel(liquid, true) + '</li>').join('') +
      '</ol>' +
      (estimate ? '<p class="fine">Estimated material cost: <strong>' + e(formatCompactPrice(estimate.total)) +
        '</strong> ' + currencyLabel(estimate.snapshot.primary_name, true) + '</p><p class="fine">Saved poe.ninja estimate · ' +
        e(estimate.snapshot.league) + ' · ' + e(snapshotTime(estimate.snapshot.observed_at)) + '</p>' :
        '<p class="fine">No complete, fresh saved material estimate for this league.</p>')
  return '<details class="pc-disclosure craft-anoint" data-details-key="' + e(prefix) +
    '-observed-anointment"><summary><span>Anointment recipe</span><small>' + e(recipe.name) +
    '</small></summary><div class="pc-disclosure-body">' + contents + '</div></details>'
}
