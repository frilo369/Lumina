import { currencyAtlas, currencySprite } from './currency-catalog'
import { e, icon } from './ui'

export function currencyLabel(name: string, fallback = false) {
  const sprite = currencySprite(name)
  if (sprite === undefined && !fallback) return e(name)
  const { columns, rows } = currencyAtlas
  const art = sprite === undefined ? icon('coins', 17) :
    '<span class="currency-art" style="background-size:' + columns * 100 + '% ' + rows * 100 + '%;background-position:' +
    (sprite % columns) * 100 / (columns - 1) + '% ' + Math.floor(sprite / columns) * 100 / Math.max(1, rows - 1) + '%"></span>'
  return '<span class="currency-label"><span class="currency-icon" aria-hidden="true">' + art + '</span><span>' + e(name) + '</span></span>'
}

export const selectedCurrencyContent = '<button type="button"><selectedcontent></selectedcontent></button>'

export function currencyOption(value: string, name: string, selected: string, detail = '', fallback = false) {
  return '<option value="' + e(value) + '"' + (value === selected ? ' selected' : '') + '>' +
    currencyLabel(name, fallback) + detail + '</option>'
}
