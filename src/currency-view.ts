import { currencyAtlas, currencySprite } from './currency-catalog'
import { e, icon } from './ui'

export function currencyIconHtml(name: string, fallback = false) {
  const sprite = currencySprite(name)
  if (sprite === undefined && !fallback) return ''
  const { columns, rows } = currencyAtlas
  const art = sprite === undefined ? icon('coins', 17) :
    '<span class="currency-art" style="background-size:' + columns * 100 + '% ' + rows * 100 + '%;background-position:' +
    (sprite % columns) * 100 / (columns - 1) + '% ' + Math.floor(sprite / columns) * 100 / Math.max(1, rows - 1) + '%"></span>'
  return '<span class="currency-icon" aria-hidden="true">' + art + '</span>'
}

export function currencyLabel(name: string, fallback = false) {
  const badge = currencyIconHtml(name, fallback)
  if (!badge) return e(name)
  return '<span class="currency-label">' + badge + '<span>' + e(name) + '</span></span>'
}

export const selectedCurrencyContent = '<button type="button"><selectedcontent></selectedcontent></button>'

export function currencyOption(value: string, name: string, selected: string, detail = '', fallback = false) {
  return '<option value="' + e(value) + '"' + (value === selected ? ' selected' : '') + '>' +
    currencyLabel(name, fallback) + detail + '</option>'
}

export function currencyMark(name: string) {
  const art = currencyIconHtml(name)
  return art ? '<span class="money-unit" role="img" title="' + e(name) + '" aria-label="' + e(name) + '">' + art + '</span>' : e(name)
}

const units = new Map([['Ex', 'Exalted Orb'], ['Div', 'Divine Orb'], ['Ch', 'Chaos Orb']])
/** Render a formatted price. Clipboard and journal values stay plain text. */
export function priceHtml(label: string, name?: string, unit?: string) {
  const suffix = unit ?? label.split(' ').at(-1)!
  const currency = name ?? units.get(suffix)
  if (!currency || !suffix || !label.endsWith(' ' + suffix)) return e(label)
  return e(label.slice(0, -suffix.length)) + currencyMark(currency)
}
