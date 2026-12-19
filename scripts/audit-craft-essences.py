#!/usr/bin/env python3
"""Audit exact Essence and Verisium Alloy rows in Lumina's pinned offline catalog."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "src-tauri/resources/catalog.sqlite3"
OUTPUT = ROOT / "src/craft-essence-data.json"
PIN = ROOT / "scripts/catalog-source.json"
SEPARATOR = " \u00b7 "
DESCRIPTION = "Description" + SEPARATOR + "Upgrades a Magic item to a Rare item, adding a guaranteed modifier"
DIRECTIONS = "Directions" + SEPARATOR + "Right click this item then left click a Magic item to apply it."
REPLACEMENT_DIRECTIONS = "Directions" + SEPARATOR + "Right click this item then left click a Rare item to apply it."
REPLACEMENT = "Description" + SEPARATOR + "Removes a random modifier and augments a Rare item with a new guaranteed modifier"
FRACTURED_REPLACEMENT = "Description" + SEPARATOR + "Removes a random modifier and augments a Rare item with a new guaranteed Fractured Crafted modifier"
BREACH_ID = "currency:Metadata/Items/Currency/CurrencyCorruptedEssenceBreach"
ALLOY_PREFIX = "currency:Metadata/Items/Currency/CurrencyVerisiumAlloy"
ALLOY_ID = re.compile(re.escape(ALLOY_PREFIX) + r"(?:[1-9]|1[0-3])")
DEFERRED_EFFECTS = {"currency:Metadata/Items/Currency/CurrencyCorruptedEssenceInsanity"}

CLASSES = {
    "Ring": "Rings", "Amulet": "Amulets", "Belt": "Belts", "Body Armour": "Body Armours",
    "Boots": "Boots", "Gloves": "Gloves", "Helmet": "Helmets", "Bow": "Bows",
    "Crossbow": "Crossbows", "Wand": "Wands", "Sceptre": "Sceptres",
    "Quiver": "Quivers", "Staff": "Staves", "One Hand Mace": "One Hand Maces",
    "Two Hand Mace": "Two Hand Maces", "Warstaff": "Quarterstaves", "Spear": "Spears",
    "Talisman": "Talismans", "Focus": "Foci", "TrapTool": "Traps", "Dagger": "Daggers", "Claw": "Claws",
    "Buckler": "Bucklers", "CrestShield": "Crest Shields", "Targe": "Targes", "TowerShield": "Tower Shields",
    "One Hand Sword": "One Hand Swords", "Two Hand Sword": "Two Hand Swords",
}
# The installed EE2 reference explicitly maps ItemCategory.Warstaff to Quarterstaves and
# ItemCategory.Trap (=TrapTool) to Traps; named pinned bases corroborate both mappings.
CLASS_WITNESSES = {
    "Staff": ("base:Metadata/Items/Weapons/TwoHandWeapons/Staves/FourStaff1", "staff", False),
    "Warstaff": ("base:Metadata/Items/Weapons/TwoHandWeapons/Staves/FourQuarterstaff1", "warstaff", True),
    "TrapTool": ("base:Metadata/Items/Weapons/TwoHandWeapons/Traps/FourTrap1", "trap", True),
    # Every witness is the named ordinary base, not a Runeforged/endgame/unique variant.
    # The generic shield tag is shared and is intentionally never used as an alias.
    "Buckler": ("base:Metadata/Items/Armours/Shields/FourShieldDex1", "buckler", True),
    "CrestShield": ("base:Metadata/Items/Armours/Shields/FourShieldStrInt1", "crest", True),
    "Targe": ("base:Metadata/Items/Armours/Shields/FourShieldStrDex1", "targe", True),
    "TowerShield": ("base:Metadata/Items/Armours/Shields/FourShieldStr1", "str_shield", True),
    "One Hand Sword": (
        "base:Metadata/Items/Weapons/OneHandWeapons/OneHandSwords/FourOneHandSword1", "sword one_hand_weapon", True
    ),
    "Two Hand Sword": (
        "base:Metadata/Items/Weapons/TwoHandWeapons/TwoHandSwords/FourTwoHandSword1", "sword two_hand_weapon", True
    ),
}



def exact_strings(raw: str, limit: int):
    values = json.loads(raw)
    if not isinstance(values, list) or not values or len(values) > 16 or not all(
        isinstance(value, str) and value.strip() == value and 0 < len(value) <= limit for value in values
    ) or len(values) != len(set(values)):
        return None
    return values


def audit(db: sqlite3.Connection):
    [(game, patch, generated, sha)] = db.execute("SELECT * FROM info").fetchall()
    pin = json.loads(PIN.read_text(encoding="utf-8"))
    if (game, patch, generated, sha) != ("poe2", pin["patch"], pin["generatedAt"], pin["sha256"]):
        raise ValueError("Catalog metadata does not match the local PoE2 catalog pin.")
    for raw_class, (base_id, tags_label, exclusive_tag) in CLASS_WITNESSES.items():
        required_tags = set(tags_label.split())
        result = db.execute(
            "SELECT e.category,b.tags FROM entry e JOIN base b ON b.id=e.id WHERE e.kind='base' AND e.id=?",
            (base_id,),
        ).fetchone()
        if not result or result[0] != CLASSES[raw_class] or not required_tags.issubset(json.loads(result[1])):
            raise ValueError(f"Catalog class witness does not match {raw_class} -> {CLASSES[raw_class]}.")
        if exclusive_tag:
            tagged = {category for category, tags in db.execute(
                "SELECT e.category,b.tags FROM entry e JOIN base b ON b.id=e.id WHERE b.pool IS NOT NULL"
            ) if required_tags.issubset(json.loads(tags))}
            if tagged != {CLASSES[raw_class]}:
                raise ValueError(f"Catalog tag no longer distinguishes {raw_class}: {tagged}.")
    candidates = db.execute(
        "SELECT id,name,facts FROM entry WHERE kind='currency' AND name LIKE '%Essence%' ORDER BY id"
    ).fetchall()
    alloy_candidates = db.execute(
        "SELECT id,name,facts FROM entry WHERE kind='currency' AND id LIKE ? ORDER BY id",
        (ALLOY_PREFIX + "%",),
    ).fetchall()
    if {ident for ident, _, _ in alloy_candidates} != {ALLOY_PREFIX + str(index) for index in range(1, 14)}:
        raise ValueError("The pinned catalog must have exactly the 13 verified Verisium Alloy currency IDs.")
    named_counts = Counter(name.casefold() for _, name, _ in candidates + alloy_candidates)
    rows = []
    replacement_rows = []
    alloy_rows = []
    skips = Counter()
    skipped = []
    def skip(name: str, cls: str, reason: str):
        skips[reason] += 1
        skipped.append((name, cls, reason))
    for currency_id, currency_name, raw_facts in candidates + alloy_candidates:
        facts = json.loads(raw_facts)
        alloy = ALLOY_ID.fullmatch(currency_id) is not None
        if named_counts[currency_name.casefold()] != 1:
            skip(currency_name, "", "Ambiguous exact currency name")
            continue
        normal = {" ".join(fact.split()) for fact in facts}
        addition = DESCRIPTION in normal and DIRECTIONS in normal
        replacement = REPLACEMENT in normal and REPLACEMENT_DIRECTIONS in normal
        fractured = (currency_id == BREACH_ID and currency_name == "Essence of the Breach" and
                      FRACTURED_REPLACEMENT in normal and REPLACEMENT_DIRECTIONS in normal)
        if alloy and (not replacement or addition or fractured):
            skip(currency_name, "", "No verified unambiguous Alloy replacement action")
            continue
        if sum((addition, replacement, fractured)) != 1:
            skip(currency_name, "", "No verified unambiguous additive or Rare replacement action")
            continue
        if currency_id in DEFERRED_EFFECTS:
            skip(currency_name, "", "Deferred corruption effect outside the preview")
            continue
        targets = defaultdict(list)
        for fact in facts:
            if not fact.startswith("Applies to "):
                continue
            classes, *mods = fact.removeprefix("Applies to ").split(SEPARATOR)
            for target in classes.split(", "):
                if target in CLASSES:
                    targets[target].append(mods[0] if len(mods) == 1 else None)
        if not targets:
            skip(currency_name, "", "No supported exact base class")
        for family, ids in sorted(targets.items()):
            cls = CLASSES[family]
            if len(ids) != 1 or not ids[0]:
                skip(currency_name, cls, "No single canonical affix ID")
                continue
            ident = ids[0]
            if ident.startswith("EssenceDisplay") or not re.fullmatch(r"[A-Za-z0-9_]+", ident):
                skip(currency_name, cls, "Not a concrete modifier ID")
                continue
            result = db.execute(
                "SELECT name,kind,domain,required,groups_json,lines_json,essence FROM affix WHERE id=?", (ident,)
            ).fetchone()
            if result is None:
                skip(currency_name, cls, "Missing catalog affix")
                continue
            name, side, domain, level, groups_json, lines_json, essence_only = result
            groups, lines = exact_strings(groups_json, 150), exact_strings(lines_json, 500)
            if domain != "item" or side not in {"prefix", "suffix"} or not name or not 1 <= level <= 100 or not groups or not lines:
                skip(currency_name, cls, "Incomplete or non-item affix")
                continue
            if fractured and (cls not in {"Rings", "Amulets"} or ident != "EssenceBreach" or
                              lines != ["+20% to Maximum Quality"] or groups != ["LocalMaximumQuality"] or side != "prefix"):
                skip(currency_name, cls, "Unexpected fractured output; no preview")
                continue
            if alloy and not ident.startswith("Alloy"):
                skip(currency_name, cls, "Alloy currency did not resolve to a canonical Alloy affix")
                continue
            destination = alloy_rows if alloy else rows if addition else replacement_rows
            destination.append({
                **({} if addition else {"fractured": fractured}),
                "currencyId": currency_id,
                "currencyName": currency_name,
                "baseClass": cls,
                "affix": {"id": ident, "name": name, "side": side, "groups": sorted(groups), "lines": lines,
                          "level": level, "ordinary": essence_only == 0},
            })
    for section in [rows, replacement_rows, alloy_rows]:
        section.sort(key=lambda row: (row["currencyName"].casefold(), row["currencyId"], row["baseClass"]))
    if not rows or not replacement_rows or not alloy_rows:
        raise ValueError("One of the verified Essence maps is unexpectedly empty.")
    data = {"patch": patch, "archiveSha256": sha, "rows": rows, "replacementRows": replacement_rows, "alloyRows": alloy_rows}
    return data, len(candidates), len(alloy_candidates), skips, skipped


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--out", type=Path, default=OUTPUT)
    parser.add_argument("--check", action="store_true", help="Verify deterministic checked-in bytes without writing.")
    args = parser.parse_args()
    with sqlite3.connect(args.catalog.resolve().as_uri() + "?mode=ro", uri=True) as db:
        data, currencies, alloy_candidates, skips, skipped = audit(db)
    generated = (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    if args.check:
        if not args.out.is_file() or args.out.read_bytes() != generated:
            raise SystemExit("Generated Essence map differs; run scripts/audit-craft-essences.py.")
    else:
        args.out.write_bytes(generated)
    print(f"{data['patch']}: {currencies} named Essence candidates, {len(data['rows'])} exact class/affix pairs across "
          f"{len(set(row['currencyId'] for row in data['rows']))} verified currencies.")
    replacements = data["replacementRows"]
    print(f"Rare replacement: {len(replacements)} exact class/affix pairs across "
          f"{len(set(row['currencyId'] for row in replacements))} currencies; "
          f"{sum(row['fractured'] for row in replacements)} explicitly fractured routes.")
    alloys = data["alloyRows"]
    print(f"Verisium Alloy: {alloy_candidates} named candidates, {len(alloys)} exact class/affix pairs across "
          f"{len(set(row['currencyId'] for row in alloys))} currencies.")
    for reason, count in sorted(skips.items()):
        print(f"Skipped {count}: {reason}")
    print("Skipped items (currency / supported class when available):")
    for name, cls, reason in skipped:
        print(f"  {name}" + (f" / {cls}" if cls else "") + f": {reason}")


if __name__ == "__main__":
    main()
