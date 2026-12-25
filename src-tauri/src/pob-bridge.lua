-- PoB2 v0.25.0 headless adapter. The Lua engine and game tables are upstream.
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
    "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "SpiritReserved", "SpiritUnreserved",
    "EffectiveMovementSpeedMod"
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

local function custom_mods()
    local tab = build.configTab
    return tab.configSets[tab.activeConfigSetId].customModsList or {}
end

local function custom_mod_key(index)
    return index == 1 and "customMods" or "customMods:" .. index
end

local function assumptions()
    local result = {}
    for key, value in pairs(build.configTab.input) do
        if value ~= false and value ~= "" and (type(value) == "boolean" or type(value) == "number" or type(value) == "string") then
            result[key] = value
        end
    end
    for index, block in ipairs(custom_mods()) do
        if block.text and block.text ~= "" then
            result[custom_mod_key(index)] = block.text
            if block.enabled == false then result["customModsEnabled:" .. index] = false end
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

local structuralConditions = {
    Combat = true, Effective = true, Buffed = true, WeaponSet1 = true, WeaponSet2 = true, WeaponSet3 = true,
    CannotConsumeCharges = true, CommandableSkill = true, MainHandAttack = true, OffHandAttack = true,
    RareOrUnique = true, Unique = true, NormalOrMagic = true, PhysicalDamageOnly = true,
    UsingBow = true, UsingSword = true, UsingAxe = true, UsingMace = true, UsingClaw = true,
    UsingDagger = true, UsingStaff = true, UsingWand = true, UsingCrossbow = true, UsingQuarterstaff = true,
    UsingSpear = true, UsingFlail = true, DualWielding = true, UsingShield = true,
}

local playerConditionConflicts = {
    FullLife = {"LowLife", "EnemyHigherLifePercent"},
    LowLife = {"FullLife"},
    EnemyHigherLifePercent = {"FullLife"},
    FullEnergyShield = {"LowEnergyShield"},
    LowEnergyShield = {"FullEnergyShield"},
    FullMana = {"LowMana"},
    LowMana = {"FullMana"},
    Moving = {"Stationary"},
    Moved2m = {"Stationary"},
    Stationary = {"Moving", "Moved2m"},
    BladestormInBloodstorm = {"BladestormInSandstorm"},
    BladestormInSandstorm = {"BladestormInBloodstorm"},
    AviansMightActive = {"AviansFlightActive"},
    AviansFlightActive = {"AviansMightActive"},
    CatsStealthActive = {"CatsAgilityActive"},
    CatsAgilityActive = {"CatsStealthActive"},
}

local enemyConditionConflicts = {
    FullLife = {"LowLife"},
    LowLife = {"FullLife"},
    Moving = {"Immobilised", "Frozen", "Pinned", "HeavyStunned", "Electrocuted"},
    Immobilised = {"Moving"},
    Frozen = {"Moving"},
    Pinned = {"Moving"},
    HeavyStunned = {"Moving"},
    Electrocuted = {"Moving"},
    FullEnergyShield = {"LowEnergyShield"},
    LowEnergyShield = {"FullEnergyShield"},
}

local configKeyConflicts = {
    conditionFullLife = {"conditionLowLife", "clashCondition"},
    conditionLowLife = {"conditionFullLife"},
    clashCondition = {"conditionFullLife"},
    conditionFullEnergyShield = {"conditionLowEnergyShield"},
    conditionLowEnergyShield = {"conditionFullEnergyShield"},
    conditionFullMana = {"conditionLowMana"},
    conditionLowMana = {"conditionFullMana"},
    conditionMoving = {"conditionStationary"},
    momentumDamage = {"conditionStationary"},
    conditionStationary = {"conditionMoving", "momentumDamage"},
    conditionEnemyFullLife = {"conditionEnemyLowLife"},
    conditionEnemyLowLife = {"conditionEnemyFullLife"},
    conditionEnemyMoving = {
        "conditionEnemyImmobilised", "conditionEnemyFrozen",
        "conditionEnemyPinned", "conditionEnemyHeavyStunned", "conditionEnemyElectrocuted",
    },
    conditionEnemyImmobilised = {"conditionEnemyMoving"},
    conditionEnemyFrozen = {"conditionEnemyMoving"},
    conditionEnemyPinned = {"conditionEnemyMoving"},
    conditionEnemyHeavyStunned = {"conditionEnemyMoving"},
    conditionEnemyElectrocuted = {"conditionEnemyMoving"},
    bladestormInBloodstorm = {"bladestormInSandstorm"},
    bladestormInSandstorm = {"bladestormInBloodstorm"},
    conditionAviansMight = {"conditionAviansFlight"},
    conditionAviansFlight = {"conditionAviansMight"},
    conditionCatsStealth = {"conditionCatsAgility"},
    conditionCatsAgility = {"conditionCatsStealth"},
}

local function conflicting_config_keys(key)
    return configKeyConflicts[key] or {}
end

local buffSpecByEffect = setmetatable({}, {__mode = "k"})
local function effect_buff_spec(effect)
    if not effect then return {player = {}, enemy = {}} end
    if buffSpecByEffect[effect] then return buffSpecByEffect[effect] end

    local foundPlayer, foundEnemy, visited = {}, {}, {}
    local playerList, enemyList = {}, {}
    local function add_cond(actor, var)
        if type(var) ~= "string" or structuralConditions[var] then return end
        if actor == "enemy" then
            if not foundEnemy[var] then
                foundEnemy[var] = true
                enemyList[#enemyList + 1] = var
            end
        elseif not foundPlayer[var] then
            foundPlayer[var] = true
            playerList[#playerList + 1] = var
        end
    end
    local function scan(entry)
        if type(entry) ~= "table" or visited[entry] then return end
        visited[entry] = true
        if not entry.neg and (entry.type == "Condition" or entry.type == "ActorCondition") then
            local actor = (entry.type == "ActorCondition" and entry.actor == "enemy") and "enemy" or "player"
            if entry.type == "Condition" or entry.actor == nil or entry.actor == "player" or entry.actor == "enemy" then
                add_cond(actor, entry.var)
                if type(entry.varList) == "table" then
                    for _, v in ipairs(entry.varList) do add_cond(actor, v) end
                end
            end
        end
        for _, value in pairs(entry) do scan(value) end
    end
    local sharedMap = build and build.data and build.data.skillStatMap or {}
    local function scan_effect(eff)
        if type(eff) ~= "table" then return end
        scan(eff.statMap)
        local effMap = eff.statMap or {}
        for _, statSet in ipairs(eff.statSets or {}) do
            scan(statSet.statMap)
            local setMap = statSet.statMap or {}
            for _, statName in ipairs(statSet.stats or {}) do
                if not setMap[statName] and not effMap[statName] and sharedMap[statName] then
                    scan(sharedMap[statName])
                end
            end
            for _, row in ipairs(statSet.constantStats or {}) do
                local statName = type(row) == "table" and row[1] or nil
                if statName and not setMap[statName] and not effMap[statName] and sharedMap[statName] then
                    scan(sharedMap[statName])
                end
            end
        end
    end
    scan_effect(effect)
    for _, extra in ipairs(effect.additionalGrantedEffects or {}) do scan_effect(extra) end
    table.sort(playerList)
    table.sort(enemyList)
    local spec = {player = playerList, enemy = enemyList}
    buffSpecByEffect[effect] = spec
    return spec
end

local function effect_buff_conditions(effect)
    return effect_buff_spec(effect).player
end

local function as_list(value)
    if type(value) == "table" then return value end
    if type(value) == "string" then return {value} end
    return {}
end

local buffConfig
local function buff_config()
    if buffConfig then return buffConfig end
    local lookup = {condition = {}, enemyCondition = {}, skill = {}, family = {}, byVar = {}, varConditions = {}}
    local function add_options(index, names, def)
        for _, name in ipairs(as_list(names)) do
            index[name] = index[name] or {}
            table.insert(index[name], def)
        end
    end
    local function add_var_cond(var, actor, cond)
        local entry = lookup.varConditions[var]
        if not entry then
            entry = {player = {}, enemy = {}, hasExtraMods = false}
            lookup.varConditions[var] = entry
        end
        local list = actor == "enemy" and entry.enemy or entry.player
        for _, existing in ipairs(list) do if existing == cond then return end end
        list[#list + 1] = cond
    end
    for _, def in ipairs(config_definitions()) do
        if def.var and def.label then
            if def.type == "check" then
                lookup.byVar[def.var] = def
                for _, condition in ipairs(as_list(def.ifCond)) do
                    lookup.condition[condition] = lookup.condition[condition] or def
                    add_var_cond(def.var, "player", condition)
                end
                for _, condition in ipairs(as_list(def.ifEnemyCond)) do
                    lookup.enemyCondition[condition] = lookup.enemyCondition[condition] or def
                    add_var_cond(def.var, "enemy", condition)
                end
                add_options(lookup.skill, def.ifSkill, def)
                add_options(lookup.family, def.ifGemFamily, def)
            elseif def.var == "conditionStationary" then
                lookup.byVar[def.var] = def
                add_var_cond(def.var, "player", "Stationary")
            end
        end
    end
    for _, def in ipairs(config_definitions()) do
        if def.type == "check" and def.var and def.label and def.apply then
            local emittedPlayer, emittedEnemy, extra = {}, {}, false
            local function make_recorder(bucket)
                local function record(_, name, kind, value)
                    local condition = kind == "FLAG" and value == true and type(name) == "string" and name:match("^Condition:(.+)$")
                    if condition then bucket[#bucket + 1] = condition else extra = true end
                end
                return {NewMod = record, ReplaceMod = record}
            end
            local ok = pcall(def.apply, true, make_recorder(emittedPlayer), make_recorder(emittedEnemy))
            if ok then
                for _, condition in ipairs(emittedPlayer) do
                    lookup.condition[condition] = lookup.condition[condition] or def
                    add_var_cond(def.var, "player", condition)
                end
                for _, condition in ipairs(emittedEnemy) do
                    lookup.enemyCondition[condition] = lookup.enemyCondition[condition] or def
                    add_var_cond(def.var, "enemy", condition)
                end
                if extra and lookup.varConditions[def.var] then
                    lookup.varConditions[def.var].hasExtraMods = true
                end
            end
        end
    end
    buffConfig = lookup
    return lookup
end

local function is_condition_possible(actor, cond, output, env)
    output = output or {}
    if actor == "player" then
        if cond == "LowLife" and output.ChaosInoculation then
            return false, "Chaos Inoculation keeps you on Full Life"
        end
        if cond == "EnemyHigherLifePercent" and output.ChaosInoculation then
            return false, "Chaos Inoculation keeps you on Full Life"
        end
        if cond == "FullLife" then
            local life = tonumber(output.Life) or 0
            local reserved = tonumber(output.LifeReserved) or 0
            local unresPct = tonumber(output.LifeUnreservedPercent) or 100
            local fullPct = tonumber(output.FullLifePercentage) or 100
            if life > 0 and reserved > 0 and unresPct < fullPct then
                return false, "Life reservation prevents Full Life"
            end
        end
        if cond == "FullEnergyShield" or cond == "LowEnergyShield" or cond == "HaveEnergyShield" or cond == "LeechingEnergyShield" then
            if (tonumber(output.EnergyShield) or 0) <= 0 then
                return false, "Build has no Energy Shield"
            end
            if cond == "FullEnergyShield" and (tonumber(output.EnergyShieldReserved) or 0) > 0 then
                return false, "Energy Shield reservation prevents Full ES"
            end
        end
        if cond == "FullMana" or cond == "LowMana" or cond == "LeechingMana" then
            if (tonumber(output.Mana) or 0) <= 0 then
                return false, "Build has no Mana"
            end
            if cond == "FullMana" and (tonumber(output.ManaReserved) or 0) > 0 then
                return false, "Mana reservation prevents Full Mana"
            end
        end
    end
    return true, nil
end

local function is_config_key_possible(key, output, env)
    local lookup = buff_config()
    local vc = lookup.varConditions[key]
    if not vc then return true, nil end
    for _, cond in ipairs(vc.player or {}) do
        local ok, reason = is_condition_possible("player", cond, output, env)
        if not ok then return false, reason end
    end
    for _, cond in ipairs(vc.enemy or {}) do
        local ok, reason = is_condition_possible("enemy", cond, output, env)
        if not ok then return false, reason end
    end
    return true, nil
end

local function items_conflict(a, b)
    if a == b then return false end
    if a.key and b.key then
        for _, c in ipairs(configKeyConflicts[a.key] or {}) do
            if c == b.key then return true end
        end
    end
    if a.actor == "player" and b.actor == "player" and a.cond and b.cond then
        for _, c in ipairs(playerConditionConflicts[a.cond] or {}) do
            if c == b.cond then return true end
        end
    elseif a.actor == "enemy" and b.actor == "enemy" and a.cond and b.cond then
        for _, c in ipairs(enemyConditionConflicts[a.cond] or {}) do
            if c == b.cond then return true end
        end
    end
    -- Cross-check config conditions when one side comes from a key (e.g. clashCondition) and another from cond
    local lookup = buff_config()
    local function conds_of(item)
        if item.actor and item.cond then return {[item.actor .. ":" .. item.cond] = true} end
        local vc = item.key and lookup.varConditions[item.key]
        if not vc then return {} end
        local res = {}
        for _, c in ipairs(vc.player or {}) do res["player:" .. c] = true end
        for _, c in ipairs(vc.enemy or {}) do res["enemy:" .. c] = true end
        return res
    end
    local ca, cb = conds_of(a), conds_of(b)
    for k in pairs(ca) do
        local actor, cname = k:match("^(%a+):(.+)$")
        local tbl = actor == "enemy" and enemyConditionConflicts or playerConditionConflicts
        for _, conflict in ipairs(tbl[cname] or {}) do
            if cb[actor .. ":" .. conflict] then return true end
        end
    end
    return false
end

-- Enumerate maximal consistent (conflict-free) buff scenarios from candidate items.
local function consistent_buff_scenarios(items)
    if not items or #items == 0 then return {{}} end
    local independent, conflicting = {}, {}
    for i = 1, #items do
        local hasEdge = false
        for j = 1, #items do
            if i ~= j and items_conflict(items[i], items[j]) then
                hasEdge = true
                break
            end
        end
        if hasEdge then conflicting[#conflicting + 1] = items[i]
        else independent[#independent + 1] = items[i] end
    end
    if #conflicting == 0 then return {independent} end

    local results = {}
    local function can_add(chosen, cand)
        for _, existing in ipairs(chosen) do
            if items_conflict(existing, cand) then return false end
        end
        return true
    end
    local function is_maximal(chosen)
        for _, cand in ipairs(conflicting) do
            local present = false
            for _, existing in ipairs(chosen) do
                if existing == cand then present = true; break end
            end
            if not present and can_add(chosen, cand) then return false end
        end
        return true
    end
    local function backtrack(idx, chosen)
        if #results >= 16 then return end
        if idx > #conflicting then
            if #chosen > 0 and is_maximal(chosen) then
                local merged = {}
                for _, it in ipairs(independent) do merged[#merged + 1] = it end
                for _, it in ipairs(chosen) do merged[#merged + 1] = it end
                results[#results + 1] = merged
            end
            return
        end
        local cand = conflicting[idx]
        if can_add(chosen, cand) then
            chosen[#chosen + 1] = cand
            backtrack(idx + 1, chosen)
            chosen[#chosen] = nil
        end
        backtrack(idx + 1, chosen)
    end
    backtrack(1, {})
    if #results == 0 then return {independent} end
    return results
end

local function gem_buff_meta(gemData, effect)
    local lookup = buff_config()
    local keys, labels, seen = {}, {}, {}
    local function add(def)
        if def and not seen[def.var] then
            seen[def.var] = true
            keys[#keys + 1] = def.var
            labels[#labels + 1] = plain(def.label):gsub("^%s+", ""):gsub("[%s?:]+$", "")
        end
    end
    local function add_matching(index, value)
        for _, name in ipairs(as_list(value)) do
            for _, def in ipairs(index[name] or {}) do add(def) end
        end
    end
    local spec = effect_buff_spec(effect)
    for _, condition in ipairs(spec.player) do add(lookup.condition[condition]) end
    for _, condition in ipairs(spec.enemy) do add(lookup.enemyCondition[condition]) end
    if effect then
        add_matching(lookup.skill, effect.name)
        add_matching(lookup.family, effect.gemFamily)
    end
    if gemData then
        add_matching(lookup.skill, gemData.name)
        add_matching(lookup.family, gemData.gemFamily)
    end
    if #keys > 0 then return {keys = keys, label = table.concat(labels, " / ")} end
end

local function gem_buff_active(meta)
    local items = {}
    for _, key in ipairs(meta.keys) do items[#items + 1] = {key = key} end
    local scenarios = consistent_buff_scenarios(items)
    for _, scen in ipairs(scenarios) do
        if #scen > 0 then
            local allOn = true
            for _, item in ipairs(scen) do
                if not build.configTab.input[item.key] then allOn = false; break end
            end
            if allOn then return true end
        end
    end
    return false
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
    for index, block in ipairs(custom_mods()) do
        local title = plain(block.title)
        local label = (title == "" or title == "Default") and
            ("Custom Modifiers" .. (index == 1 and "" or " " .. index)) or title
        rows[#rows + 1] = {key = custom_mod_key(index), label = label, section = "Custom Modifiers",
            kind = "text", value = block.text ~= "" and block.text or nil}
        rows[#rows + 1] = {key = "customModsEnabled:" .. index, label = "Enable " .. label, section = "Custom Modifiers",
            kind = "check", value = block.enabled ~= false, default = true}
    end
    return rows
end

local function edit_custom_mod(change)
    local textIndex = change.key == "customMods" and 1 or tonumber(change.key:match("^customMods:(%d+)$"))
    local enabledIndex = tonumber(change.key:match("^customModsEnabled:(%d+)$"))
    if not textIndex and not enabledIndex then return false end
    local block = custom_mods()[textIndex or enabledIndex]
    if not block then error("Scenario: unknown custom modifier group") end
    if textIndex then
        if change.value ~= nil and (type(change.value) ~= "string" or #change.value > 80000) then
            error("Scenario: invalid custom modifier text")
        end
        block.text = change.value or ""
    else
        if change.value ~= nil and type(change.value) ~= "boolean" then error("Scenario: invalid custom modifier state") end
        block.enabled = change.value ~= false
    end
    return true
end

local function edit_settings(changes)
    for _, edit in ipairs(changes) do
        if edit_custom_mod(edit) then goto next_edit end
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
        if value == true or (def.var == "conditionStationary" and type(value) == "number" and value > 0) then
            for _, conflict in ipairs(conflicting_config_keys(def.var)) do
                build.configTab.input[conflict] = nil
            end
        end
        ::next_edit::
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

local function weapon_set_count()
    local tab = build.itemsTab
    return (tab and tab.GetWeaponSetCount and tab:GetWeaponSetCount()) or 2
end

local function active_weapon_set()
    local itemSet = build.itemsTab and build.itemsTab.activeItemSet
    if not itemSet then return 1 end
    return tonumber(itemSet.weaponSet) or (itemSet.useSecondWeaponSet and 2 or 1)
end

local function group_weapon_set(group)
    local count = weapon_set_count()
    local enabledCount, single = 0, nil
    for set = 1, count do
        if group["set" .. set] ~= false then
            enabledCount = enabledCount + 1
            single = set
        end
    end
    if enabledCount == 1 then return single end
    return 0
end

local function skill_group_enabled(group, weaponSet)
    if weaponSet == nil then weaponSet = active_weapon_set() end
    return group["set" .. weaponSet] ~= false
end

local function slot_active(slot)
    local weaponSet = active_weapon_set()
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

local function effect_has_quality(effect)
    if not effect then return false end
    if type(effect.qualityStats) == "table" and next(effect.qualityStats) ~= nil then return true end
    if type(effect.altQualityStats) == "table" and next(effect.altQualityStats) ~= nil then return true end
    return false
end

local function gem_has_quality(gemData, grantedEffect)
    if effect_has_quality(grantedEffect) then return true end
    if gemData and type(gemData.additionalGrantedEffects) == "table" then
        for _, extra in ipairs(gemData.additionalGrantedEffects) do
            if effect_has_quality(extra) then return true end
        end
    end
    return false
end

local function effect_has_unmodeled_stats(effect)
    if not effect or type(effect.statSets) ~= "table" then return false end
    local sharedMap = build and build.data and build.data.skillStatMap or {}
    local statSet = effect.statSets[1]
    if not statSet then return false end
    local statMap = statSet.statMap or {}
    local total, unmodeled = 0, 0
    for _, stat in ipairs(statSet.stats or {}) do
        total = total + 1
        if not statMap[stat] and not sharedMap[stat] then unmodeled = unmodeled + 1 end
    end
    for _, row in ipairs(statSet.constantStats or {}) do
        local stat = type(row) == "table" and row[1] or nil
        if stat then
            total = total + 1
            if not statMap[stat] and not sharedMap[stat] then unmodeled = unmodeled + 1 end
        end
    end
    return total > 0 and unmodeled == total
end

local function gem_capabilities(data, effect, gem)
    local resolved = data ~= nil or effect ~= nil
    local support = not not (effect and effect.support)
    local fromItem = not not (gem and gem.fromItem) or not not (effect and effect.fromItem)
    local fromTree = not not (gem and gem.fromTree) or not not (effect and effect.fromTree)
    local maxLevel = 1
    if resolved and not support then
        local lvlCount = effect and type(effect.levels) == "table" and #effect.levels or 0
        local nat = data and tonumber(data.naturalMaxLevel) or nil
        if nat and nat > 0 then maxLevel = nat
        elseif lvlCount > 0 then maxLevel = lvlCount end
    end
    local canLevel = resolved and not support and not fromItem and not fromTree and maxLevel > 1
    local hasQuality = resolved and not support and gem_has_quality(data, effect)
    local canQuality = hasQuality and not fromItem and not fromTree
    local level
    if resolved then
        if support then level = 1
        else
            local rawLevel = gem and tonumber(gem.level) or nil
            if rawLevel and rawLevel >= 1 then level = math.floor(rawLevel) else level = maxLevel end
        end
    end
    local quality = 0
    if gem and tonumber(gem.quality) ~= nil then
        quality = math.max(0, math.min(100, math.floor(tonumber(gem.quality))))
    end
    return {
        resolved = resolved,
        support = support,
        max_level = maxLevel,
        can_level = canLevel,
        has_quality = hasQuality,
        can_quality = canQuality,
        from_item = fromItem,
        from_tree = fromTree,
        color = effect and tonumber(effect.color) or 0,
        lineage = not not (effect and effect.isLineage),
        level = level,
        quality = quality,
    }
end

local function source_slot_for(group)
    if not group or not group.sourceItem then return nil end
    local itemId = group.sourceItem.id
    if not itemId then return nil end
    for _, slot in ipairs(build.itemsTab.orderedSlots or {}) do
        if slot.selItemId == itemId and slot_active(slot) then
            return slot.slotName
        end
    end
    return group.slot
end

local function skill_warnings()
    local env = build and build.calcsTab and build.calcsTab.mainEnv or nil
    local output = build and build.calcsTab and build.calcsTab.mainOutput or {}
    local itemWarnings = env and env.itemWarnings or {}
    local modDB = env and env.modDB or nil
    local counts = { str = 0, dex = 0, int = 0 }
    for _, group in ipairs(build.skillsTab.socketGroupList or {}) do
        if group.enabled ~= false and group.gemList then
            for _, gem in ipairs(group.gemList) do
                local se = gem.supportEffect and gem.supportEffect.grantedEffect
                local data = gem.gemData or (gem.gemId and build.data.gems[gem.gemId])
                local eff = se or (data and data.grantedEffect) or gem.grantedEffect
                if gem.enabled ~= false and eff and eff.support and not eff.hidden then
                    if eff.color == 1 then counts.str = counts.str + 1
                    elseif eff.color == 2 then counts.dex = counts.dex + 1
                    elseif eff.color == 3 then counts.int = counts.int + 1 end
                end
            end
        end
    end
    local lineageNames = {}
    if type(itemWarnings.lineageSupportGemLimitWarning) == "table" then
        for _, entry in ipairs(itemWarnings.lineageSupportGemLimitWarning) do
            local label = type(entry) == "table" and (entry.gemName or entry[1]) or entry
            if label ~= nil and label ~= "" then
                lineageNames[#lineageNames + 1] = plain(label)
            end
        end
    end
    local socketWarn = {}
    if type(itemWarnings.socketLimitWarning) == "table" then
        for _, name in ipairs(itemWarnings.socketLimitWarning) do
            socketWarn[#socketWarn + 1] = plain(name)
        end
    end
    local spiritTotalVal = type(output.Spirit) == "number" and output.Spirit or nil
    local spiritUnreservedVal = type(output.SpiritUnreserved) == "number" and output.SpiritUnreserved or nil
    local spiritReservedVal = (spiritTotalVal ~= nil and spiritUnreservedVal ~= nil)
        and (spiritTotalVal - spiritUnreservedVal)
        or (type(output.SpiritReserved) == "number" and output.SpiritReserved or nil)
    return {
        support_counts = counts,
        socket_limit = #socketWarn > 0 and socketWarn or nil,
        group_count = not not itemWarnings.gemGroupCountWarning,
        lineage_limit = #lineageNames > 0 and lineageNames or nil,
        attr_flags = {
            ignore_attr_req = modDB and not not modDB:Flag(nil, "IgnoreAttributeRequirements") or false,
            highest_attr_for_gems = modDB and not not modDB:Flag(nil, "GemAttributeRequirementsSatisfiedByHighestAttribute") or false,
            str_for_melee = modDB and not not modDB:Flag(nil, "StrengthSatisfiesMeleeWeaponsAndSkills") or false,
        },
        spirit = {
            total = spiritTotalVal,
            reserved = spiritReservedVal,
            unreserved = spiritUnreservedVal,
        },
    }
end

-- Upstream CalcPerform: calcLib.mod over GlobalAttributeRequirements and
-- GlobalGemAttributeRequirements, so MORE/LESS modifiers ("no attribute requirements") count too.
local function gem_requirement_multiplier(modDB)
    if not modDB then return 1 end
    local ok, value = pcall(calcLib.mod, modDB, nil, "GlobalAttributeRequirements", "GlobalGemAttributeRequirements")
    if not ok or type(value) ~= "number" or value ~= value then return 1 end
    return math.max(0, value)
end

local function skills()
    local result, groups = {}, {}
    local env = build and build.calcsTab and build.calcsTab.mainEnv or nil
    local output = build and build.calcsTab and build.calcsTab.mainOutput or {}
    local modDB = env and env.modDB or nil
    local calcsMod = build and build.calcsTab and build.calcsTab.calcs or nil
    local reqMultGem = gem_requirement_multiplier(modDB)
    local activeDisableByGem = {}
    -- PoB2's own reservation per gem (CalcDefence stores it as SpiritReservedBase on each active
    -- skill: flat plus the rounded-up percentage), after supports, efficiency and multipliers.
    local activeSpiritByGem = {}
    for _, activeSkill in ipairs(env and env.player and env.player.activeSkillList or {}) do
        local src = activeSkill.activeEffect and activeSkill.activeEffect.srcInstance
        if src then
            if activeSkill.disableReason and not activeDisableByGem[src] then
                activeDisableByGem[src] = plain(activeSkill.disableReason)
            end
            local types = activeSkill.skillTypes or {}
            local data = activeSkill.skillData or {}
            if ((types[SkillType.HasReservation] or data.SupportedByAutoexertion) and not types[SkillType.ReservationBecomesCost]) or (types[SkillType.SummonsTotem] and modDB and modDB:Flag(nil, "AncestralBond")) then
                activeSpiritByGem[src] = (activeSpiritByGem[src] or 0) + (tonumber(data.SpiritReservedBase) or 0)
            end
        end
    end
    local fullDpsByName = {}
    for _, row in ipairs(type(output.SkillDPS) == "table" and output.SkillDPS or {}) do
        if type(row.dps) == "number" and row.dps > 0 and type(row.name) == "string" then
            local baseName = row.name:gsub(" %(Mirage%)$", "")
            fullDpsByName[baseName] = (fullDpsByName[baseName] or 0) + row.dps * (tonumber(row.count) or 1)
        end
    end
    local spiritItems = {}
    for index, group in ipairs(build.skillsTab.socketGroupList or {}) do
        local inSelectedSet = skill_group_enabled(group)
        local inMainSet = skill_group_enabled(group, env and env.weaponSet)
        local validity = build.skillsTab.weaponSetValidityCache and build.skillsTab.weaponSetValidityCache[group] or {}
        local granted = {}
        local groupDisable = nil
        local groupDps = nil
        for _, active in ipairs(group.displaySkillList or {}) do
            local effect = active.activeEffect and active.activeEffect.grantedEffect
            if effect and effect.name then granted[#granted + 1] = plain(effect.name) end
            if active.disableReason and not groupDisable then groupDisable = plain(active.disableReason) end
            if group.enabled ~= false and group.includeInFullDPS and calcsMod and calcsMod.getActiveSkillDisplayName then
                local okName, dispName = pcall(calcsMod.getActiveSkillDisplayName, active)
                if okName and type(dispName) == "string" and fullDpsByName[dispName] then
                    groupDps = (groupDps or 0) + fullDpsByName[dispName]
                end
            end
        end
        if groupDps == nil and index == build.mainSocketGroup and group.enabled ~= false and inMainSet then
            local mainDps = tonumber(output.CombinedDPS) or tonumber(output.TotalDPS)
            if mainDps and mainDps > 0 then groupDps = mainDps end
        end
        groups[#groups + 1] = {id = index, name = plain(group.displayLabel or group.label or group.gemList[1] and group.gemList[1].nameSpec or "Skill group"),
            enabled = group.enabled ~= false, active = index == build.mainSocketGroup, full_dps = not not group.includeInFullDPS,
            editable = group.source == nil, label = group.label or "", slot = group.slot, slot_enabled = inSelectedSet,
            weapon_set = group_weapon_set(group), weapon_set_locked = not not group.forcedBoth,
            weapon_set_1_valid = validity[1], weapon_set_2_valid = validity[2], weapon_set_3_valid = validity[3],
            source = group.source ~= nil and plain(group.sourceItem and (group.sourceItem.title or group.sourceItem.name)
                or group.sourceNode and (group.sourceNode.dn or group.sourceNode.name) or tostring(group.source)) or nil,
            source_slot = source_slot_for(group),
            disable_reason = groupDisable,
            dps = groupDps,
            skills = granted}
        for gemIndex, gem in ipairs(group.gemList) do
            local data = gem.gemData or (gem.gemId and build.data.gems[gem.gemId])
            local effect = (data and data.grantedEffect) or gem.grantedEffect or (gem.displayEffect and gem.displayEffect.grantedEffect)
            local cap = gem_capabilities(data, effect, gem)
            local lvlStats = effect and effect.levels and (effect.levels[cap.level or 1] or effect.levels[1]) or nil
            local spiritFlat = lvlStats and tonumber(lvlStats.spiritReservationFlat) or nil
            local costMult = lvlStats and (tonumber(lvlStats.manaMultiplier) or tonumber(lvlStats.reservationMultiplier)) or nil
            local resMult = lvlStats and tonumber(lvlStats.reservationMultiplier) or nil
            local reqLevel = (not cap.support and gem.reqLevel and gem.reqLevel > 0) and math.floor(gem.reqLevel) or nil
            local reqStr = (not cap.support and gem.reqStr and gem.reqStr > 0) and math.floor(gem.reqStr * reqMultGem) or nil
            local reqDex = (not cap.support and gem.reqDex and gem.reqDex > 0) and math.floor(gem.reqDex * reqMultGem) or nil
            local reqInt = (not cap.support and gem.reqInt and gem.reqInt > 0) and math.floor(gem.reqInt * reqMultGem) or nil
            local activeSupporting
            if cap.support and gem.enabled ~= false and group.enabled ~= false and #granted > 0 and gem.displayEffect then
                activeSupporting = gem.displayEffect.isSupporting ~= nil and next(gem.displayEffect.isSupporting) ~= nil
            end
            local superseded = not not (gem.displayEffect and gem.displayEffect.superseded)
            local gemName = gem.nameSpec or (data and data.name) or (effect and effect.name) or "Unknown gem"
            -- The calculated reservation wins; the gem's own flat cost stands in while the skill is not active.
            local spiritCost = activeSpiritByGem[gem]
            if spiritCost == nil or (spiritCost == 0 and group.enabled == false) then spiritCost = spiritFlat end
            if spiritCost == 0 then spiritCost = nil end
            if group.enabled ~= false and inMainSet and gem.enabled ~= false and activeSpiritByGem[gem] and activeSpiritByGem[gem] > 0 then
                spiritItems[#spiritItems + 1] = { group = index, index = gemIndex, name = gemName, spirit = activeSpiritByGem[gem] }
            end
            local skillParts
            if not cap.support and effect and type(effect.parts) == "table" and #effect.parts > 1 then
                skillParts = {}
                for partIdx, part in ipairs(effect.parts) do
                    skillParts[#skillParts + 1] = { index = partIdx, name = plain(part.name or ("Part " .. partIdx)) }
                end
            end
            local buff = gem_buff_meta(data, effect)
            local buffBlocked = nil
            if buff then
                local anyPossible, firstReason = false, nil
                for _, key in ipairs(buff.keys) do
                    local ok, reason = is_config_key_possible(key, output, env)
                    if ok then anyPossible = true; break
                    elseif not firstReason then firstReason = reason end
                end
                if not anyPossible then buffBlocked = firstReason end
            end
            table.insert(result, {
                group = index, index = gemIndex, name = gemName,
                level = cap.level, quality = cap.quality, enabled = gem.enabled ~= false, id = gem.gemId,
                count = (not cap.support and tonumber(gem.count) and tonumber(gem.count) > 1) and math.floor(tonumber(gem.count)) or (not cap.support and 1 or nil),
                skill_part = skillParts and (tonumber(gem.skillPart) or 1) or nil,
                skill_parts = skillParts,
                support = cap.support, resolved = cap.resolved, max_level = cap.max_level,
                can_level = cap.can_level, has_quality = cap.has_quality, can_quality = cap.can_quality,
                color = cap.color, lineage = cap.lineage,
                gem_family = effect and type(effect.gemFamily) == "table" and effect.gemFamily or nil,
                req_level = reqLevel, req_str = reqStr, req_dex = reqDex, req_int = reqInt,
                spirit_cost = spiritCost, reservation_mult = resMult, cost_mult = costMult,
                disable_reason = activeDisableByGem[gem] or (not cap.support and groupDisable or nil),
                active_supporting = activeSupporting, superseded = superseded,
                from_item = cap.from_item, from_tree = cap.from_tree,
                unmodeled = effect_has_unmodeled_stats(effect),
                buff_keys = buff and buff.keys, buff_label = buff and buff.label,
                buff_active = buff and gem_buff_active(buff),
                buff_blocked = buffBlocked,
                tier = data and type(data.Tier) == "number" and data.Tier or nil,
                error = gem.errMsg and plain(gem.errMsg) or nil,
            })
        end
    end
    return result, groups, spiritItems
end

local function permitted_gem(gem)
    return gem and type(gem.name) == "string" and gem.grantedEffect and not gem.grantedEffect.hideFromSideBar
end

local function gem_library()
    local result = {}
    for id, gem in pairs(build.data.gems) do
        if permitted_gem(gem) then
            local effect = gem.grantedEffect
            local support = not not effect.support
            local lvlStats = effect.levels and effect.levels[1] or nil
            local maxLevel = support and 1 or (tonumber(gem.naturalMaxLevel) or (effect.levels and #effect.levels) or 1)
            local tags = {}
            for k, v in pairs(gem.tags or {}) do
                if v == true and type(k) == "string" then tags[#tags + 1] = k end
            end
            table.sort(tags)
            result[#result + 1] = {
                id = id, name = gem.name, support = support,
                tier = type(gem.Tier) == "number" and gem.Tier or nil,
                max_level = maxLevel,
                has_quality = not support and gem_has_quality(gem, effect) or false,
                color = tonumber(effect.color) or 0,
                lineage = not not effect.isLineage,
                legacy = not not effect.legacy,
                gem_family = type(effect.gemFamily) == "table" and effect.gemFamily or nil,
                spirit_flat = lvlStats and tonumber(lvlStats.spiritReservationFlat) or nil,
                tags = #tags > 0 and tags or nil,
            }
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

local function normalize_gem_numbers(gemData, grantedEffect, rawLevel, rawQuality)
    local cap = gem_capabilities(gemData, grantedEffect, nil)
    if cap.support then
        return 1, 0
    end
    local level = tonumber(rawLevel) or cap.max_level
    level = math.max(1, math.min(40, math.floor(level)))
    if not cap.can_level and cap.max_level == 1 then
        level = 1
    end
    local quality = 0
    if cap.has_quality then
        quality = math.max(0, math.min(100, math.floor(tonumber(rawQuality) or 0)))
    end
    return level, quality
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
    local level, quality = normalize_gem_numbers(gem, gem.grantedEffect, change.level or tab:ProcessGemLevel(gem), change.quality)
    table.insert(group.gemList, {gemId = change.id, nameSpec = gem.name, level = level, quality = quality,
        enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1, corruptLevel = 0, corrupted = false})
    tab:ProcessSocketGroup(group)
end

local function passive_nodes(all)
    local result = {}
    local nodes = all and build.spec.nodes or build.spec.allocNodes
    local granted = build.calcsTab and build.calcsTab.mainEnv and build.calcsTab.mainEnv.grantedPassives or {}
    for id, node in pairs(nodes or {}) do
        if #result >= 9000 then error("The passive tree exceeds Lumina's display limit") end
        local edges = {}
        for _, other in ipairs(node.linkedId or {}) do
            if nodes[other] then edges[#edges + 1] = tostring(other) end
        end
        table.insert(result, {id = tostring(id), name = node.dn or node.name or tostring(id),
            x = type(node.x) == "number" and node.x or nil, y = type(node.y) == "number" and node.y or nil, edges = edges,
            kind = node.type, allocated = not not node.alloc, reachable = node.path ~= nil,
            ascendancy = node.ascendancyName,
            alloc_mode = (node.alloc and node.allocMode and node.allocMode ~= 0) and node.allocMode or nil,
            granted = (granted[id] and not node.alloc) and true or nil,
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

-- PoB2 keeps each maximum resistance local to CalcDefence. Its output has the capped value and
-- the missing part (max - final), so their sum is the maximum the sidebar and gauges cap at.
local function with_resist_caps(values)
    for _, elem in ipairs({"Fire", "Cold", "Lightning", "Chaos"}) do
        local final, missing = values[elem .. "Resist"], values["Missing" .. elem .. "Resist"]
        if values[elem .. "ResistMax"] == nil and type(final) == "number" and type(missing) == "number" then
            values[elem .. "ResistMax"] = final + missing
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
    local upgrade = new("Item"):Item(text)
    local slot = name and build.itemsTab.slots[name]
    if not upgrade or not upgrade.base or not slot_active(slot)
        or not build.itemsTab:IsItemValidForSlot(upgrade, name, build.itemsTab.activeItemSet) then
        error("The candidate does not fit that equipped slot in PoB2")
    end
    return upgrade, slot
end

local function passive_alloc_mode(node, requested)
    if (requested == 1 or requested == 2 or (requested == 3 and weapon_set_count() >= 3))
        and not node.ascendancyName and not node.containJewelSocket
        and node.type ~= "Keystone" and node.type ~= "Socket" and node.type ~= "ClassStart" and node.type ~= "AscendClassStart" then
        return requested
    end
    return 0
end

local function with_passive_alloc_mode(mode, fn)
    local spec = build.spec
    local previous = spec.allocMode
    spec.allocMode = mode
    local ok, result = pcall(fn)
    spec.allocMode = previous
    if not ok then error(result) end
    return result
end

local function mutate(change)
    if change.kind == "gem" then
        local group = build.skillsTab.socketGroupList[change.group]
        local gem = group and group.gemList[change.index]
        if not gem then error("Scenario: the selected gem is unavailable") end
        if group.source ~= nil then error("Scenario: item-granted skills cannot be edited here") end
        local data = gem.gemData or (gem.gemId and build.data.gems[gem.gemId])
        local effect = (data and data.grantedEffect) or gem.grantedEffect
        if data or effect then
            local level, quality = normalize_gem_numbers(data, effect, change.level or gem.level, change.quality ~= nil and change.quality or gem.quality)
            gem.level, gem.quality = level, quality
        end
        if change.enabled ~= nil then gem.enabled = change.enabled end
        if change.count ~= nil and not (effect and effect.support) then
            local count = tonumber(change.count)
            if count and count == count then gem.count = math.max(1, math.min(50, math.floor(count))) end
        end
        if change.skill_part ~= nil and effect and type(effect.parts) == "table" and #effect.parts > 1 then
            local part = tonumber(change.skill_part)
            if part and part == part then
                gem.skillPart = math.max(1, math.min(#effect.parts, math.floor(part)))
                gem.skillPartCalcs = gem.skillPart
            end
        end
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
            local mode = passive_alloc_mode(node, change.alloc_mode)
            if node.alloc then
                local switchAttribute = node.isAttribute and attribute
                local switchMode = change.alloc_mode ~= nil and mode ~= (node.allocMode or 0)
                if not (switchAttribute or switchMode) then error("Scenario: that passive is already allocated") end
                if switchAttribute then build.spec:SwitchAttributeNode(node.id, attribute) end
                if switchMode then
                    local beforeCount = 0
                    for _ in pairs(build.spec.allocNodes or {}) do beforeCount = beforeCount + 1 end
                    node.allocMode = mode
                    build.spec:BuildAllDependsAndPaths()
                    local afterCount = 0
                    for _ in pairs(build.spec.allocNodes or {}) do afterCount = afterCount + 1 end
                    if not node.alloc or afterCount < beforeCount then
                        error("Scenario: changing this passive's weapon set would disconnect allocated nodes")
                    end
                else
                    build.spec:BuildAllDependsAndPaths()
                end
            else
                if node.isAttribute and attribute then build.spec:SwitchAttributeNode(node.id, attribute) end
                with_passive_alloc_mode(mode, function() build.spec:AllocNode(node) end)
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

local function active_loadout()
    if not build or not build.SyncLoadouts or not build.controls or not build.controls.buildLoadouts then return nil end
    pcall(build.SyncLoadouts, build)
    for _, name in ipairs(build.controls.buildLoadouts.list or {}) do
        if type(name) == "string" and not name:match("^%^7%^7") and name ~= "No Loadouts" then
            local ok, set = pcall(build.GetLoadoutByName, build, name)
            if ok and set and set.specId == build.treeTab.activeSpec and set.itemSetId == build.itemsTab.activeItemSetId
                and set.skillSetId == build.skillsTab.activeSkillSetId and set.configSetId == build.configTab.activeConfigSetId then
                return name
            end
        end
    end
    return nil
end

local function report_build(full)
    local gear, slots = equipment()
    local gems, groups, spiritItems = skills()
    local warnings = skill_warnings()
    if warnings and warnings.spirit and #spiritItems > 0 then
        warnings.spirit.items = spiritItems
    end
    local output = build.calcsTab.mainOutput
    return {engine = "0.25.0", tree = build.spec.treeVersion or "",
        level = build.characterLevel or 0, class = build.spec.curClassName or "", ascendancy = build.spec.curAscendClassName or "",
        loadout = active_loadout(),
        stats = stats(output), calculations = with_resist_caps(numeric_stats(output)), minion = numeric_stats(output.Minion),
        config = assumptions(), settings = full and settings() or {}, sets = build_sets(),
        equipment = gear, slots = slots, gems = gems, skill_groups = groups, gem_library = full and gem_library() or {},
        skill_warnings = warnings,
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
    local reqSlot = baseWeaponSlotName and baseWeaponSlotName(slot) or slot
    for _, attribute in ipairs({"Str", "Dex", "Int"}) do
        local requirement = output[attribute .. "RequirementsOn" .. reqSlot]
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

local function normalize_rarity(value)
    if type(value) ~= "string" then return 0 end
    local lower = value:lower()
    if lower == "magic" then return 1
    elseif lower == "rare" then return 2
    elseif lower == "unique" then return 3
    elseif lower == "relic" then return 9
    end
    return 0
end

local function sanitize_item(raw)
    if type(raw) ~= "table" then return nil end
    local item = copyTable(raw, true)
    item.name = type(item.name) == "string" and item.name or ""
    item.typeLine = type(item.typeLine) == "string" and item.typeLine or (type(item.baseType) == "string" and item.baseType or "")
    item.ilvl = tonumber(item.ilvl) or 0
    if item.frameType == nil then item.frameType = normalize_rarity(item.rarity) end
    if type(item.properties) ~= "table" then item.properties = {} end
    if item.x == nil and (item.inventoryId == "PassiveJewels" or item.inventoryId == "Flask") then
        item.x = 0
    end
    if type(item.socketedItems) == "table" then
        local clean = {}
        for _, child in ipairs(item.socketedItems) do
            if type(child) == "table" then
                local copy = sanitize_item(child)
                if copy then
                    if copy.socket == nil then copy.socket = 0 end
                    clean[#clean + 1] = copy
                end
            end
        end
        item.socketedItems = clean
    end
    return item
end

local function sanitize_skill(raw)
    if type(raw) ~= "table" then return nil end
    local skill = copyTable(raw, true)
    skill.typeLine = type(skill.typeLine) == "string" and skill.typeLine or (type(skill.baseType) == "string" and skill.baseType or "")
    if type(skill.properties) ~= "table" then skill.properties = {} end
    if type(skill.socketedItems) == "table" then
        local clean = {}
        for _, sub in ipairs(skill.socketedItems) do
            local copy = sanitize_skill(sub)
            if copy then clean[#clean + 1] = copy end
        end
        skill.socketedItems = clean
    end
    return skill
end

local function normalize_character(raw)
    if type(raw) ~= "table" then error("Scenario: paste or select valid GGG character JSON") end
    local source = type(raw.character) == "table" and raw.character or raw
    if type(source) ~= "table" or type(source.class) ~= "string" or source.class == "" then
        error("Scenario: character JSON is missing a Path of Exile 2 class")
    end
    local charData = copyTable(source, true)
    charData.name = type(charData.name) == "string" and charData.name ~= "" and charData.name or "Imported Character"
    charData.league = type(charData.league) == "string" and charData.league or ""
    charData.level = math.max(1, math.min(100, math.floor(tonumber(charData.level) or 1)))

    local equipment = {}
    for _, item in ipairs(type(charData.equipment) == "table" and charData.equipment or {}) do
        local clean = sanitize_item(item)
        if clean then equipment[#equipment + 1] = clean end
    end
    charData.equipment = equipment

    local jewels = {}
    for _, item in ipairs(type(charData.jewels) == "table" and charData.jewels or {}) do
        local clean = sanitize_item(item)
        if clean then jewels[#jewels + 1] = clean end
    end
    charData.jewels = jewels

    local skillsList = {}
    for _, skill in ipairs(type(charData.skills) == "table" and charData.skills or {}) do
        local clean = sanitize_skill(skill)
        if clean then skillsList[#skillsList + 1] = clean end
    end
    charData.skills = skillsList

    local passives = type(charData.passives) == "table" and charData.passives or {}
    if type(passives.jewel_data) ~= "table" then passives.jewel_data = {} end
    if type(passives.hashes) ~= "table" then passives.hashes = {} end
    if type(passives.specialisations) ~= "table" then passives.specialisations = {} end
    if type(passives.skill_overrides) ~= "table" then passives.skill_overrides = {} end
    if type(passives.quest_stats) ~= "table" then passives.quest_stats = {} end
    if type(passives.mastery_effects) ~= "table" then passives.mastery_effects = {} end
    charData.passives = passives
    return charData
end

function lumina_import_character(char_json, base_xml)
    start()
    local json = require("dkjson")
    local raw = json.decode(char_json)
    local charData = normalize_character(raw)
    if base_xml and base_xml ~= "" then
        loadBuildFromXML(base_xml, charData.name)
    else
        newBuild()
    end
    if launch.promptMsg or not build or not build.spec or not build.importTab then
        error(launch and launch.promptMsg or "PoB2 could not initialize character import")
    end
    local tree = build.spec.tree
    local className = charData.class
    if not (tree.classNameMap[className] or (tree.ascendNameMap and tree.ascendNameMap[className])
        or (tree.internalAscendNameMap and tree.internalAscendNameMap[className])) then
        error("Scenario: unrecognized Path of Exile 2 character class")
    end

    if main and type(main.SetWindowTitleSubtext) ~= "function" then
        main.SetWindowTitleSubtext = function() end
    end

    local controls = build.importTab.controls or {}
    if controls.charImportTreeClearJewels then controls.charImportTreeClearJewels.state = true end
    if controls.charImportItemsClearItems then controls.charImportItemsClearItems.state = true end
    if controls.charImportItemsClearSkills then controls.charImportItemsClearSkills.state = true end
    if controls.charImportItemsIgnoreWeaponSwap then controls.charImportItemsIgnoreWeaponSwap.state = false end

    build.importTab:ImportPassiveTreeAndJewels(charData)
    build.configTab:BuildModList()
    build.calcsTab:BuildOutput()
    build.importTab:ImportItemsAndSkills(charData)
    recalculate()

    local gear = equipment()
    local jewelCount = 0
    for _, slot in pairs(build.itemsTab.slots or {}) do
        if slot.nodeId and slot.selItemId and slot.selItemId ~= 0 then
            jewelCount = jewelCount + 1
        end
    end
    local passiveCount = 0
    for id in pairs(build.spec.allocNodes or {}) do
        if type(id) == "number" then passiveCount = passiveCount + 1 end
    end

    local xml = assert(build:SaveDB("Lumina character sync"))
    return json.encode({
        xml = xml,
        summary = {
            name = charData.name,
            class = build.spec.curClassName or "",
            ascendancy = build.spec.curAscendClassName or "",
            level = build.characterLevel or charData.level,
            league = charData.league,
            equipped = #gear,
            jewels = jewelCount,
            skill_groups = #(build.skillsTab.socketGroupList or {}),
            passives = passiveCount,
        },
    })
end

-- Shared with the persistent planner session (pob-session.lua).
LuminaBridge = {start = start, stats = stats, statKeys = statKeys, plain = plain, settings = settings,
    build_sets = build_sets, slot_active = slot_active, skill_group_enabled = skill_group_enabled, equipment = equipment, skills = skills,
    permitted_gem = permitted_gem, gem_library = gem_library, gem_requirement_multiplier = gem_requirement_multiplier, passive_nodes = passive_nodes,
    gem_capabilities = gem_capabilities, normalize_gem_numbers = normalize_gem_numbers,
    effect_buff_conditions = effect_buff_conditions, effect_buff_spec = effect_buff_spec,
    gem_buff_meta = gem_buff_meta, buff_config = buff_config,
    conflicting_config_keys = conflicting_config_keys, is_condition_possible = is_condition_possible,
    is_config_key_possible = is_config_key_possible, consistent_buff_scenarios = consistent_buff_scenarios,
    effect_has_unmodeled_stats = effect_has_unmodeled_stats, gem_has_quality = gem_has_quality,
    numeric_stats = numeric_stats, candidate_item = candidate_item, unsupported = unsupported,
    passive_alloc_mode = passive_alloc_mode, with_passive_alloc_mode = with_passive_alloc_mode,
    mutate = mutate, recalculate = recalculate, simulate = simulate, report_build = report_build,
    gear_comparison = gear_comparison}
