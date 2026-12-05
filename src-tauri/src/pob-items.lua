-- Lumina planner items. Stash, equipment, crafting and unique data for the Items tab, read from
-- and written through upstream PoB2's ItemsTab and Item classes. Loaded before pob-session.lua.
local B = LuminaBridge
local TEXT_LIMIT = 10000
local STASH_LIMIT = 600

local function items_tab()
    return build.itemsTab
end

local function item_of(id)
    local item = items_tab().items[tonumber(id) or -1]
    if not item then error("Scenario: the selected item is unavailable") end
    return item
end

local function display_name(item)
    return B.plain(item.title or item.name or item.baseName or "Item")
end

-- Upstream ItemsTab treats an amulet or an item with canBeAnointed as anointable.
local function anointable(item)
    return item.base and (item.canBeAnointed or item.base.type == "Amulet") or false
end

local function jewel_radius(item)
    local radius = item and item.jewelRadiusIndex and data.jewelRadius[item.jewelRadiusIndex]
    if not radius then return nil end
    local scale = data.gameConstants["PassiveTreeJewelDistanceMultiplier"] or 1
    return {inner = (radius.inner or 0) * scale, outer = (radius.outer or 0) * scale, label = radius.label}
end

-- Every item in the build with where it is equipped: slots in the active gear set, and how many
-- other gear sets use it.
local function stash()
    local tab = items_tab()
    local current, others = {}, {}
    for name, slot in pairs(tab.slots) do
        local id = slot.selItemId
        if id and id ~= 0 then
            if not slot.nodeId or build.spec.allocNodes[slot.nodeId] then
                current[id] = current[id] or {}
                table.insert(current[id], name)
            end
        end
    end
    for setId, itemSet in pairs(tab.itemSets) do
        if itemSet ~= tab.activeItemSet then
            local seen = {}
            for name, slot in pairs(tab.slots) do
                local entry = not slot.nodeId and itemSet[name]
                local id = entry and entry.selItemId
                if id and id ~= 0 and not seen[id] then
                    seen[id] = true
                    others[id] = (others[id] or 0) + 1
                end
            end
        end
    end
    local rows = {}
    for _, id in ipairs(tab.itemOrderList) do
        local item = tab.items[id]
        if item and #rows < STASH_LIMIT then
            local slots = current[id] or {}
            table.sort(slots, function(a, b) return (tab.slotOrder[a] or 999) < (tab.slotOrder[b] or 999) end)
            rows[#rows + 1] = {id = id, name = display_name(item), base = item.baseName or "", rarity = item.rarity or "",
                type = item.type or (item.base and item.base.type) or "", sub = item.base and item.base.subType or nil,
                slots = slots, other_sets = others[id] or 0, corrupted = not not item.corrupted, crafted = not not item.crafted,
                anointable = anointable(item), radius = jewel_radius(item), text = item.raw and item.raw:sub(1, TEXT_LIMIT) or ""}
        end
    end
    return rows
end

-- Allocated jewel sockets with their jewel and radius (tree units, as PassiveTreeView draws them).
local function jewels()
    local tab = items_tab()
    local rows = {}
    for nodeId, slot in pairs(tab.sockets) do
        if build.spec.allocNodes[nodeId] then
            local item = tab.items[slot.selItemId or 0]
            rows[#rows + 1] = {node = nodeId, slot = slot.slotName, item = item and item.id or nil,
                name = item and display_name(item) or nil, radius = jewel_radius(item),
                -- The socket art PoB2 draws: a unique's own art when the tree has it, else the base (Ruby, Emerald…).
                art = item and (item.rarity == "UNIQUE" and build.spec.tree.ddsMap[item.title] and item.title or item.baseName) or nil}
        end
    end
    table.sort(rows, function(a, b) return a.node < b.node end)
    return rows
end

-- Flask and charm switches for the active gear set (PoB2's slot checkboxes).
local function toggles()
    local tab = items_tab()
    local rows = {}
    for _, slot in ipairs(tab.orderedSlots) do
        if slot.controls and slot.controls.activate and B.slot_active(slot) then
            rows[#rows + 1] = {slot = slot.slotName, active = not not slot.active,
                item = slot.selItemId ~= 0 and slot.selItemId or nil}
        end
    end
    return rows
end

local function report(result)
    local tab = items_tab()
    result.items = stash()
    result.jewels = jewels()
    result.toggles = toggles()
    result.weapon_set = tab.activeItemSet.useSecondWeaponSet and 2 or 1
    -- Slots that can hold an item now, for the equip menu (active weapon set, allocated sockets).
    local slots = {}
    for _, slot in ipairs(tab.orderedSlots) do
        if B.slot_active(slot) or (slot.nodeId and build.spec.allocNodes[slot.nodeId]) then
            slots[#slots + 1] = {name = slot.slotName, label = slot.label or slot.slotName, item = slot.selItemId ~= 0 and slot.selItemId or nil}
        end
    end
    result.item_slots = slots
    return result
end

local function slot_named(name)
    local slot = type(name) == "string" and items_tab().slots[name]
    if not slot then error("Scenario: unknown equipment slot") end
    return slot
end

-- Clears a second weapon slot that no longer fits its first weapon, as upstream EquipItemInSet does.
local function settle_offhand(slotName)
    local tab = items_tab()
    local other = slotName == "Weapon 1" and "Weapon 2" or slotName == "Weapon 1 Swap" and "Weapon 2 Swap" or nil
    local slot = other and tab.slots[other]
    local held = slot and tab.items[slot.selItemId or 0]
    if held and not tab:IsItemValidForSlot(held, other, tab.activeItemSet) then slot:SetSelItemId(0) end
end

local function equip(item, slotName)
    local tab = items_tab()
    local slot = slot_named(slotName)
    if slot.nodeId and not build.spec.allocNodes[slot.nodeId] then error("Scenario: allocate that jewel socket first") end
    if not tab:IsItemValidForSlot(item, slotName, tab.activeItemSet) then error("Scenario: that item does not fit the chosen slot") end
    -- Moving an item between sibling slots of one weapon set (Ring 1 and Ring 2, both hands) swaps
    -- it with the target's item, so one item never sits in two slots at once.
    local previous = slot.selItemId ~= item.id and tab.items[slot.selItemId or 0] or nil
    for name, other in pairs(tab.slots) do
        if name ~= slotName and other.selItemId == item.id and other.weaponSet == slot.weaponSet and not other.nodeId == not slot.nodeId then
            local back = previous and tab:IsItemValidForSlot(previous, name, tab.activeItemSet) and previous.id or 0
            other:SetSelItemId(back)
            previous = nil
        end
    end
    slot:SetSelItemId(item.id)
    settle_offhand(slotName)
    tab:PopulateSlots()
end

local function parse(text)
    if type(text) ~= "string" or not text:match("%S") or #text > 20000 then error("Scenario: paste an item first") end
    local item = new("Item", text:gsub("\r\n", "\n"))
    if not item.base then error("Scenario: PoB2 does not recognise that item") end
    return item
end

-- Slots still holding an item after an edit drop it if it no longer fits there.
local function revalidate(item)
    local tab = items_tab()
    for name, slot in pairs(tab.slots) do
        if slot.selItemId == item.id and not tab:IsItemValidForSlot(item, name, tab.activeItemSet) then slot:SetSelItemId(0) end
    end
end

local function set_weapon_set(second)
    local tab = items_tab()
    if tab.activeItemSet.useSecondWeaponSet == second then return end
    tab.activeItemSet.useSecondWeaponSet = second
    -- Upstream also moves the main skill to a group of the new weapon set when it used the old one.
    local want, leave = second and 2 or 1, second and 1 or 2
    local groups = build.skillsTab.socketGroupList
    local main = groups[build.mainSocketGroup]
    if main and main.slot and tab.slots[main.slot] and tab.slots[main.slot].weaponSet == leave then
        for index, group in ipairs(groups) do
            if group.slot and tab.slots[group.slot] and tab.slots[group.slot].weaponSet == want then
                build.mainSocketGroup = index
                break
            end
        end
    end
end

local function anoint(item, nodeId)
    if not anointable(item) then error("Scenario: that item cannot be anointed") end
    local node
    if nodeId and nodeId ~= 0 then
        node = build.spec.tree.nodes[tonumber(nodeId)]
        if not node or not node.recipe or not node.dn then error("Scenario: choose an anointable notable") end
    end
    local copy = new("Item", item:BuildRaw())
    for index = #copy.enchantModLines, 1, -1 do
        if copy.enchantModLines[index].line:match("^Allocates ") then table.remove(copy.enchantModLines, index) end
    end
    if node then table.insert(copy.enchantModLines, 1, {enchant = true, line = "Allocates " .. node.dn}) end
    copy:BuildAndParseRaw()
    copy.id = item.id
    items_tab():AddItem(copy, true)
end

-- Item changes routed from the session's mutate. Returns true when handled.
local function mutate(change)
    local tab = items_tab()
    if change.kind == "equip" then
        equip(item_of(change.id), change.slot)
    elseif change.kind == "add_item" then
        local item = parse(change.text)
        tab:AddItem(item, true)
        if change.slot and change.slot ~= "" then equip(item, change.slot) end
        tab:PopulateSlots()
    elseif change.kind == "edit_item" then
        local old = item_of(change.id)
        local item = parse(change.text)
        item.id = old.id
        tab:AddItem(item, true)
        revalidate(item)
        tab:PopulateSlots()
    elseif change.kind == "delete_item" then
        tab:DeleteItem(item_of(change.id), true)
        tab:PopulateSlots()
    elseif change.kind == "weapon_set" then
        if change.set ~= 1 and change.set ~= 2 then error("Scenario: choose weapon set I or II") end
        set_weapon_set(change.set == 2)
    elseif change.kind == "flask" then
        local slot = slot_named(change.slot)
        if not (slot.controls and slot.controls.activate) then error("Scenario: only flasks and charms can be switched") end
        slot.active = change.active == true
        tab.activeItemSet[slot.slotName].active = slot.active
    elseif change.kind == "anoint" then
        anoint(item_of(change.id), tonumber(change.node))
    else
        return false
    end
    build.buildFlag = true
    return true
end

-- Crafting ------------------------------------------------------------------------------------

local catalysts = {"Flesh", "Neural", "Carapace", "Uul-Netol's", "Xoph's", "Tul's", "Esh's", "Chayula's", "Reaver",
    "Sibilant", "Skittering", "Adaptive", "Necrotic"}
local catalystNames = {"Life", "Mana", "Defence", "Physical", "Fire", "Cold", "Lightning", "Chaos", "Attack", "Caster",
    "Speed", "Attribute", "Minion"}

local function base_entry(name)
    local base = type(name) == "string" and data.itemBases[name]
    if not base or base.hidden then error("Scenario: choose an item base") end
    return {name = name, base = base}
end

local function item_bases()
    local types = {}
    for _, kind in ipairs(data.itemBaseTypeList) do
        local bases = {}
        for _, entry in ipairs(data.itemBaseLists[kind] or {}) do
            bases[#bases + 1] = {name = entry.name, label = entry.label, level = entry.base.req and entry.base.req.level or 1,
                implicit = entry.base.implicit}
        end
        types[#types + 1] = {type = kind, bases = bases}
    end
    local catalystList = {}
    for index, name in ipairs(catalysts) do catalystList[index] = {id = index, name = name, affects = catalystNames[index]} end
    return {types = types, catalysts = catalystList}
end

-- Upstream ItemsTab:CraftItem's makeItem, without the popup controls.
local function make_item(entry, rarity, title)
    local base = entry.base
    local item = new("Item")
    item.name = entry.name
    item.base = base
    item.baseName = entry.name
    item.charmLimit = base.charmLimit
    item.spiritValue = base.spiritValue
    item.buffModLines, item.enchantModLines, item.runeModLines, item.classRequirementModLines = {}, {}, {}, {}
    item.implicitModLines, item.explicitModLines, item.sockets, item.runes = {}, {}, {}, {}
    item.quality = base.quality and 0 or nil
    if base.socketLimit and (base.weapon or base.armour or base.tags.wand or base.tags.staff or base.tags.sceptre) then
        for _ = 1, base.socketLimit do table.insert(item.sockets, {group = 0}) end
        item.itemSocketCount = #item.sockets
    end
    if (base.flask or (base.type == "Jewel" and base.subType == "Charm") or base.type == "Charm") and rarity == "RARE" then rarity = "MAGIC" end
    if base.type == "Transcendent Limb" then rarity = "NORMAL" end
    if rarity == "MAGIC" or rarity == "RARE" then item.crafted = true end
    item.rarity = rarity
    if rarity == "RARE" then item.title = title end
    if base.implicit then
        local index = 1
        for line in base.implicit:gmatch("[^\n]+") do
            local modList, extra = modLib.parseMod(line)
            table.insert(item.implicitModLines, {line = line, extra = extra, modList = modList or {},
                modTags = base.implicitModTypes and base.implicitModTypes[index] or {}})
            index = index + 1
        end
    end
    if base.variantList then
        item.variantList = copyTable(base.variantList, true)
        item.variant = 1
        item.baseLines = {}
    end
    if base.type == "Jewel" and base.subType == "Radius" then item.jewelRadiusLabel = "Small" end
    return item
end

local function clamp(value, low, high, fallback)
    value = tonumber(value)
    if not value or value ~= value then return fallback end
    return math.max(low, math.min(high, value))
end

-- Series of affix tiers PoB2 offers for one affix type, as upstream UpdateAffixControl groups them:
-- mods sharing a stat order form a series, tier 1 is the highest level.
local function series_for(item, kind, extraTags)
    local list = {}
    for modId, mod in pairs(item.affixes or {}) do
        if mod.type == kind and item:GetModSpawnWeight(mod, extraTags) > 0 then list[#list + 1] = modId end
    end
    table.sort(list, function(a, b)
        local modA, modB = item.affixes[a], item.affixes[b]
        for i = 1, math.max(#modA, #modB) do
            if not modA[i] then return true
            elseif not modB[i] then return false
            elseif modA.statOrder[i] ~= modB.statOrder[i] then return modA.statOrder[i] < modB.statOrder[i] end
        end
        if modA.level ~= modB.level then return modA.level > modB.level end
        return a < b
    end)
    local result, last, lastOrder = {}, nil, nil
    for _, modId in ipairs(list) do
        local mod = item.affixes[modId]
        local order = table.concat(mod.statOrder, ",")
        if not last or lastOrder ~= order then
            last = {label = table.concat(mod, " / "), group = mod.group, tiers = {}}
            lastOrder = order
            result[#result + 1] = last
        end
        last.tiers[#last.tiers + 1] = {id = modId, level = mod.level or 1, affix = mod.affix or "", text = table.concat(mod, " / "),
            weight = item:GetModSpawnWeight(mod, extraTags), group = mod.group}
    end
    for _, series in ipairs(result) do
        for index, tier in ipairs(series.tiers) do tier.tier = index end
        if #series.tiers > 1 then
            series.label = series.label:gsub("%(%-?[%d%.]+%-%-?[%d%.]+%)", "#"):gsub("%-?%d+%.?%d*", "#")
        end
    end
    return result
end

local function selected_affixes(list, limit)
    local chosen = {}
    for index = 1, limit do
        local entry = type(list) == "table" and list[index]
        if type(entry) == "table" and type(entry.id) == "string" and entry.id ~= "" and entry.id ~= "None" then
            chosen[index] = {modId = entry.id, range = clamp(entry.range, 0, 1, 0.5)}
        else
            chosen[index] = {modId = "None"}
        end
    end
    return chosen
end

local function craft(spec)
    if type(spec) ~= "table" then error("Scenario: choose an item base") end
    local rarity = ({NORMAL = true, MAGIC = true, RARE = true})[spec.rarity] and spec.rarity or "RARE"
    local title = type(spec.name) == "string" and spec.name:gsub("%c", ""):sub(1, 60) or ""
    if not title:match("%S") then title = "New Item" end
    local item = make_item(base_entry(spec.base), rarity, title)
    item.itemLevel = math.floor(clamp(spec.ilvl, 1, 100, 82))
    if item.base.quality then item.quality = math.floor(clamp(spec.quality, 0, 30, 0)) end
    if spec.corrupted == true and item.base.type ~= "Flask" and item.base.type ~= "Charm" then item.corrupted = true end
    local catalyst = math.floor(clamp(spec.catalyst, 0, #catalysts, 0))
    if catalyst > 0 then
        item.catalyst = catalyst
        item.catalystQuality = math.floor(clamp(spec.catalyst_quality, 0, 20, 20))
    end
    item:BuildAndParseRaw()
    local prefixLimit, suffixLimit = 0, 0
    if item.crafted then
        prefixLimit = item.prefixes.limit or (item.affixLimit / 2)
        suffixLimit = item.suffixes.limit or (item.affixLimit / 2)
        local prefixes = selected_affixes(spec.prefixes, prefixLimit)
        local suffixes = selected_affixes(spec.suffixes, suffixLimit)
        -- Drop choices PoB2 would not offer: wrong type, unknown, or a group already used.
        local used = {}
        for _, pair in ipairs({{prefixes, "Prefix"}, {suffixes, "Suffix"}}) do
            for _, affix in ipairs(pair[1]) do
                local mod = item.affixes[affix.modId]
                if affix.modId ~= "None" and (not mod or mod.type ~= pair[2] or (mod.group and used[mod.group]) or item:GetModSpawnWeight(mod) <= 0) then
                    affix.modId, affix.range = "None", nil
                elseif mod and mod.group then
                    used[mod.group] = true
                end
            end
        end
        for index = 1, prefixLimit do item.prefixes[index] = prefixes[index] end
        for index = 1, suffixLimit do item.suffixes[index] = suffixes[index] end
        item:Craft()
    end
    local extraTags = {}
    local chosen = {}
    for _, list in ipairs({item.prefixes or {}, item.suffixes or {}}) do
        for _, affix in ipairs(list) do
            local mod = item.affixes and item.affixes[affix.modId]
            if mod then
                chosen[#chosen + 1] = {id = affix.modId, range = affix.range or 0.5, type = mod.type}
                for _, tag in ipairs(mod.tags or {}) do extraTags[tag] = true end
            end
        end
    end
    local text = item:BuildRaw()
    local parsed = new("Item", text)
    local lines = {}
    for _, group in ipairs({{"implicit", parsed.implicitModLines}, {"explicit", parsed.explicitModLines}}) do
        for _, line in ipairs(group[2] or {}) do
            lines[#lines + 1] = {kind = group[1], text = B.plain(itemLib.formatModLine(line) or line.line), unsupported = line.extra ~= nil}
        end
    end
    local requirements = parsed.requirements or {}
    return {text = text, name = display_name(parsed), rarity = item.rarity, crafted = not not item.crafted,
        limits = {prefix = prefixLimit, suffix = suffixLimit}, chosen = chosen, lines = lines,
        requirement = {level = requirements.level or 0, str = requirements.strMod or requirements.str or 0,
            dex = requirements.dexMod or requirements.dex or 0, int = requirements.intMod or requirements.int or 0},
        quality = item.base.quality and true or false, corruptible = item.base.type ~= "Flask" and item.base.type ~= "Charm",
        prefixes = item.crafted and series_for(item, "Prefix", extraTags) or {},
        suffixes = item.crafted and series_for(item, "Suffix", extraTags) or {}}
end

-- Uniques ---------------------------------------------------------------------------------------

local uniqueIndex
local function unique_list()
    if uniqueIndex then return uniqueIndex end
    uniqueIndex = {}
    local kinds = {}
    for kind in pairs(data.uniques) do if kind ~= "race" then kinds[#kinds + 1] = kind end end
    table.sort(kinds)
    for _, kind in ipairs(kinds) do
        for index, raw in ipairs(data.uniques[kind]) do
            local rows = {}
            for line in raw:gmatch("[^\n]+") do
                line = line:match("^%s*(.-)%s*$")
                if line ~= "" then rows[#rows + 1] = line end
                if #rows >= 2 then break end
            end
            if rows[2] and data.itemBases[rows[2]] then
                local base = data.itemBases[rows[2]]
                local level = raw:match("Requires Level (%d+)")
                uniqueIndex[#uniqueIndex + 1] = {id = kind .. ":" .. index, name = rows[1], base = rows[2],
                    type = base.type .. (base.subType and (" " .. base.subType) or ""), level = tonumber(level),
                    league = raw:match("League: ([^\n]+)")}
            end
        end
    end
    table.sort(uniqueIndex, function(a, b)
        if a.name == b.name then return a.id < b.id end
        return a.name < b.name
    end)
    return uniqueIndex
end

local function unique(id)
    local kind, index = tostring(id or ""):match("^([%w_]+):(%d+)$")
    local raw = kind and data.uniques[kind] and data.uniques[kind][tonumber(index)]
    if not raw or kind == "race" then error("Scenario: choose a unique item") end
    local item = new("Item", raw, "UNIQUE", true)
    if not item.base then error("Scenario: PoB2 does not recognise that unique") end
    item:NormaliseQuality()
    item:BuildAndParseRaw()
    return {text = item:BuildRaw(), name = display_name(item), type = item.type}
end

-- Anoints and tier tags -----------------------------------------------------------------------

local anointList
local function anoints()
    if anointList then return anointList end
    anointList = {}
    for id, node in pairs(build.spec.tree.nodes) do
        if type(id) == "number" and node.recipe and node.dn and node.type == "Notable" then
            local recipe = {}
            for _, oil in ipairs(node.recipe) do recipe[#recipe + 1] = tostring(oil) end
            anointList[#anointList + 1] = {id = id, name = node.dn, recipe = recipe, lines = type(node.sd) == "table" and node.sd or {}}
        end
    end
    table.sort(anointList, function(a, b) return a.name < b.name end)
    return anointList
end

local function magic(text)
    return (text:gsub("[%^%$%(%)%%%.%[%]%*%+%-%?]", "%%%0"))
end

-- A mod line turned into a pattern, with the roll ranges it allows.
local templates = setmetatable({}, {__mode = "k"})
local function template(line)
    local found = templates[line]
    if found then return found end
    local ranges, parts, position = {}, {}, 1
    for start, low, high, finish in line:gmatch("()%((%-?[%d%.]+)%-(%-?[%d%.]+)%)()") do
        parts[#parts + 1] = magic(line:sub(position, start - 1))
        parts[#parts + 1] = "(%-?[%d%.]+)"
        ranges[#ranges + 1] = {tonumber(low), tonumber(high)}
        position = finish
    end
    parts[#parts + 1] = magic(line:sub(position))
    found = {pattern = "^" .. table.concat(parts) .. "$", ranges = ranges}
    templates[line] = found
    return found
end

-- Tiers for one explicit line: every eligible mod series whose text matches, with the tier whose
-- range holds the rolled values. Values outside every tier (catalysts, corruption) keep the
-- closest tier and are marked approximate.
local function tier_index(item)
    local index = {}
    for _, kind in ipairs({"Prefix", "Suffix"}) do
        for _, series in ipairs(series_for(item, kind, {})) do
            for _, tier in ipairs(series.tiers) do
                local mod = item.affixes[tier.id]
                for lineIndex, line in ipairs(mod) do
                    index[#index + 1] = {template = template(line), kind = kind, tier = tier.tier, of = #series.tiers,
                        affix = mod.affix, level = mod.level, line = lineIndex}
                end
            end
        end
    end
    return index
end

local function tier_for(index, text)
    local best, bestMiss
    for _, entry in ipairs(index) do
        local values = {text:match(entry.template.pattern)}
        if #values > 0 and #values == #entry.template.ranges then
            local miss = 0
            for i, value in ipairs(values) do
                local number, range = tonumber(value), entry.template.ranges[i]
                local low, high = math.min(range[1], range[2]), math.max(range[1], range[2])
                if not number then miss = math.huge
                elseif number < low then miss = miss + (low - number)
                elseif number > high then miss = miss + (number - high) end
            end
            if not best or miss < bestMiss or (miss == bestMiss and entry.tier < best.tier) then best, bestMiss = entry, miss end
        end
    end
    if not best then return nil end
    return {type = best.kind == "Prefix" and "P" or "S", tier = best.tier, of = best.of, affix = best.affix, level = best.level,
        approximate = bestMiss > 0 or nil}
end

local function item_info(request)
    local item = request.id and item_of(request.id) or parse(request.text)
    local index = item.affixes and tier_index(item) or {}
    local crafted = {}
    if item.crafted then
        for _, list in ipairs({item.prefixes or {}, item.suffixes or {}}) do
            for _, affix in ipairs(list) do
                local mod = item.affixes[affix.modId]
                if mod then for _, line in ipairs(mod) do crafted[line] = mod end end
            end
        end
    end
    local lines = {}
    local groups = {{"enchant", item.enchantModLines}, {"rune", item.runeModLines}, {"implicit", item.implicitModLines},
        {"explicit", item.explicitModLines}}
    for _, group in ipairs(groups) do
        for _, line in ipairs(group[2] or {}) do
            local text = B.plain(itemLib.formatModLine(line) or line.line)
            local row = {kind = group[1], text = text, unsupported = line.extra ~= nil or nil, crafted = line.crafted or nil,
                fractured = line.fractured or nil, desecrated = line.desecrated or nil}
            if group[1] == "explicit" and #index > 0 and #lines < 40 then row.tier = tier_for(index, B.plain(line.line)) end
            lines[#lines + 1] = row
        end
    end
    local requirements = item.requirements or {}
    local anointed = {}
    for _, line in ipairs(item.enchantModLines or {}) do
        local name = line.line:match("^Allocates (.+)$")
        if name then anointed[#anointed + 1] = name end
    end
    return {id = item.id, name = display_name(item), base = item.baseName, rarity = item.rarity, type = item.type,
        level = item.itemLevel, quality = item.quality, corrupted = not not item.corrupted, crafted = not not item.crafted,
        anointable = anointable(item), anointed = anointed, radius = jewel_radius(item), lines = lines,
        requirement = {level = requirements.level or 0, str = requirements.strMod or requirements.str or 0,
            dex = requirements.dexMod or requirements.dex or 0, int = requirements.intMod or requirements.int or 0},
        sockets = item.sockets and #item.sockets or 0}
end

LuminaItems = {
    report = report,
    mutate = mutate,
    handlers = {
        item_bases = function() return item_bases() end,
        craft = function(request) return craft(request.spec) end,
        uniques = function() return {uniques = unique_list()} end,
        unique = function(request) return unique(request.id) end,
        anoints = function() return {anoints = anoints()} end,
        item_info = item_info,
    },
}
