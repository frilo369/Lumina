import { intel, preferences, type PobReport, type PobSet, type PobSetting } from './intelligence'
import { action, amount, e, empty, icon, safeItem } from './ui'
import { desktop } from './native'
import { gearComparisonSummary, statRows } from './intelligence-view'
import { passiveExplorer, resetPobTree } from './pob-tree'

const tabs = [
  ['overview', 'Overview', 'home'], ['skills', 'Skills', 'bolt'], ['gear', 'Gear', 'sword'],
  ['tree', 'Passive tree', 'map'], ['config', 'Configuration', 'settings'], ['calculations', 'Calculations', 'pulse'],
] as const

export const pobView = {
  tab: 'overview' as typeof tabs[number][0],
  library: false,
  newBuild: false,
  creation: { class: 'Witch', level: '1', name: '' },
  gearText: '',
  gearSlot: '',
  gemQuery: '',
  setting: '',
  settingQuery: '',
  statQuery: '',
  minion: false,
  editorBusy: false,
  editorStatus: '',
}

export function resetPobView() {
  pobView.tab = 'overview'
  pobView.gearText = pobView.gearSlot = pobView.setting = pobView.settingQuery = pobView.statQuery = pobView.gemQuery = ''
  pobView.minion = false
  resetPobTree()
}

export function currentPobReport() {
  return intel.report?.id === preferences.character ? intel.report?.data : undefined
}

export function choosePobTab(value: string) {
  const tab = tabs.find(row => row[0] === value)
  if (tab) pobView.tab = tab[0]
}

const disabled = () => intel.characterBusy ? ' disabled' : ''
const submit = (label: string, glyph = 'pulse') =>
  '<button class="button primary" type="submit"' + disabled() + '>' + icon(glyph, 16) + e(label) + '</button>'
const hidden = (name: string, value: string) => '<input type="hidden" name="' + name + '" value="' + e(value) + '">'
const option = (value: string | number, label: string, selected: string | number | undefined) =>
  '<option value="' + e(value) + '"' + (value === selected ? ' selected' : '') + '>' + e(label) + '</option>'

function library() {
  const selected = preferences.characters.find(row => row.id === preferences.character)
  return '<div class="pob-library"><div class="pob-library-select"><label class="field" for="pob-character">Saved build</label>' +
    '<select id="pob-character"' + disabled() + '>' + option('', 'Choose a build', preferences.character) +
    preferences.characters.map(row => option(row.id, row.name, preferences.character)).join('') + '</select></div>' +
    '<div class="pob-library-actions">' + action('Import build', 'pob-library:import', 'import', !selected) +
    action('New build', 'pob-library:new', 'plus') +
    (selected ? action('Copy share code', 'pob-share', 'copy') + action('Export XML', 'pob-export', 'import') : '') +
    '<button type="button" class="button" data-action="pob-editor"' + (pobView.editorBusy ? ' disabled' : '') + '>' +
    icon('external', 16) + 'Full PoB2 editor</button></div><p id="pob-editor-status" class="fine" role="status">' +
    e(pobView.editorStatus) + '</p></div>' +
    (pobView.newBuild ? '<form class="pob-entry" id="pob-new-form"><div><label class="field" for="pob-new-class">Class</label>' +
      '<select id="pob-new-class" name="class">' + ['Witch', 'Sorceress', 'Ranger', 'Huntress', 'Monk', 'Mercenary', 'Warrior', 'Druid']
        .map(name => option(name, name, pobView.creation.class)).join('') + '</select></div><div><label class="field" for="pob-new-level">Level</label>' +
      '<input id="pob-new-level" name="level" type="number" min="1" max="100" value="' + e(pobView.creation.level) +
      '" required></div><div><label class="field" for="pob-new-name">Build name</label>' +
      '<input id="pob-new-name" name="name" maxlength="80" placeholder="Optional" value="' + e(pobView.creation.name) +
      '"></div><div class="actions">' + submit('Create build', 'plus') + '</div></form>' :
    (pobView.library || !selected) ? '<form id="pob-form" class="pob-import"><div><label class="field" for="pob-text">Share code, pobb.in link, or XML</label>' +
      '<textarea id="pob-text" name="code" maxlength="2097152" rows="3" required placeholder="Paste a Path of Building 2 export">' +
      e(intel.importText) + '</textarea></div><div><label class="field" for="pob-name">Build name</label>' +
      '<input id="pob-name" name="name" maxlength="80" placeholder="Optional" value="' + e(intel.importName) + '">' +
      '<div class="actions controls">' + submit('Import PoB2 build', 'import') + action('Open file', 'import-build', 'import') + '</div></div></form>' : '')
}

function statTile(label: string, value: number | undefined, glyph: string, detail = '') {
  return '<div class="pob-stat"><span>' + icon(glyph, 17) + e(label) + '</span><strong>' +
    (value === undefined || !Number.isFinite(value) ? '—' : e(amount(value))) + '</strong>' +
    (detail ? '<small>' + e(detail) + '</small>' : '') + '</div>'
}

function summary(report: PobReport) {
  const stats = report.stats
  const skill = report.skill_groups.find(group => group.active)
  const damage = stats.FullDPS > 0 ? stats.FullDPS : stats.CombinedDPS ?? stats.TotalDPS
  const label = stats.FullDPS > 0 ? 'Full DPS' : 'Skill DPS'
  return '<div class="pob-metrics">' + statTile(label, damage, 'bolt', skill?.name) + statTile('Effective hit pool', stats.TotalEHP, 'shield') +
    statTile('Life', stats.Life, 'pulse') + statTile('Energy Shield', stats.EnergyShield, 'flask') + '</div>'
}

function setForm(report: PobReport, section: PobSet, label: string) {
  const group = report.sets[section]
  if (group.choices.length < 2) return ''
  const draft = intel.scenarioDrafts.set
  const chosen = draft?.kind === 'set' && draft.section === section ? draft.id : group.active
  return '<form class="pob-scenario pob-inline">' + hidden('kind', 'set') + hidden('section', section) +
    '<div><label class="field" for="pob-set-' + section + '">' + label + '</label><select id="pob-set-' + section + '" name="set">' +
    group.choices.map(row => option(row.id, row.name, chosen)).join('') + '</select></div>' + submit('Preview set') + '</form>'
}

export function gemOptions(report: PobReport) {
  const draft = intel.scenarioDrafts.add_gem
  const tokens = pobView.gemQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const options = report.gem_library.filter(gem => tokens.every(token => gem.name.toLowerCase().includes(token))).slice(0, 60)
  const selected = options.some(gem => gem.id === draft?.id) ? draft?.id : ''
  return option('', options.length ? 'Choose a gem' : 'No matching gems', selected) +
    options.map(gem => option(gem.id, gem.name + (gem.support ? ' · Support' : '') + (gem.tier ? ' · Tier ' + gem.tier : ''), selected)).join('')
}

function addGemForm(report: PobReport) {
  const draft = intel.scenarioDrafts.add_gem
  return '<form class="pob-scenario pob-card"><h3>Add an active skill or support</h3>' + hidden('kind', 'add_gem') +
    '<label class="field" for="pob-gem-search">Find a gem</label><input id="pob-gem-search" type="search" placeholder="For example, Arc or Controlled Destruction" value="' +
    e(pobView.gemQuery) + '"><label class="field" for="pob-add-gem">Gem</label><select id="pob-add-gem" name="gem-id" required>' + gemOptions(report) +
    '</select><div class="pob-inline"><div><label class="field" for="pob-add-group">Skill group</label>' +
    '<select id="pob-add-group" name="group">' + option('', 'New group for an active skill', draft?.group ?? '') +
    report.skill_groups.filter(group => group.editable).map(group => option(group.id, group.name, draft?.group)).join('') + '</select></div>' +
    '<div><label class="field" for="pob-add-level">Level</label><input id="pob-add-level" name="level" type="number" min="1" max="40" value="' +
    e(draft?.level ?? 1) + '" required></div><div><label class="field" for="pob-add-quality">Quality %</label>' +
    '<input id="pob-add-quality" name="quality" type="number" min="0" max="100" value="' + e(draft?.quality ?? 0) + '" required></div>' +
    submit('Preview addition') + '</div></form>'
}

function skillPanel(report: PobReport) {
  const group = intel.scenarioDrafts.skill
  const selected = group?.kind === 'skill' ? group.group : report.skill_groups.find(row => row.active)?.id
  const draft = intel.scenarioDrafts.gem
  const gem = (draft?.kind === 'gem' && report.gems.find(gem => gem.group === draft.group && gem.index === draft.index)) || report.gems[0]
  return setForm(report, 'skills', 'Skill set') +
    (report.skill_groups.length ? '<form class="pob-scenario pob-inline">' + hidden('kind', 'skill') +
      '<div><label class="field" for="pob-active-skill">Main skill group</label><select id="pob-active-skill" name="group">' +
      report.skill_groups.map(row => option(row.id, row.name + (row.enabled ? '' : ' · Disabled'), selected)).join('') +
      '</select></div>' + submit('Compare skill') + '</form>' : '') +
    '<div class="pob-skill-grid">' + report.skill_groups.map(row => '<section class="pob-card"><div class="pob-card-head"><h3>' + e(row.name) + '</h3>' +
      '<small>' + e([row.active ? 'Main skill' : '', row.full_dps ? 'Full DPS' : '', !row.enabled ? 'Disabled' : ''].filter(Boolean).join(' · ')) +
      '</small></div><ul class="pob-list">' + report.gems.filter(gem => gem.group === row.id).map(gem => '<li><span>' +
        e(gem.name) + '</span><small>' + e('Lv. ' + gem.level + ' · ' + gem.quality + '%' + (gem.enabled ? '' : ' · Disabled')) +
        '</small></li>').join('') + '</ul></section>').join('') + '</div>' +
    addGemForm(report) +
    (gem ? '<form class="pob-scenario pob-card"><h3>Preview a gem change</h3>' + hidden('kind', 'gem') +
      '<label class="field" for="scenario-gem">Gem</label><select id="scenario-gem" name="gem">' +
      report.gems.map(row => option(row.group + ':' + row.index, row.name + ' · Group ' + row.group, gem.group + ':' + gem.index)).join('') +
      '</select><div class="pob-inline"><div><label class="field" for="scenario-level">Level</label>' +
      '<input id="scenario-level" name="level" type="number" min="1" max="40" value="' + e(draft?.level ?? gem.level) + '" required></div>' +
      '<div><label class="field" for="scenario-quality">Quality %</label><input id="scenario-quality" name="quality" type="number" min="0" max="100" value="' +
      e(draft?.quality ?? gem.quality) + '" required></div><label class="toggle-field"><input id="pob-gem-enabled" name="enabled" type="checkbox"' +
      ((draft?.enabled ?? gem.enabled) ? ' checked' : '') + '>Enabled</label>' + submit('Compare gem') + '</div></form>' :
      '')
}

function gearPanel(report: PobReport) {
  const equipped = new Map(report.equipment.map(item => [item.slot, item]))
  return setForm(report, 'gear', 'Equipment set') +
    '<div class="pob-gear-grid">' + report.slots.map(slot => {
      const item = equipped.get(slot)
      return item?.text ? '<details class="pob-card pob-gear-slot"><summary><small>' + e(slot) + '</small><b class="pob-rarity-' +
        e(item.rarity.toLowerCase()) + '">' + e(item.name || item.base) + '</b></summary><pre>' + e(item.text) + '</pre></details>' :
        '<div class="pob-card pob-gear-slot"><small>' + e(slot) + '</small><b>' + e(item?.name || item?.base || 'Empty') + '</b></div>'
    }).join('') + '</div>' +
    '<form class="pob-scenario pob-card"><h3>Test replacement gear</h3>' + hidden('kind', 'gear') +
    '<div class="pob-inline"><div><label class="field" for="pob-preview-slot">Equipment slot</label><select id="pob-preview-slot" name="slot" required>' +
    option('', 'Choose a slot', pobView.gearSlot) + report.slots.map(slot => option(slot, slot, pobView.gearSlot)).join('') +
    '</select></div></div><label class="field" for="pob-preview-item">Copied item</label><textarea id="pob-preview-item" name="item" rows="3" ' +
    'maxlength="65536" required placeholder="Paste an identified item copied in PoE2">' + e(pobView.gearText) + '</textarea>' +
    '<div class="actions controls">' + submit('Compare gear') + action('Estimate priced gear', 'pob-cost', 'market') +
    '</div><p id="pob-cost-result" role="status"></p></form>'
}

function configQuick(report: PobReport) {
  const draft = intel.scenarioDrafts.config
  const enemy = draft?.enemy ?? report.config.enemyIsBoss
  const charges = [['power', 'Power', 'usePowerCharges'], ['frenzy', 'Frenzy', 'useFrenzyCharges'], ['endurance', 'Endurance', 'useEnduranceCharges']] as const
  return '<form class="pob-scenario pob-card"><h3>Encounter assumptions</h3>' + hidden('kind', 'config') +
    '<label class="field" for="scenario-enemy">Enemy</label><select id="scenario-enemy" name="enemy">' +
    [['None', 'Normal enemy'], ['Boss', 'Standard boss'], ['Pinnacle', 'Pinnacle boss'], ['Uber', 'Uber pinnacle boss']]
      .map(([value, label]) => option(value, label, typeof enemy === 'string' ? enemy : 'Pinnacle')).join('') + '</select>' +
    '<div class="pob-inline">' + charges.map(([id, label, key]) => '<label class="toggle-field"><input type="checkbox" name="' + id + '"' +
      ((draft?.[id] ?? report.config[key] === true) ? ' checked' : '') + '>' + label + ' charges</label>').join('') + submit('Compare assumptions') +
    '</div></form>'
}

export function settingResults(report: PobReport) {
  const query = pobView.settingQuery.trim().toLowerCase()
  const settings = report.settings.filter(row => (row.label + ' ' + row.key + ' ' + row.section).toLowerCase().includes(query))
  const selected = settings.find(row => row.key === pobView.setting)
  return option('', settings.length ? 'Choose a PoB2 option' : 'No matching options', pobView.setting) +
    [...new Set(settings.map(row => row.section))].map(section => '<optgroup label="' + e(section) + '">' +
      settings.filter(row => row.section === section).map(row => option(row.key, row.label, selected?.key)).join('') + '</optgroup>').join('')
}

function settingControl(row: PobSetting) {
  const draft = intel.scenarioDrafts.settings?.changes.find(change => change.key === row.key)
  const value = draft ? draft.value : row.value
  if (row.kind === 'check') return '<select id="pob-setting-value" name="value">' + option('', 'PoB2 default', typeof value === 'boolean' ? value ? 'on' : 'off' : '') +
    option('on', 'On', value === true ? 'on' : '') + option('off', 'Off', value === false ? 'off' : '') + '</select>'
  if (row.kind === 'list') return '<select id="pob-setting-value" name="value">' + option('', 'PoB2 default', value === undefined ? '' : undefined) +
    (row.choices ?? []).map((choice, index) => option(index, choice.label, choice.value === value ? index : undefined)).join('') + '</select>'
  if (row.kind === 'text') return '<textarea id="pob-setting-value" name="value" rows="3" maxlength="16384">' + e(value) + '</textarea>'
  return '<input id="pob-setting-value" name="value" type="number" step="' + (row.kind === 'float' ? 'any' : '1') +
    '" value="' + e(value) + '" placeholder="PoB2 default">'
}

export function settingEditor(report: PobReport) {
  const row = report.settings.find(option => option.key === pobView.setting)
  return row ? '<label class="field" for="pob-setting-value">' + e(row.label) + '</label>' + settingControl(row) +
    (row.tip ? '<p class="fine pob-tip">' + e(row.tip) + '</p>' : '') + '<div class="actions controls">' + submit('Compare option') + '</div>' : ''
}

function configuration(report: PobReport) {
  return setForm(report, 'config', 'Configuration set') + '<div class="pob-config-grid">' + configQuick(report) +
    '<form class="pob-scenario pob-card"><h3>PoB2 configuration options</h3>' + hidden('kind', 'settings') +
    '<label class="field" for="pob-setting-search">Find an option</label><input id="pob-setting-search" type="search" placeholder="Enemy resistance, charges, buffs…" value="' +
    e(pobView.settingQuery) + '"><label class="field" for="pob-setting">Option</label><select id="pob-setting" name="setting" required>' +
    settingResults(report) + '</select><div id="pob-setting-editor">' + settingEditor(report) + '</div></form></div>' +
    '<details class="pob-card"><summary>Imported settings · ' + Object.keys(report.config).length + '</summary><ul class="pob-list">' +
    Object.entries(report.config).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => '<li><span>' +
    e(report.settings.find(setting => setting.key === key)?.label ?? key) + '</span><b>' + e(value) + '</b></li>').join('') + '</ul></details>'
}

function readableStat(key: string) {
  return key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
}

export function calculationRows(report: PobReport) {
  const tokens = pobView.statQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const metrics = Object.entries(pobView.minion ? report.minion : report.calculations).sort(([a], [b]) => a.localeCompare(b))
  const matched = metrics.filter(([key]) => tokens.every(token => readableStat(key).toLowerCase().includes(token)))
  return matched.length ? '<ul class="pob-list pob-calcs-list">' + matched.map(([key, value]) => '<li><span>' +
    e(readableStat(key)) + '</span><b>' + e(amount(value)) + '</b></li>').join('') + '</ul>' : '<p class="muted">No matching calculations.</p>'
}

function calculations(report: PobReport) {
  return '<section class="pob-card"><div class="pob-card-head"><h3>Engine output</h3>' +
    (Object.keys(report.minion).length ? '<div class="actions">' + action('Player', 'pob-calcs:player', 'shield', !pobView.minion) +
      action('Minion', 'pob-calcs:minion', 'bolt', pobView.minion) + '</div>' : '') + '</div>' +
    '<label class="field" for="pob-stat-search">Find a statistic</label><input id="pob-stat-search" type="search" value="' + e(pobView.statQuery) +
    '" placeholder="Damage, hit chance, reservation…"><div id="pob-calculation-rows">' + calculationRows(report) + '</div></section>'
}

function scenarioResult() {
  const result = intel.scenario
  if (!result || result.id !== preferences.character) return ''
  const build = preferences.characters.find(row => row.id === result.id)
  const candidate = result.change.kind === 'gear' ? safeItem(result.change.item) : undefined
  return '<section class="pob-card pob-comparison-result" id="pob-what-if" aria-live="polite"><div class="pob-card-head"><h3 tabindex="-1">What-if result</h3>' +
    action('Clear preview', 'pob-clear', 'close') + '</div>' +
    (candidate ? gearComparisonSummary(result.data, candidate) : '') + statRows(result.data, true) +
    '<form id="pob-variant-form" class="pob-inline"><div><label class="field" for="pob-variant-name">Variant name</label>' +
    '<input id="pob-variant-name" name="name" maxlength="80" value="' + e(((build?.name ?? 'Build') + ' · Variant').slice(0, 80)) + '" required></div>' +
    submit('Save as a copy', 'plus') + '</form></section>'
}

function reportContent(report: PobReport) {
  switch (pobView.tab) {
    case 'skills': return skillPanel(report)
    case 'gear': return gearPanel(report)
    case 'tree': return setForm(report, 'tree', 'Passive tree set') + passiveExplorer(report, intel.characterBusy)
    case 'config': return configuration(report)
    case 'calculations': return calculations(report)
    default: return '<div class="pob-config-grid"><section class="pob-card"><h3>Character statistics</h3>' + statRows(report) +
      '</section><section class="pob-card"><h3>Character level</h3><form class="pob-scenario pob-inline">' + hidden('kind', 'level') +
      '<div><label class="field" for="pob-level">Preview a level</label><input id="pob-level" name="level" type="number" min="1" max="100" value="' +
      e(intel.scenarioDrafts.level?.level ?? report.level) + '" required></div>' + submit('Compare level') + '</form>' +
      (report.ascendancies.choices.length > 1 ? '<form class="pob-scenario pob-inline">' + hidden('kind', 'ascendancy') +
        '<div><label class="field" for="pob-ascendancy">Ascendancy</label><select id="pob-ascendancy" name="ascendancy">' +
        report.ascendancies.choices.map(row => option(row.id, row.name, intel.scenarioDrafts.ascendancy?.id ?? report.ascendancies.active)).join('') +
        '</select></div>' + submit('Compare ascendancy') + '</form>' : '') + '</section></div>'
  }
}

export function buildIntelligence() {
  if (!desktop) return ''
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const report = currentPobReport()
  return '<section class="pob-studio" aria-label="Path of Building 2 workspace"><header class="pob-hero"><div class="eyebrow">Path of Building 2</div><h2>' +
    e(selected?.name ?? 'Your build library') + '</h2><p>' + (report ?
      e(['Level ' + report.level, report.class, report.ascendancy === 'None' ? '' : report.ascendancy].filter(Boolean).join(' · ')) :
      'Create a character or import a build to plan gear, skills and passives.') + '</p>' +
    (report ? '<span class="pob-version">PoB2 ' + e(report.engine) + ' · Tree ' + e(report.tree.replaceAll('_', '.')) + '</span>' : '') + '</header>' +
    library() + '<div class="pob-body">' +
    '<p id="pob-engine-progress" class="callout" role="status"' + (intel.characterBusy ? '' : ' hidden') + '>Calculating with Path of Building 2…</p>' +
    (intel.characterError ? '<p class="callout error" role="alert">' + e(intel.characterError) + '</p>' : '') +
    (report ? summary(report) + '<nav class="pob-tabs" aria-label="Build workspace">' + tabs.map(([key, label, glyph]) =>
      '<button type="button" data-action="pob-tab:' + key + '"' + (pobView.tab === key ? ' aria-current="page"' : '') + '>' +
      icon(glyph, 16) + e(label) + '</button>').join('') + '</nav>' + scenarioResult() + reportContent(report) :
      selected && !intel.characterBusy ? empty('build', 'Build data unavailable', 'Load the saved build to see its report.', action('Load selected build', 'pob-load', 'build')) : '') +
    '</div></section>'
}
