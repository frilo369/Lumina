-- Lumina planner session. Keeps one PoB2 build loaded between requests so edits recalculate
-- in milliseconds. Every calculation is upstream PoB2; this file only routes requests.
local B = LuminaBridge
local json
local history = {undo = {}, redo = {}, original = nil, base = nil}
local HISTORY_LIMIT = 100

-- LuaJIT never collects on allocation failure, so long calculation loops collect once the heap
-- passes this size (KiB). A loaded build uses about 175 MiB of the worker's 440 MiB limit.
local PRESSURE = 300 * 1024
local function relieve()
    if collectgarbage("count") > PRESSURE then collectgarbage("collect") end
end

local function recalc()
    B.recalculate()
end

local function ensure_output()
    if launch.promptMsg or not build.calcsTab or not build.spec then error(launch.promptMsg or "PoB2 could not load this build") end
    if build.buildFlag or not build.calcsTab.mainOutput then build.calcsTab:BuildOutput() end
end

local function snapshot()
    return assert(build:SaveDB("Lumina session"))
end

-- Each load builds a fresh PoB2 build object; collect the old one first, or a few undo steps on a
-- large build exceed the worker's memory limit while the previous build is still garbage.
local function reload(xml)
    collectgarbage("collect")
    loadBuildFromXML(xml, "Lumina")
    ensure_output()
end

-- PoB2 writes configuration placeholders in hash order and fills some defaults on reload,
-- so saved XML is compared in a canonical form: attributes sorted within each line, and
-- order-free configuration lines sorted. Everything else keeps its order.
local function canonical(xml)
    local rows, config = {}, {}
    for line in xml:gmatch("[^\n]+") do
        line = line:match("^%s*(.-)%s*$")
        local attrs = {}
        for pair in line:gmatch('[%w_:%-]+="[^"]*"') do attrs[#attrs + 1] = pair end
        -- Only whole single-tag lines: a tag followed by text keeps its exact form.
        if #attrs > 1 and line:match("^<[^<>]*>$") then
            table.sort(attrs)
            line = (line:match("^<[%w_:%-]+") or "") .. " " .. table.concat(attrs, " ") .. (line:match("/?>$") or "")
        end
        if line:match("^<Placeholder ") or line:match("^<Input ") then config[#config + 1] = line
        else rows[#rows + 1] = line end
    end
    table.sort(config)
    return table.concat(rows, "\n") .. "\n" .. table.concat(config, "\n")
end

local function is_clean(xml)
    return history.clean ~= nil and canonical(xml) == history.clean
end

local function headline()
    return B.stats(build.calcsTab.mainOutput)
end

local function points()
    local used, asc, secondary, sockets, set1, set2 = build.spec:CountAllocNodes()
    local output = build.calcsTab.mainOutput or {}
    local extra = output.ExtraPoints or 0
    local quest = 0
    for _, act in ipairs(build.acts or {}) do quest = math.max(quest, act.questPoints or 0) end
    local level = build.characterLevel or 1
    local sets = (build.maxWeaponSets or 0) + (output.PassivePointsToWeaponSetPoints or 0)
    return {used = used - math.min(set1, set2), available = math.max(level - 1, 0) + quest + extra, quest = quest,
        extra = extra, ascendancy = asc, ascendancy_max = 8, secondary = secondary, sockets = sockets,
        weapon_set_1 = set1, weapon_set_2 = set2, weapon_set_max = sets}
end

local function allocated()
    local ids = {}
    for id, node in pairs(build.spec.allocNodes or {}) do
        if type(id) == "number" then ids[#ids + 1] = id end
    end
    table.sort(ids)
    return ids
end

local function history_state()
    local labels = {}
    for index, entry in ipairs(history.undo) do labels[index] = entry.label end
    local redo = {}
    for index, entry in ipairs(history.redo) do redo[index] = entry.label end
    return {undo = labels, redo = redo, original = history.original}
end

local function state(full)
    local report = B.report_build(full)
    report.points = points()
    report.allocated = allocated()
    report.history = history_state()
    report.main_group = build.mainSocketGroup
    return LuminaItems.report(report)
end

local function push(label)
    table.insert(history.undo, {label = label, xml = snapshot()})
    if #history.undo > HISTORY_LIMIT then table.remove(history.undo, 1) end
    history.redo = {}
end

local function node_of(id)
    local node = build.spec.nodes[tonumber(id)]
    if not node then error("Scenario: choose a compatible passive node") end
    return node
end

-- Passive tree specs, as upstream PassiveSpecListControl manages them.
local function spec_change(change)
    local tree = build.treeTab
    local list = tree.specList
    local name = type(change.name) == "string" and change.name:gsub("%c", ""):sub(1, 100) or nil
    if name and not name:match("%S") then name = nil end
    if change.action == "new" then
        local spec = new("PassiveSpec", build, latestTreeVersion)
        spec.title = name or "New Tree"
        spec:SelectClass(build.spec.curClassId)
        spec:SelectAscendClass(build.spec.curAscendClassId)
        spec:SelectSecondaryAscendClass(build.spec.curSecondaryAscendClassId)
        table.insert(list, spec)
        tree:SetActiveSpec(#list)
    elseif change.action == "copy" then
        local index = tonumber(change.id) or tree.activeSpec
        if not list[index] then error("Scenario: the selected passive tree is unavailable") end
        tree:CopyTree(index, name)
        tree:SetActiveSpec(#list)
    elseif change.action == "rename" then
        local spec = list[tonumber(change.id) or tree.activeSpec]
        if not spec or not name then error("Scenario: enter a name for the passive tree") end
        spec.title = name
    elseif change.action == "delete" then
        local index = tonumber(change.id)
        if not index or not list[index] or #list < 2 then error("Scenario: a build keeps at least one passive tree") end
        table.remove(list, index)
        if index == tree.activeSpec then
            tree:SetActiveSpec(math.max(1, index - 1))
        else
            tree.activeSpec = isValueInArray(list, build.spec) or 1
        end
    else
        error("Scenario: unknown passive tree change")
    end
    tree.modFlag = true
    build:SyncLoadouts()
end

-- Changes the bridge does not cover. Returns true when handled.
local function mutate(change)
    local tab = build.skillsTab
    if change.kind == "passive_reset" then
        build.spec:ResetNodes()
        build.spec:BuildAllDependsAndPaths()
    elseif change.kind == "remove_gem" then
        local group = tab.socketGroupList[change.group]
        if not group or group.source ~= nil or not group.gemList[change.index] then error("Scenario: the selected gem is unavailable") end
        table.remove(group.gemList, change.index)
        tab:ProcessSocketGroup(group)
    elseif change.kind == "group" then
        local group = tab.socketGroupList[change.group]
        if not group then error("Scenario: the selected skill group is unavailable") end
        if change.enabled ~= nil then group.enabled = change.enabled end
        if change.full_dps ~= nil then group.includeInFullDPS = change.full_dps end
        if change.label ~= nil and group.source == nil then group.label = tostring(change.label):sub(1, 80) end
        if change.slot ~= nil then
            -- Weapon slots tie a group to a weapon set (Weapon 1 is Set I, Weapon 1 Swap is Set II).
            if change.slot == "" then group.slot = nil
            elseif build.itemsTab.slots[change.slot] then group.slot = change.slot
            else error("Scenario: unknown equipment slot") end
        end
        tab:ProcessSocketGroup(group)
    elseif change.kind == "move_gem" then
        local group = tab.socketGroupList[change.group]
        local target = tonumber(change.to)
        if not group or group.source ~= nil or not group.gemList[change.index] or not target or target < 1 or target > #group.gemList then
            error("Scenario: the selected gem cannot be moved")
        end
        table.insert(group.gemList, target, table.remove(group.gemList, change.index))
        tab:ProcessSocketGroup(group)
    elseif change.kind == "remove_group" then
        local group = tab.socketGroupList[change.group]
        if not group or group.source ~= nil then error("Scenario: the selected skill group cannot be removed") end
        table.remove(tab.socketGroupList, change.group)
        if build.mainSocketGroup >= change.group and build.mainSocketGroup > 1 then build.mainSocketGroup = build.mainSocketGroup - 1 end
    elseif change.kind == "unequip" then
        local slot = build.itemsTab.slots[change.slot]
        if not slot then error("Scenario: unknown equipment slot") end
        slot:SetSelItemId(0)
        build.itemsTab:PopulateSlots()
    elseif change.kind == "class" then
        local id = build.spec.tree.classNameMap[change.class]
        if id == nil then error("Scenario: unknown character class") end
        build.spec:SelectClass(id)
    elseif change.kind == "spec" then
        spec_change(change)
    elseif change.kind == "notes" then
        -- PoB2 keeps notes as one text buffer with ^ colour codes; control characters other than
        -- tab and newline are dropped, as its edit field does.
        local text = tostring(change.text or ""):gsub("\r\n?", "\n"):gsub("%c", function(c) return (c == "\n" or c == "\t") and c or "" end)
        if #text > 60000 then error("Scenario: notes are limited to 60,000 characters") end
        build.notesTab.controls.edit:SetText(text)
    else
        return LuminaItems.mutate(change)
    end
    return true
end

LuminaSession = {mutate = mutate}

local function stat_delta(output)
    return B.stats(output)
end

-- An unallocated attribute node as PoB2 would allocate it: a copy switched to the chosen
-- attribute, so previews count +Strength/Dexterity/Intelligence instead of the generic choice.
local function attribute_view(node, index)
    if not node.isAttribute or node.alloc then return node end
    local base = build.spec.tree.nodes[node.id]
    local option = base and base.options and base.options[index]
    if not option then return node end
    local copy = copyTableSafe(base, false, true)
    build.spec:ReplaceNode(copy, option)
    build.spec.tree:ProcessStats(copy)
    return copy
end

-- Hypothetical result of one change without committing it.
local function preview(change)
    local calcFunc = build.calcsTab:GetMiscCalculator()
    if change.kind == "passive" then
        local node = node_of(change.node)
        local set = {}
        if change.allocate then
            if node.alloc then error("Scenario: that passive is already allocated") end
            if not node.path then error("Scenario: that passive is unreachable") end
            local ids = {}
            local index = tonumber(change.attribute) or build.spec.attributeIndex or 1
            for _, pathNode in ipairs(node.path) do set[attribute_view(pathNode, index)] = true; ids[#ids + 1] = pathNode.id end
            return {stats = stat_delta(calcFunc({addNodes = set})), path = #node.path, nodes = ids, attribute = index}
        end
        if not node.alloc then error("Scenario: that passive is already unallocated") end
        local ids = {}
        for _, dependent in ipairs(node.depends or {}) do set[dependent] = true; ids[#ids + 1] = dependent.id end
        return {stats = stat_delta(calcFunc({removeNodes = set})), path = #(node.depends or {}), nodes = ids}
    end
    if change.kind == "gear" then
        -- Upstream calculator swap without committing, plus the pre-equip attribute check.
        local result = B.gear_comparison(change.item, change.slot)
        result.stats = result.replacement
        return result
    end
    local saved = snapshot()
    local ok, result = pcall(function()
        B.mutate(change)
        recalc()
        return {stats = headline()}
    end)
    reload(saved)
    if not ok then error(result) end
    return result
end

local function power_stat(metric)
    if not metric or metric == "" then return nil end
    for _, entry in ipairs(data.powerStatList) do
        if entry.stat == metric and not entry.ignoreForNodes then return entry end
    end
    error("Scenario: unknown power metric")
end

-- Same measurements as upstream CalcsTab:PowerBuilder, but only the numbers are cached:
-- upstream keeps every full output table, which exceeds the worker's memory limit.
local function node_power(metric)
    local calcs = build.calcsTab
    local selection = power_stat(metric)
    local useFull = selection and selection.stat == "FullDPS"
    local calcFunc, calcBase = calcs:GetMiscCalculator()
    local granted = calcs.mainEnv.grantedPassives or {}
    local cache, rows = {}, {}
    local function measure(key, override)
        local hit = cache[key]
        if hit then return hit end
        local output = calcFunc(override, useFull)
        if selection then
            hit = {single = calcs:CalculatePowerStat(selection, output, calcBase)}
        else
            local offence, defence = calcs:CalculateCombinedOffDefStat(output, calcBase)
            hit = {offence = offence, defence = defence}
        end
        cache[key] = hit
        relieve()
        return hit
    end
    for id, node in pairs(build.spec.nodes) do
        if type(id) == "number" and node.modKey and node.modKey ~= "" and not granted[id] and node.type ~= "ClassStart"
            and node.type ~= "AscendClassStart" then
            local row
            if not node.alloc and node.path then
                local hit = measure(node.modKey, {addNodes = {[node] = true}})
                local distance = #node.path
                row = {offence = hit.offence, defence = hit.defence, single = hit.single, distance = distance}
                if selection and distance > 1 and not node.ascendancyName then
                    local set = {}
                    for _, pathNode in ipairs(node.path) do set[pathNode] = true end
                    row.path = calcs:CalculatePowerStat(selection, calcFunc({addNodes = set}, useFull), calcBase)
                end
            elseif node.alloc then
                local hit = measure(node.modKey .. "_remove", {removeNodes = {[node] = true}})
                row = {offence = hit.offence, defence = hit.defence, single = hit.single, distance = #(node.depends or {})}
            end
            if row then
                row.id, row.name, row.kind, row.alloc, row.ascendancy = id, node.dn or node.name, node.type, not not node.alloc,
                    node.ascendancyName
                rows[#rows + 1] = row
            end
        end
    end
    cache = nil
    collectgarbage("collect")
    return {metric = metric or "", rows = rows}
end

local gem_metrics = {FullDPS = true, CombinedDPS = true, TotalDPS = true, AverageHit = true, TotalDot = true,
    BleedDPS = true, IgniteDPS = true, PoisonDPS = true, TotalEHP = true}

local function metric_value(output, metric)
    if metric == "FullDPS" and output.FullDPS ~= nil then return output.FullDPS end
    if output.Minion and output.Minion.CombinedDPS and metric ~= "TotalEHP" then return output.Minion.CombinedDPS end
    return output[metric] or 0
end

-- Rank support gems for one socket group the way PoB2's gem selector sorts them.
local function gem_power(groupIndex, metric)
    if not gem_metrics[metric] then error("Scenario: unknown gem metric") end
    local tab = build.skillsTab
    local group = tab.socketGroupList[groupIndex]
    if not group or group.source ~= nil then error("Scenario: the selected skill group cannot be edited") end
    tab:ProcessSocketGroup(group)
    local skillsList = group.displaySkillList or {}
    local useFull = metric == "FullDPS"
    local calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
    local fast = {nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = metric ~= "TotalEHP", fullDPSOnly = useFull}
    local base = metric_value(calcBase, metric)
    local present = {}
    for _, gem in ipairs(group.gemList) do if gem.gemId then present[gem.gemId] = true end end
    local index = #group.gemList + 1
    local displayGemList = group.displayGemList
    local rows = {}
    for id, gem in pairs(build.data.gems) do
        local effect = gem.grantedEffect
        if B.permitted_gem(gem) and effect.support and not present[id] then
            local supports = false
            for _, active in ipairs(skillsList) do
                if calcLib.canGrantedEffectSupportActiveSkill(effect, active) then supports = true; break end
            end
            if supports then
                local level = tab:ProcessGemLevel(gem)
                group.gemList[index] = {level = level, quality = tab.defaultGemQuality or 0, count = 1, enabled = true,
                    enableGlobal1 = true, enableGlobal2 = true, gemId = id, nameSpec = gem.name,
                    skillId = gem.grantedEffectId, gemData = gem}
                relieve()
                local ok, output = pcall(calcFunc, nil, useFull, fast)
                group.gemList[index] = nil
                group.displayGemList = displayGemList
                if ok and output then
                    local value = metric_value(output, metric)
                    rows[#rows + 1] = {id = id, name = gem.name, lineage = not not effect.isLineage, legacy = not not effect.legacy,
                        level = level, tier = type(gem.Tier) == "number" and gem.Tier or nil, value = value, delta = value - base,
                        -- Supports that grant their own skill add that skill's damage to Full DPS.
                        grants_skill = gem.additionalGrantedEffectId1 ~= nil or (gem.tags and gem.tags.grants_active_skill == true) or nil}
                end
            end
        end
    end
    group.gemList[index] = nil
    tab:ProcessSocketGroup(group)
    table.sort(rows, function(a, b)
        if a.delta == b.delta then return a.name < b.name end
        return a.delta > b.delta
    end)
    return {group = groupIndex, metric = metric, base = base, rows = rows}
end

local function geometry()
    local tree = build.spec.tree
    local nodes = {}
    for id, node in pairs(build.spec.nodes) do
        if type(id) == "number" and node.x and node.y and node.type ~= "OnlyImage" then
            local edges = {}
            for _, other in ipairs(node.linkedId or {}) do edges[#edges + 1] = other end
            nodes[#nodes + 1] = {id = id, name = node.dn or node.name or tostring(id), x = node.x, y = node.y, kind = node.type,
                group = node.g, orbit = node.o, ascendancy = node.ascendancyName, edges = edges,
                lines = type(node.sd) == "table" and node.sd or nil, attribute = not not node.isAttribute,
                choice = not not node.isMultipleChoiceOption, start = node.classesStart,
                icon = node.icon, effect = node.activeEffectImage, frames = node.overlay and {node.overlay.unalloc, node.overlay.path, node.overlay.alloc} or nil,
                size = node.targetSize and node.targetSize.width or nil,
                frame = node.targetSize and node.targetSize.overlay and node.targetSize.overlay.width or nil}
        end
    end
    local arcs = {}
    for _, node in pairs(tree.nodes) do
        for _, connection in pairs(node.connections or {}) do
            local other = tree.nodes[connection.id]
            if other and connection.orbit and connection.orbit ~= 0 and tree.orbitRadii[math.abs(connection.orbit) + 1]
                and node.x and other.x then
                local r = tree.orbitRadii[math.abs(connection.orbit) + 1] * tree.scaleImage
                local dx, dy = other.x - node.x, other.y - node.y
                local dist = math.sqrt(dx * dx + dy * dy)
                if dist > 0 and dist < r * 2 then
                    local perp = math.sqrt(r * r - (dist * dist) / 4) * (connection.orbit > 0 and 1 or -1)
                    arcs[#arcs + 1] = {a = node.id, b = other.id, r = r,
                        cx = node.x + dx / 2 + perp * (dy / dist), cy = node.y + dy / 2 - perp * (dx / dist)}
                end
            end
        end
    end
    local classes = {}
    for name, id in pairs(tree.classNameMap or {}) do
        local class = tree.classes[id] or {}
        local bg = class.background
        local ascendancies = {}
        for _, asc in ipairs(class.classes or {}) do
            local abg = asc.background
            if abg and abg.image then
                ascendancies[#ascendancies + 1] = {name = asc.name, image = abg.image, x = abg.x * tree.scaleImage, y = abg.y * tree.scaleImage,
                    size = abg.width}
            end
        end
        classes[#classes + 1] = {name = name, id = id, start = class.startNodeId, ascendancies = ascendancies,
            background = bg and bg.image and {image = bg.image, x = bg.x * tree.scaleImage, y = bg.y * tree.scaleImage, size = bg.width,
                ring = bg.bg and bg.bg.width or nil, active = bg.active and bg.active.width or nil} or nil}
    end
    table.sort(classes, function(a, b) return a.id < b.id end)
    return {version = build.spec.treeVersion or "", nodes = nodes, arcs = arcs, classes = classes}
end

local function open(request)
    history = {undo = {}, redo = {}}
    if request.creation then
        newBuild()
        local id = build.spec.tree.classNameMap[request.creation.class]
        if id == nil then error("Scenario: unknown character class") end
        build.spec:SelectClass(id)
        build.characterLevel = request.creation.level
        build.characterLevelAutoMode = false
        build.controls.characterLevel:SetText(request.creation.level)
        recalc()
    else
        reload(request.xml)
    end
    ensure_output()
    if request.base and request.base ~= "" and request.base ~= request.xml then
        -- A draft keeps its saved original for "change from original".
        local current = snapshot()
        reload(request.base)
        history.original = headline()
        reload(snapshot())
        history.clean = canonical(snapshot())
        reload(current)
    else
        history.original = headline()
        -- One round trip so later snapshots match PoB2's normalized save.
        reload(snapshot())
        history.clean = canonical(snapshot())
    end
    local result = state(true)
    result.clean = is_clean(snapshot())
    return result
end

local function apply(request)
    if type(request.ops) ~= "table" or #request.ops == 0 or #request.ops > 64 then error("Scenario: no changes") end
    local before = headline()
    local saved = snapshot()
    local ok, failure = pcall(function()
        for _, change in ipairs(request.ops) do B.mutate(change) end
        recalc()
    end)
    if not ok then
        reload(saved)
        error(failure)
    end
    table.insert(history.undo, {label = tostring(request.label or "Edit"):sub(1, 80), xml = saved})
    if #history.undo > HISTORY_LIMIT then table.remove(history.undo, 1) end
    history.redo = {}
    local result = state(request.full == true)
    result.before = before
    result.xml = snapshot()
    result.clean = is_clean(result.xml)
    return result
end

local function step(from, to)
    local entry = table.remove(from)
    if not entry then error("Scenario: nothing to restore") end
    local before = headline()
    local current = snapshot()
    local ok, failure = pcall(reload, entry.xml)
    if not ok then
        -- Keep the history intact and the current build loaded, so the player can retry.
        table.insert(from, entry)
        reload(current)
        error(failure)
    end
    table.insert(to, {label = entry.label, xml = current})
    local result = state(true)
    result.before = before
    result.label = entry.label
    result.xml = entry.xml
    result.clean = is_clean(entry.xml)
    return result
end

local handlers = {
    open = open,
    apply = apply,
    preview = function(request) return preview(request.op) end,
    undo = function() return step(history.undo, history.redo) end,
    redo = function() return step(history.redo, history.undo) end,
    report = function(request) return state(request.full ~= false) end,
    save = function() return {xml = snapshot()} end,
    node_power = function(request) return node_power(request.metric) end,
    gem_power = function(request) return gem_power(tonumber(request.group), request.metric or "FullDPS") end,
    geometry = geometry,
    notes = function() return {text = build.notesTab.controls.edit.buf or ""} end,
    -- Heap size in KiB, for diagnostics; the worker limit is 440 MiB.
    ping = function() return {ok = true, memory = math.floor(collectgarbage("count"))} end,
}
for name, handler in pairs(LuminaItems.handlers) do handlers[name] = handler end
for name, handler in pairs(LuminaCalcs.handlers) do handlers[name] = handler end

function lumina_session(text)
    B.start()
    json = json or require("dkjson")
    local request = json.decode(text)
    if type(request) ~= "table" then error("Invalid planner request") end
    local handler = handlers[request.cmd]
    if not handler then error("Unknown planner request") end
    if request.cmd ~= "open" and request.cmd ~= "ping" and (not build or not build.calcsTab or not build.calcsTab.mainOutput) then
        error("Scenario: open a build first")
    end
    return json.encode(handler(request))
end
