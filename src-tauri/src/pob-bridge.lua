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
local function start()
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
    "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt"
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
                table.insert(result, {slot = slot.slotName, name = candidate.title or candidate.name or candidate.baseName or "",
                    base = candidate.baseName or "", rarity = candidate.rarity or "", corrupted = not not candidate.corrupted})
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
    local result = {}
    for index, group in ipairs(build.skillsTab.socketGroupList or {}) do
        for gemIndex, gem in ipairs(group.gemList) do
            table.insert(result, {group = index, index = gemIndex, name = gem.nameSpec or gem.name or "Unknown gem",
                level = gem.level or 0, quality = gem.quality or 0, enabled = gem.enabled ~= false})
        end
    end
    return result
end

local function passive_nodes()
    local result = {}
    for id, node in pairs(build.spec.allocNodes or {}) do
        if #result >= 350 then break end
        local edges = {}
        for _, other in ipairs(node.linkedId or {}) do
            if build.spec.allocNodes[other] then edges[#edges + 1] = tostring(other) end
        end
        table.insert(result, {id = tostring(id), name = node.dn or node.name or tostring(id),
            x = type(node.x) == "number" and node.x or nil, y = type(node.y) == "number" and node.y or nil, edges = edges})
    end
    table.sort(result, function(a, b) return a.id < b.id end)
    return result
end

local function simulate(change)
    if change.kind == "gem" then
        local group = build.skillsTab.socketGroupList[change.group]
        local gem = group and group.gemList[change.index]
        if not gem then error("Scenario: the selected gem is unavailable") end
        gem.level, gem.quality = change.level, change.quality
        build.skillsTab:ProcessSocketGroup(group)
    elseif change.kind == "passive" then
        local node = build.spec.nodes[change.node]
        if not node or node.type == "ClassStart" or node.type == "AscendClassStart" or node.type == "Mastery" then
            error("Scenario: choose a compatible passive node")
        end
        if change.allocate then
            build.spec:AllocNode(node)
            if not node.alloc then error("Scenario: that passive is unreachable") end
        else
            if not node.alloc then error("Scenario: that passive is already unallocated") end
            build.spec:DeallocNode(node)
        end
    elseif change.kind == "config" then
        local input = build.configTab.input
        input.enemyIsBoss = change.enemy
        input.usePowerCharges = change.power
        input.useFrenzyCharges = change.frenzy
        input.useEnduranceCharges = change.endurance
        build.configTab:UpdateControls()
        build.configTab:BuildModList()
    end
    build.calcsTab:BuildOutput()
    return stats(build.calcsTab.mainOutput)
end

function lumina_calculate(xml, item, slot, scenario)
    start()
    loadBuildFromXML(xml, "Lumina")
    if launch.promptMsg or not build.calcsTab or not build.spec then error(launch.promptMsg or "PoB2 could not load this build") end
    if build.buildFlag or not build.calcsTab.mainOutput then build.calcsTab:BuildOutput() end
    local gear, slots = equipment()
    local result = {engine = "0.23.1", tree = build.spec.treeVersion or "",
        level = build.characterLevel or 0, class = build.spec.curClassName or "", ascendancy = build.spec.curAscendClassName or "",
        stats = stats(build.calcsTab.mainOutput), config = assumptions(), equipment = gear, slots = slots, gems = skills(), nodes = passive_nodes()}
    if item then
        local upgrade = new("Item", item)
        local valid = upgrade and upgrade.base and slot and slot_active(build.itemsTab.slots[slot])
            and build.itemsTab:IsItemValidForSlot(upgrade, slot, build.itemsTab.activeItemSet)
        if not valid then error("The candidate does not fit that equipped slot in PoB2") end
        local calculator = build.calcsTab.miscCalculator[1]
        local output = calculator({repSlotName = slot, repItem = upgrade}, true)
        result.replacement = stats(output)
        result.comparison_base = stats(build.calcsTab.miscCalculator[2])
        result.unsupported = unsupported(upgrade)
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
    end
    if scenario then result.replacement = simulate(require("dkjson").decode(scenario)) end
    return require("dkjson").encode(result)
end
