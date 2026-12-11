import { e, icon } from '../ui'

/** A Build Planner command for the Ctrl+K search: runs an existing `data-action`. */
export interface PlannerCommand { action: string; label: string; icon: string; keys?: string; words?: string }

/** Commands shown in the search dialog while a planner build is open, in the order players reach for them. */
export function plannerCommands(tabs: readonly (readonly [string, string, string, string])[], dirty: boolean, linked = false): PlannerCommand[] {
  return [
    ...(dirty ? [{ action: 'pob-save', label: 'Save build', icon: 'check', keys: 'Ctrl+S' }] : []),
    ...(linked ? [{ action: 'pob-resync', label: 'Re-sync linked character', icon: 'refresh', words: 'sync update account pob2' }] : []),
    { action: 'pob-undo', label: 'Undo', icon: 'undo', keys: 'Ctrl+Z' },
    { action: 'pob-redo', label: 'Redo', icon: 'redo', keys: 'Ctrl+Shift+Z' },
    ...tabs.map(([key, label, glyph, title], index) => ({ action: 'pob-tab:' + key, label: 'Open ' + label, icon: glyph, keys: 'Alt+' + (index + 1), words: title + ' tab' })),
    { action: 'planner-tree-fullscreen', label: 'Passive tree fullscreen', icon: 'map', keys: 'F', words: 'tree' },
    { action: 'planner-tree-heat', label: 'Passive tree heatmap', icon: 'pulse', keys: 'H', words: 'node power tree' },
    { action: 'planner-tree-power', label: 'Power report', icon: 'value', keys: 'P', words: 'node power best passives tree' },
    { action: 'planner-tree-sigma', label: 'Sum of allocated modifiers', icon: 'sparkle', keys: 'S', words: 'sigma stats tree' },
    { action: 'planner-tree-fit', label: 'Recenter passive tree', icon: 'crosshair', keys: '0', words: 'tree' },
    { action: 'planner-sidebar', label: 'Show or hide statistics', icon: 'pulse', words: 'sidebar stats' },
    { action: 'pob-share', label: 'Copy share code', icon: 'copy', words: 'export pob code' },
    { action: 'pob-export', label: 'Export XML', icon: 'import', words: 'save file' },
    { action: 'pob-duplicate', label: 'Duplicate build', icon: 'copy', words: 'copy' },
    { action: 'pob-library:new', label: 'New build', icon: 'plus', words: 'create character' },
    { action: 'pob-library:import', label: 'Sync character or import build', icon: 'refresh', words: 'sync account pob2 import code xml json pobb.in link' },
    { action: 'planner-display', label: 'Display settings', icon: 'settings', words: 'number format text size colour palette performance' },
    { action: 'planner-shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', words: 'help keys' },
  ]
}

export function matchCommands(commands: PlannerCommand[], query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return commands.slice(0, 6)
  return commands.filter(command => {
    const text = (command.label + ' ' + (command.words ?? '')).toLowerCase()
    return tokens.every(token => text.includes(token))
  }).slice(0, 8)
}

export function commandRows(commands: PlannerCommand[]) {
  return commands.map(command => '<button class="result-row" data-action="planner-command:' + e(encodeURIComponent(command.action)) + '">' + icon(command.icon, 17) +
    '<span>' + e(command.label) + '</span>' + (command.keys ? '<kbd>' + e(command.keys) + '</kbd>' : icon('chevron', 15)) + '</button>').join('')
}

const groups: [string, [string, string][]][] = [
  ['Anywhere in Build Planner', [
    ['Ctrl+K', 'Search and run commands'], ['?', 'Show these shortcuts'], ['Ctrl+S', 'Save the build'], ['Ctrl+Z', 'Undo'],
    ['Ctrl+Shift+Z or Ctrl+Y', 'Redo'], ['Alt+1 … Alt+9', 'Open a tab'], ['← → Home End', 'Move between tabs when a tab has focus'],
  ]],
  ['Passive tree', [
    ['Click', 'Allocate, refund, or move a passive to the selected weapon set'], ['Right-click', 'Switch an allocated attribute passive'],
    ['Drag · Scroll', 'Pan · Zoom'], ['Arrow keys · + −', 'Pan · Zoom when the tree has focus'], ['1 2 3', 'Attribute passives allocate as Strength, Dexterity or Intelligence'],
    ['/ · Ctrl+F', 'Focus passive search'], ['H · P · S', 'Heatmap · Power report · Σ Stats'], ['0', 'Fit the allocated tree'],
    ['R', 'Jewel radius rings'], ['F · Esc', 'Fullscreen · Leave fullscreen'], ['↓ · ↑ · Enter', 'Pick and inspect a passive search match'],
  ]],
  ['Calculations, notes and compare', [
    ['Click a value', 'Open its breakdown'], ['Esc', 'Close the breakdown'], ['Ctrl+Enter', 'Apply notes'], ['Enter', 'Compare a pasted code'],
  ]],
]

/** The keyboard shortcut sheet shown with ? or from the Build menu. */
export function shortcutSheetHtml() {
  return '<div class="dialog-head"><h2 id="shortcut-title">' + icon('keyboard', 18) + 'Keyboard shortcuts</h2>' +
    '<button class="icon-button" aria-label="Close" data-action="planner-shortcuts-close" autofocus>' + icon('close') + '</button></div>' +
    '<div class="shortcut-sheet">' + groups.map(([title, rows]) => '<section><h3>' + e(title) + '</h3><dl>' +
      rows.map(([keys, label]) => '<div><dt>' + keys.split(' · ').map(part => '<kbd>' + e(part) + '</kbd>').join(' ') + '</dt><dd>' + e(label) + '</dd></div>').join('') +
      '</dl></section>').join('') + '</div>'
}
