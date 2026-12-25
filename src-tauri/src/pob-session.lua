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

-- PoB2 sets an Auto level from the points spent while it draws its stat list (upstream
-- EstimatePlayerProgress). The session draws nothing, so it runs that step after each recalculation.
local function sync_level()
    if not build.characterLevelAutoMode then return false end
    local level = build.characterLevel
    local ok = pcall(build.EstimatePlayerProgress, build)
    return ok and build.characterLevel ~= level
end

local function recalc()
    B.recalculate()
    if sync_level() then B.recalculate() end
end

local function ensure_output()
    if launch.promptMsg or not build.calcsTab or not build.spec then error(launch.promptMsg or "PoB2 could not load this build") end
    if build.buildFlag or not build.calcsTab.mainOutput then build.calcsTab:BuildOutput() end
end

local function snapshot()
    return assert(build:SaveDB("Lumina session"))
end

-- The bundled XML reader trims text nodes, including intentional line breaks
-- in notes. Recover only the padding inside the exact wrapper its writer emits.
-- Keep the decoded body and exported XML entirely in PoB2's hands.
local function restore_note_spacing(xml)
    local prefix = "\n\t<Notes>\n\t\t"
    local _, start = xml:find(prefix, 1, true)
    if not start then return end
    local stop = xml:find("\n\t</Notes>", start + 1, true)
    if not stop or stop <= start + 1 then return end
    local raw = xml:sub(start + 1, stop - 1)
    if raw:find("<", 1, true) or not (raw:find("^%s") or raw:find("%s$")) then return end
    local tab = build.notesTab
    local inner = tab.controls.edit.buf or ""
    local leading = raw:match("^%s*")
    local trailing = #leading < #raw and raw:reverse():match("^%s*"):reverse() or ""
    tab.controls.edit:SetText(leading .. inner .. trailing)
    tab.lastContent = tab.controls.edit.buf
end

-- Each load builds a fresh PoB2 build object; collect the old one first, or a few undo steps on a
-- large build exceed the worker's memory limit while the previous build is still garbage.
local function reload(xml)
    collectgarbage("collect")
    loadBuildFromXML(xml, "Lumina")
    ensure_output()
    restore_note_spacing(xml)
end

-- PoB2 writes configuration placeholders in hash order and fills some defaults on reload,
-- so saved XML is compared in a canonical form: attributes sorted within each line, and
-- order-free configuration lines sorted. Everything else keeps its order.
local function canonical(xml)
    local rows, config = {}, {}
    local in_notes = false
    for line in (xml .. "\n"):gmatch("([^\n]*)\n") do
        if in_notes then
            if line:match("^%s*</Notes>%s*$") then
                in_notes = false
                rows[#rows + 1] = "</Notes>"
            else
                rows[#rows + 1] = line
            end
        else
            local trimmed = line:match("^%s*(.-)%s*$")
            if trimmed ~= "" then
                if trimmed == "<Notes>" then
                    in_notes = true
                    rows[#rows + 1] = trimmed
                else
                    local attrs = {}
                    for pair in trimmed:gmatch('[%w_:%-]+="[^"]*"') do attrs[#attrs + 1] = pair end
                    -- Only whole single-tag lines: a tag followed by text keeps its exact form.
                    if #attrs > 1 and trimmed:match("^<[^<>]*>$") then
                        table.sort(attrs)
                        trimmed = (trimmed:match("^<[%w_:%-]+") or "") .. " " .. table.concat(attrs, " ") .. (trimmed:match("/?>$") or "")
                    end
                    if trimmed:match("^<Placeholder ") or trimmed:match("^<Input ") then config[#config + 1] = trimmed
                    else rows[#rows + 1] = trimmed end
                end
            end
        end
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
    local used, asc, secondary, sockets, set1, set2, set3 = build.spec:CountAllocNodes()
    set3 = set3 or 0
    local wsCount = math.max((build.itemsTab and build.itemsTab.GetWeaponSetCount and build.itemsTab:GetWeaponSetCount()) or 2, set3 > 0 and 3 or 2)
    local output = build.calcsTab.mainOutput or {}
    local extra = output.ExtraPoints or 0
    local level = build.characterLevel or 1
    -- Upstream's act model (Build.lua EstimatePlayerProgress) maps passives spent to a level and
    -- act. The budget is its inverse: the most passives PoB2 still places at or below this level,
    -- capped at upstream's 99 + quest points + extra, so a levelling character is not credited
    -- with quest points from acts it has not reached.
    local acts = build.acts or {}
    local function estimate(spent)
        if #acts == 0 then return math.min(math.max(spent + 1 - extra, 1), 100), 0 end
        local act, lvl = 0, 1
        repeat
            act = act + 1
            lvl = math.min(math.max(spent + 1 - (acts[act].questPoints or 0) - extra, acts[act].level or 1), 100)
        until act == #acts or lvl <= (acts[act + 1].level or 1)
        return lvl, acts[act].questPoints or 0
    end
    local cap = 99 + (build.maxWeaponSets or 0) + extra
    local available, quest = 0, 0
    for spent = 0, cap do
        local lvl, qp = estimate(spent)
        if lvl <= level then available, quest = spent, qp end
    end
    local shared = wsCount >= 3 and (set1 + set2 + set3 - math.max(set1, set2, set3)) or math.min(set1, set2)
    local sets = (build.maxWeaponSets or 0) + (output.PassivePointsToWeaponSetPoints or 0)
    return {used = used - shared, available = available, quest = quest,
        extra = extra, ascendancy = asc, ascendancy_max = 8, secondary = secondary, sockets = sockets,
        weapon_set_1 = set1, weapon_set_2 = set2, weapon_set_3 = set3, weapon_set_count = wsCount, weapon_set_max = sets}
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

-- PoB2's top bar: level mode, classes and loadouts (upstream Build.lua). A loadout is the tree,
-- gear, skill and config sets that share one name; PoB2 lists only names every section matches.
local function character()
    local classes = {}
    for id, class in pairs(build.spec.tree.classes) do classes[#classes + 1] = {id = id, name = class.name} end
    table.sort(classes, function(a, b) return a.id < b.id end)
    build:SyncLoadouts()
    local loadouts, active = {}, nil
    for _, name in ipairs(build.controls.buildLoadouts.list or {}) do
        if type(name) == "string" and not name:match("^%^7%^7") and name ~= "No Loadouts" then
            loadouts[#loadouts + 1] = name
            local ok, set = pcall(build.GetLoadoutByName, build, name)
            if not active and ok and set and set.specId == build.treeTab.activeSpec and set.itemSetId == build.itemsTab.activeItemSetId
                and set.skillSetId == build.skillsTab.activeSkillSetId and set.configSetId == build.configTab.activeConfigSetId then
                active = name
            end
        end
    end
    return {auto = build.characterLevelAutoMode == true, classes = classes, loadouts = loadouts, loadout = active}
end

local function state(full)
    local report = B.report_build(full)
    report.character = character()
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
        local spec = new("PassiveSpec"):PassiveSpec(build, latestTreeVersion)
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

local function loadout_name(value)
    local name = type(value) == "string" and value:gsub("%c", ""):match("^%s*(.-)%s*$"):sub(1, 100) or ""
    if name == "" then error("Scenario: enter a loadout name") end
    if name:find("[{}]") or name:match("^%^") then error("Scenario: loadout names cannot use braces or start with a caret") end
    return name
end

local function loadout_names()
    local names = {}
    build:SyncLoadouts()
    for _, name in ipairs(build.controls.buildLoadouts.list or {}) do
        if type(name) == "string" and not name:match("^%^7%^7") and name ~= "No Loadouts" then names[name] = true end
    end
    return names
end

local function loadout_set(name)
    local ok, set = pcall(build.GetLoadoutByName, build, name)
    if not ok or not set or not set.specId or not loadout_names()[name] then error("Scenario: that loadout is unavailable") end
    return set
end

local function unused_name(name)
    if loadout_names()[name] then error("Scenario: a loadout with that name already exists") end
    for _, title in ipairs(build.treeTab:GetSpecList()) do
        if title == name then error("Scenario: a passive tree with that name already exists") end
    end
end

-- Loadouts through upstream Build.lua. Before copying, a single gear, skill or config set takes
-- the copied loadout's name, so the original stays listed once a second set exists.
local function loadout_change(change)
    local action = change.action
    if action == "select" then
        build:SetActiveLoadout(loadout_set(change.name))
    elseif action == "copy" then
        local from = loadout_name(change.from)
        loadout_set(from)
        local name = loadout_name(change.name)
        unused_name(name)
        if not from:find("[{}]") then
            local function claim(order, sets, rename)
                if #order == 1 and (sets[order[1]].title or "Default") ~= from then rename(order[1], from) end
            end
            claim(build.itemsTab.itemSetOrderList, build.itemsTab.itemSets, function(id, title) build.itemsTab:RenameItemSet(id, title) end)
            claim(build.skillsTab.skillSetOrderList, build.skillsTab.skillSets, function(id, title) build.skillsTab:RenameSkillSet(id, title) end)
            claim(build.configTab.configSetOrderList, build.configTab.configSets, function(id, title) build.configTab:RenameConfigSet(id, title) end)
        end
        build:CopyLoadout(from, name)
        build:SetActiveLoadout(loadout_set(name))
    elseif action == "rename" then
        local from = loadout_name(change.from)
        loadout_set(from)
        local name = loadout_name(change.name)
        if name == from then return end
        unused_name(name)
        build:RenameLoadout(from, name)
        build:SyncLoadouts()
    elseif action == "delete" then
        local name = loadout_name(change.name)
        local nextName = loadout_name(change.next)
        if name == nextName then error("Scenario: choose another loadout to switch to") end
        loadout_set(name)
        if #build.treeTab.specList < 2 then error("Scenario: a build keeps at least one passive tree") end
        -- Switch first, so the deleted sets are never the active ones.
        build:SetActiveLoadout(loadout_set(nextName))
        build:DeleteLoadout(name, nextName)
        build.treeTab.activeSpec = isValueInArray(build.treeTab.specList, build.spec) or 1
        build:SetActiveLoadout(loadout_set(nextName))
    else
        error("Scenario: unknown loadout change")
    end
    build.buildFlag = true
end

local function support_incompatibility_reason(gem, effect, group, skillsList, replaceIndex, presentIds, presentFamilies, otherLineageGroups)
    if presentIds[gem.id] then
        return "Already socketed in this skill group"
    end
    if type(effect.gemFamily) == "table" then
        for _, fam in ipairs(effect.gemFamily) do
            if presentFamilies[fam] then
                return "Conflicts with " .. presentFamilies[fam] .. " in the same support family"
            end
        end
    end
    if effect.isLineage and otherLineageGroups[gem.id] then
        return "Lineage support already used in " .. otherLineageGroups[gem.id]
    end
    if #skillsList == 0 then
        return "Add an active skill to this group first"
    end
    for _, active in ipairs(skillsList) do
        if calcLib.canGrantedEffectSupportActiveSkill(effect, active) then
            return nil
        end
    end
    local primary = skillsList[1]
    local activeEffect = primary and primary.activeEffect
    local activeGranted = activeEffect and activeEffect.grantedEffect
    local activeName = activeGranted and B.plain(activeGranted.name or "this skill") or "this skill"
    if activeGranted and activeGranted.cannotBeSupported then
        return activeName .. " cannot be supported"
    end
    if effect.supportGemsOnly and not (activeEffect and activeEffect.gemData) then
        return "Only supports skill gems, not item-granted skills"
    end
    local effectiveTypes = primary.summonSkill and primary.summonSkill.skillTypes or primary.skillTypes
    if effect.excludeSkillTypes and effect.excludeSkillTypes[1] and calcLib.doesTypeExpressionMatch(effect.excludeSkillTypes, effectiveTypes) then
        return "Excluded by " .. activeName
    end
    if effect.requireSkillTypes and effect.requireSkillTypes[1] then
        return "Requires a compatible skill tag for " .. activeName
    end
    return "Incompatible with " .. activeName
end

local function collect_support_context(tab, groupIndex, replaceIndex)
    local group = tab.socketGroupList[groupIndex]
    local presentIds, presentFamilies, otherLineageGroups = {}, {}, {}
    local colorCounts = { [1] = 0, [2] = 0, [3] = 0 }
    local supportCount = 0
    for gIdx, grp in ipairs(tab.socketGroupList or {}) do
        if grp.gemList then
            for i, g in ipairs(grp.gemList) do
                local data = g.gemData or (g.gemId and build.data.gems[g.gemId])
                local eff = (data and data.grantedEffect) or g.grantedEffect
                local isTarget = gIdx == groupIndex and replaceIndex ~= nil and i == replaceIndex
                if gIdx == groupIndex and eff and eff.support then
                    supportCount = supportCount + 1
                    if not isTarget then
                        if g.gemId then presentIds[g.gemId] = true end
                        if type(eff.gemFamily) == "table" then
                            for _, fam in ipairs(eff.gemFamily) do
                                presentFamilies[fam] = B.plain(g.nameSpec or eff.name or "another support")
                            end
                        end
                    end
                elseif gIdx ~= groupIndex and eff and eff.support and eff.isLineage and g.gemId then
                    otherLineageGroups[g.gemId] = B.plain(grp.displayLabel or grp.label or "another skill group")
                end
                if not isTarget and grp.enabled ~= false and g.enabled ~= false and eff and eff.support and not eff.hidden then
                    local c = tonumber(eff.color)
                    if c == 1 or c == 2 or c == 3 then
                        colorCounts[c] = colorCounts[c] + 1
                    end
                end
            end
        end
    end
    return presentIds, presentFamilies, otherLineageGroups, colorCounts, supportCount
end

local function ensure_skills_list_for_group(tab, groupIndex)
    local group = tab.socketGroupList[groupIndex]
    if not group then return {} end
    if type(group.displaySkillList) == "table" and #group.displaySkillList > 0 then
        return group.displaySkillList
    end
    local hasActive = false
    for _, g in ipairs(group.gemList or {}) do
        local d = g.gemData or (g.gemId and build.data.gems[g.gemId])
        local e = (d and d.grantedEffect) or g.grantedEffect
        if e and not e.support then hasActive = true; break end
    end
    if not hasActive then return {} end
    local savedMain = build.mainSocketGroup
    local savedEnabled = group.enabled
    local savedGemEnabled = {}
    for i, g in ipairs(group.gemList or {}) do savedGemEnabled[i] = g.enabled; g.enabled = true end
    group.enabled = true
    build.mainSocketGroup = groupIndex
    pcall(build.calcsTab.BuildOutput, build.calcsTab)
    local skillsList = group.displaySkillList or {}
    group.enabled = savedEnabled
    for i, g in ipairs(group.gemList or {}) do g.enabled = savedGemEnabled[i] end
    build.mainSocketGroup = savedMain
    return skillsList, true
end

local function finite(value)
    return type(value) == "number" and value == value and math.abs(value) < math.huge and value or 0
end

-- Reads a ranking metric the way upstream power calculations do (data.powerStatList.GetFromOutput):
-- Full DPS falls back to player plus minion Combined DPS, damage metrics add the minion's share,
-- and other stats are the player's own. Every candidate is read the same way as the base.
local function metric_reader(_, metric)
    local entry = {stat = metric}
    return function(output) return finite(data.powerStatList.GetFromOutput(output or {}, entry)) end
end

local function unclamped_spirit_reserved(out)
    if not out then return nil end
    if type(out.Spirit) == "number" and type(out.SpiritUnreserved) == "number" then
        return out.Spirit - out.SpiritUnreserved
    end
    return type(out.SpiritReserved) == "number" and out.SpiritReserved or nil
end

local function effect_affects_spirit(gem, effect)
    if not effect then return false end
    local lvlStats = effect.levels and effect.levels[1]
    if lvlStats and (lvlStats.spiritReservationFlat ~= nil or lvlStats.reservationMultiplier ~= nil or lvlStats.spiritCost ~= nil) then
        return true
    end
    if gem and (gem.additionalGrantedEffectId1 ~= nil or (gem.tags and gem.tags.grants_active_skill == true)) then
        return true
    end
    for _, set in ipairs(effect.statSets or {}) do
        for _, s in ipairs(set.stats or {}) do
            if type(s) == "string" and (s:find("spirit", 1, true) or s:find("Spirit", 1, true) or s:find("reservation", 1, true)) then
                return true
            end
        end
        for _, row in ipairs(set.constantStats or {}) do
            local s = type(row) == "table" and row[1] or nil
            if type(s) == "string" and (s:find("spirit", 1, true) or s:find("Spirit", 1, true) or s:find("reservation", 1, true)) then
                return true
            end
        end
    end
    return false
end

-- Changes the bridge does not cover. Returns true when handled.
local function mutate(change)
    local tab = build.skillsTab
    if change.kind == "passive_reset" then
        for id, node in pairs(build.spec.allocNodes) do
            node.allocMode = 0
            if node.isAttribute then build.spec.hashOverrides[id] = nil end
        end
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
            if group.source ~= nil or group.forcedBoth then error("Scenario: this skill group has a fixed weapon set") end
            local slot = build.itemsTab.slots[change.slot]
            if change.slot ~= "" and not slot then error("Scenario: unknown equipment slot") end
            local set = slot and slot.weaponSet
            if set and not tab:IsSocketGroupWeaponSetValid(group, set) then
                error("Scenario: this skill cannot use the selected weapon set")
            end
            group.set1 = set == nil or set == 1
            group.set2 = set == nil or set == 2
            group.set3 = set == nil or set == 3
            group.slot = change.slot ~= "" and change.slot or nil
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
    elseif change.kind == "replace_gem" then
        local group = tab.socketGroupList[change.group]
        local index = tonumber(change.index)
        local old = group and index and group.gemList[index] or nil
        local gem = change.id and build.data.gems[change.id] or nil
        if not group or group.source ~= nil or not old then error("Scenario: the selected gem is unavailable") end
        if not B.permitted_gem(gem) then error("Scenario: the selected gem is unavailable") end
        local wantSupport = not not gem.grantedEffect.support
        if change.role == "support" and not wantSupport then error("Scenario: choose a support gem for this socket") end
        if change.role == "active" and wantSupport then error("Scenario: choose an active skill gem for this socket") end
        if wantSupport then
            tab:ProcessSocketGroup(group)
            local skillsList, needsRebuild = ensure_skills_list_for_group(tab, change.group)
            if needsRebuild then build.calcsTab:BuildOutput() end
            local presentIds, presentFamilies, otherLineageGroups = collect_support_context(tab, change.group, index)
            local reason = support_incompatibility_reason(gem, gem.grantedEffect, group, skillsList, index, presentIds, presentFamilies, otherLineageGroups)
            if reason then error("Scenario: " .. reason:gsub("[^%w ,'%-%(%)]", "")) end
        end
        local rawLevel = wantSupport and 1 or (tonumber(change.level) or tonumber(old.level) or tab:ProcessGemLevel(gem))
        local rawQuality = wantSupport and 0 or (change.quality ~= nil and tonumber(change.quality) or tonumber(old.quality) or (tab.defaultGemQuality or 0))
        local level, quality = B.normalize_gem_numbers(gem, gem.grantedEffect, rawLevel, rawQuality)
        local nextEnabled = old.enabled ~= false
        if change.enabled ~= nil then nextEnabled = change.enabled ~= false end
        group.gemList[index] = {
            gemId = change.id,
            nameSpec = gem.name,
            level = level,
            quality = quality,
            enabled = nextEnabled,
            enableGlobal1 = old.enableGlobal1 ~= false,
            enableGlobal2 = old.enableGlobal2 ~= false,
            count = old.count or 1,
            corruptLevel = 0,
            corrupted = false,
        }
        tab:ProcessSocketGroup(group)
        if not wantSupport and change.remove_incompatible == true then
            recalc()
            local skillsList, needsRebuild = ensure_skills_list_for_group(tab, change.group)
            if needsRebuild then recalc() end
            for i = #group.gemList, 1, -1 do
                if i ~= index then
                    local sGem = group.gemList[i]
                    local sData = sGem.gemData or (sGem.gemId and build.data.gems[sGem.gemId])
                    local sEff = (sData and sData.grantedEffect) or sGem.grantedEffect
                    if sEff and sEff.support then
                        local ok = false
                        for _, active in ipairs(skillsList) do
                            if calcLib.canGrantedEffectSupportActiveSkill(sEff, active) then ok = true; break end
                        end
                        if not ok then table.remove(group.gemList, i) end
                    end
                end
            end
            tab:ProcessSocketGroup(group)
        end
    elseif change.kind == "remove_group" then
        local group = tab.socketGroupList[change.group]
        if not group or group.source ~= nil then error("Scenario: the selected skill group cannot be removed") end
        table.remove(tab.socketGroupList, change.group)
        if build.mainSocketGroup >= change.group and build.mainSocketGroup > 1 then build.mainSocketGroup = build.mainSocketGroup - 1 end
    elseif change.kind == "move_group" then
        local fromIdx = tonumber(change.from)
        local toIdx = tonumber(change.to)
        local count = #(tab.socketGroupList or {})
        if not fromIdx or not toIdx or fromIdx < 1 or fromIdx > count or toIdx < 1 or toIdx > count then
            error("Scenario: the selected skill group cannot be moved")
        end
        if fromIdx ~= toIdx then
            local moving = table.remove(tab.socketGroupList, fromIdx)
            table.insert(tab.socketGroupList, toIdx, moving)
            if build.mainSocketGroup == fromIdx then
                build.mainSocketGroup = toIdx
            elseif fromIdx < build.mainSocketGroup and toIdx >= build.mainSocketGroup then
                build.mainSocketGroup = build.mainSocketGroup - 1
            elseif fromIdx > build.mainSocketGroup and toIdx <= build.mainSocketGroup then
                build.mainSocketGroup = build.mainSocketGroup + 1
            end
        end
    elseif change.kind == "duplicate_group" then
        local srcIdx = tonumber(change.group)
        local src = srcIdx and tab.socketGroupList[srcIdx]
        if not src or src.source ~= nil then error("Scenario: the selected skill group cannot be duplicated") end
        local copy = {
            label = (src.label and src.label ~= "") and (src.label .. " (Copy)"):sub(1, 80) or "",
            enabled = src.enabled ~= false,
            includeInFullDPS = not not src.includeInFullDPS,
            slot = src.slot,
            set1 = src.set1,
            set2 = src.set2,
            set3 = src.set3,
            gemList = {},
        }
        for _, g in ipairs(src.gemList or {}) do
            copy.gemList[#copy.gemList + 1] = {
                gemId = g.gemId,
                nameSpec = g.nameSpec,
                level = g.level,
                quality = g.quality,
                enabled = g.enabled ~= false,
                enableGlobal1 = g.enableGlobal1 ~= false,
                enableGlobal2 = g.enableGlobal2 ~= false,
                count = g.count or 1,
                skillPart = g.skillPart,
                skillPartCalcs = g.skillPartCalcs,
                corruptLevel = g.corruptLevel or 0,
                corrupted = not not g.corrupted,
            }
        end
        table.insert(tab.socketGroupList, srcIdx + 1, copy)
        if build.mainSocketGroup > srcIdx then build.mainSocketGroup = build.mainSocketGroup + 1 end
        tab:ProcessSocketGroup(copy)
    elseif change.kind == "smart_buffs" then
        local keys, seenKeys = {}, {}
        local targetGroup = change.group and tonumber(change.group) or nil
        local targetIndex = change.index and tonumber(change.index) or nil
        for gIdx, group in ipairs(tab.socketGroupList or {}) do
            local useGroup = (targetGroup and gIdx == targetGroup) or
                (not targetGroup and group.enabled ~= false and B.skill_group_enabled(group))
            if useGroup then
                for gemIdx, gem in ipairs(group.gemList or {}) do
                    local useGem = (targetGroup and targetIndex and gemIdx == targetIndex) or
                        (not (targetGroup and targetIndex) and gem.enabled ~= false)
                    if useGem then
                        local data = gem.gemData or (gem.gemId and build.data.gems[gem.gemId])
                        local effect = (data and data.grantedEffect) or gem.grantedEffect or (gem.displayEffect and gem.displayEffect.grantedEffect)
                        local meta = B.gem_buff_meta(data, effect)
                        if meta then
                            for _, key in ipairs(meta.keys) do
                                if not seenKeys[key] then
                                    seenKeys[key] = true
                                    keys[#keys + 1] = key
                                end
                            end
                        end
                    end
                end
            end
        end
        if #keys > 0 then
            if change.active == false then
                local clear = {}
                for _, key in ipairs(keys) do clear[#clear + 1] = {key = key} end
                B.mutate({kind = "settings", changes = clear})
            else
                local mainOut = (build.calcsTab and build.calcsTab.mainOutput) or {}
                local mainEnv = (build.calcsTab and build.calcsTab.mainEnv) or nil
                local possible = {}
                for _, key in ipairs(keys) do
                    if B.is_config_key_possible(key, mainOut, mainEnv) then
                        possible[#possible + 1] = {key = key}
                    end
                end
                if #possible > 0 then
                    local scenarios = B.consistent_buff_scenarios(possible)
                    local bestScenario = scenarios[1]
                    if #scenarios > 1 then
                        local useFull = type(mainOut.FullDPS) == "number" and mainOut.FullDPS > 0
                        local readMetric = metric_reader(mainOut, useFull and "FullDPS" or "CombinedDPS")
                        local savedInput = copyTable(build.configTab.input)
                        local bestVal
                        for _, scen in ipairs(scenarios) do
                            for k in pairs(build.configTab.input) do build.configTab.input[k] = nil end
                            for k, v in pairs(savedInput) do build.configTab.input[k] = v end
                            local edits = {}
                            for _, it in ipairs(scen) do edits[#edits + 1] = {key = it.key, value = true} end
                            B.mutate({kind = "settings", changes = edits})
                            build.configTab:BuildModList()
                            local calcFunc = build.calcsTab.calcs.getMiscCalculator(build)
                            local out = calcFunc(nil, useFull)
                            local val = readMetric(out)
                            if bestVal == nil or val > bestVal then
                                bestVal = val
                                bestScenario = scen
                            end
                        end
                        for k in pairs(build.configTab.input) do build.configTab.input[k] = nil end
                        for k, v in pairs(savedInput) do build.configTab.input[k] = v end
                        build.configTab:BuildModList()
                    end
                    local edits = {}
                    for _, it in ipairs(bestScenario or {}) do
                        edits[#edits + 1] = {key = it.key, value = true}
                    end
                    if #edits > 0 then
                        B.mutate({kind = "settings", changes = edits})
                    end
                end
            end
        end
    elseif change.kind == "unequip" then
        local slot = build.itemsTab.slots[change.slot]
        if not slot then error("Scenario: unknown equipment slot") end
        slot:SetSelItemId(0)
        build.itemsTab:PopulateSlots()
    elseif change.kind == "class" then
        -- Upstream class dropdown: a tree that does not reach the new class's start loses its
        -- passives unless the player chose to connect it first.
        local id = build.spec.tree.classNameMap[change.class]
        if id == nil then error("Scenario: unknown character class") end
        if id ~= build.spec.curClassId then
            if change.connect and build.spec:CountAllocNodes() > 0 and not build.spec:IsClassConnected(id) and not build.spec:ConnectToClass(id) then
                error("Scenario: no path connects this tree to that class")
            end
            build.spec:SelectClass(id)
            build.buildFlag = true
        end
    elseif change.kind == "level_mode" then
        build.characterLevelAutoMode = change.auto == true
        build.controls.levelScalingButton.label = build.characterLevelAutoMode and "Auto" or "Manual"
        build.configTab:BuildModList()
        build.buildFlag = true
    elseif change.kind == "loadout" then
        loadout_change(change)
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

local function preview_change(change, read_stats)
    local saved = snapshot()
    local mode, attribute = build.spec.allocMode, build.spec.attributeIndex
    local ok, result = pcall(function()
        B.mutate(change)
        recalc()
        return read_stats(build.calcsTab.mainOutput)
    end)
    reload(saved)
    build.spec.allocMode, build.spec.attributeIndex = mode, attribute
    if not ok then error(result) end
    return result
end

local function preview_passive(change)
    local node = node_of(change.node)
    local ids, set = {}, {}
    if not change.allocate then
        if not node.alloc then error("Scenario: that passive is already unallocated") end
        for _, dependent in ipairs(node.depends or {}) do set[dependent] = true; ids[#ids + 1] = dependent.id end
        local stats
        if build.characterLevelAutoMode then
            stats = preview_change(change, B.numeric_stats)
        else
            local calcFunc = build.calcsTab:GetMiscCalculator()
            stats = B.numeric_stats(calcFunc({removeNodes = set}, true))
        end
        return {stats = B.stats(stats), calculations = stats, path = #ids, nodes = ids}
    end
    local mode = B.passive_alloc_mode(node, change.alloc_mode)
    local index = tonumber(change.attribute) or build.spec.attributeIndex or 1
    if node.alloc then
        local stats = preview_change(change, B.numeric_stats)
        return {stats = B.stats(stats), calculations = stats, path = 0, nodes = {}, attribute = index}
    end
    if not node.path then error("Scenario: that passive is unreachable") end
    local path = B.with_passive_alloc_mode(mode, function() return build.spec:GetEffectiveAllocationPath(node) end)
    if not path then error("Scenario: that passive is unreachable") end
    if #node.intuitiveLeapLikesAffecting > 0 then path = {node} end
    local exact = mode ~= 0 or build.characterLevelAutoMode or node.isMultipleChoiceOption
    for _, pathNode in ipairs(path) do
        if pathNode.alloc then exact = true
        else
            ids[#ids + 1] = pathNode.id
            set[attribute_view(pathNode, index)] = true
        end
    end
    -- Weapon-set pathing can promote existing nodes or depend on the active set. Use the same
    -- allocation and calculation as Apply for those cases, and keep ordinary hovers inexpensive.
    local stats
    if exact then
        stats = preview_change(change, B.numeric_stats)
    else
        local calcFunc = build.calcsTab:GetMiscCalculator()
        stats = B.numeric_stats(calcFunc({addNodes = set}, true))
    end
    return {stats = B.stats(stats), calculations = stats, path = #ids, nodes = ids, attribute = index}
end

-- Hypothetical result of one change without committing it.
local function preview(change)
    if change.kind == "passive" then
        return preview_passive(change)
    end
    if change.kind == "gear" then
        -- Upstream calculator swap without committing, plus the pre-equip attribute check.
        local result = B.gear_comparison(change.item, change.slot)
        result.stats = result.replacement
        return result
    end
    if change.kind == "unequip" then
        local before = B.stats(build.calcsTab.mainOutput)
        return {stats = preview_change(change, B.stats), comparison_base = before}
    end
    return {stats = preview_change(change, B.stats)}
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
    local function power_cache_key(env, node)
        local key = node.modKey .. "|" .. (node.type or "")
            .. (node.isAttribute and "|attribute" or "")
            .. (node.ascendancyName and "|" .. node.ascendancyName or "")
            .. "|" .. (node.allocMode or 0)
        for index, rad in ipairs(env and env.radiusJewelList or {}) do
            if rad.nodes and rad.nodes[node.id] then key = key .. "|" .. index end
        end
        return key
    end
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
    -- Upstream skips nodes whose unlock needs an unallocated ascendancy node.
    local function locked(node)
        for _, unlockId in ipairs(node.unlockConstraint and node.unlockConstraint.nodes or {}) do
            local unlock = build.spec.nodes[unlockId]
            if unlock and unlock.ascendancyName and not unlock.alloc then return true end
        end
        return false
    end
    -- Upstream distance: the path length, shortened by an allocated Intuitive Leap-like source.
    local function distance_of(node)
        local dist = node.pathDist or (node.path and #node.path) or 1000
        for _, leap in ipairs(node.intuitiveLeapLikesAffecting or {}) do
            if leap.alloc then dist = math.max(math.min(leap.pathDist or 1000, dist), 1) end
        end
        return dist
    end
    for id, node in pairs(build.spec.nodes) do
        if type(id) == "number" and node.modKey and node.modKey ~= "" and not granted[id] and node.type ~= "ClassStart"
            and node.type ~= "AscendClassStart" and not locked(node) then
            local row
            if not node.alloc and node.path then
                local hit = measure(power_cache_key(calcs.mainEnv, node), {addNodes = {[node] = true}})
                local distance = distance_of(node)
                row = {offence = hit.offence, defence = hit.defence, single = hit.single, distance = distance}
                if selection and distance > 1 and not node.ascendancyName then
                    local set = {}
                    for _, pathNode in ipairs(node.path) do set[pathNode] = true end
                    row.path = calcs:CalculatePowerStat(selection, calcFunc({addNodes = set}, useFull), calcBase)
                    relieve()
                end
            elseif node.alloc then
                local hit = measure(power_cache_key(calcs.mainEnv, node) .. "_remove", {removeNodes = {[node] = true}})
                local depends = node.depends or {}
                row = {offence = hit.offence, defence = hit.defence, single = hit.single, distance = math.max(1, #depends)}
                -- Upstream pathPower for a taken node: refunding it also refunds every node that depends on it.
                if selection and #depends > 1 and not node.ascendancyName then
                    local set = {}
                    for _, dependent in ipairs(depends) do set[dependent] = true end
                    row.path = calcs:CalculatePowerStat(selection, calcFunc({removeNodes = set}, useFull), calcBase)
                    relieve()
                end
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

local gem_array = {__jsontype = "array"}

local function gem_tags(gem)
    local tags = setmetatable({}, gem_array)
    for tag in B.plain(gem.tagString):gmatch("[^,]+") do
        tag = tag:match("^%s*(.-)%s*$")
        if tag ~= "" then tags[#tags + 1] = tag end
    end
    if #tags == 0 then
        for tag, enabled in pairs(gem.tags or {}) do
            if enabled then tags[#tags + 1] = tag end
        end
        table.sort(tags)
    end
    return tags
end

local function gem_info_instance(req)
    local db = build.data
    if req.group ~= nil and req.index ~= nil then
        local group = build.skillsTab.socketGroupList[tonumber(req.group)]
        local instance = group and group.gemList[tonumber(req.index)]
        if not instance then error("Scenario: the selected gem is unavailable") end
        return instance, instance.gemData or db.gems[instance.gemId]
    end

    local id = type(req.id) == "string" and req.id or nil
    local gem = id and db.gems[id]
    local effect
    if not gem and type(req.name) == "string" then
        local name = B.plain(req.name):match("^%s*(.-)%s*$"):lower()
        for key, candidate in pairs(db.gems) do
            if B.plain(candidate.name):lower() == name then
                local legacy = candidate.grantedEffect and candidate.grantedEffect.legacy == true
                local currentLegacy = gem and gem.grantedEffect and gem.grantedEffect.legacy == true
                if not gem or (currentLegacy and not legacy) or (currentLegacy == legacy and key < id) then
                    gem, id = candidate, key
                end
            end
        end
        if not gem then
            id = nil
            for key, candidate in pairs(db.skills) do
                if name ~= "" and B.plain(candidate.name):lower() == name and (not id or key < id) then
                    effect, id = candidate, key
                end
            end
        end
    end
    effect = gem and gem.grantedEffect or effect
    if not effect then error("Scenario: the selected gem is unavailable") end

    -- ProcessGemLevel writes to SkillsTab defaults. Validate only this private instance instead.
    local defaultLevel = effect.support and 1 or math.min(20, gem and gem.naturalMaxLevel or #effect.levels)
    local instance = {gemId = gem and id or nil, gemData = gem, grantedEffect = effect,
        level = math.max(1, math.floor(tonumber(req.level) or defaultLevel)),
        quality = math.max(0, math.min(100, math.floor(tonumber(req.quality) or 0)))}
    calcLib.validateGemLevel(instance)
    return instance, gem
end

local function gem_info_props(instance, display, gem, effect)
    local props = setmetatable({}, gem_array)
    local function add(label, value)
        props[#props + 1] = {label = label, value = value}
    end
    local baseLevel = instance.level or 1
    local level = display.level
    local levelStats = effect.levels[level] or effect.levels[baseLevel] or effect.levels[1] or {}
    if gem.Tier and gem.Tier > 0 and not effect.isLineage and not effect.hidden then
        add("Tier", tostring(gem.Tier))
    end
    if not effect.support then
        local bonus = level - baseLevel
        local max = gem.naturalMaxLevel and baseLevel >= gem.naturalMaxLevel
        add("Level", tostring(level) .. (bonus ~= 0 and string.format(" (%+d)", bonus) or (max and " (Max)" or "")))
    end
    if display.quality > 0 then
        local quality = instance.quality or 0
        local bonus = display.quality - quality
        add("Quality", string.format("+%d%%", quality) .. (bonus ~= 0 and string.format(" (%+d%%)", bonus) or ""))
    end
    if effect.support then
        local cost, reservation = levelStats.manaMultiplier, levelStats.reservationMultiplier
        if cost and cost == reservation then
            add("Cost & Reservation Multiplier", string.format("%g%%", cost + 100))
        else
            if reservation then add("Reservation Multiplier", string.format("%g%%", reservation + 100)) end
            if cost then add("Cost Multiplier", string.format("%g%%", cost + 100)) end
        end
        if levelStats.spiritReservationFlat then add("Additional Reservation", levelStats.spiritReservationFlat .. " Spirit") end
    else
        local flat, percent = levelStats.spiritReservationFlat, levelStats.spiritReservationPercent
        -- Companion and Spectre reservation come from the chosen minion. Keep shared level data intact.
        local minion = instance.skillMinion and build.data.spectres[instance.skillMinion]
        if minion and (instance.nameSpec or ""):match("^Spectre:") then flat = minion.spectreReservation
        elseif minion and (instance.nameSpec or ""):match("^Companion:") then percent = minion.companionReservation end
        if flat then add("Reservation", flat .. " Spirit") end
        if percent then add("Reservation", string.format("%.1f%% Spirit", percent)) end
        local costs = {}
        for _, resource in ipairs(build.data.costs) do
            local amount = levelStats.cost and levelStats.cost[resource.Resource]
            if amount then
                costs[#costs + 1] = resource.ResourceString:gsub("{0}", string.format("%g", round(amount / resource.Divisor, 2)))
            end
        end
        if #costs > 0 then add("Cost", table.concat(costs, ", ")) end
    end
    if levelStats.cooldown then
        local uses = levelStats.storedUses
        add("Cooldown Time", string.format("%.2f sec", levelStats.cooldown) .. (uses and uses > 1 and (" (" .. uses .. " uses)") or ""))
    end
    if not effect.support then
        local speed, time, damage = levelStats.attackSpeedMultiplier, levelStats.attackTime, levelStats.baseMultiplier
        if (gem.tags and gem.tags.attack) or gem.gemType == "Attack" or speed or time then
            if speed then add("Attack Speed", string.format("%g%% of base", speed + 100)) end
            if time then add("Attack Time", string.format("%.2f sec", time / 1000)) end
            if damage then add("Attack Damage", string.format("%g%% of base", damage * 100)) end
        elseif not effect.hidden then
            local cast = effect.castTime or 0
            add("Cast Time", cast > 0 and string.format("%.2f sec", cast) or "Instant")
        end
    end
    if levelStats.critChance then add("Critical Hit Chance", string.format("%.2f%%", levelStats.critChance)) end
    if gem.weaponRequirements and not effect.hidden then add("Weapon", B.plain(gem.weaponRequirements)) end
    local reqLevel = instance.reqLevel or ((effect.levels[baseLevel] or {}).levelRequirement) or 0
    local reqs = {}
    if reqLevel > 0 then reqs[#reqs + 1] = "Level " .. reqLevel end
    for _, attr in ipairs({"Str", "Dex", "Int"}) do
        local key = "req" .. attr
        local value = instance[key] or calcLib.getGemStatRequirement(reqLevel, gem[key] or 0, effect.support)
        if value > 0 then reqs[#reqs + 1] = value .. " " .. attr end
    end
    if #reqs > 0 then add("Requires", table.concat(reqs, ", ")) end
    return props
end

local function gem_info(req)
    local instance, gem = gem_info_instance(req)
    local source = instance.displayEffect or instance
    local effect = gem and gem.grantedEffect or instance.grantedEffect or source.grantedEffect
    if not effect then error("Scenario: the selected gem is unavailable") end
    gem = gem or {}
    local db = build.data
    local display = {level = source.level or instance.level or 1, quality = source.quality or instance.quality or 0,
        actorLevel = source.actorLevel or instance.actorLevel}
    if source == instance then display.level = display.level + (instance.corruptLevel or 0) end
    display.level = math.max(1, display.level)
    local sections, qualityLines = setmetatable({}, gem_array), setmetatable({}, gem_array)
    local env = build.calcsTab.mainEnv
    local altQuality = instance.displayEffect and env and env.modDB:Flag(nil, "GemlingQuality")
    local function describe_effect(granted)
        for _, statSet in ipairs(granted.statSets or {}) do
            local lines = setmetatable({}, gem_array)
            local level = (statSet.levels or {})[display.level] or (statSet.levels or {})[1] or {}
            if level.critChance then lines[#lines + 1] = {text = string.format("Critical Hit Chance: %.2f%%", level.critChance)} end
            if level.baseMultiplier then lines[#lines + 1] = {text = string.format("Attack Damage: %g%% of base", level.baseMultiplier * 100)} end
            local ok, descriptions, lineMap = pcall(function()
                local stats = calcLib.buildSkillInstanceStats(display, granted, statSet, altQuality)
                return db.describeStats(stats, statSet.statDescriptionScope)
            end)
            if ok then
                for _, line in ipairs(descriptions) do
                    local stat = lineMap[line]
                    local modeled = (statSet.statMap or {})[stat] or db.skillStatMap[stat]
                    lines[#lines + 1] = {text = B.plain(line), unsupported = not modeled or nil}
                end
            end
            local label = B.plain(statSet.label)
            if label == "" then label = B.plain(granted.name) end
            sections[#sections + 1] = {label = label ~= "" and label or nil, lines = lines}
        end
        if not effect.support then
            for _, stat in ipairs(granted.qualityStats or {}) do
                local sets = granted.statSets or {}
                local set = sets[((stat[3] or {})[1] or 0) + 1] or sets[1]
                if set then
                    local ok, lines = pcall(db.describeStats, {[stat[1]] = 20 * stat[2]}, set.statDescriptionScope, true)
                    if ok then for _, line in ipairs(lines) do qualityLines[#qualityLines + 1] = B.plain(line) end end
                end
            end
        end
    end
    describe_effect(effect)
    for _, additional in ipairs(gem.additionalGrantedEffects or {}) do describe_effect(additional) end

    local flavour
    if effect.flavourText then
        flavour = setmetatable({}, gem_array)
        for _, line in ipairs(effect.flavourText) do flavour[#flavour + 1] = B.plain(line) end
    end
    local typeName = effect.isLineage and "Lineage Support" or effect.support and "Support Gem"
        or (gem.tags and gem.tags.buff and "Spirit Gem") or gem.gemType or "Skill Gem"
    local name = gem.name or effect.name
    if (effect.name or ""):match("^Spectre:") or (effect.name or ""):match("^Companion:") then
        name = source.nameSpec or instance.nameSpec or name
    end
    if not name or name == "" then name = instance.nameSpec or (effect.statSets or {})[1] and effect.statSets[1].label or "Skill" end
    return {id = instance.gemId or instance.skillId or effect.id, name = B.plain(name), gem_type = B.plain(typeName),
        support = not not effect.support, color = effect.color or 0, lineage = not not effect.isLineage,
        legacy = not not effect.legacy, tier = gem.Tier, tags = gem_tags(gem), family = gem.gemFamily and B.plain(gem.gemFamily),
        props = gem_info_props(instance, display, gem, effect), description = effect.description and B.plain(effect.description),
        sections = sections, quality_lines = qualityLines, flavour = flavour,
        corrupted = not not (source.corrupted or instance.corrupted)}
end

local gem_metrics = {FullDPS = true, CombinedDPS = true, TotalDPS = true, AverageHit = true, TotalDot = true,
    BleedDPS = true, IgniteDPS = true, PoisonDPS = true, TotalEHP = true}

-- Rank support gems for one socket group the way PoB2's gem selector sorts them.
-- When replaceIndex is given, simulates replacing that exact gem slot instead of appending an extra link.
local function gem_power(groupIndex, metric, replaceIndex, buffsActive)
    if not gem_metrics[metric] then error("Scenario: unknown gem metric") end
    local tab = build.skillsTab
    local group = tab.socketGroupList[groupIndex]
    if not group or group.source ~= nil then error("Scenario: the selected skill group cannot be edited") end
    local replaced
    if replaceIndex ~= nil then
        replaced = group.gemList[replaceIndex]
        if not replaced then error("Scenario: the selected gem is unavailable") end
    end
    tab:ProcessSocketGroup(group)
    local useFull = metric == "FullDPS"
    local savedMain = build.mainSocketGroup
    local skillsList, needsCompatRebuild = ensure_skills_list_for_group(tab, groupIndex)
    local didSwapMain = false
    if not useFull and groupIndex ~= savedMain then
        build.mainSocketGroup = groupIndex
        build.calcsTab:BuildOutput()
        didSwapMain = true
    elseif needsCompatRebuild then
        build.calcsTab:BuildOutput()
    end
    local function restore_main()
        if didSwapMain then
            build.mainSocketGroup = savedMain
            pcall(build.calcsTab.BuildOutput, build.calcsTab)
        elseif needsCompatRebuild then
            pcall(build.calcsTab.BuildOutput, build.calcsTab)
        end
    end
    local okCalc, calcFunc, calcBase = pcall(build.calcsTab.GetMiscCalculator, build.calcsTab)
    if not okCalc then
        restore_main()
        error(calcFunc)
    end
    local fast = {nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = metric ~= "TotalEHP", fullDPSOnly = useFull}
    local fastFull = {nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = metric ~= "TotalEHP", fullDPSOnly = false}
    local metric_value = metric_reader(calcBase, metric)
    local base = metric_value(calcBase)
    local mainOutput = build.calcsTab.mainOutput or {}
    local mainEnv = build.calcsTab.mainEnv or {}
    local modDB = mainEnv.modDB
    local ignoreAttr = modDB and modDB:Flag(nil, "IgnoreAttributeRequirements") or false
    local playerAttr = {
        [1] = type(mainOutput.Str) == "number" and mainOutput.Str or nil,
        [2] = type(mainOutput.Dex) == "number" and mainOutput.Dex or nil,
        [3] = type(mainOutput.Int) == "number" and mainOutput.Int or nil,
    }
    local attrName = { [1] = "Strength", [2] = "Dexterity", [3] = "Intelligence" }
    local spiritTotal = type(calcBase.Spirit) == "number" and calcBase.Spirit or (type(mainOutput.Spirit) == "number" and mainOutput.Spirit or nil)
    local baseSpiritReserved = unclamped_spirit_reserved(calcBase) or unclamped_spirit_reserved(mainOutput)
    local presentIds, presentFamilies, otherLineageGroups, colorCounts, supportCount = collect_support_context(tab, groupIndex, replaceIndex)
    local index = replaceIndex or (#group.gemList + 1)
    local displayGemList = group.displayGemList
    local lookup = B.buff_config()
    local savedConfigInput = buffsActive and copyTable(build.configTab.input) or nil
    local configDirty = false
    local calcCache = {}
    local function restore_all()
        if configDirty and savedConfigInput then
            for k in pairs(build.configTab.input) do build.configTab.input[k] = nil end
            for k, v in pairs(savedConfigInput) do build.configTab.input[k] = v end
            pcall(build.configTab.BuildModList, build.configTab)
        end
        group.gemList[index] = replaced
        group.displayGemList = displayGemList
        pcall(tab.ProcessSocketGroup, tab, group)
        restore_main()
    end
    local function get_scenario_calc(configDelta)
        local parts = {}
        for k, v in pairs(configDelta) do
            parts[#parts + 1] = tostring(k) .. "=" .. (v == true and "1" or "0")
        end
        table.sort(parts)
        local sig = table.concat(parts, ";")
        if calcCache[sig] then return calcCache[sig] end
        for k in pairs(build.configTab.input) do build.configTab.input[k] = nil end
        for k, v in pairs(savedConfigInput) do build.configTab.input[k] = v end
        for k, v in pairs(configDelta) do
            if v == false then build.configTab.input[k] = nil
            else build.configTab.input[k] = v end
        end
        configDirty = true
        build.configTab:BuildModList()
        local scenCalc = build.calcsTab.calcs.getMiscCalculator(build)
        calcCache[sig] = scenCalc
        return scenCalc
    end
    local function key_label(key)
        local def = lookup.byVar[key]
        return def and B.plain(def.label):gsub("^%s+", ""):gsub("[%s?:]+$", "") or nil
    end
    local okBody, bodyResult = pcall(function()
        local reservedWithoutOutgoing = baseSpiritReserved
        local emptyBase = base
        if replaceIndex ~= nil then
            local removed = table.remove(group.gemList, index)
            local okEmpty, emptyOut = pcall(calcFunc, nil, useFull, fastFull)
            table.insert(group.gemList, index, removed)
            group.displayGemList = displayGemList
            if okEmpty and emptyOut then
                emptyBase = metric_value(emptyOut)
                local un = unclamped_spirit_reserved(emptyOut)
                if un ~= nil then reservedWithoutOutgoing = un end
            end
        end
        local spiritAvailable = (spiritTotal ~= nil and reservedWithoutOutgoing ~= nil) and (spiritTotal - reservedWithoutOutgoing) or nil
        local rows, incompatible = {}, {}
        local replacedName = replaced and (replaced.nameSpec or (replaced.gemData and replaced.gemData.name) or "Support") or nil
        for id, gem in pairs(build.data.gems) do
            local effect = gem.grantedEffect
            local sameReplaced = replaced and (id == replaced.gemId or gem.name == replaced.nameSpec)
            if B.permitted_gem(gem) and effect.support and not sameReplaced then
                local reason = support_incompatibility_reason(gem, effect, group, skillsList, replaceIndex, presentIds, presentFamilies, otherLineageGroups)
                if reason then
                    incompatible[#incompatible + 1] = {
                        id = id, name = gem.name, color = tonumber(effect.color) or 0,
                        tier = type(gem.Tier) == "number" and gem.Tier or nil,
                        lineage = not not effect.isLineage, reason = reason,
                    }
                else
                    local spec = B.effect_buff_spec(effect)
                    local meta = B.gem_buff_meta(gem, effect)
                    local candItems, seenItemKey, seenCond = {}, {}, {}
                    for _, c in ipairs(spec.player) do
                        local def = lookup.condition[c]
                        local key = def and def.var or nil
                        local uid = key and ("key:" .. key) or ("player:" .. c)
                        if not seenCond[uid] then
                            seenCond[uid] = true
                            if key then seenItemKey[key] = true end
                            candItems[#candItems + 1] = {actor = "player", cond = c, key = key, label = key and key_label(key) or c}
                        end
                    end
                    for _, c in ipairs(spec.enemy) do
                        local def = lookup.enemyCondition[c]
                        local key = def and def.var or nil
                        local uid = key and ("key:" .. key) or ("enemy:" .. c)
                        if not seenCond[uid] then
                            seenCond[uid] = true
                            if key then seenItemKey[key] = true end
                            candItems[#candItems + 1] = {actor = "enemy", cond = c, key = key, label = key and key_label(key) or c}
                        end
                    end
                    if meta then
                        for _, key in ipairs(meta.keys) do
                            if not seenItemKey[key] then
                                seenItemKey[key] = true
                                candItems[#candItems + 1] = {key = key, label = key_label(key)}
                            end
                        end
                    end
                    local hasBuff = #candItems > 0
                    local buffApplied = false
                    local buffBlocked = nil
                    local buffKeys = meta and meta.keys or nil
                    local buffLabel = meta and meta.label or nil
                    local buffConflictNote = nil
                    group.gemList[index] = {
                        level = 1, quality = 0, count = 1, enabled = true,
                        enableGlobal1 = true, enableGlobal2 = true, gemId = id, nameSpec = gem.name,
                        skillId = gem.grantedEffectId, gemData = gem,
                        supportEffect = { grantedEffect = effect, gemData = gem, level = 1, quality = 0 },
                    }
                    relieve()
                    local ok, output
                    if buffsActive and hasBuff then
                        local possible, firstBlock = {}, nil
                        for _, it in ipairs(candItems) do
                            local itemOk, itemReason
                            if it.key then
                                itemOk, itemReason = B.is_config_key_possible(it.key, mainOutput, mainEnv)
                            elseif it.actor and it.cond then
                                itemOk, itemReason = B.is_condition_possible(it.actor, it.cond, mainOutput, mainEnv)
                            else
                                itemOk = true
                            end
                            if itemOk then possible[#possible + 1] = it
                            elseif not firstBlock then firstBlock = itemReason end
                        end
                        if #possible == 0 then
                            buffBlocked = firstBlock
                            local candFast = (not useFull or effect_affects_spirit(gem, effect)) and fastFull or fast
                            ok, output = pcall(calcFunc, nil, useFull, candFast)
                        else
                            local scenarios = B.consistent_buff_scenarios(possible)
                            local bestVal, bestOut, bestScen = nil, nil, nil
                            for _, scen in ipairs(scenarios) do
                                local rawPlayerConds, configDelta, needsScenCalc = {}, {}, false
                                for _, it in ipairs(scen) do
                                    if it.key then
                                        local vc = lookup.varConditions[it.key]
                                        if it.actor == "enemy" or (vc and #vc.enemy > 0) or (vc and vc.hasExtraMods) or not it.cond then
                                            needsScenCalc = true
                                            configDelta[it.key] = true
                                        elseif it.cond then
                                            rawPlayerConds[#rawPlayerConds + 1] = it.cond
                                        end
                                        for _, conflictKey in ipairs(B.conflicting_config_keys(it.key)) do
                                            if savedConfigInput[conflictKey] then
                                                needsScenCalc = true
                                                configDelta[conflictKey] = false
                                            end
                                        end
                                    elseif it.actor == "player" and it.cond then
                                        rawPlayerConds[#rawPlayerConds + 1] = it.cond
                                    end
                                end
                                local evalCalc = needsScenCalc and get_scenario_calc(configDelta) or calcFunc
                                local override = (#rawPlayerConds > 0) and {conditions = rawPlayerConds} or nil
                                local scenFast = fastFull
                                local sOk, sOut = pcall(evalCalc, override, useFull, scenFast)
                                if sOk and sOut then
                                    local sVal = metric_value(sOut)
                                    if bestVal == nil or sVal > bestVal then
                                        bestVal, bestOut, bestScen = sVal, sOut, scen
                                    end
                                end
                            end
                            if bestOut then
                                ok, output = true, bestOut
                                buffApplied = true
                                if #scenarios > 1 and bestScen then
                                    local chosenKeys, chosenLabels, seenL = {}, {}, {}
                                    for _, it in ipairs(bestScen) do
                                        if it.key then chosenKeys[#chosenKeys + 1] = it.key end
                                        if it.label and not seenL[it.label] then
                                            seenL[it.label] = true
                                            chosenLabels[#chosenLabels + 1] = it.label
                                        end
                                    end
                                    if #chosenKeys > 0 then buffKeys = chosenKeys end
                                    if #chosenLabels > 0 then
                                        buffLabel = table.concat(chosenLabels, " / ")
                                        buffConflictNote = "Best non-conflicting state: " .. buffLabel
                                    end
                                end
                            else
                                ok = false
                            end
                        end
                    else
                        local candFast = (not useFull or effect_affects_spirit(gem, effect)) and fastFull or fast
                        ok, output = pcall(calcFunc, nil, useFull, candFast)
                    end
                    group.gemList[index] = replaced
                    group.displayGemList = displayGemList
                    if ok and output then
                        local value = metric_value(output)
                        local newReserved = unclamped_spirit_reserved(output)
                        local newSpiritTotal = type(output.Spirit) == "number" and output.Spirit or spiritTotal
                        local spiritReq
                        if newReserved ~= nil and reservedWithoutOutgoing ~= nil then
                            spiritReq = math.max(0, math.floor(newReserved - reservedWithoutOutgoing + 0.5))
                        elseif not effect_affects_spirit(gem, effect) then
                            spiritReq = 0
                        end
                        local spiritAvail = (newSpiritTotal ~= nil and reservedWithoutOutgoing ~= nil) and math.floor(newSpiritTotal - reservedWithoutOutgoing + 0.5) or nil
                        local spiritShortfall = (spiritReq and spiritReq > 0 and spiritAvail ~= nil and spiritReq > spiritAvail) and (spiritReq - spiritAvail) or nil
                        local color = tonumber(effect.color) or 0
                        local attrShortfall
                        if not ignoreAttr and (color == 1 or color == 2 or color == 3) and playerAttr[color] ~= nil then
                            local newCount = (colorCounts[color] or 0) + 1
                            local reqAttr = newCount * 5
                            local availAttr = math.floor(playerAttr[color])
                            if reqAttr > availAttr then
                                attrShortfall = {
                                    stat = attrName[color], required = reqAttr, available = availAttr,
                                    missing = reqAttr - availAttr, count = newCount,
                                }
                            end
                        end
                        local unmodeled = B.effect_has_unmodeled_stats(effect)
                        local standaloneDelta = value - emptyBase
                        local utility = (not unmodeled) and (math.abs(standaloneDelta) <= 1e-6)
                        local lvl1 = effect.levels and effect.levels[1] or nil
                        local costMult = lvl1 and (tonumber(lvl1.manaMultiplier) or tonumber(lvl1.reservationMultiplier)) or nil
                        rows[#rows + 1] = {
                            id = id, name = gem.name, lineage = not not effect.isLineage, legacy = not not effect.legacy,
                            color = color, level = 1, tier = type(gem.Tier) == "number" and gem.Tier or nil,
                            cost_multiplier = costMult,
                            value = value, delta = value - base, standalone_delta = standaloneDelta,
                            utility = utility, unmodeled = unmodeled,
                            has_buff = hasBuff or nil,
                            buff_applied = buffApplied or nil,
                            buff_keys = buffKeys, buff_label = buffLabel,
                            buff_blocked = buffBlocked,
                            buff_conflict_note = buffConflictNote,
                            spirit_required = spiritReq, spirit_available = spiritAvail, spirit_shortfall = spiritShortfall,
                            attr_shortfall = attrShortfall,
                            assumes_requirements_met = not not (spiritShortfall or attrShortfall),
                            -- Supports that grant their own skill add that skill's damage to Full DPS.
                            grants_skill = gem.additionalGrantedEffectId1 ~= nil or (gem.tags and gem.tags.grants_active_skill == true) or nil,
                        }
                    end
                end
            end
        end
        calcCache = nil
        if configDirty then collectgarbage("collect") end
        table.sort(rows, function(a, b)
            if a.delta == b.delta then return a.name < b.name end
            return a.delta > b.delta
        end)
        table.sort(incompatible, function(a, b) return a.name < b.name end)
        return {
            group = groupIndex, metric = metric, replace = replaceIndex, replaced_name = replacedName,
            buffs_active = buffsActive == true,
            base = base, spirit_total = spiritTotal, spirit_available = spiritAvailable,
            socket_limit_reached = replaceIndex == nil and supportCount >= 5 or false,
            rows = rows, incompatible = incompatible,
        }
    end)
    restore_all()
    if not okBody then error(bodyResult) end
    return bodyResult
end

local function active_replace_preview(groupIndex, gemIndex, candidateId)
    local tab = build.skillsTab
    local group = tab.socketGroupList[groupIndex]
    local old = group and gemIndex and group.gemList[gemIndex] or nil
    local gem = candidateId and build.data.gems[candidateId] or nil
    if not group or group.source ~= nil or not old then error("Scenario: the selected gem is unavailable") end
    if not B.permitted_gem(gem) or gem.grantedEffect.support then error("Scenario: choose an active skill gem") end
    local initialOut = build.calcsTab.mainOutput or {}
    local useFull = group.includeInFullDPS and type(initialOut.FullDPS) == "number" and initialOut.FullDPS > 0
    local metric = useFull and "FullDPS" or "CombinedDPS"
    local saved = snapshot()
    local ok, result = pcall(function()
        if not useFull and groupIndex ~= build.mainSocketGroup then
            build.mainSocketGroup = groupIndex
            recalc()
        end
        local baseOut = build.calcsTab.mainOutput or {}
        local readMetric = metric_reader(baseOut, metric)
        local baseVal = readMetric(baseOut)
        local baseSpiritTotal = type(baseOut.Spirit) == "number" and baseOut.Spirit or nil
        local baseSpiritReserved = unclamped_spirit_reserved(baseOut)

        -- Measure Spirit freed if outgoing active gem were removed
        local spiritWithout = baseSpiritReserved
        if baseSpiritReserved ~= nil then
            local removed = table.remove(group.gemList, gemIndex)
            tab:ProcessSocketGroup(group)
            recalc()
            local outWithout = build.calcsTab.mainOutput or {}
            local resWithout = unclamped_spirit_reserved(outWithout)
            if resWithout ~= nil then spiritWithout = resWithout end
            table.insert(group.gemList, gemIndex, removed)
            tab:ProcessSocketGroup(group)
        end

        local rawLevel = tonumber(old.level) or tab:ProcessGemLevel(gem)
        local rawQuality = tonumber(old.quality) or (tab.defaultGemQuality or 0)
        local level, quality = B.normalize_gem_numbers(gem, gem.grantedEffect, rawLevel, rawQuality)
        group.gemList[gemIndex] = {
            gemId = candidateId, nameSpec = gem.name, level = level, quality = quality,
            enabled = old.enabled ~= false, enableGlobal1 = old.enableGlobal1 ~= false, enableGlobal2 = old.enableGlobal2 ~= false,
            count = old.count or 1, corruptLevel = 0, corrupted = false,
        }
        tab:ProcessSocketGroup(group)
        recalc()
        local newOut = build.calcsTab.mainOutput or {}
        local newEnv = build.calcsTab.mainEnv or {}
        local modDB = newEnv.modDB
        local ignoreAttr = modDB and modDB:Flag(nil, "IgnoreAttributeRequirements") or false
        local highestAttr = modDB and modDB:Flag(nil, "GemAttributeRequirementsSatisfiedByHighestAttribute") or false
        local strForMelee = modDB and modDB:Flag(nil, "StrengthSatisfiesMeleeWeaponsAndSkills") or false
        local reqMultGem = B.gem_requirement_multiplier(modDB)
        local newGem = group.gemList[gemIndex]
        local skillsList = ensure_skills_list_for_group(tab, groupIndex)
        local disableReason
        for _, active in ipairs(skillsList) do
            if active.activeEffect and active.activeEffect.srcInstance == newGem and active.disableReason then
                disableReason = B.plain(active.disableReason)
                break
            end
        end
        local compatibleSupports, incompatibleSupports = {}, {}
        for i, sGem in ipairs(group.gemList) do
            if i ~= gemIndex then
                local sData = sGem.gemData or (sGem.gemId and build.data.gems[sGem.gemId])
                local sEff = (sData and sData.grantedEffect) or sGem.grantedEffect
                if sEff and sEff.support then
                    local okSup = false
                    for _, active in ipairs(skillsList) do
                        if calcLib.canGrantedEffectSupportActiveSkill(sEff, active) then okSup = true; break end
                    end
                    local sName = B.plain(sGem.nameSpec or (sData and sData.name) or "Support")
                    if okSup then
                        compatibleSupports[#compatibleSupports + 1] = { index = i, name = sName }
                    else
                        local reason = support_incompatibility_reason(
                            { id = sGem.gemId or sName, name = sName, grantedEffect = sEff },
                            sEff, group, skillsList, i, {}, {}, {}
                        ) or ("Incompatible with " .. gem.name)
                        incompatibleSupports[#incompatibleSupports + 1] = { index = i, name = sName, reason = reason }
                    end
                end
            end
        end
        local newSpiritTotal = type(newOut.Spirit) == "number" and newOut.Spirit or baseSpiritTotal
        local newSpiritReserved = unclamped_spirit_reserved(newOut)
        local spiritReq = (newSpiritReserved ~= nil and spiritWithout ~= nil) and math.max(0, math.floor(newSpiritReserved - spiritWithout + 0.5)) or nil
        local spiritAvail = (newSpiritTotal ~= nil and spiritWithout ~= nil) and math.floor(newSpiritTotal - spiritWithout + 0.5) or nil
        local spiritShort = (spiritReq and spiritReq > 0 and spiritAvail ~= nil and spiritReq > spiritAvail) and (spiritReq - spiritAvail) or nil
        local reqLevel = (newGem.reqLevel and newGem.reqLevel > 0) and math.floor(newGem.reqLevel) or 0
        local reqStr = (newGem.reqStr and newGem.reqStr > 0 and not ignoreAttr) and math.floor(newGem.reqStr * reqMultGem) or 0
        local reqDex = (newGem.reqDex and newGem.reqDex > 0 and not ignoreAttr) and math.floor(newGem.reqDex * reqMultGem) or 0
        local reqInt = (newGem.reqInt and newGem.reqInt > 0 and not ignoreAttr) and math.floor(newGem.reqInt * reqMultGem) or 0
        local levelShort = reqLevel > (build.characterLevel or 1) and (reqLevel - (build.characterLevel or 1)) or nil
        local shortfalls = {}
        if spiritShort then
            shortfalls[#shortfalls + 1] = { kind = "spirit", required = spiritReq, available = spiritAvail, missing = spiritShort }
        end
        local isMelee = not not (gem.tags and gem.tags.melee)
        local maxPlayerAttr = nil
        if type(newOut.Str) == "number" and type(newOut.Dex) == "number" and type(newOut.Int) == "number" then
            maxPlayerAttr = math.max(newOut.Str, newOut.Dex, newOut.Int)
        end
        for _, pair in ipairs({ {"Strength", reqStr, newOut.Str}, {"Dexterity", reqDex, newOut.Dex}, {"Intelligence", reqInt, newOut.Int} }) do
            if pair[2] > 0 and type(pair[3]) == "number" then
                local effectiveAvail = pair[3]
                if highestAttr and maxPlayerAttr ~= nil then effectiveAvail = math.max(effectiveAvail, maxPlayerAttr) end
                if strForMelee and isMelee and type(newOut.Str) == "number" then effectiveAvail = math.max(effectiveAvail, newOut.Str) end
                if pair[2] > math.floor(effectiveAvail) then
                    shortfalls[#shortfalls + 1] = { kind = "attr", stat = pair[1], required = pair[2], available = math.floor(effectiveAvail), missing = pair[2] - math.floor(effectiveAvail) }
                end
            end
        end
        if levelShort then
            shortfalls[#shortfalls + 1] = { kind = "level", required = reqLevel, available = build.characterLevel or 1, missing = levelShort }
        end
        local newVal = readMetric(newOut)
        return {
            group = groupIndex, index = gemIndex,
            candidate = {
                id = candidateId, name = gem.name, color = tonumber(gem.grantedEffect.color) or 0,
                level = level, quality = quality, max_level = tonumber(gem.naturalMaxLevel) or 1,
                has_quality = B.gem_has_quality(gem, gem.grantedEffect),
                req_level = reqLevel > 0 and reqLevel or nil,
                req_str = reqStr > 0 and reqStr or nil,
                req_dex = reqDex > 0 and reqDex or nil,
                req_int = reqInt > 0 and reqInt or nil,
                disable_reason = disableReason,
                spirit_required = spiritReq, spirit_available = spiritAvail, spirit_shortfall = spiritShort,
            },
            compatible_supports = compatibleSupports,
            incompatible_supports = incompatibleSupports,
            metric = metric,
            base_dps = baseVal, new_dps = newVal, delta_dps = newVal - baseVal,
            shortfalls = shortfalls,
            assumes_requirements_met = #shortfalls > 0,
        }
    end)
    reload(saved)
    if not ok then error(result) end
    return result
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
                contains_socket = node.containJewelSocket and true or nil,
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
        if sync_level() then B.recalculate() end
    end
    ensure_output()
    if request.base and request.base ~= "" and request.base ~= request.xml then
        -- A draft keeps its saved original for "change from original".
        local current = snapshot()
        reload(request.base)
        if sync_level() then B.recalculate() end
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
    local ok, failure = pcall(function()
        reload(entry.xml)
        if sync_level() then B.recalculate() end
    end)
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

local function undo_to(steps)
    local count = math.floor(tonumber(steps) or 0)
    if count < 1 or count > #history.undo then error("Scenario: undo target out of range") end
    if count == 1 then return step(history.undo, history.redo) end
    local before = headline()
    local current = snapshot()
    local popped = {}
    for i = 1, count do
        popped[i] = table.remove(history.undo)
    end
    local targetEntry = popped[count]
    local ok, failure = pcall(function()
        reload(targetEntry.xml)
        if sync_level() then B.recalculate() end
    end)
    if not ok then
        for i = count, 1, -1 do
            table.insert(history.undo, popped[i])
        end
        reload(current)
        error(failure)
    end
    local nextXml = current
    for i = 1, count do
        table.insert(history.redo, {label = popped[i].label, xml = nextXml})
        nextXml = popped[i].xml
    end
    local result = state(true)
    result.before = before
    result.label = targetEntry.label
    result.xml = targetEntry.xml
    result.clean = is_clean(targetEntry.xml)
    return result
end

local handlers = {
    open = open,
    apply = apply,
    preview = function(request) return preview(request.op) end,
    undo = function() return step(history.undo, history.redo) end,
    undo_to = function(request) return undo_to(request.steps) end,
    redo = function() return step(history.redo, history.undo) end,
    report = function(request) return state(request.full ~= false) end,
    save = function() return {xml = snapshot()} end,
    mark_saved = function()
        local cur = snapshot()
        history.original = headline()
        history.clean = canonical(cur)
        return state(false)
    end,
    node_power = function(request) return node_power(request.metric) end,
    gem_power = function(request)
        return gem_power(tonumber(request.group), request.metric or "FullDPS",
            request.replace and tonumber(request.replace) or nil, request.buffs_active == true)
    end,
    gem_info = gem_info,
    active_replace_preview = function(request) return active_replace_preview(tonumber(request.group), tonumber(request.index), request.id) end,
    geometry = geometry,
    notes = function() return {text = build.notesTab.controls.edit.buf or ""} end,
    -- Whether changing to a class keeps the tree: no passives, or a tree that already reaches it.
    class_check = function(request)
        local id = build.spec.tree.classNameMap[request.class]
        if id == nil then error("Scenario: unknown character class") end
        local used = build.spec:CountAllocNodes()
        return {passives = used, connected = used == 0 or id == build.spec.curClassId or build.spec:IsClassConnected(id)}
    end,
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
