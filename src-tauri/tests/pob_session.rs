use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    time::{Duration, Instant},
};

const RANGER_XML: &str = include_str!("../../tests/fixtures/pob-ranger.xml");
const WITCH_XML: &str = include_str!("../../tests/fixtures/pob-witch.xml");

struct Session {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
}

impl Session {
    fn start() -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_lumina"))
            .arg("--pob-session")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let input = child.stdin.take().unwrap();
        let output = BufReader::new(child.stdout.take().unwrap());
        Self {
            child,
            input,
            output,
        }
    }

    fn send(&mut self, request: Value) -> (Value, Duration) {
        let started = Instant::now();
        writeln!(self.input, "{request}").unwrap();
        self.input.flush().unwrap();
        let mut line = String::new();
        self.output.read_line(&mut line).unwrap();
        let value: Value = serde_json::from_str(&line).unwrap();
        assert!(value.get("error").is_none(), "{request}: {value}");
        (value, started.elapsed())
    }

    fn call(&mut self, request: Value) -> Value {
        self.send(request).0
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn one_shot(xml: &str) -> Value {
    one_shot_with(json!({ "xml": xml }))
}

fn one_shot_with(request: Value) -> Value {
    let mut child = Command::new(env!("CARGO_BIN_EXE_lumina"))
        .arg("--pob-worker")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(request.to_string().as_bytes())
        .unwrap();
    let output = child.wait_with_output().unwrap();
    serde_json::from_slice(&output.stdout).unwrap()
}

fn stat(value: &Value, key: &str) -> f64 {
    value["stats"][key].as_f64().unwrap_or_default()
}

#[test]
fn session_matches_the_one_shot_engine_and_upstream_numbers() {
    let mut session = Session::start();
    for xml in [RANGER_XML, WITCH_XML] {
        let opened = session.call(json!({"cmd": "open", "xml": xml}));
        let reference = one_shot(xml);
        assert_eq!(opened["stats"], reference["stats"]);
        assert!(opened["tree_nodes"].as_array().unwrap().len() > 2000);
    }
    // Same Ranger numbers as standalone PoB2 0.23.1.
    let ranger = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    assert!((stat(&ranger, "FullDPS") - 17.5727).abs() < 0.01);
    assert_eq!(stat(&ranger, "Life"), 452.0);
    assert_eq!(stat(&ranger, "Mana"), 172.0);
    assert_eq!(stat(&ranger, "FireResist"), -26.0);
    assert_eq!(ranger["points"]["available"], 53);
    assert_eq!(ranger["points"]["used"], 0);
}

#[test]
fn edits_undo_and_redo_restore_identical_results() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let power = session.call(json!({"cmd": "node_power", "metric": ""}));
    let rows = power["rows"].as_array().unwrap();
    let target = rows
        .iter()
        .filter(|row| row["alloc"] == false && row["distance"] == 1)
        .max_by(|a, b| {
            a["offence"]
                .as_f64()
                .unwrap_or_default()
                .total_cmp(&b["offence"].as_f64().unwrap_or_default())
        })
        .expect("a reachable passive");
    assert!(target["offence"].as_f64().unwrap() > 0.0);
    let node = target["id"].clone();

    let preview = session
        .call(json!({"cmd": "preview", "op": {"kind": "passive", "node": node, "allocate": true}}));
    let (applied, elapsed) = session.send(json!({"cmd": "apply", "label": "Allocate",
        "ops": [{"kind": "passive", "node": node, "allocate": true}]}));
    assert_eq!(preview["stats"], applied["stats"]);
    assert!(stat(&applied, "FullDPS") > stat(&opened, "FullDPS"));
    assert_eq!(applied["points"]["used"], 1);
    assert_eq!(applied["history"]["undo"][0], "Allocate");
    assert!(applied["xml"].as_str().unwrap().contains("PathOfBuilding2"));
    if !cfg!(debug_assertions) {
        assert!(elapsed < Duration::from_millis(150), "{elapsed:?}");
    }

    let gem = session.call(json!({"cmd": "apply", "label": "Gem level",
        "ops": [{"kind": "gem", "group": 1, "index": 1, "level": 10, "quality": 0}]}));
    assert!(stat(&gem, "FullDPS") > stat(&applied, "FullDPS"));

    let undone = session.call(json!({"cmd": "undo"}));
    assert_eq!(undone["stats"], applied["stats"]);
    assert_eq!(undone["clean"], false);
    let original = session.call(json!({"cmd": "undo"}));
    assert_eq!(original["stats"], opened["stats"]);
    assert_eq!(original["clean"], true);
    assert_eq!(original["history"]["redo"].as_array().unwrap().len(), 2);
    let redone = session.call(json!({"cmd": "redo"}));
    assert_eq!(redone["stats"], applied["stats"]);

    // A refused change leaves the build untouched.
    writeln!(
        session.input,
        "{}",
        json!({"cmd": "apply", "label": "Bad",
        "ops": [{"kind": "passive", "node": 999_999_999u64, "allocate": true}]})
    )
    .unwrap();
    let mut line = String::new();
    session.output.read_line(&mut line).unwrap();
    assert!(line.contains("error"));
    let report = session.call(json!({"cmd": "report", "full": false}));
    assert_eq!(report["stats"], applied["stats"]);
}

#[test]
fn supports_are_ranked_and_previews_do_not_commit() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let ranked = session.call(json!({"cmd": "gem_power", "group": 1, "metric": "FullDPS"}));
    let rows = ranked["rows"].as_array().unwrap();
    assert!(rows.len() > 50);
    let rakiata = rows
        .iter()
        .find(|row| row["name"] == "Rakiata's Flow")
        .expect("lineage support listed");
    assert!(rakiata["delta"].as_f64().unwrap() > 20.0);
    assert!(rows.iter().all(|row| row["name"] != "Elemental Focus"));
    let deltas: Vec<f64> = rows
        .iter()
        .map(|row| row["delta"].as_f64().unwrap())
        .collect();
    assert!(deltas.windows(2).all(|pair| pair[0] >= pair[1]));

    let level = session.call(json!({"cmd": "preview", "op": {"kind": "level", "level": 60}}));
    assert!(stat(&level, "Life") > stat(&opened, "Life"));
    let after = session.call(json!({"cmd": "report", "full": false}));
    assert_eq!(after["stats"], opened["stats"]);
    assert_eq!(after["level"], 30);

    // Same swap preview and pre-equip check as the one-shot worker.
    let bow = "Item Class: Bows
Rarity: Rare
Viper Reach
Cultist Bow
--------
Item Level: 34
--------
+25 to Dexterity
40% increased Physical Damage";
    let swap = session
        .call(json!({"cmd": "preview", "op": {"kind": "gear", "slot": "Weapon 1", "item": bow}}));
    assert_eq!(swap["pre_equip_shortfalls"]["Dex"], 15);
    assert_eq!(swap["stats"], swap["replacement"]);
    let reference = one_shot_with(json!({"xml": RANGER_XML, "item": bow, "slot": "Weapon 1"}));
    assert_eq!(swap["replacement"], reference["replacement"]);
    assert_eq!(swap["comparison_base"], reference["comparison_base"]);

    let geometry = session.call(json!({"cmd": "geometry"}));
    assert!(geometry["nodes"].as_array().unwrap().len() > 2000);
    assert!(!geometry["arcs"].as_array().unwrap().is_empty());
}

#[test]
fn attribute_nodes_and_tree_specs_follow_pob2() {
    let mut session = Session::start();
    session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    // 56651 Projectile Damage, then 38143, the nearest "+5 to any Attribute" node.
    let base = session.call(json!({"cmd": "report", "full": false}));
    let stat = |report: &Value, key: &str| report["stats"][key].as_f64().unwrap();
    for (attribute, key) in [(1, "Str"), (2, "Dex"), (3, "Int")] {
        let preview = session.call(json!({"cmd": "preview", "op": {"kind": "passive", "node": 38143, "allocate": true, "attribute": attribute}}));
        assert_eq!(stat(&preview, key) - stat(&base, key), 5.0, "{key}");
        assert_eq!(preview["attribute"], attribute);
        assert!(preview["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .any(|id| id == 38143));
    }
    let chosen = session.call(json!({"cmd": "apply", "ops": [{"kind": "passive", "node": 38143, "allocate": true, "attribute": 3}], "label": "Int"}));
    assert_eq!(stat(&chosen, "Int") - stat(&base, "Int"), 5.0);
    let switched = session.call(json!({"cmd": "apply", "ops": [{"kind": "passive", "node": 38143, "allocate": true, "attribute": 1}], "label": "Str"}));
    assert_eq!(stat(&switched, "Str") - stat(&base, "Str"), 5.0);
    assert_eq!(stat(&switched, "Int"), stat(&base, "Int"));

    let copied = session.call(json!({"cmd": "apply", "ops": [{"kind": "spec", "action": "copy", "name": "Leveling"}], "label": "copy"}));
    assert_eq!(copied["sets"]["tree"]["active"], 2);
    assert_eq!(copied["allocated"], switched["allocated"]);
    let fresh = session
        .call(json!({"cmd": "apply", "ops": [{"kind": "spec", "action": "new"}], "label": "new"}));
    assert_eq!(fresh["sets"]["tree"]["choices"][2]["name"], "New Tree");
    assert_eq!(fresh["allocated"].as_array().unwrap().len(), 1);
    let renamed = session.call(json!({"cmd": "apply", "ops": [{"kind": "spec", "action": "rename", "id": 3, "name": "Endgame"}], "label": "rename"}));
    assert_eq!(renamed["sets"]["tree"]["choices"][2]["name"], "Endgame");
    let deleted = session.call(json!({"cmd": "apply", "ops": [{"kind": "spec", "action": "delete", "id": 3}], "label": "delete"}));
    assert_eq!(deleted["sets"]["tree"]["active"], 2);
    assert_eq!(deleted["allocated"], switched["allocated"]);
    writeln!(session.input, "{}", json!({"cmd": "apply", "ops": [{"kind": "spec", "action": "delete", "id": 9}], "label": "bad"})).unwrap();
    session.input.flush().unwrap();
    let mut line = String::new();
    session.output.read_line(&mut line).unwrap();
    let refused: Value = serde_json::from_str(&line).unwrap();
    assert_eq!(refused["error"], "A build keeps at least one passive tree.");
    // Repeated full reloads must stay inside the worker's memory limit.
    for _ in 0..3 {
        for _ in 0..6 {
            session.call(json!({"cmd": "undo"}));
        }
        for _ in 0..6 {
            session.call(json!({"cmd": "redo"}));
        }
    }
    for _ in 0..6 {
        session.call(json!({"cmd": "undo"}));
    }
    let undone = session.call(json!({"cmd": "report", "full": false}));
    assert_eq!(
        undone["sets"]["tree"]["choices"].as_array().unwrap().len(),
        1
    );
    assert_eq!(stat(&undone, "Str"), stat(&base, "Str"));
}

#[test]
fn skill_groups_take_weapon_sets_and_gem_order() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let gems = opened["gems"].as_array().unwrap();
    assert_eq!(gems[0]["support"], false);
    assert_eq!(gems[1]["support"], true);
    assert!(gems[1]["id"]
        .as_str()
        .unwrap()
        .ends_with("ElementalFocusSupport"));
    assert_eq!(opened["skill_groups"][0]["skills"][0], "Lightning Arrow");
    assert!(opened["stats"]["SpiritUnreserved"].is_number());

    let ranked = session.call(json!({"cmd": "gem_power", "group": 1, "metric": "FullDPS"}));
    assert_eq!(ranked["base"], opened["stats"]["FullDPS"]);
    // EHP rankings leave large garbage; LuaJIT must not reach the memory limit between requests.
    for metric in ["TotalEHP", "FullDPS", "TotalEHP", "CombinedDPS"] {
        let rows = session.call(json!({"cmd": "gem_power", "group": 1, "metric": metric}));
        assert!(!rows["rows"].as_array().unwrap().is_empty(), "{metric}");
    }
    let memory = session.call(json!({"cmd": "ping"}))["memory"]
        .as_f64()
        .unwrap();
    assert!(memory < 320.0 * 1024.0, "{memory} KiB");

    let swapped = session.call(json!({"cmd": "apply", "label": "Set II",
        "ops": [{"kind": "group", "group": 1, "slot": "Weapon 1 Swap"}]}));
    assert_eq!(swapped["skill_groups"][0]["slot"], "Weapon 1 Swap");
    assert_eq!(swapped["skill_groups"][0]["slot_enabled"], false);
    let cleared = session.call(json!({"cmd": "apply", "label": "Both",
        "ops": [{"kind": "group", "group": 1, "slot": ""}]}));
    assert!(cleared["skill_groups"][0].get("slot").is_none());
    assert_eq!(cleared["skill_groups"][0]["slot_enabled"], true);

    let moved = session.call(json!({"cmd": "apply", "label": "Move",
        "ops": [{"kind": "move_gem", "group": 1, "index": 2, "to": 1}]}));
    assert_eq!(moved["gems"][0]["name"], "Elemental Focus");
    assert_eq!(moved["gems"][1]["name"], "Lightning Arrow");
    session.call(json!({"cmd": "undo"}));
    session.call(json!({"cmd": "undo"}));
    let undone = session.call(json!({"cmd": "undo"}));
    assert_eq!(undone["gems"], opened["gems"]);
    assert_eq!(undone["clean"], true);
}

fn item_named<'a>(report: &'a Value, name: &str) -> &'a Value {
    report["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["name"] == name)
        .unwrap_or_else(|| panic!("{name} missing"))
}

fn slot_item(report: &Value, slot: &str) -> Value {
    report["item_slots"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["name"] == slot)
        .map(|row| row["item"].clone())
        .unwrap_or(Value::Null)
}

#[test]
fn items_craft_equip_swap_anoint_and_undo() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let gale = item_named(&opened, "Gale Loop")["id"].clone();
    let dusk = item_named(&opened, "Dusk Band")["id"].clone();
    assert_eq!(slot_item(&opened, "Ring 1"), gale);
    assert_eq!(opened["weapon_set"], 1);

    // Equipped items carry PoB2 affix tiers; tier 1 is the highest-level tier.
    let bow = item_named(&opened, "Storm String")["id"].clone();
    let info = session.call(json!({"cmd": "item_info", "id": bow}));
    assert!(info["lines"]
        .as_array()
        .unwrap()
        .iter()
        .any(|line| line["tier"]["type"] == "P" && line["tier"]["tier"].as_u64().unwrap() >= 1));

    // Moving a ring to the other ring slot swaps the two rings.
    let swapped = session.call(json!({"cmd": "apply", "label": "Swap",
        "ops": [{"kind": "equip", "id": gale, "slot": "Ring 2"}]}));
    assert_eq!(slot_item(&swapped, "Ring 2"), gale);
    assert_eq!(slot_item(&swapped, "Ring 1"), dusk);
    assert_eq!(stat(&swapped, "Life"), stat(&opened, "Life"));

    // A crafted amulet from PoB2's own mod data parses, equips and takes an anoint.
    let bases = session.call(json!({"cmd": "item_bases"}));
    let amulet = bases["types"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["type"] == "Amulet")
        .unwrap()["bases"][0]["name"]
        .clone();
    let craft = session.call(json!({"cmd": "craft", "spec": {"base": amulet, "rarity": "RARE", "name": "Test Charm", "ilvl": 82}}));
    let life = craft["prefixes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|series| series["group"] == "IncreasedLife")
        .unwrap();
    let crafted = session.call(json!({"cmd": "craft", "spec": {"base": amulet, "rarity": "RARE", "name": "Test Charm", "ilvl": 82,
        "prefixes": [{"id": life["tiers"][0]["id"], "range": 1}]}}));
    assert_eq!(crafted["chosen"].as_array().unwrap().len(), 1);
    let added = session.call(json!({"cmd": "apply", "label": "Add",
        "ops": [{"kind": "add_item", "text": crafted["text"], "slot": "Amulet"}]}));
    assert!(stat(&added, "Life") > stat(&opened, "Life"));
    let amulet_id = slot_item(&added, "Amulet");
    let anoints = session.call(json!({"cmd": "anoints"}));
    let node = anoints["anoints"][0]["id"].clone();
    session.call(json!({"cmd": "apply", "label": "Anoint",
        "ops": [{"kind": "anoint", "id": amulet_id, "node": node}]}));
    let anointed = session.call(json!({"cmd": "item_info", "id": amulet_id}));
    assert_eq!(anointed["anointed"].as_array().unwrap().len(), 1);

    // Unfit slots are refused with a scenario message and leave the build untouched.
    writeln!(
        session.input,
        "{}",
        json!({"cmd": "apply", "label": "Bad",
        "ops": [{"kind": "equip", "id": amulet_id, "slot": "Helmet"}]})
    )
    .unwrap();
    let mut line = String::new();
    session.output.read_line(&mut line).unwrap();
    assert!(line.contains("does not fit"), "{line}");

    let set = session.call(
        json!({"cmd": "apply", "label": "Set II", "ops": [{"kind": "weapon_set", "set": 2}]}),
    );
    assert_eq!(set["weapon_set"], 2);
    let deleted = session.call(json!({"cmd": "apply", "label": "Delete", "ops": [{"kind": "delete_item", "id": amulet_id}]}));
    assert_eq!(
        deleted["items"].as_array().unwrap().len(),
        opened["items"].as_array().unwrap().len()
    );

    let mut report = deleted;
    while report["clean"] != true {
        report = session.call(json!({"cmd": "undo"}));
    }
    assert_eq!(report["items"], opened["items"]);
    assert_eq!(report["weapon_set"], 1);
    assert_eq!(stat(&report, "Life"), stat(&opened, "Life"));
}

#[test]
fn configuration_options_report_defaults_and_reset() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let option = |report: &Value, key: &str| {
        report["settings"]
            .as_array()
            .unwrap()
            .iter()
            .find(|row| row["key"] == key)
            .cloned()
            .unwrap_or_else(|| panic!("{key} missing"))
    };
    let level = option(&opened, "enemyLevel");
    assert!(level.get("value").is_none());
    assert!(level["placeholder"].as_f64().unwrap() > 0.0);
    assert_eq!(option(&opened, "customMods")["label"], "Custom Modifiers");
    let boss = option(&opened, "enemyIsBoss");
    assert_eq!(boss["value"], boss["default"]);

    let changed = session.call(json!({"cmd": "apply", "label": "Boss", "full": true,
        "ops": [{"kind": "settings", "changes": [{"key": "enemyIsBoss", "value": "None"}, {"key": "enemyLevel", "value": 70}]}]}));
    assert_eq!(option(&changed, "enemyIsBoss")["value"], "None");
    assert_eq!(option(&changed, "enemyLevel")["value"], 70);
    // A reset sends no value: lists return to PoB2's default, numbers to their placeholder.
    let reset = session.call(json!({"cmd": "apply", "label": "Reset", "full": true,
        "ops": [{"kind": "settings", "changes": [{"key": "enemyIsBoss"}, {"key": "enemyLevel"}]}]}));
    assert_eq!(option(&reset, "enemyIsBoss")["value"], boss["default"]);
    assert!(option(&reset, "enemyLevel").get("value").is_none());
    assert_eq!(stat(&reset, "FullDPS"), stat(&opened, "FullDPS"));
}

fn calc_row<'a>(calcs: &'a Value, label: &str) -> &'a Value {
    calcs["sections"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|section| section["groups"].as_array().unwrap())
        .flat_map(|group| group["rows"].as_array().unwrap())
        .find(|row| row["label"] == label)
        .unwrap_or_else(|| panic!("{label} row missing"))
}

#[test]
fn calcs_sections_modes_and_breakdowns_leave_the_build_unchanged() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let before = session.call(json!({"cmd": "save"}))["xml"].clone();
    let calcs = session.call(json!({"cmd": "calcs", "mode": "EFFECTIVE"}));
    assert_eq!(calcs["mode"], "EFFECTIVE");
    assert!(calcs["sections"].as_array().unwrap().len() > 8);
    assert!(!calcs["skills"].as_array().unwrap().is_empty());
    let life = calc_row(&calcs, "Total");
    assert!(life["cells"][0]["text"].is_string());
    // Unbuffed leaves combat buffs out; the build's own Calcs input is restored afterwards.
    let unbuffed = session.call(json!({"cmd": "calcs", "mode": "UNBUFFED"}));
    assert_eq!(unbuffed["mode"], "UNBUFFED");
    let path = calcs["sections"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|section| section["groups"].as_array().unwrap())
        .flat_map(|group| group["rows"].as_array().unwrap())
        .flat_map(|row| row["cells"].as_array().unwrap())
        .find(|cell| {
            cell["breakdown"] == true
                && cell["text"]
                    .as_str()
                    .is_some_and(|text| text.parse::<f64>().is_ok_and(|value| value > 0.0))
        })
        .map(|cell| cell["path"].as_str().unwrap().to_string())
        .expect("a cell with a breakdown");
    let detail = session.call(json!({"cmd": "breakdown", "path": path, "mode": "EFFECTIVE"}));
    assert!(
        !detail["sections"].as_array().unwrap().is_empty(),
        "{detail}"
    );
    let after = session.call(json!({"cmd": "save"}))["xml"].clone();
    // PoB2 writes Calcs inputs in hash order, so compare the saved lines as a set.
    let lines = |xml: &Value| {
        let mut rows: Vec<String> = xml.as_str().unwrap().lines().map(str::to_string).collect();
        rows.sort();
        rows
    };
    assert_eq!(lines(&before), lines(&after));
    let report = session.call(json!({"cmd": "report"}));
    assert_eq!(report["stats"], opened["stats"]);
}

#[test]
fn notes_apply_save_with_the_build_and_undo() {
    let mut session = Session::start();
    session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let text = "^xB97123Fire^7 first\n\tthen cold";
    let applied = session.call(json!({"cmd": "apply", "label": "Edit notes",
        "ops": [{"kind": "notes", "text": format!("{text}\r\n\u{7}")}]}));
    assert_eq!(applied["clean"], false);
    let notes = session.call(json!({"cmd": "notes"}));
    // Windows line endings become newlines and control characters other than tab are dropped.
    assert_eq!(notes["text"], format!("{text}\n"));
    let xml = session.call(json!({"cmd": "save"}))["xml"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(xml.contains("^xB97123Fire^7 first"), "{xml}");
    session.call(json!({"cmd": "undo"}));
    assert_eq!(
        session.call(json!({"cmd": "notes"}))["text"]
            .as_str()
            .unwrap()
            .trim(),
        ""
    );
}
