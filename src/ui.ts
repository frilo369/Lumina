import mark from './assets/emblem.svg'
import { parseItem } from './items'
import Home from 'lucide/icons/house.svg?raw'
import Sword from 'lucide/icons/swords.svg?raw'
import MapIcon from 'lucide/icons/map.svg?raw'
import Tree from 'lucide/icons/workflow.svg?raw'
import Exchange from 'lucide/icons/arrow-right-left.svg?raw'
import Journal from 'lucide/icons/book-open.svg?raw'
import Settings from 'lucide/icons/settings.svg?raw'
import Arrow from 'lucide/icons/arrow-right.svg?raw'
import Chevron from 'lucide/icons/chevron-right.svg?raw'
import Search from 'lucide/icons/search.svg?raw'
import Crosshair from 'lucide/icons/crosshair.svg?raw'
import Compass from 'lucide/icons/compass.svg?raw'
import Shield from 'lucide/icons/shield-check.svg?raw'
import Flask from 'lucide/icons/flask-conical.svg?raw'
import Monitor from 'lucide/icons/monitor.svg?raw'
import Pulse from 'lucide/icons/activity.svg?raw'
import Clock from 'lucide/icons/clock.svg?raw'
import Import from 'lucide/icons/download.svg?raw'
import Plus from 'lucide/icons/plus.svg?raw'
import External from 'lucide/icons/external-link.svg?raw'
import Check from 'lucide/icons/check.svg?raw'
import Close from 'lucide/icons/x.svg?raw'
import Pin from 'lucide/icons/pin.svg?raw'
import Bolt from 'lucide/icons/zap.svg?raw'
import Copy from 'lucide/icons/copy.svg?raw'
import Refresh from 'lucide/icons/refresh-cw.svg?raw'
import Coins from 'lucide/icons/coins.svg?raw'

const icons: Record<string, string> = { home: Home, sword: Sword, map: MapIcon, build: Tree, market: Exchange,
  journal: Journal, settings: Settings, arrow: Arrow, chevron: Chevron, search: Search, crosshair: Crosshair,
  compass: Compass, shield: Shield, flask: Flask, monitor: Monitor, pulse: Pulse, clock: Clock, import: Import,
  plus: Plus, external: External, check: Check, close: Close, pin: Pin, bolt: Bolt, copy: Copy, refresh: Refresh, coins: Coins }

export function e(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character] ?? character))
}
export function icon(name: string, size = 18) {
  return (icons[name] ?? Bolt).replace('<svg', '<svg aria-hidden="true"').replace('width="24"', 'width="' + size + '"').replace('height="24"', 'height="' + size + '"')
}
export const logo = '<img class="brand-mark" alt="" src="' + mark + '">'
export const eyebrow = (value: string) => '<div class="eyebrow">' + e(value) + '</div>'
export function action(label: string, id: string, glyph = '', primary = false) {
  return '<button type="button" class="button' + (primary ? ' primary' : '') + '" data-action="' + e(id) + '">' + (glyph ? icon(glyph, 16) : '') + e(label) + '</button>'
}
export function referenceAction(label: string, url: string) {
  return action(label, 'reference:' + encodeURIComponent(url), 'external')
}
export function title(label: string, detail: string, controls = '') {
  return '<div class="page-heading"><div><h1>' + e(label) + '</h1><p>' + e(detail) + '</p></div>' +
    (controls ? '<div class="actions">' + controls + '</div>' : '') + '</div>'
}
export function panelTitle(glyph: string, label: string, controls = '') {
  return '<div class="panel-title">' + icon(glyph) + '<h2>' + e(label) + '</h2>' + controls + '</div>'
}
export function empty(glyph: string, titleText: string, detail: string, controls = '') {
  return '<div class="empty"><span class="tile-icon">' + icon(glyph, 23) + '</span><strong>' + e(titleText) + '</strong><p>' + e(detail) + '</p>' + controls + '</div>'
}
export function safeItem(text: string) {
  try { return parseItem(text) } catch { return undefined }
}
export const timeText = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const amount = (value: number) => value.toLocaleString(undefined, { maximumSignificantDigits: 6 })
export function dateHour(hour: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hourCycle: 'h23' }).format(hour * 1000) + ' UTC'
}
