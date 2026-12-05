/**
 * PoE2 passive tree artwork from PoB2's bundled textures (built by scripts/build-tree-art.py).
 * Atlases load on first use of the tree tab, so the dashboard and the inspector never fetch them.
 */
import manifest from '../assets/tree/tree-art.json'
import iconsUrl from '../assets/tree/icons.webp'
import framesUrl from '../assets/tree/frames.webp'
import effectsUrl from '../assets/tree/effects.webp'
import ringUrl from '../assets/tree/ring.webp'
import ringActiveUrl from '../assets/tree/ring-active.webp'
import backgroundUrl from '../assets/tree/background.webp'

interface Grid { cell: number; columns: number; names: Record<string, number> }
const art = manifest as unknown as {
  icons: Grid; effects: Grid; frames: Record<string, [number, number, number, number]>; classes: Record<string, string>
}
const classUrls = import.meta.glob<string>('../assets/tree/classes/*.webp', { query: '?url', import: 'default', eager: true })

const images = new Map<string, HTMLImageElement>()
const waiting = new Set<() => void>()

/** An image once it has loaded; the first request starts the download and redraws listeners when it lands. */
function image(url: string) {
  let img = images.get(url)
  if (!img) {
    img = new Image()
    img.decoding = 'async'
    img.onload = () => { for (const listener of [...waiting]) listener() }
    img.src = url
    images.set(url, img)
  }
  return img.complete && img.naturalWidth ? img : undefined
}

/** Calls `listener` whenever another atlas finishes loading; returns the unsubscribe. */
export function onArtLoaded(listener: () => void) {
  waiting.add(listener)
  return () => waiting.delete(listener)
}

export const hasIcon = (name?: string) => Boolean(name && name in art.icons.names)
export const hasFrame = (name?: string) => Boolean(name && name in art.frames)

function drawCell(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement | undefined, grid: Grid, name: string | undefined, x: number, y: number, half: number) {
  const index = name === undefined ? undefined : grid.names[name]
  if (!sheet || index === undefined) return false
  const sx = (index % grid.columns) * grid.cell, sy = Math.floor(index / grid.columns) * grid.cell
  ctx.drawImage(sheet, sx, sy, grid.cell, grid.cell, x - half, y - half, half * 2, half * 2)
  return true
}

/** A passive's icon, already masked to a circle. */
export const drawIcon = (ctx: CanvasRenderingContext2D, name: string | undefined, x: number, y: number, half: number) =>
  drawCell(ctx, image(iconsUrl), art.icons, name, x, y, half)

/** The glow PoB2 draws under notables and keystones. */
export const drawEffect = (ctx: CanvasRenderingContext2D, name: string | undefined, x: number, y: number, half: number) =>
  drawCell(ctx, image(effectsUrl), art.effects, name, x, y, half)

/** A frame (or socketed jewel art), keeping its own aspect ratio around a half-width. */
export function drawFrame(ctx: CanvasRenderingContext2D, name: string | undefined, x: number, y: number, half: number) {
  const rect = name ? art.frames[name] : undefined
  const sheet = image(framesUrl)
  if (!sheet || !rect) return false
  const [sx, sy, w, h] = rect
  const halfY = half * h / w
  ctx.drawImage(sheet, sx, sy, w, h, x - half, y - halfY, half * 2, halfY * 2)
  return true
}

/** Class and ascendancy portraits ("ClassesRanger"). */
export function classImage(name: string) {
  const slug = art.classes[name]
  const url = slug ? classUrls['../assets/tree/classes/' + slug + '.webp'] : undefined
  return url ? image(url) : undefined
}

export const ringImage = () => image(ringUrl)
export const ringActiveImage = () => image(ringActiveUrl)
export const backgroundImage = () => image(backgroundUrl)
