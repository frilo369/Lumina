import type { Breakdown, CalcGroup, CalcSection, CalcsData, CalcView } from './api'
import { numberFormats, plannerSettings } from './settings'

/** Calcs tab state kept across renders. */
export const calcsState = {
  /** The skill, mode and actor shown; empty fields use the build's own Calcs choices. */
  view: {} as CalcView,
  query: '',
  /** Groups the player opened or closed, against PoB2's default. */
  toggled: new Set<string>(),
  /** The breakdown on show, and the cell or sidebar stat it belongs to. */
  open: undefined as { target: { path: string } | { stat: string }; data?: Breakdown; failed?: string } | undefined,
}

/** Loaded Calcs data for one report and view. */
export const calcsCache: { report?: object; key: string; data?: CalcsData; failed?: string; serial: number } = { key: '', serial: 0 }

/** Cell text when the build was opened (or when the player last reset the baseline), per build and view. */
export const calcsBaseline: { build: string; key: string; cells: Map<string, string> } = { build: '', key: '', cells: new Map() }

export const viewKey = (view: CalcView) => [view.skill ?? '', view.active ?? '', view.mode ?? '', view.minion ? 'm' : ''].join('|')

export const groupKey = (section: CalcSection, group: CalcGroup) => section.id + '/' + group.label

/** Whether a group is open: PoB2's default, flipped when the player toggled it. */
export function groupOpen(section: CalcSection, group: CalcGroup) {
  return Boolean(group.collapsed) === calcsState.toggled.has(groupKey(section, group))
}

/** Records every cell of a view as the baseline the deltas compare against. */
export function setBaseline(build: string, data: CalcsData) {
  calcsBaseline.build = build
  calcsBaseline.key = viewKey({ skill: data.skill, active: data.active, mode: data.mode, minion: data.minion })
  calcsBaseline.cells = new Map()
  for (const section of data.sections) {
    for (const group of section.groups) {
      for (const row of group.rows) {
        for (const cell of row.cells) if (cell.path) calcsBaseline.cells.set(cell.path, cell.text)
      }
    }
  }
}

/** Keeps the baseline when it belongs to this build and view; otherwise starts a new one. */
export function keepBaseline(build: string, data: CalcsData) {
  const key = viewKey({ skill: data.skill, active: data.active, mode: data.mode, minion: data.minion })
  if (calcsBaseline.build !== build || calcsBaseline.key !== key) setBaseline(build, data)
}

/** The leading number of a PoB2 cell ("1,234.5", "75%", "-12 (capped)"), if it starts with one. */
export function leadingNumber(text: string) {
  const match = /^\s*([-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/.exec(text)
  return match ? Number(match[1].replace(/,/g, '')) : undefined
}

/** Change from the baseline for a cell whose text starts with a number. */
export function cellDelta(path: string | undefined, text: string) {
  if (!path) return undefined
  const before = calcsBaseline.cells.get(path)
  if (before === undefined || before === text) return undefined
  const a = leadingNumber(before), b = leadingNumber(text)
  if (a === undefined || b === undefined || Math.abs(b - a) < 1e-9) return undefined
  return b - a
}

/** Rewrites PoB2's English number text in the player's number format. */
export function localNumbers(text: string, format = plannerSettings.numberFormat) {
  if (format === 'en') return text
  const locale = numberFormats.find(row => row[0] === format)?.[2] ?? 'en-US'
  return text.replace(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+|\d{4,}/g, token => {
    const decimals = token.includes('.') ? token.split('.')[1].length : 0
    return Number(token.replace(/,/g, '')).toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).replace(/[  ]/g, ' ')
  })
}

const matches = (text: string | undefined, tokens: string[]) => {
  const haystack = (text ?? '').toLowerCase()
  return tokens.every(token => haystack.includes(token))
}

/**
 * Sections filtered by the search: a matching section or group keeps all its rows, otherwise only
 * matching rows stay (with the group's header rows, so columns keep their labels).
 */
export function filterSections(sections: CalcSection[], query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return sections
  return sections.flatMap(section => {
    if (matches(section.id.replace(/([a-z])([A-Z])/g, '$1 $2'), tokens)) return [section]
    const groups = section.groups.flatMap(group => {
      if (matches(group.label, tokens)) return [group]
      const rows = group.rows.filter(row => !row.header && matches((row.label ?? '') + ' ' + row.cells.map(cell => cell.text).join(' '), tokens))
      return rows.length ? [{ ...group, rows: [...group.rows.filter(row => row.header), ...rows] }] : []
    })
    return groups.length ? [{ ...section, groups }] : []
  })
}

/** How many value rows a set of sections shows. */
export const rowCount = (sections: CalcSection[]) =>
  sections.reduce((sum, section) => sum + section.groups.reduce((total, group) => total + group.rows.filter(row => !row.header).length, 0), 0)

/** Whether any shown cell differs from the baseline. */
export const hasDeltas = (data: CalcsData) => data.sections.some(section => section.groups.some(group =>
  group.rows.some(row => row.cells.some(cell => cellDelta(cell.path, cell.text) !== undefined))))
