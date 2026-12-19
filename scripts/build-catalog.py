"""Build Lumina's read-only, patch-pinned PoE2 catalog from ExileData."""
import argparse
from contextlib import closing
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
from zipfile import ZipFile

from exiledata import archive_bytes

ROOT = Path(__file__).resolve().parents[1]
PIN = ROOT / "scripts" / "catalog-source.json"
TARGET = ROOT / "src-tauri" / "resources" / "catalog.sqlite3"
SCHEMA_VERSION = 6
LINK = re.compile(r"\[([^][|]+)(?:\|([^][]+))?\]")
RANGE = re.compile(r"\((-?\d+(?:\.\d+)?)[-–](-?\d+(?:\.\d+)?)\)")
NUMBER = re.compile(r"\d+(?:\.\d+)?")
SKIP_CLASSES = {"HiddenItem", "Microtransaction", "QuestItem", "InstanceLocalItem", "ConventionTreasure"}


def plain(value):
    return LINK.sub(lambda match: match[2] or match[1], value).strip()


def strings(value):
    if isinstance(value, str):
        return [plain(value)] if value else []
    if isinstance(value, list):
        return [text for x in value for text in strings(x)]
    return []


def shape(text):
    return " ".join(NUMBER.sub("#", RANGE.sub("#", text)).lower().split())


def number_details(line):
    bounds = []
    offset = 0
    for match in RANGE.finditer(line):
        bounds.extend([float(x), float(x)] for x in NUMBER.findall(line[offset:match.start()]))
        bounds.append(sorted((float(match[1]), float(match[2]))))
        offset = match.end()
    bounds.extend([float(x), float(x)] for x in NUMBER.findall(line[offset:]))
    return bounds


def label(key):
    return key.replace("_", " ").capitalize()


def fields(data, keys):
    facts = []
    for key in keys:
        value = data.get(key)
        if isinstance(value, dict) and set(value) == {"min", "max"}:
            value = value["min"] if value["min"] == value["max"] else f'{value["min"]}–{value["max"]}'
        if isinstance(value, (str, int, float)) and value:
            facts.append(f"{label(key)} · {plain(str(value))}")
    return facts


def build(db, source, pin):
    names = {name.split("/", 1)[1]: name for name in source.namelist() if "/" in name}
    def rows(table):
        binary = source.read(names[table + ".min.json"])
        return json.loads(binary)

    def entry(kind, ident, name, category, facts, keywords=""):
        if not name or len(name) > 200 or name.lstrip().casefold().startswith("[dnt"):
            return
        facts = [fact[:600] for fact in facts if fact][:60]
        rid = kind + ":" + str(ident)
        db.execute("INSERT INTO entry VALUES (?, ?, ?, ?, ?)", (rid, kind, name, category, json.dumps(facts, ensure_ascii=False)))
        db.execute("INSERT INTO search VALUES (?, ?, ?, ?)", (rid, name, category, " ".join([keywords, *facts[:12]])))
        return rid
    db.executescript("""
        CREATE TABLE info (game TEXT, patch TEXT, generated TEXT, archive_sha TEXT);
        CREATE TABLE entry (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE,
            category TEXT NOT NULL, facts TEXT NOT NULL) WITHOUT ROWID;
        CREATE INDEX entry_name ON entry(name, kind);
        CREATE VIRTUAL TABLE search USING fts5(id UNINDEXED, name, category, keywords, prefix='2 3');
        CREATE TABLE base (id TEXT PRIMARY KEY, pool INTEGER, implicits TEXT NOT NULL, tags TEXT NOT NULL) WITHOUT ROWID;
        CREATE TABLE affix (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, domain TEXT NOT NULL,
            required INTEGER NOT NULL, groups_json TEXT NOT NULL, lines_json TEXT NOT NULL,
            bounds_json TEXT NOT NULL, weights_json TEXT NOT NULL, essence INTEGER NOT NULL) WITHOUT ROWID;
        CREATE TABLE affix_shape (shape TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (shape, id)) WITHOUT ROWID;
        CREATE TABLE pool (pool INTEGER NOT NULL, id TEXT NOT NULL, PRIMARY KEY (pool, id)) WITHOUT ROWID;
    """)
    db.execute("INSERT INTO info VALUES (?, ?, ?, ?)", ("poe2", pin["patch"], pin["generatedAt"], pin["sha256"]))
    bases = rows("base_items")
    classes = rows("item_classes")
    pools = {}
    pool_data_sets = (pool for groups in rows("mods_by_base").values() for pool in groups.values())
    for pool, pool_data in enumerate(pool_data_sets, 1):
        ids = {mod for family in pool_data["mods"].values() for group in family.values() for mod in group}
        if not ids:
            continue
        db.executemany("INSERT INTO pool VALUES (?, ?)", ((pool, item) for item in sorted(ids)))
        pools.update(dict.fromkeys(pool_data["bases"], pool))
    essences = rows("essences")
    augments = rows("augments")
    for ident, item in bases.items():
        item_class = item["item_class"]
        if item.get("release_state") != "released" or item_class in SKIP_CLASSES or "Skill Gem" in item_class:
            continue
        # 1.0 quest copies use the same name as stackable trade materials.
        if ident.startswith("Metadata/Items/Currency/Conquerors") and ident.endswith("Quest"):
            continue
        category = classes.get(item_class, {}).get("name") or item_class
        props = item.get("properties", {})
        implicit = strings(item.get("implicit_text", []))
        facts = fields(item, ("drop_level",)) + fields(item.get("requirements", {}), ("level", "strength", "dexterity", "intelligence"))
        facts += fields(props, ("armour", "evasion", "evasion_rating", "energy_shield", "socket_limit", "stack_size", "description", "directions"))
        for damage in ("physical", "fire", "cold", "lightning", "chaos"):
            low, high = (props.get(f"{damage}_damage_{end}") for end in ("min", "max"))
            if low is not None and high is not None:
                facts.append(f"{damage.title()} damage · {low}–{high}")
        if props.get("attack_time"):
            facts.append(f"Attacks per second · {1000 / props['attack_time']:.2f}")
        if props.get("critical_strike_chance"):
            facts.append(f"Critical strike chance · {props['critical_strike_chance'] / 100:g}%")
        facts += ["Implicit · " + text for text in implicit]
        augment = augments.get(ident)
        if augment:
            facts += fields(augment, ("required_level", "limit"))
            for slot, effect in augment.get("categories", {}).items():
                facts.extend(slot + " · " + line for line in strings(effect.get("stat_text", [])))
        if essence := essences.get(ident):
            for rule in essence.get("mods", []):
                targets = ", ".join(rule.get("item_classes", []))
                if targets:
                    facts.append("Applies to " + targets + (" · " + rule["mod"] if rule.get("mod") else ""))
        kind = "currency" if augment or ident.startswith("Metadata/Items/Currency/") else "base"
        rid = entry(kind, ident, item.get("name"), category, facts)
        if kind == "base" and rid:
            db.execute("INSERT INTO base VALUES (?, ?, ?, ?)", (
                rid, pools.get(ident), json.dumps(item.get("implicits", [])), json.dumps(item.get("tags", []))))
    for ident, unique in rows("unique_details").items():
        name = unique.get("name")
        if name:
            entry("unique", ident, name, unique.get("item_class") or "Unique", fields(unique, ("origin", "flavour_text")))
    skills = rows("skills")
    for ident, gem in rows("skill_gems").items():
        base = gem.get("base_item", {})
        if base.get("release_state") != "released":
            continue
        category = {"active": "Skill gem", "support": "Support gem", "meta": "Meta gem"}.get(gem.get("gem_type"), "Gem")
        facts = strings(gem.get("support_text")) + fields(gem, ("max_level",))
        if gem.get("tags"):
            facts.append("Tags · " + ", ".join(label(tag) for tag in gem["tags"]))
        for skill_id in gem.get("grants_skills", []):
            skill = skills.get(skill_id, {})
            facts += strings(skill.get("active_skill", {}).get("description", ""))
            if skill.get("cast_time") and "spell" in gem.get("tags", []) and not skill.get("is_support"):
                facts.append(f"Cast time · {skill['cast_time'] / 1000:g} s")
            restrictions = skill.get("active_skill", {}).get("weapon_restrictions", [])
            if restrictions:
                facts.append("Weapons · " + ", ".join(classes.get(key, {}).get("name") or key for key in restrictions))
        for level in ("1", "5", "10", "15", "20"):
            req = fields(gem.get("requirements", {}).get(level, {}), ("level", "strength", "dexterity", "intelligence"))
            if req:
                facts.append(f"Gem level {level} · " + ", ".join(req))
        entry("gem", ident, base.get("display_name"), category, facts)
    characters = rows("characters")
    character_names = {item["metadata_id"]: item["name"] for item in characters}
    for item in characters:
        entry("class", item["metadata_id"], item["name"], "Character class", fields(item["base_stats"], ("strength", "dexterity", "intelligence", "life", "mana")))
    for ident, item in rows("ascendancies").items():
        if not item.get("disabled"):
            entry("ascendancy", ident, item.get("name"), "Ascendancy", [character_names.get(item.get("character"), "")])
    monsters = rows("monsters")
    boss_areas = {}
    world = rows("world_areas")
    for ident, area in world.items():
        if not area.get("area_level") or not area.get("name") or area["name"] == "NULL":
            continue
        bosses = []
        for monster_id in area.get("bosses", []):
            monster = monsters.get(monster_id, {})
            name = monster.get("name")
            if not name or name.startswith("["):
                continue
            bosses.append(name)
            boss_areas.setdefault(monster_id, set()).add(area["name"])
        facts = fields(area, ("act", "area_level")) + ["Waypoint"] * bool(area.get("has_waypoint"))
        adjacent = {world[key]["name"] for key in area.get("connections", []) if key in world
                    and world[key].get("name") and not world[key]["name"].startswith(("[", "NULL"))}
        facts += ["Boss · " + name for name in dict.fromkeys(bosses)]
        if adjacent:
            facts.append("Connections · " + ", ".join(sorted(adjacent)))
        entry("area", ident, area["name"], "Area", facts)
    for ident, areas in boss_areas.items():
        entry("boss", ident, monsters[ident]["name"], "Boss", ["Area · " + name for name in sorted(areas)])
    for ident, keyword in rows("keywords").items():
        entry("mechanic", ident, plain(keyword.get("term") or ""), "Mechanic", strings(keyword.get("definition")))
    for ident, node in rows("passive_skill_trees/Atlas")["passives"].items():
        if not node.get("stat_text") or node.get("is_icon_only"):
            continue
        kind = "Atlas notable" if node.get("is_notable") else "Atlas passive"
        entry("atlas", ident, node.get("name"), kind, strings(node["stat_text"]))
    tree = rows("passive_skill_trees/Default")
    nodes = tree.get("passives", {})
    for ident, node in nodes.items():
        if not isinstance(node, dict):
            continue
        kind = "Keystone" if node.get("is_keystone") else "Notable" if node.get("is_notable") else "Passive skill"
        entry("passive", ident, node.get("name"), kind, strings(node.get("stat_text", [])))
    for ident, item in rows("mods").items():
        kind, domain = item.get("generation_type", ""), item.get("domain", "")
        if domain not in {"item", "map", "area", "abyss", "tablet", "flask", "jewel", "sanctum_relic", "undefined"}:
            continue
        lines = [line for text in strings(item.get("text")) for line in text.splitlines() if line.strip()]
        if not lines:
            continue
        name = item.get("name") or lines[0]
        min_level = item.get("required_level", 0)
        groups = item.get("groups", [])
        weights = item.get("spawn_weights", [])
        db.execute("INSERT INTO affix VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", (
            ident, name, kind, domain, min_level, json.dumps(groups), json.dumps(lines),
            json.dumps([number_details(line) for line in lines]), json.dumps(weights),
            int(item.get("is_essence_only", False))))
        db.executemany("INSERT OR IGNORE INTO affix_shape VALUES (?, ?)", ((shape(line), ident) for line in lines))
        entry("affix", ident, name, label(kind or domain), lines + [f"Minimum item level · {min_level}"] * bool(min_level), " ".join(groups))
    db.execute("INSERT INTO search(search) VALUES ('optimize')")
    db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    if db.execute("SELECT count(*) FROM entry").fetchone()[0] < 1000:
        raise ValueError("Catalog is unexpectedly incomplete")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="Use a copy of the pinned archive")
    parser.add_argument("--output", type=Path, default=TARGET)
    parser.add_argument("--ensure", action="store_true", help="Reuse an existing catalog if it has the pinned source")
    args = parser.parse_args()
    pin = json.loads(PIN.read_text(encoding="utf-8"))
    target = args.output.resolve()
    if args.ensure and target.is_file():
        try:
            with closing(sqlite3.connect(target.as_uri() + "?mode=ro", uri=True)) as existing:
                info = existing.execute("SELECT patch, archive_sha FROM info WHERE game='poe2'").fetchone()
                if (info == (pin["patch"], pin["sha256"]) and existing.execute("PRAGMA user_version").fetchone() == (SCHEMA_VERSION,)
                        and existing.execute("PRAGMA quick_check").fetchone() == ("ok",)):
                    return
        except sqlite3.Error:
            pass
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="catalog-build-", dir=target.parent) as scratch:
        temporary = Path(scratch) / target.name
        with ZipFile(io.BytesIO(archive_bytes(args.archive, pin))) as source, closing(sqlite3.connect(temporary)) as db:
            with db:
                build(db, source, pin)
        with closing(sqlite3.connect(temporary)) as check:
            if check.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise ValueError("SQLite integrity check failed")
        os.replace(temporary, target)
        print(f"PoE2 {pin['patch']} catalog · {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
