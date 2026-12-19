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
import Star from 'lucide/icons/star.svg?raw'
import Pencil from 'lucide/icons/pencil.svg?raw'
import Book from 'lucide/icons/book-open.svg?raw'
import Sparkles from 'lucide/icons/sparkles.svg?raw'
import Trash from 'lucide/icons/trash-2.svg?raw'
import Target from 'lucide/icons/target.svg?raw'
import More from 'lucide/icons/ellipsis.svg?raw'
import Undo from 'lucide/icons/undo-2.svg?raw'
import Redo from 'lucide/icons/redo-2.svg?raw'
import Notes from 'lucide/icons/notebook-pen.svg?raw'
import History from 'lucide/icons/history.svg?raw'
import Compare from 'lucide/icons/git-compare.svg?raw'
import Keyboard from 'lucide/icons/keyboard.svg?raw'
import Share from 'lucide/icons/share-2.svg?raw'
import Command from 'lucide/icons/command.svg?raw'

const icons: Record<string, string> = { home: Home, sword: Sword, map: MapIcon, build: Tree, market: Exchange,
  journal: Journal, settings: Settings, arrow: Arrow, chevron: Chevron, search: Search, crosshair: Crosshair,
  compass: Compass, shield: Shield, flask: Flask, monitor: Monitor, pulse: Pulse, clock: Clock, import: Import,
  plus: Plus, external: External, check: Check, close: Close, pin: Pin, bolt: Bolt, copy: Copy, refresh: Refresh, coins: Coins,
  star: Star, edit: Pencil, book: Book, sparkle: Sparkles, trash: Trash, target: Target,
  more: More, undo: Undo, redo: Redo, notes: Notes, history: History, compare: Compare, keyboard: Keyboard, share: Share, command: Command }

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
let shortTime: Intl.DateTimeFormat | undefined
export const timeText = (at: number) => {
  const date = new Date(at)
  if (!Number.isFinite(date.getTime())) return date.toLocaleTimeString()
  return (shortTime ??= new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' })).format(date)
}
export function formatRelativeAge(epochMs: number): string {
  const minutes = Math.floor((Date.now() - epochMs) / 60_000)
  if (!Number.isFinite(minutes)) return 'unknown age'
  if (minutes < 1) return 'just now'
  if (minutes < 60) return minutes + 'm ago'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago'
  return Math.floor(minutes / 1440) + 'd ago'
}
let significantAmount: Intl.NumberFormat | undefined
export const amount = (value: number) => (significantAmount ??= new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 })).format(value)
let utcHour: Intl.DateTimeFormat | undefined
export function dateHour(hour: number) {
  return (utcHour ??= new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hourCycle: 'h23' })).format(hour * 1000) + ' UTC'
}
