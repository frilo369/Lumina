import { e, icon } from './ui'
import './craft-studio.css'

export const craftStudioTabs = [
  ['budget', 'Budget', 'flask'],
  ['calculator', 'Calculator', 'market'],
  ['emulator', 'Emulator', 'wrench'],
  ['simulator', 'Simulator', 'pulse'],
  ['catalog', 'Modifier data', 'search'],
  ['inventory', 'Inventory', 'journal'],
] as const
export type CraftStudioTab = typeof craftStudioTabs[number][0]
export const craftStudio = { tab: 'budget' as CraftStudioTab }
export function selectCraftStudioTab(tab: string): boolean {
  const entry = craftStudioTabs.find(row => row[0] === tab)
  if (!entry) return false
  craftStudio.tab = entry[0]
  return true
}

export function renderCraftStudio(content: () => string) {
  return '<div class="lumina-craft-studio"><header class="page-heading"><h1>Lumina Craft</h1>' +
    '<p>Plan costs, inspect crafting data, and test outcomes before you spend currency.</p></header>' +
    '<div class="sub-tabs studio-tablist" role="tablist" aria-label="Lumina Craft tools">' +
    craftStudioTabs.map(([id, label, glyph]) => '<button type="button" role="tab" id="craft-studio-tab-' + id +
      '" class="sub-tab' + (id === craftStudio.tab ? ' active' : '') + '" aria-controls="craft-studio-content"' +
      ' aria-selected="' + (id === craftStudio.tab) + '" tabindex="' + (id === craftStudio.tab ? 0 : -1) +
      '" data-action="craft-studio-tab:' + id + '">' + icon(glyph, 14) + e(label) + '</button>').join('') + '</div>' +
    '<section id="craft-studio-content" class="craft-studio-content" role="tabpanel" aria-labelledby="craft-studio-tab-' +
    craftStudio.tab + '" data-scroll-key="craft-studio-' + craftStudio.tab + '" tabindex="0">' + content() + '</section></div>'
}
