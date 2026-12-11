/**
 * Bespoke gothic SVG item & jewellery visuals for the Build Planner Gear tab.
 * Resolves the exact silhouette from item type/base or slot name and tints it by rarity.
 */
import { currencyAtlas, currencySprite } from '../currency-catalog'
import { lookupGemSprite, lookupItemSprite, spriteStyle } from '../item-art'
import type { PlannerItem } from './api'
import { rarityTone } from './items-model'

export type GearVisualKind =
  | 'helmet' | 'body' | 'gloves' | 'boots'
  | 'amulet' | 'ring' | 'belt'
  | 'bow' | 'crossbow' | 'staff' | 'wand' | 'sceptre' | 'sword' | 'axe' | 'mace' | 'spear' | 'dagger' | 'claw' | 'flail'
  | 'shield' | 'quiver' | 'focus'
  | 'flask-life' | 'flask-mana' | 'charm' | 'jewel'

export function resolveGearVisualKind(
  item: Partial<Pick<PlannerItem, 'type' | 'sub' | 'base' | 'name'>> | undefined,
  slot = '',
): GearVisualKind {
  // Match structural metadata (type, subtype, base, slot) rather than random rare names like "Storm String".
  const hay = [item?.type, item?.sub, item?.base, slot].filter(Boolean).join(' ').toLowerCase()
  const slotLow = slot.toLowerCase()
  if (/\bjewels?\b/.test(hay) || /^jewel/.test(slotLow)) return 'jewel'
  if (/\bcharms?\b/.test(hay) || /^charm/.test(slotLow)) return 'charm'
  if (/mana flask/.test(hay) || (slotLow === 'flask 2' && !/life/.test(hay))) return 'flask-mana'
  if (/\bflasks?\b/.test(hay) || /^flask/.test(slotLow)) return 'flask-life'
  if (/\bamulets?\b/.test(hay) || slotLow === 'amulet') return 'amulet'
  if (/\brings?\b/.test(hay) || /^ring/.test(slotLow)) return 'ring'
  if (/\bbelts?\b|\bsash\b/.test(hay) || slotLow === 'belt') return 'belt'
  if (/\bhelmets?\b|\bhelms?\b|\bhoods?\b|\bcrowns?\b|\bcirclets?\b|\bcaps?\b|\bmasks?\b|\btiaras?\b/.test(hay) || slotLow === 'helmet') return 'helmet'
  if (/body arm|jacket|robe|coat|plate|vest|brigandine|garb|regalia|raiment|vestment|mail|doublet|cuirass/.test(hay) || slotLow === 'body armour') return 'body'
  if (/\bglove|\bgauntlet|\bmitt|\bbracer|\bwraps|\bcuffs/.test(hay) || slotLow === 'gloves') return 'gloves'
  if (/\bboot|\bgreave|\bshoe|\bslipper|\bsandal/.test(hay) || slotLow === 'boots') return 'boots'
  if (/\bquivers?\b/.test(hay)) return 'quiver'
  if (/\bfocus\b|\bfoci\b/.test(hay)) return 'focus'
  if (/\bshields?\b|\bbucklers?\b|\btarges?\b/.test(hay)) return 'shield'
  if (/\bcrossbows?\b/.test(hay)) return 'crossbow'
  if (/\bbows?\b/.test(hay)) return 'bow'
  if (/\bwands?\b/.test(hay)) return 'wand'
  if (/\bsceptres?\b|\bscepters?\b/.test(hay)) return 'sceptre'
  if (/quarterstaff|quarterstaves|\bstaff\b|\bstaves\b/.test(hay)) return 'staff'
  if (/\bspears?\b|\blances?\b|\bpikes?\b|\bjavelins?\b/.test(hay)) return 'spear'
  if (/\bflails?\b/.test(hay)) return 'flail'
  if (/\baxes?\b|\bhatchets?\b|\bcleavers?\b/.test(hay)) return 'axe'
  if (/\bmaces?\b|\bhammers?\b|\bclubs?\b|\bmauls?\b/.test(hay)) return 'mace'
  if (/\bdaggers?\b|\bknives?\b|\bknife\b|\bkris\b|\bdirks?\b/.test(hay)) return 'dagger'
  if (/\bclaws?\b/.test(hay)) return 'claw'
  if (/\bswords?\b|\bblades?\b|\brapiers?\b|\bsabres?\b/.test(hay)) return 'sword'
  if (/^weapon 2/.test(slotLow)) return 'shield'
  return 'sword'
}

const PATHS: Record<GearVisualKind, string> = {
  helmet:
    '<path d="M16 7c-7 0-12 5-12 12v7l4 4h6l2-3 2 3h6l4-4v-7c0-7-5-12-12-12z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M10 19h12M16 7v12M11 23l5 2 5-2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  body:
    '<path d="M11 6l5 3 5-3 6 4-3 6-2-1v13H10V15l-2 1-3-6 6-4z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M16 9v19M11 16h10M12 22h8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>',
  gloves:
    '<path d="M11 16V9.5a1.5 1.5 0 0 1 3 0V14m0-5.5a1.5 1.5 0 0 1 3 0V14m0-4.5a1.5 1.5 0 0 1 3 0V15m0-3.5a1.5 1.5 0 0 1 3 0V19c0 5-3 9-8 9h-2c-4 0-6-3-6-7v-4a1.8 1.8 0 0 1 3.6 0V19" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  boots:
    '<path d="M9 6h8v12l5.5 2c1.8.7 2.5 2 2.5 3.8V26H8V18l1-12z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M9 11h8M8 23h17M15 18l-2 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  amulet:
    '<path d="M10 6c0 5 2.5 8 6 8s6-3 6-8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>' +
    '<path d="M16 13l6 6.5-6 8.5-6-8.5 6-6.5z" fill="currentColor" fill-opacity=".28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M16 16.5l2.5 3-2.5 4-2.5-4 2.5-3z" fill="currentColor" fill-opacity=".65"/>',
  ring:
    '<circle cx="16" cy="18.5" r="8.5" fill="none" stroke="currentColor" stroke-width="2.6" opacity=".88"/>' +
    '<circle cx="16" cy="18.5" r="6" fill="none" stroke="currentColor" stroke-width="1" opacity=".45"/>' +
    '<path d="M12.5 9.5L16 5.5l3.5 4-3.5 3-3.5-3z" fill="currentColor" fill-opacity=".75" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  belt:
    '<rect x="4" y="12" width="24" height="8" rx="2.5" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.6"/>' +
    '<rect x="12" y="10.5" width="8" height="11" rx="1.5" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="1.6"/>' +
    '<circle cx="16" cy="16" r="1.8" fill="currentColor"/>' +
    '<circle cx="8" cy="16" r="1" fill="currentColor"/><circle cx="24" cy="16" r="1" fill="currentColor"/>',
  bow:
    '<path d="M10 5c9 2 13 6 13 11s-4 9-13 11" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' +
    '<path d="M10 5l2 11-2 11M7 16h19m-3-3l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  crossbow:
    '<path d="M7 12c4-4 14-4 18 0M16 6v21M10 12l6 7 6-7M12 24h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M14 7l2-2 2 2" fill="currentColor"/>',
  staff:
    '<path d="M9 27L23 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
    '<circle cx="23.5" cy="7.5" r="3.5" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="1.5"/>' +
    '<path d="M18 8l6 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  wand:
    '<path d="M7 25L22 10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M23 5l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3z" fill="currentColor"/>',
  sceptre:
    '<path d="M9 26l11-11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
    '<path d="M18 11l4-5 5 5-4 5-5-5z" fill="currentColor" fill-opacity=".32" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<circle cx="22.5" cy="10.5" r="1.6" fill="currentColor"/>',
  sword:
    '<path d="M24 5l-2 7-9 9-3-3 9-9 5-4z" fill="currentColor" fill-opacity=".28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M8 17l7 7M10 22l-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  axe:
    '<path d="M8 26L22 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M17 7c5-1 9 2 10 7-4 2-8 1-11-2l1-5z" fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  mace:
    '<path d="M8 25l10-10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
    '<circle cx="21" cy="11" r="5" fill="currentColor" fill-opacity=".28" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M21 4v2m0 10v2m-7-7h2m10 0h2m-11-5l1.5 1.5m7 7L26 16" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  spear:
    '<path d="M6 26L22 10" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
    '<path d="M26 6l-2 7-5-5 7-2z" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  dagger:
    '<path d="M23 7l-9 12-3-3 12-9z" fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M9 17l6 6M10 22l-3 3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  claw:
    '<path d="M8 23c3-6 7-11 16-14-3 5-5 9-6 14M13 24c2-4 5-8 12-10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  flail:
    '<path d="M7 25l8-8m2-2c2-3 5-3 7-1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
    '<circle cx="23" cy="15" r="4" fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="1.5"/>',
  shield:
    '<path d="M16 5l10 3.5v7.5c0 6.5-4.3 10.5-10 12.5-5.7-2-10-6-10-12.5V8.5L16 5z" fill="currentColor" fill-opacity=".24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M16 9v15M10 14h12" stroke="currentColor" stroke-width="1.3" opacity=".75"/>',
  quiver:
    '<path d="M11 10l9 2-4 15-7-2 2-15z" fill="currentColor" fill-opacity=".24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M13 10l2-5m3 6l3-5m-1 5l4-3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  focus:
    '<path d="M16 5l9 11-9 11-9-11 9-11z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<circle cx="16" cy="16" r="3.5" fill="currentColor" fill-opacity=".6"/>',
  'flask-life':
    '<path d="M13 5h6v4l5 6v9a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3v-9l5-6V5z" fill="#c94a4a" fill-opacity=".26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M9 18h14v6a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2v-6z" fill="#d9534f" fill-opacity=".55"/>' +
    '<path d="M12 5h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  'flask-mana':
    '<path d="M13 5h6v4l5 6v9a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3v-9l5-6V5z" fill="#4682d9" fill-opacity=".26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M9 18h14v6a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2v-6z" fill="#4b92e5" fill-opacity=".55"/>' +
    '<path d="M12 5h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  charm:
    '<path d="M16 5v4m-6 5c0-3 2.7-5 6-5s6 2 6 5l-3 11h-6l-3-11z" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<circle cx="16" cy="15" r="2.2" fill="currentColor" fill-opacity=".7"/>',
  jewel:
    '<path d="M16 5l9 7-9 15-9-15 9-7z" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M7 12h18M16 5l-3 7 3 15 3-15-3-7z" fill="none" stroke="currentColor" stroke-width="1.1" opacity=".7"/>',
}

/** Renders a PoE2 item sprite inside a rarity-toned frame, with an SVG fallback for items outside the atlases. */
export function gearVisual(
  item: Partial<Pick<PlannerItem, 'type' | 'sub' | 'base' | 'name' | 'rarity' | 'corrupted'>> | undefined,
  slot = '',
  size: 'sm' | 'md' | 'lg' | 'doll' = 'md',
): string {
  const kind = resolveGearVisualKind(item, slot)
  const tone = item ? rarityTone(item.rarity ?? 'Normal') : 'empty'
  const px = size === 'sm' ? 20 : size === 'lg' ? 42 : size === 'doll' ? 38 : 28
  const svg = '<svg class="poe2-fallback-svg" viewBox="0 0 32 32" width="' + px + '" height="' + px + '">' + PATHS[kind] + '</svg>'
  const baseCls = 'gear-art is-' + size + ' rarity-' + tone + (item?.corrupted ? ' is-corrupted' : '')

  if (item) {
    const spriteHit = lookupItemSprite(item)
    if (spriteHit) {
      return '<span class="' + baseCls + ' has-poe2-art art-' + spriteHit.atlas + '" aria-hidden="true">' +
        '<span class="poe2-sprite poe2-art-' + spriteHit.atlas + '" style="' + spriteStyle(spriteHit) + '"></span>' +
        svg + '</span>'
    }
    const currIdx = currencySprite(item.base ?? item.name ?? '')
    if (currIdx !== undefined) {
      return '<span class="' + baseCls + ' has-currency-sprite" aria-hidden="true">' +
        '<span class="currency-icon"><span class="currency-art" style="' +
        spriteStyle({ cols: currencyAtlas.columns, rows: currencyAtlas.rows, index: currIdx }) +
        '"></span></span></span>'
    }
  }

  return '<span class="' + baseCls + '" aria-hidden="true">' + svg + '</span>'
}

export type GemColorTone = 'str' | 'dex' | 'int' | 'spirit'

export function resolveGemTone(name: string, lineage?: boolean, color?: number): GemColorTone {
  if (lineage) return 'spirit'
  if (color === 1) return 'str'
  if (color === 2) return 'dex'
  if (color === 3) return 'int'
  const low = name.toLowerCase()
  if (/herald|spirit|blasphemy|cast on|cast when|clarity|vitality|precision|wind dancer|ghost dance|grim feast|blink|banner/.test(low)) return 'spirit'
  if (/fire|flame|ignite|burn|incinerat|magma|molten|slam|sunder|earthquake|bleed|brutal|heavy|rage|warbringer|warcry|mace|armour|armor|life|blood|fortif|melee|fis|fist|eruption|volcan|ancestral|totem|stun|crush|impact|heft/.test(low)) return 'str'
  if (/arrow|bow|bolt|shot|barrage|projectile|pierce|chain|fork|ricochet|poison|toxic|venom|gas|vine|cold|frost|ice|freeze|chill|evasion|haste|tempo|acceleration|speed|frenzy|crit|ambush|wind|tornado|galvanic|escape|retreat|snipe|barbed|culling|blind|pin|nimble|martial|scatter|multishot/.test(low)) return 'dex'
  if (/lightning|arc|spark|shock|storm|thunder|orb|ball|spell|arcane|mana|energy|minion|skeleton|zombie|spectre|golem|curse|hex|conductivity|elemental|focus|concentrat|controlled|magnified|echo|unleash|cascade|nova|comet|conduit|energy shield|chaos|essence drain|contagion|wither|despair|hexblast|soul|bone|offering/.test(low)) return 'int'
  return 'spirit'
}

/**
 * Renders a real PoE2 visual icon for an active skill gem, spirit/meta gem, or support gem.
 * Uses the bundled PoE2 gem atlas first, then currency/lineage sprites, with a crisp faceted SVG fallback.
 */
export function gemVisual(
  name: string,
  support: boolean,
  size: 'sm' | 'md' | 'lg' = 'sm',
  opts?: { lineage?: boolean; disabled?: boolean; color?: number },
): string {
  const cls = 'gem-art is-' + size + (support ? ' is-support' : ' is-active') + ' rarity-gem' + (opts?.disabled ? ' is-off' : '')
  const tone = resolveGemTone(name, opts?.lineage, opts?.color)
  const px = size === 'sm' ? 22 : size === 'lg' ? 38 : 30
  const svg = support
    ? '<polygon points="11,4 21,4 28,11 28,21 21,28 11,28 4,21 4,11" fill="currentColor" fill-opacity=".28" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<polygon points="13,9 19,9 23,13 23,19 19,23 13,23 9,19 9,13" fill="currentColor" fill-opacity=".55"/>' +
      '<path d="M11 4l2 5m8-5l-2 5m9 2l-5 2m5 8l-5-2m-2 9l-2-5m-8 5l2-5m-9-2l5-2m-5-8l5 2" stroke="currentColor" stroke-width="1" opacity=".65"/>'
    : '<path d="M16 3l10 12.5L16 29 6 15.5 16 3z" fill="currentColor" fill-opacity=".32" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M16 8l5.5 7.5L16 23.5 10.5 15.5 16 8z" fill="currentColor" fill-opacity=".6"/>' +
      '<path d="M16 3v5m0 15.5V29M6 15.5h4.5m11 0H26" stroke="currentColor" stroke-width="1.1" opacity=".7"/>'
  const svgHtml = '<svg class="poe2-fallback-svg" viewBox="0 0 32 32" width="' + px + '" height="' + px + '">' + svg + '</svg>'

  const gemHit = lookupGemSprite(name)
  if (gemHit) {
    return '<span class="' + cls + ' tone-' + tone + ' has-poe2-art" aria-hidden="true">' +
      '<span class="poe2-sprite poe2-art-gem" style="' + spriteStyle(gemHit) + '"></span>' +
      svgHtml + '</span>'
  }

  const sprite = currencySprite(name)
  if (sprite !== undefined) {
    return '<span class="' + cls + ' tone-' + tone + ' has-sprite" aria-hidden="true">' +
      '<span class="currency-icon"><span class="currency-art" style="' +
      spriteStyle({ cols: currencyAtlas.columns, rows: currencyAtlas.rows, index: sprite }) +
      '"></span></span></span>'
  }

  return '<span class="' + cls + ' tone-' + tone + '" aria-hidden="true">' + svgHtml + '</span>'
}
