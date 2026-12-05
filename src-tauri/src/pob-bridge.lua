-- PoB2 v0.23.1 headless adapter. The Lua engine and game tables are upstream.
package.path = "./?.lua;./?/init.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
package.cpath = ""
arg = {}
package.preload["lua-utf8"] = function()
    -- The formatting-only functions used on the headless path. No editor is hosted.
    return {reverse = lumina_reverse, sub = string.sub, gsub = string.gsub, find = string.find, match = string.match}
end
local open = io.open
io.open = function(path, mode)
    if mode and mode ~= "r" and mode ~= "rb" then return nil end
    if path:find(":", 1, true) or path:sub(1, 1) == "/" or path:sub(1, 1) == "\\" then return nil end
    if path:find("..", 1, true) and path ~= "../manifest.xml" then return nil end
    return open(path, mode)
end
io.popen, io.output, io.input, io.lines = nil, nil, nil, nil
os.execute, os.remove, os.rename, os.exit = nil, nil, nil, nil
os.getenv = function(key) if key == "CI" then return "1" end end
print = function() end
local started = false
local function start()
    if started then return end
    started = true
    local wrapper = assert(loadfile("HeadlessWrapper.lua"))
    wrapper()
    if not build then error(launch and launch.promptMsg or "PoB2 failed to initialize") end
    launch.devMode = true
    launch.CheckForUpdate = function() end
    Inflate = lumina_inflate
    Deflate = lumina_deflate
end

local statKeys = {
    "TotalDPS", "CombinedDPS", "FullDPS", "TotalDot", "BleedDPS", "IgniteDPS", "PoisonDPS",
    "Life", "EnergyShield", "Mana", "Spirit", "TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken",
    "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken", "FireResist", "ColdResist",
    "LightningResist", "ChaosResist", "FireResistOverCap", "ColdResistOverCap", "LightningResistOverCap",
    "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "SpiritReserved", "SpiritUnreserved"
}

local function stats(output)
    local result = {}
    for _, key in ipairs(statKeys) do
        local value = output[key]
        if type(value) == "number" and value == value and math.abs(value) < math.huge then
            result[key] = value
        end
    end
    return result
end

local function assumptions()
    local result = {}
    for key, value in pairs(build.configTab.input) do
        if value ~= false and value ~= "" and (type(value) == "boolean" or type(value) == "number" or type(value) == "string") then
            result[key] = value
        end
    end
    return result
end

local function plain(value)
    return tostring(value or ""):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^[0-9]", "")
end

local configDefinitions
local function config_definitions()
    if not configDefinitions then configDefinitions = LoadModule("Modules/ConfigOptions") end
    return configDefinitions
end

local function primitive(value)
    local kind = type(value)
    if kind == "string" or kind == "number" or kind == "boolean" then return value end
end

local function settings()
    local rows, seen, section = {}, {}, "General"
    for _, def in ipairs(config_definitions()) do
        local control = def.var and build.configTab.varControls[def.var]
        local value = def.var and build.configTab.input[def.var]
        if def.section then
            section = plain(def.section)
        elseif control and not seen[def.var] and (control:IsShown() or value ~= nil) and def.label then
            seen[def.var] = true
            local choices
            if def.type == "list" then
                choices = {}
                for _, entry in ipairs(def.list or {}) do
                    if type(entry.val) == "string" or type(entry.val) == "number" or type(entry.val) == "boolean" then
                        choices[#choices + 1] = { value = entry.val, label = plain(entry.label) }
                    end
                end
            end
            local label = plain(def.label):gsub(":%s*$", "")
            rows[#rows + 1] = {key = def.var, label = label ~= "" and label or section, section = section, kind = def.type,
                value = primitive(value), tip = type(def.tooltip) == "string" and plain(def.tooltip):sub(1, 1400) or nil, choices = choices,
                default = primitive(build.configTab.defaultState[def.var]), placeholder = primitive(build.configTab.placeholder[def.var])}
        end
    end
    return rows
end

local function edit_settings(changes)
    for _, edit in ipairs(changes) do
        local def
        for _, option in ipairs(config_definitions()) do
            if option.var == edit.key then def = option; break end
        end
        if not def then error("Scenario: unknown configuration option") end
        local value = edit.value
        -- PoB2 always holds a choice for a list; resetting one restores its default.
        if value == nil and def.type == "list" then value = build.configTab.defaultState[def.var] end
        if value ~= nil then
            local valid = (def.type == "check" and type(value) == "boolean") or (def.type == "text" and type(value) == "string")
            if def.type == "list" then
                for _, entry in ipairs(def.list or {}) do
                    if entry.val == value then valid = true; break end
                end
            elseif type(value) == "number" then
                valid = def.type == "float" and value >= 0 or value % 1 == 0 and
                    (def.type == "integer" or def.type == "count" and value > 0 or def.type == "countAllowZero" and value >= 0)
            end
            if not valid then error("Scenario: invalid value for " .. def.var) end
        end
        build.configTab.input[def.var] = value
    end
end

local function variants(rows, order, active)
    local result = {}
    for _, id in ipairs(order) do
        if rows[id] then result[#result + 1] = {id = id, name = rows[id].title or "Default"} end
    end
    return {choices = result, active = active}
end

local function build_sets()
    local tree, gear, skills, config = build.treeTab, build.itemsTab, build.skillsTab, build.configTab
    local trees = {}
    for id in ipairs(tree.specList) do trees[#trees + 1] = id end
    return {tree = variants(tree.specList, trees, tree.activeSpec),
        gear = variants(gear.itemSets, gear.itemSetOrderList, gear.activeItemSetId),
        skills = variants(skills.skillSets, skills.skillSetOrderList, skills.activeSkillSetId),
        config = variants(config.configSets, config.configSetOrderList, config.activeConfigSetId)}
end

local function select_set(change)
    local id = change.id
    if change.section == "tree" and build.treeTab.specList[id] then
        build.treeTab:SetActiveSpec(id)
    elseif change.section == "gear" and build.itemsTab.itemSets[id] then
        build.itemsTab:SetActiveItemSet(id)
    elseif change.section == "skills" and build.skillsTab.skillSets[id] then
        build.skillsTab:SetActiveSkillSet(id)
    elseif change.section == "config" and build.configTab.configSets[id] then
        build.configTab:SetActiveConfigSet(id)
    else
        error("Scenario: the selected loadout is unavailable")
    end
end

local function slot_active(slot)
    local weaponSet = build.itemsTab.activeItemSet.useSecondWeaponSet and 2 or 1
    return slot and not slot.inactive and not slot.nodeId and (not slot.weaponSet or slot.weaponSet == weaponSet) and slot.shown()
end

local function equipment()
    local result, slots = {}, {}
    for _, slot in ipairs(build.itemsTab.orderedSlots) do
        if slot_active(slot) then
            slots[#slots + 1] = slot.slotName
            local candidate = build.itemsTab.items[slot.selItemId or 0]
            if candidate then
                table.insert(result, {slot = slot.slotName, id = candidate.id, name = candidate.title or candidate.name or candidate.baseName or "",
                    base = candidate.baseName or "", rarity = candidate.rarity or "", corrupted = not not candidate.corrupted,
                    text = candidate.raw and candidate.raw:sub(1, 10000) or nil})
            end
        end
    end
    return result, slots
end

local function unsupported(item)
    local found = {}
    for _, lines in ipairs({item.explicitModLines, item.implicitModLines, item.enchantModLines, item.runeModLines, item.buffModLines}) do
        for _, mod in ipairs(lines) do
            if mod.extra and #found < 20 then found[#found + 1] = mod.line end
        end
    end
    return found
end

local function skills()
    local result, groups = {}, {}
    for index, group in ipairs(build.skillsTab.socketGroupList or {}) do
        local granted = {}
        for _, active in ipairs(group.displaySkillList or {}) do
            local effect = active.activeEffect and active.activeEffect.grantedEffect
            if effect and effect.name then granted[#granted + 1] = plain(effect.name) end
        end
        groups[#groups + 1] = {id = index, name = plain(group.displayLabel or group.label or group.gemList[1] and group.gemList[1].nameSpec or "Skill group"),
            enabled = group.enabled ~= false, active = index == build.mainSocketGroup, full_dps = not not group.includeInFullDPS,
            editable = group.source == nil, label = group.label or "", slot = group.slot, slot_enabled = group.slotEnabled ~= false,
            source = group.source ~= nil and plain(group.sourceItem and (group.sourceItem.title or group.sourceItem.name)
                or group.sourceNode and (group.sourceNode.dn or group.sourceNode.name) or tostring(group.source)) or nil, skills = granted}
        for gemIndex, gem in ipairs(group.gemList) do
            local data = gem.gemData or (gem.gemId and build.data.gems[gem.gemId])
            table.insert(result, {group = index, index = gemIndex, name = gem.nameSpec or gem.name or "Unknown gem",
                level = gem.level or 0, quality = gem.quality or 0, enabled = gem.enabled ~= false, id = gem.gemId,
                support = data and data.grantedEffect and not not data.grantedEffect.support or false,
                tier = data and type(data.Tier) == "number" and data.Tier or nil, error = gem.errMsg and plain(gem.errMsg) or nil})
        end
    end
    return result, groups
end

local function permitted_gem(gem)
    return gem and type(gem.name) == "string" and gem.grantedEffect and not gem.grantedEffect.hideFromSideBar
end

local function gem_library()
    local result = {}
    for id, gem in pairs(build.data.gems) do
        if permitted_gem(gem) then
            result[#result + 1] = {id = id, name = gem.name, support = not not gem.grantedEffect.support,
                tier = type(gem.Tier) == "number" and gem.Tier or nil}
        end
    end
    table.sort(result, function(a, b)
        if a.name == b.name then return a.id < b.id end
        return a.name < b.name
    end)
    return result
end

local function ascendancies()
    local result = {}
    for id, class in pairs(build.spec.curClass.classes or {}) do
        if type(id) == "number" then result[#result + 1] = {id = id, name = class.name or "None"} end
    end
    table.sort(result, function(a, b) return a.id < b.id end)
    return {active = build.spec.curAscendClassId, choices = result}
end

local function add_gem(change)
    local tab = build.skillsTab
    local gem = build.data.gems[change.id]
    if not permitted_gem(gem) then error("Scenario: the selected gem is unavailable") end
    local group = change.group and tab.socketGroupList[change.group] or nil
    if change.group and (not group or group.source ~= nil) then error("Scenario: the selected skill group cannot be edited") end
    if not group then
        if gem.grantedEffect.support then error("Scenario: add support gems to an existing skill group") end
        group = {label = "", enabled = true, includeInFullDPS = true, gemList = {}}
        table.insert(tab.socketGroupList, group)
        if #tab.socketGroupList == 1 then build.mainSocketGroup = 1 end
    end
    table.insert(group.gemList, {gemId = change.id, nameSpec = gem.name, level = change.level, quality = change.quality,
        enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1, corruptLevel = 0, corrupted = false})
    tab:ProcessSocketGroup(group)
end

local function passive_nodes(all)
    local result = {}
    local nodes = all and build.spec.nodes or build.spec.allocNodes
    for id, node in pairs(nodes or {}) do
        if #result >= 9000 then error("The passive tree exceeds Lumina's display limit") end
        local edges = {}
        for _, other in ipairs(node.linkedId or {}) do
            if nodes[other] then edges[#edges + 1] = tostring(other) end
        end
        table.insert(result, {id = tostring(id), name = node.dn or node.name or tostring(id),
            x = type(node.x) == "number" and node.x or nil, y = type(node.y) == "number" and node.y or nil, edges = edges,
            kind = node.type, allocated = not not node.alloc, reachable = node.path ~= nil,
            lines = type(node.sd) == "table" and node.sd or nil,
            -- A chosen attribute node shows its Strength, Dexterity or Intelligence icon.
            icon = node.isAttribute and node.alloc and node.icon or nil})
    end
    table.sort(result, function(a, b) return a.id < b.id end)
    return result
end

local function numeric_stats(output)
    local values = {}
    for key, value in pairs(output or {}) do
        if type(key) == "string" and type(value) == "number" and value == value and math.abs(value) < math.huge then
            values[key] = value
        end
    end
    return values
end

local function character_level(level)
    build.characterLevel = level
    build.characterLevelAutoMode = false
    build.controls.characterLevel:SetText(level)
end

local function candidate_item(text, name)
    local upgrade = new("Item", text)
    local slot = name and build.itemsTab.slots[name]
    if not upgrade or not upgrade.base or not slot_active(slot)
        or not build.itemsTab:IsItemValidForSlot(upgrade, name, build.itemsTab.activeItemSet) then
        error("The candidate does not fit that equipped slot in PoB2")
    end
    return upgrade, slot
end

local function mutate(change)
    if change.kind == "gem" then
        local group = build.skillsTab.socketGroupList[change.group]
        local gem = group and group.gemList[change.index]
        if not gem then error("Scenario: the selected gem is unavailable") end
        gem.level, gem.quality = change.level, change.quality
        if change.enabled ~= nil then gem.enabled = change.enabled end
        build.skillsTab:ProcessSocketGroup(group)
    elseif change.kind == "passive" then
        local node = build.spec.nodes[change.node]
        if not node or node.type == "ClassStart" or node.type == "AscendClassStart" or node.type == "Mastery" then
            error("Scenario: choose a compatible passive node")
        end
        local attribute = tonumber(change.attribute)
        if attribute then
            -- PoE2 attribute nodes: the choice also becomes the default for attribute nodes on the path.
            build.spec.attributeIndex = attribute
        end
        if change.allocate then
            if node.alloc then
                if not (node.isAttribute and attribute) then error("Scenario: that passive is already allocated") end
                build.spec:SwitchAttributeNode(node.id, attribute)
                build.spec:BuildAllDependsAndPaths()
            else
                if node.isAttribute and attribute then build.spec:SwitchAttributeNode(node.id, attribute) end
                build.spec:AllocNode(node)
                if not node.alloc and not build.spec.allocNodes[node.id] then error("Scenario: that passive is unreachable") end
            end
        else
            if not node.alloc then error("Scenario: that passive is already unallocated") end
            if node.isAttribute then build.spec.hashOverrides[node.id] = nil end
            build.spec:DeallocNode(node)
        end
    elseif change.kind == "config" then
        local input = build.configTab.input
        input.enemyIsBoss = change.enemy
        input.usePowerCharges = change.power
        input.useFrenzyCharges = change.frenzy
        input.useEnduranceCharges = change.endurance
    elseif change.kind == "settings" then
        edit_settings(change.changes)
    elseif change.kind == "set" then
        select_set(change)
    elseif change.kind == "skill" then
        local group = build.skillsTab.socketGroupList[change.group]
        if not group or #group.gemList == 0 then error("Scenario: the selected skill group is unavailable") end
        build.mainSocketGroup = change.group
    elseif change.kind == "add_gem" then
        add_gem(change)
    elseif change.kind == "ascendancy" then
        if not build.spec.curClass.classes[change.id] then error("Scenario: the selected ascendancy is unavailable") end
        build.spec:SelectAscendClass(change.id)
    elseif change.kind == "level" then
        character_level(change.level)
    elseif change.kind == "gear" then
        local item, slot = candidate_item(change.item, change.slot)
        build.itemsTab:AddItem(item, true)
        slot:SetSelItemId(item.id)
        build.itemsTab:PopulateSlots()
    elseif not (LuminaSession and LuminaSession.mutate(change)) then
        error("Scenario: unsupported change")
    end
end

local function recalculate()
    build.configTab:UpdateControls()
    build.configTab:BuildModList()
    build.calcsTab:BuildOutput()
end

local function simulate(change)
    mutate(change)
    recalculate()
    return stats(build.calcsTab.mainOutput)
end

local function report_build(full)
    local gear, slots = equipment()
    local gems, groups = skills()
    local output = build.calcsTab.mainOutput
    return {engine = "0.23.1", tree = build.spec.treeVersion or "",
        level = build.characterLevel or 0, class = build.spec.curClassName or "", ascendancy = build.spec.curAscendClassName or "",
        stats = stats(output), calculations = numeric_stats(output), minion = numeric_stats(output.Minion),
        config = assumptions(), settings = full and settings() or {}, sets = build_sets(),
        equipment = gear, slots = slots, gems = gems, skill_groups = groups, gem_library = full and gem_library() or {},
        ascendancies = ascendancies(), nodes = passive_nodes(false), tree_nodes = full and passive_nodes(true) or {}}
end

-- Swap preview for one candidate item, using PoB2's calculator baseline. Attributes are
-- checked with the replaced slot empty, so a shortfall before equipping is reported.
local function gear_comparison(item, slot)
    local upgrade = candidate_item(item, slot)
    local calculator = build.calcsTab.miscCalculator[1]
    local output = calculator({repSlotName = slot, repItem = upgrade}, true)
    local result = {replacement = stats(output), comparison_base = stats(build.calcsTab.miscCalculator[2]),
        unsupported = unsupported(upgrade)}
    local gate = calculator({repSlotName = slot}, false)
    local shortfalls = {}
    for _, attribute in ipairs({"Str", "Dex", "Int"}) do
        local requirement = output[attribute .. "RequirementsOn" .. slot]
        local available = gate[attribute]
        local aggregate = output["Req" .. attribute] or 0
        if requirement and available and aggregate >= requirement and requirement > available then
            shortfalls[attribute] = requirement - available
        end
    end
    result.pre_equip_shortfalls = shortfalls
    return result
end

function lumina_calculate(xml, item, slot, scenario, save, creation)
    start()
    local json = require("dkjson")
    if creation then
        local character = json.decode(creation)
        newBuild()
        local id = build.spec.tree.classNameMap[character.class]
        if id == nil then error("Scenario: unknown character class") end
        build.spec:SelectClass(id)
        character_level(character.level)
        build.configTab:BuildModList()
        build.calcsTab:BuildOutput()
    else
        loadBuildFromXML(xml, "Lumina")
    end
    if launch.promptMsg or not build.calcsTab or not build.spec then error(launch.promptMsg or "PoB2 could not load this build") end
    if build.buildFlag or not build.calcsTab.mainOutput then build.calcsTab:BuildOutput() end
    local change = scenario and json.decode(scenario)
    if save and change then simulate(change) end
    local result = report_build(save or not (item or scenario))
    if not save and change and change.kind == "gear" then
        item, slot = change.item, change.slot
    end
    if item then
        for key, value in pairs(gear_comparison(item, slot)) do result[key] = value end
    elseif change and not save then
        result.replacement = simulate(change)
    end
    if save then result.xml = assert(build:SaveDB("Lumina export")) end
    return json.encode(result)
end

-- Shared with the persistent planner session (pob-session.lua).
LuminaBridge = {start = start, stats = stats, statKeys = statKeys, plain = plain, settings = settings,
    build_sets = build_sets, slot_active = slot_active, equipment = equipment, skills = skills,
    permitted_gem = permitted_gem, gem_library = gem_library, passive_nodes = passive_nodes,
    numeric_stats = numeric_stats, candidate_item = candidate_item, unsupported = unsupported,
    mutate = mutate, recalculate = recalculate, simulate = simulate, report_build = report_build,
    gear_comparison = gear_comparison}
