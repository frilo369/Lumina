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
fn gem_info_reads_candidate_and_socket_tooltips_without_changing_the_build() {
    let mut session = Session::start();
    let xml = RANGER_XML.replace(
        "level=\"6\" quality=\"0\"",
        "level=\"6\" quality=\"12\" corrupted=\"true\" corruptLevel=\"1\"",
    );
    let before = session.call(json!({"cmd": "open", "xml": xml}));
    assert_eq!(before["clean"], true);
    let saved = session.call(json!({"cmd": "save"}));
    let arrow_id = "Metadata/Items/Gems/SkillGemLightningArrow";
    let support_id = "Metadata/Items/Gems/SkillGemElementalFocusSupport";

    let arrow = session.call(json!({"cmd": "gem_info", "id": arrow_id, "level": 6}));
    let equipped = session.call(json!({"cmd": "gem_info", "group": 1, "index": 1, "level": 20}));
    let maxed = session.call(json!({"cmd": "gem_info", "name": "lIgHtNiNg ArRoW"}));
    let support = session.call(json!({"cmd": "gem_info", "id": support_id}));
    let linked = session.call(json!({"cmd": "gem_info", "group": 1, "index": 2}));

    let has_prop =
        |info: &Value, label: &str, text: &str| {
            info["props"].as_array().unwrap().iter().any(|prop| {
                prop["label"] == label && prop["value"].as_str().unwrap().contains(text)
            })
        };
    let has_stat = |info: &Value, text: &str| {
        info["sections"].as_array().unwrap().iter().any(|section| {
            section["lines"]
                .as_array()
                .unwrap()
                .iter()
                .any(|line| line["text"].as_str().unwrap().contains(text))
        })
    };
    assert_eq!(arrow["id"], arrow_id);
    assert_eq!(arrow["support"], false);
    assert!(arrow["description"].as_str().unwrap().contains("arrow"));
    assert!(arrow["tags"]
        .as_array()
        .unwrap()
        .contains(&json!("Lightning")));
    assert!(has_prop(&arrow, "Level", "6"));
    assert!(has_prop(&arrow, "Weapon", "Bow"));
    assert!(has_prop(&arrow, "Cost", "Mana"));
    assert!(has_stat(&arrow, "Lightning"), "{arrow}");
    assert!(!arrow["quality_lines"].as_array().unwrap().is_empty());
    assert_eq!(equipped["id"], arrow_id);
    assert_eq!(equipped["corrupted"], true);
    assert!(has_prop(&equipped, "Level", "7 (+1)"), "{equipped}");
    assert!(has_prop(&equipped, "Quality", "+12%"));
    assert_eq!(maxed["id"], arrow_id);
    assert!(has_prop(&maxed, "Level", "20 (Max)"));
    assert_ne!(arrow["props"], maxed["props"]);
    assert_ne!(arrow["sections"], maxed["sections"]);
    assert_eq!(support["id"], support_id);
    assert_eq!(support["support"], true);
    assert!(support["description"]
        .as_str()
        .unwrap()
        .contains("Elemental Damage"));
    assert!(support["tags"]
        .as_array()
        .unwrap()
        .contains(&json!("support")));
    assert!(has_prop(&support, "Tier", "3"));
    assert!(has_stat(&support, "Elemental Damage"), "{support}");
    assert_eq!(support["quality_lines"], json!([]));
    assert_eq!(linked, support);

    let after = session.call(json!({"cmd": "report", "full": false}));
    for key in ["gems", "skill_groups", "stats", "history"] {
        assert_eq!(after[key], before[key], "{key}");
    }
    assert_eq!(session.call(json!({"cmd": "save"})), saved);
    let unchanged = session.call(json!({"cmd": "apply", "ops": [{"kind": "notes", "text": ""}]}));
    assert_eq!(unchanged["clean"], true);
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
    assert_eq!(ranger["points"]["available"], 37);
    assert_eq!(ranger["points"]["quest"], 8);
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

    // Replacing a support gem ranks true replacement DPS delta in-place and supports 1-step undo.
    let replace_rank = session
        .call(json!({"cmd": "gem_power", "group": 1, "metric": "CombinedDPS", "replace": 2}));
    let replace_rows = replace_rank["rows"].as_array().unwrap();
    assert!(replace_rows.len() > 40);
    assert!(replace_rows
        .iter()
        .all(|row| row["name"] != "Elemental Focus"));
    let replace_deltas: Vec<f64> = replace_rows
        .iter()
        .map(|row| row["delta"].as_f64().unwrap())
        .collect();
    assert!(replace_deltas.windows(2).all(|pair| pair[0] >= pair[1]));

    let target = replace_rows[0]["id"].as_str().unwrap().to_owned();
    let target_name = replace_rows[0]["name"].as_str().unwrap().to_owned();
    let swapped = session.call(json!({
        "cmd": "apply",
        "ops": [{"kind": "replace_gem", "group": 1, "index": 2, "id": target}],
        "label": "Replace support"
    }));
    let swapped_gems: Vec<&Value> = swapped["gems"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["group"] == 1)
        .collect();
    assert_eq!(swapped_gems[1]["name"], target_name);
    let undone = session.call(json!({"cmd": "undo"}));
    assert_eq!(undone["clean"], true);
}

#[test]
fn passive_weapon_sets_preview_allocate_switch_and_reset() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    assert!(opened["points"]["weapon_set_max"].as_u64().unwrap() > 0);

    let set_one = json!({"kind": "passive", "node": 56651, "allocate": true, "alloc_mode": 1});
    let preview = session.call(json!({"cmd": "preview", "op": set_one}));
    assert_eq!(preview["path"], 1);
    let unchanged = session.call(json!({"cmd": "report", "full": false}));
    for key in ["allocated", "points", "stats", "history"] {
        assert_eq!(unchanged[key], opened[key], "{key}");
    }

    let first = session.call(json!({"cmd": "apply", "ops": [set_one]}));
    let node_mode = |report: &Value, id: &str| {
        report["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|node| node["id"] == id)
            .unwrap()["alloc_mode"]
            .clone()
    };
    assert_eq!(node_mode(&first, "56651"), 1);
    assert_eq!(first["points"]["weapon_set_1"], 1);
    assert_eq!(preview["stats"], first["stats"]);
    assert!(preview["calculations"]["Speed"].is_number());
    let one_shot = one_shot_with(json!({"xml": RANGER_XML, "scenario": set_one, "save": true}));
    assert_eq!(node_mode(&one_shot, "56651"), 1);

    let shared = session.call(json!({"cmd": "apply", "ops": [
        {"kind": "passive", "node": 56651, "allocate": true, "alloc_mode": 0}
    ]}));
    assert!(node_mode(&shared, "56651").is_null());
    assert_eq!(shared["points"]["weapon_set_1"], 0);

    let set_two = json!({"kind": "passive", "node": 38143, "allocate": true, "attribute": 3, "alloc_mode": 2});
    let preview = session.call(json!({"cmd": "preview", "op": set_two}));
    let second = session.call(json!({"cmd": "apply", "ops": [set_two]}));
    assert_eq!(node_mode(&second, "38143"), 2);
    assert_eq!(second["points"]["weapon_set_2"], 1);
    assert_eq!(preview["stats"], second["stats"]);

    let switch = json!({"kind": "passive", "node": 38143, "allocate": true, "attribute": 1, "alloc_mode": 1});
    let preview = session.call(json!({"cmd": "preview", "op": switch}));
    assert_eq!(preview["path"], 0);
    assert_eq!(
        node_mode(
            &session.call(json!({"cmd": "report", "full": false})),
            "38143"
        ),
        2
    );
    let switched = session.call(json!({"cmd": "apply", "ops": [switch]}));
    assert_eq!(node_mode(&switched, "38143"), 1);
    assert_eq!(switched["points"]["weapon_set_2"], 0);
    assert_eq!(preview["stats"], switched["stats"]);
    assert_eq!(stat(&switched, "Str") - stat(&shared, "Str"), 5.0);

    let reset = session.call(json!({"cmd": "apply", "ops": [{"kind": "passive_reset"}]}));
    assert_eq!(reset["points"]["weapon_set_1"], 0);
    assert_eq!(reset["allocated"], opened["allocated"]);
    let restored = session.call(json!({"cmd": "undo"}));
    assert_eq!(node_mode(&restored, "38143"), 1);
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
    let xml = RANGER_XML.replace(
        r#"<Slot name="Weapon 1" itemId="1" active="true"/>"#,
        r#"<Slot name="Weapon 1" itemId="1" active="true"/><Slot name="Weapon 1 Swap" itemId="1" active="true"/>"#,
    );
    let opened = session.call(json!({"cmd": "open", "xml": xml}));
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
    assert_eq!(swapped["skill_groups"][0]["weapon_set"], 2);
    assert_eq!(swapped["skill_groups"][0]["slot_enabled"], false);
    let cleared = session.call(json!({"cmd": "apply", "label": "Both",
        "ops": [{"kind": "group", "group": 1, "slot": ""}]}));
    assert!(cleared["skill_groups"][0].get("slot").is_none());
    assert_eq!(cleared["skill_groups"][0]["weapon_set"], 0);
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
    let with_grant = session.call(json!({"cmd": "apply", "label": "Anoint", "full": true,
        "ops": [{"kind": "anoint", "id": amulet_id, "node": node}]}));
    let node_id = node.to_string();
    let granted = with_grant["tree_nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["id"] == node_id)
        .unwrap();
    assert_eq!(granted["granted"], true);
    assert_eq!(granted["allocated"], false);
    assert!(granted.get("alloc_mode").is_none());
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
    let deleted = session.call(json!({"cmd": "apply", "label": "Delete", "full": true, "ops": [{"kind": "delete_item", "id": amulet_id}]}));
    let removed = deleted["tree_nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["id"] == node_id)
        .unwrap();
    assert!(removed.get("granted").is_none());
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
    let text = "\n\t^xB97123Fire^7 first\n\tthen cold & <lightning>  ";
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
    session.call(json!({"cmd": "redo"}));
    assert_eq!(
        session.call(json!({"cmd": "notes"}))["text"],
        format!("{text}\n")
    );
    session.call(json!({"cmd": "open", "xml": xml}));
    assert_eq!(
        session.call(json!({"cmd": "notes"}))["text"],
        format!("{text}\n")
    );
}

fn refusal(session: &mut Session, request: Value) -> String {
    writeln!(session.input, "{request}").unwrap();
    session.input.flush().unwrap();
    let mut line = String::new();
    session.output.read_line(&mut line).unwrap();
    let value: Value = serde_json::from_str(&line).unwrap();
    value["error"].as_str().unwrap_or_default().to_string()
}

#[test]
fn level_mode_class_and_loadouts_follow_pob2() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    assert_eq!(opened["character"]["auto"], false);
    assert_eq!(opened["character"]["loadouts"], json!(["[0_5] Default"]));
    assert_eq!(opened["character"]["loadout"], "[0_5] Default");
    assert_eq!(opened["character"]["classes"].as_array().unwrap().len(), 8);

    // Auto level follows the points spent, as PoB2's level button does.
    let auto = session.call(json!({"cmd": "apply", "label": "auto",
        "ops": [{"kind": "level_mode", "auto": true}]}));
    assert_eq!(auto["level"], 1);
    let spent = session.call(json!({"cmd": "apply", "label": "p",
        "ops": [{"kind": "passive", "node": 56651, "allocate": true}]}));
    assert_eq!(spent["level"], 2);
    let xml = session.call(json!({"cmd": "save"}))["xml"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(xml.contains("characterLevelAutoMode=\"true\""));
    // Reopening keeps the mode and the level it implies.
    let reopened = session.call(json!({"cmd": "open", "xml": xml}));
    assert_eq!(
        (reopened["level"].clone(), reopened["clean"].clone()),
        (json!(2), json!(true))
    );

    // Changing class keeps the tree only when it connects; otherwise PoB2 resets it.
    let check = session.call(json!({"cmd": "class_check", "class": "Witch"}));
    assert_eq!(check, json!({"connected": false, "passives": 1}));
    let reset = session.call(json!({"cmd": "apply", "label": "w",
        "ops": [{"kind": "class", "class": "Witch"}]}));
    assert_eq!(reset["class"], "Witch");
    assert_eq!(reset["allocated"].as_array().unwrap().len(), 1);
    session.call(json!({"cmd": "undo"}));
    let connected = session.call(json!({"cmd": "apply", "label": "w",
        "ops": [{"kind": "class", "class": "Witch", "connect": true}]}));
    assert_eq!(connected["class"], "Witch");
    assert!(connected["allocated"].as_array().unwrap().len() > 10);
    assert!(connected["allocated"]
        .as_array()
        .unwrap()
        .iter()
        .any(|id| id == 56651));
    session.call(json!({"cmd": "undo"}));

    // Open a 1_0 build for loadout management (old-tree builds prefix loadouts with [0_5]).
    let fresh = session.call(json!({"cmd": "open", "creation": {"class": "Ranger", "level": 30}}));
    assert_eq!(fresh["character"]["loadouts"], json!(["Default"]));
    assert_eq!(fresh["character"]["loadout"], "Default");
    assert_eq!(fresh["character"]["classes"].as_array().unwrap().len(), 10);

    // Copying the only loadout names the shared sets, so both loadouts stay listed.
    let copied = session.call(json!({"cmd": "apply", "label": "c",
        "ops": [{"kind": "loadout", "action": "copy", "from": "Default", "name": "Mapping"}]}));
    assert_eq!(
        copied["character"]["loadouts"],
        json!(["Default", "Mapping"])
    );
    assert_eq!(copied["character"]["loadout"], "Mapping");
    for section in ["tree", "gear", "skills", "config"] {
        assert_eq!(copied["sets"][section]["active"], 2, "{section}");
    }
    let selected = session.call(json!({"cmd": "apply", "label": "s",
        "ops": [{"kind": "loadout", "action": "select", "name": "Default"}]}));
    assert_eq!(selected["character"]["loadout"], "Default");
    let renamed = session.call(json!({"cmd": "apply", "label": "r",
        "ops": [{"kind": "loadout", "action": "rename", "from": "Mapping", "name": "Endgame"}]}));
    assert_eq!(
        renamed["character"]["loadouts"],
        json!(["Default", "Endgame"])
    );
    // Deleting the active loadout switches to the chosen one first.
    let deleted = session.call(json!({"cmd": "apply", "label": "d",
        "ops": [{"kind": "loadout", "action": "delete", "name": "Default", "next": "Endgame"}]}));
    assert_eq!(deleted["character"]["loadouts"], json!(["Endgame"]));
    assert_eq!(deleted["character"]["loadout"], "Endgame");
    assert_eq!(deleted["allocated"], fresh["allocated"]);
    assert_eq!(
        refusal(
            &mut session,
            json!({"cmd": "apply", "label": "x",
            "ops": [{"kind": "loadout", "action": "copy", "from": "Endgame", "name": "Endgame"}]})
        ),
        "A loadout with that name already exists."
    );
    assert_eq!(
        refusal(
            &mut session,
            json!({"cmd": "apply", "label": "x",
            "ops": [{"kind": "loadout", "action": "copy", "from": "Endgame", "name": "A {1}"}]})
        ),
        "Loadout names cannot use braces or start with a caret."
    );
    assert_eq!(
        refusal(
            &mut session,
            json!({"cmd": "apply", "label": "x",
            "ops": [{"kind": "loadout", "action": "select", "name": "Nope"}]})
        ),
        "That loadout is unavailable."
    );
    // A refused change leaves the build as it was.
    let after = session.call(json!({"cmd": "report", "full": false}));
    assert_eq!(after["character"]["loadouts"], json!(["Endgame"]));
}

#[test]
fn character_json_imports_full_build_and_resyncs_cleanly() {
    // Query real tree geometry from the Ranger baseline so we allocate valid attribute & jewel nodes.
    let mut session = Session::start();
    let base_report = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let attr_node_id = base_report["tree_nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["reachable"] == true && n["icon"].is_null() && n["name"] == "Attribute")
        .or_else(|| {
            base_report["tree_nodes"]
                .as_array()
                .unwrap()
                .iter()
                .find(|n| n["reachable"] == true && n["kind"] == "Normal")
        })
        .expect("reachable passive")
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap()
        .parse::<u64>()
        .unwrap();

    let char_json = json!({
        "character": {
            "name": "SyncRanger",
            "class": "Deadeye",
            "level": 78,
            "league": "Standard",
            "equipment": [
                {
                    "id": "bow-1",
                    "inventoryId": "Weapon",
                    "frameType": 2,
                    "name": "Storm String",
                    "typeLine": "Recurve Bow",
                    "ilvl": 78,
                    "explicitMods": [
                        "40% increased Physical Damage",
                        "Adds 10 to 20 Physical Damage"
                    ]
                },
                {
                    "id": "ring-1",
                    "inventoryId": "Ring",
                    "frameType": 2,
                    "name": "Gale Loop",
                    "typeLine": "Ruby Ring",
                    "ilvl": 74,
                    "implicitMods": ["+24% to Fire Resistance"],
                    "explicitMods": ["+45 to maximum Life", "+20 to Dexterity"]
                },
                {
                    "id": "flask-1",
                    "inventoryId": "Flask",
                    "x": 0,
                    "frameType": 1,
                    "name": "",
                    "typeLine": "Colossal Life Flask",
                    "ilvl": 70
                },
                {
                    "id": "charm-1",
                    "inventoryId": "Flask",
                    "x": 2,
                    "frameType": 1,
                    "name": "",
                    "typeLine": "Thawing Charm",
                    "ilvl": 70
                }
            ],
            "jewels": [
                {
                    "id": "jewel-1",
                    "inventoryId": "PassiveJewels",
                    "x": 0,
                    "frameType": 2,
                    "name": "Emerald Eye",
                    "typeLine": "Emerald",
                    "ilvl": 75,
                    "explicitMods": ["10% increased Projectile Damage"]
                }
            ],
            "skills": [
                {
                    "typeLine": "Lightning Arrow",
                    "properties": [
                        { "name": "Level", "values": [["18", 0]] },
                        { "name": "Quality", "values": [["+20%", 1]] }
                    ],
                    "socketedItems": [
                        {
                            "typeLine": "Elemental Focus",
                            "support": true,
                            "properties": [
                                { "name": "Level", "values": [["18", 0]] },
                                { "name": "Quality", "values": [["+10%", 1]] }
                            ]
                        }
                    ]
                }
            ],
            "passives": {
                "hashes": [50459, attr_node_id],
                "specialisations": {},
                "skill_overrides": {
                    format!("{attr_node_id}"): { "name": "Dexterity" }
                },
                "quest_stats": ["+30 to [Spirit|Spirit]", "+10% to Cold Resistance"]
            }
        }
    });

    let imported = one_shot_with(json!({
        "xml": "",
        "character_json": char_json
    }));
    assert!(imported.get("error").is_none(), "{imported}");
    let xml = imported["xml"].as_str().expect("xml output");
    assert!(xml.contains("<PathOfBuilding2>"));
    assert_eq!(imported["summary"]["class"], "Ranger");
    assert_eq!(imported["summary"]["ascendancy"], "Deadeye");
    assert_eq!(imported["summary"]["level"], 78);
    assert!(imported["summary"]["equipped"].as_u64().unwrap() >= 2);
    assert!(imported["summary"]["skill_groups"].as_u64().unwrap() >= 1);
    assert!(imported["summary"]["passives"].as_u64().unwrap() >= 1);

    // Open the generated XML in --pob-session and verify full stats, skills, gear, and passives.
    let opened = session.call(json!({"cmd": "open", "xml": xml}));
    assert_eq!(opened["class"], "Ranger");
    assert_eq!(opened["ascendancy"], "Deadeye");
    assert_eq!(opened["level"], 78);
    assert!(stat(&opened, "Life") > 700.0);
    assert!(stat(&opened, "Spirit") >= 30.0);
    assert!(stat(&opened, "CombinedDPS") > 0.0 || stat(&opened, "TotalDPS") > 0.0);
    let gems = opened["gems"].as_array().unwrap();
    assert!(gems
        .iter()
        .any(|g| g["name"] == "Lightning Arrow" && g["level"] == 18 && g["quality"] == 20));
    assert!(gems
        .iter()
        .any(|g| g["name"] == "Elemental Focus" && g["support"] == true && g["quality"] == 10));
    let equipment = opened["equipment"].as_array().unwrap();
    assert!(equipment
        .iter()
        .any(|e| e["slot"] == "Weapon 1" && e["base"] == "Recurve Bow"));
    assert!(equipment
        .iter()
        .any(|e| e["slot"] == "Ring 1" && e["base"] == "Ruby Ring"));

    // Preserve custom notes and boss configuration during an in-place re-sync.
    let customized = session.call(json!({
        "cmd": "apply",
        "label": "Custom notes and config",
        "ops": [
            {"kind": "notes", "text": "Keep my boss notes"},
            {"kind": "settings", "changes": [{"key": "enemyIsBoss", "value": "Pinnacle"}]}
        ]
    }));
    assert_eq!(customized["config"]["enemyIsBoss"], "Pinnacle");
    let custom_xml = session.call(json!({"cmd": "save"}))["xml"]
        .as_str()
        .unwrap()
        .to_owned();

    let resynced = one_shot_with(json!({
        "xml": custom_xml,
        "character_json": {
            "name": "SyncRanger",
            "class": "Deadeye",
            "level": 82,
            "league": "Standard",
            "equipment": [{
                "id": "ring-2",
                "inventoryId": "Ring2",
                "rarity": "Rare",
                "name": "Dawn Band",
                "typeLine": "Sapphire Ring",
                "ilvl": 80,
                "explicitMods": ["+60 to maximum Life"]
            }]
        }
    }));
    assert!(resynced.get("error").is_none(), "{resynced}");
    let resynced_xml = resynced["xml"].as_str().unwrap();
    let reopened = session.call(json!({"cmd": "open", "xml": resynced_xml}));
    assert_eq!(reopened["level"], 82);
    assert_eq!(reopened["config"]["enemyIsBoss"], "Pinnacle");
    assert_eq!(
        session.call(json!({"cmd": "notes"}))["text"],
        "Keep my boss notes"
    );
    assert!(reopened["equipment"]
        .as_array()
        .unwrap()
        .iter()
        .any(|e| e["slot"] == "Ring 2" && e["base"] == "Sapphire Ring"));

    // Sparse unwrapped JSON succeeds and unknown class refuses cleanly without leaking Lua internals.
    let sparse =
        one_shot_with(json!({"xml": "", "character_json": {"class": "Witch", "level": 12}}));
    assert!(sparse.get("error").is_none(), "{sparse}");
    assert_eq!(sparse["summary"]["class"], "Witch");
    assert_eq!(sparse["summary"]["level"], 12);

    let bad_class =
        one_shot_with(json!({"xml": "", "character_json": {"class": "SpaceMarine", "level": 50}}));
    assert_eq!(
        bad_class["error"],
        "Unrecognized Path of Exile 2 character class."
    );
}

#[test]
fn skill_buffs_change_live_dps_and_rank_without_leaking_conditions() {
    const ICE_SHOT: &str = "Metadata/Items/Gems/SkillGemIceShot";
    const ICE_BITE: &str = "Metadata/Items/Gems/SkillGemIceBiteSupportTwo";
    const COLD_ATTUNEMENT: &str = "Metadata/Items/Gems/SkillGemAddedColdDamageSupport";
    const FROZEN: &str = "conditionFrozenEnemyRecently";

    let xml = RANGER_XML.replace(
        r#"<Gem nameSpec="Lightning Arrow" gemId="Metadata/Items/Gems/SkillGemLightningArrow" level="6" quality="0" enabled="true"/>"#,
        &format!(r#"<Gem nameSpec="Ice Shot" gemId="{ICE_SHOT}" level="6" quality="0" enabled="true"/>"#),
    ).replace(
        r#"<Gem nameSpec="Elemental Focus" gemId="Metadata/Items/Gems/SkillGemElementalFocusSupport" level="5" quality="0" enabled="true"/>"#,
        "",
    );
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": xml}));
    assert_eq!(opened["skill_groups"][0]["skills"][0], "Ice Shot");
    let saved = session.call(json!({"cmd": "save"}));

    let off = session.call(
        json!({"cmd": "gem_power", "group": 1, "metric": "CombinedDPS", "buffs_active": false}),
    );
    let on = session.call(
        json!({"cmd": "gem_power", "group": 1, "metric": "CombinedDPS", "buffs_active": true}),
    );
    assert_eq!(off["buffs_active"], false);
    assert_eq!(on["buffs_active"], true);
    assert_eq!(off["base"], on["base"]);

    let off_rows = off["rows"].as_array().unwrap();
    let on_rows = on["rows"].as_array().unwrap();
    let ice_off = off_rows.iter().find(|row| row["id"] == ICE_BITE).unwrap();
    let ice_on = on_rows.iter().find(|row| row["id"] == ICE_BITE).unwrap();
    assert_eq!(ice_off["has_buff"], true);
    assert!(ice_off["buff_applied"].is_null());
    assert!(ice_off["delta"].as_f64().unwrap().abs() < 1e-6, "{ice_off}");
    assert_eq!(ice_on["has_buff"], true);
    assert_eq!(ice_on["buff_applied"], true);
    assert_eq!(ice_on["buff_keys"], json!([FROZEN]));
    assert_eq!(ice_on["buff_label"], "Have you Frozen an enemy Recently");
    assert!(ice_on["delta"].as_f64().unwrap() > 0.0, "{ice_on}");
    let momentum = on_rows
        .iter()
        .find(|row| row["name"] == "Momentum")
        .unwrap();
    assert_eq!(momentum["buff_keys"], json!(["momentumDamage"]));
    assert_eq!(momentum["buff_applied"], true);
    let cold_rank = off_rows
        .iter()
        .position(|row| row["id"] == COLD_ATTUNEMENT)
        .unwrap();
    let ice_rank = off_rows
        .iter()
        .position(|row| row["id"] == ICE_BITE)
        .unwrap();
    assert!(off_rows[cold_rank]["delta"].as_f64().unwrap() > 0.0);
    assert!(cold_rank < ice_rank);

    for row in off_rows.iter().filter(|row| row["has_buff"].is_null()) {
        let matching = on_rows
            .iter()
            .find(|candidate| candidate["id"] == row["id"])
            .unwrap();
        let delta_change = matching["delta"].as_f64().unwrap() - row["delta"].as_f64().unwrap();
        assert!(
            delta_change.abs() < 1e-6,
            "condition leaked to {}",
            row["name"]
        );
        assert!(matching["buff_applied"].is_null());
    }
    let full = session
        .call(json!({"cmd": "gem_power", "group": 1, "metric": "FullDPS", "buffs_active": true}));
    let full_ice = full["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["id"] == ICE_BITE)
        .unwrap();
    assert_eq!(full_ice["buff_applied"], true);
    assert!(full_ice["delta"].as_f64().unwrap() > 0.0, "{full_ice}");
    assert_eq!(session.call(json!({"cmd": "save"}))["xml"], saved["xml"]);

    let add = json!({"kind": "add_gem", "group": 1, "id": ICE_BITE, "level": 1, "quality": 0});
    let enable = json!({"kind": "settings", "changes": [{"key": FROZEN, "value": true}]});
    let equipped = session.call(json!({"cmd": "apply", "label": "Add Ice Bite II", "ops": [add]}));
    assert_eq!(equipped["gems"][1]["buff_keys"], json!([FROZEN]));
    assert_eq!(equipped["gems"][1]["buff_active"], false);
    let buffed =
        session.call(json!({"cmd": "apply", "label": "Enable Ice Bite II buff", "ops": [enable]}));
    assert_eq!(buffed["gems"][1]["buff_active"], true);
    assert!(stat(&buffed, "CombinedDPS") > stat(&equipped, "CombinedDPS"));
    let preview_dps = ice_on["value"].as_f64().unwrap();
    assert!(
        (stat(&buffed, "CombinedDPS") - preview_dps).abs() < 1e-6,
        "{ice_on}"
    );
    assert!((stat(&buffed, "FullDPS") - full_ice["value"].as_f64().unwrap()).abs() < 1e-6);

    let unbuffed = session.call(json!({"cmd": "undo"}));
    assert_eq!(unbuffed["gems"][1]["buff_active"], false);
    session.call(json!({"cmd": "undo"}));
    let added_with_buff = session
        .call(json!({"cmd": "apply", "label": "Add Ice Bite II with buff", "ops": [add, enable]}));
    assert_eq!(added_with_buff["gems"][1]["buff_active"], true);
    assert!((stat(&added_with_buff, "CombinedDPS") - preview_dps).abs() < 1e-6);
    let undone = session.call(json!({"cmd": "undo"}));
    assert_eq!(undone["gems"], opened["gems"]);
    assert_eq!(undone["config"], opened["config"]);
}

#[test]
fn fork_socket5_replace_gem_and_active_preview_preserve_other_sockets() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let gem_library = opened["gem_library"].as_array().unwrap().clone();
    let find_gem_id = |name: &str, support: bool| -> String {
        gem_library
            .iter()
            .find(|g| g["name"].as_str() == Some(name) && g["support"].as_bool() == Some(support))
            .unwrap_or_else(|| panic!("gem not found: {name} (support={support})"))["id"]
            .as_str()
            .unwrap()
            .to_owned()
    };

    let ice_shot_id = find_gem_id("Ice Shot", false);
    let fork_id = find_gem_id("Fork", true);

    let after_group = session.call(json!({
        "cmd": "apply",
        "label": "Add Ice Shot",
        "ops": [{
            "kind": "add_gem",
            "id": ice_shot_id,
            "level": 18,
            "quality": 20
        }]
    }));
    let group_id = after_group["skill_groups"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["name"].as_str() == Some("Ice Shot"))
        .map(|g| g["id"].as_u64().unwrap())
        .max()
        .expect("Ice Shot group created");

    // Pick 4 real compatible non-Fork supports + 1 replacement support from PoB2's own gem_power ranking.
    let initial_power = session.call(json!({
        "cmd": "gem_power",
        "group": group_id,
        "metric": "CombinedDPS"
    }));
    let candidates: Vec<(String, String)> = initial_power["rows"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|r| {
            let name = r["name"].as_str().unwrap_or("");
            name != "Fork" && r["delta"].as_f64().unwrap_or(0.0) > 0.0
        })
        .take(5)
        .map(|r| {
            (
                r["id"].as_str().unwrap().to_owned(),
                r["name"].as_str().unwrap().to_owned(),
            )
        })
        .collect();
    assert_eq!(
        candidates.len(),
        5,
        "Expected 5 DPS-positive compatible supports"
    );
    let sup1 = &candidates[0];
    let sup2 = &candidates[1];
    let sup3 = &candidates[2];
    let sup4 = &candidates[3];
    let replacement = &candidates[4];

    let mut ops = vec![json!({"kind": "skill", "group": group_id})];
    for sup_id in [&sup1.0, &sup2.0, &sup3.0, &sup4.0, &fork_id] {
        ops.push(json!({
            "kind": "add_gem",
            "id": sup_id,
            "group": group_id,
            "level": 20,
            "quality": 20
        }));
    }
    let with_fork = session.call(json!({
        "cmd": "apply",
        "label": "Socket 5 supports ending in Fork",
        "ops": ops
    }));
    let group_gems: Vec<&Value> = with_fork["gems"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["group"].as_u64() == Some(group_id))
        .collect();
    assert_eq!(group_gems.len(), 6);
    assert_eq!(group_gems[5]["index"], 6);
    assert_eq!(group_gems[5]["name"], "Fork");
    // PoE2 support gems must normalize to level 1 and quality 0 on add_gem.
    assert_eq!(group_gems[5]["level"], 1);
    assert_eq!(group_gems[5]["quality"], 0);
    assert_eq!(group_gems[5]["can_level"], false);
    assert_eq!(group_gems[5]["can_quality"], false);

    // Disable support #2 and verify replacing Fork (index 6, 5th support socket) preserves order and enabled state.
    let disabled_sup2 = session.call(json!({
        "cmd": "apply",
        "label": "Disable socket 2 support",
        "ops": [{"kind": "gem", "group": group_id, "index": 3, "enabled": false}]
    }));
    let fork_dps = stat(&disabled_sup2, "CombinedDPS");

    let power = session.call(json!({
        "cmd": "gem_power",
        "group": group_id,
        "metric": "CombinedDPS",
        "replace": 6
    }));
    assert_eq!(power["replaced_name"], "Fork");
    let rows = power["rows"].as_array().unwrap();
    assert!(rows.iter().any(|r| r["id"] == replacement.0));
    assert!(power["incompatible"].is_array());

    let after_swap = session.call(json!({
        "cmd": "apply",
        "label": "Replace Fork with ranked support",
        "ops": [{
            "kind": "replace_gem",
            "group": group_id,
            "index": 6,
            "id": replacement.0,
            "role": "support"
        }]
    }));
    let swapped_gems: Vec<&Value> = after_swap["gems"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["group"].as_u64() == Some(group_id))
        .collect();
    assert_eq!(swapped_gems.len(), 6);
    assert_eq!(swapped_gems[0]["name"], "Ice Shot");
    assert_eq!(swapped_gems[1]["name"], sup1.1);
    assert_eq!(swapped_gems[1]["enabled"], true);
    assert_eq!(swapped_gems[2]["name"], sup2.1);
    assert_eq!(swapped_gems[2]["enabled"], false);
    assert_eq!(swapped_gems[3]["name"], sup3.1);
    assert_eq!(swapped_gems[3]["enabled"], true);
    assert_eq!(swapped_gems[4]["name"], sup4.1);
    assert_eq!(swapped_gems[4]["enabled"], true);
    assert_eq!(swapped_gems[5]["name"], replacement.1);
    assert_eq!(swapped_gems[5]["level"], 1);
    assert_eq!(swapped_gems[5]["quality"], 0);
    let predicted_row = rows
        .iter()
        .find(|r| r["id"] == replacement.0)
        .expect("replacement row in gem_power");
    let predicted_dps = predicted_row["value"].as_f64().unwrap();
    let actual_dps = stat(&after_swap, "CombinedDPS");
    assert!(
        (actual_dps - predicted_dps).abs() < 0.05,
        "predicted CombinedDPS {predicted_dps} vs actual {actual_dps} (start {fork_dps})"
    );
    assert_ne!(actual_dps, fork_dps);

    // active_replace_preview inspects compatibility cleanly without mutating the build.
    let spell_id = find_gem_id("Spark", false);
    let preview = session.call(json!({
        "cmd": "active_replace_preview",
        "group": group_id,
        "index": 1,
        "id": spell_id
    }));
    assert_eq!(preview["candidate"]["name"], "Spark");
    let expected_incompatible = preview["incompatible_supports"].as_array().unwrap().len();
    assert!(expected_incompatible > 0);

    // Applying active replace with remove_incompatible clears newly incompatible supports cleanly.
    let after_active_replace = session.call(json!({
        "cmd": "apply",
        "label": "Replace Ice Shot with Spark",
        "ops": [{
            "kind": "replace_gem",
            "group": group_id,
            "index": 1,
            "id": spell_id,
            "role": "active",
            "remove_incompatible": true
        }]
    }));
    let spark_gems: Vec<&Value> = after_active_replace["gems"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["group"].as_u64() == Some(group_id))
        .collect();
    assert_eq!(spark_gems[0]["name"], "Spark");
    assert_eq!(spark_gems.len(), 6 - expected_incompatible);
}

#[test]
fn spirit_shortfall_unclamped_and_calcs_default_main_group() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let gem_library = opened["gem_library"].as_array().unwrap().clone();
    let find_gem_id = |name: &str, support: bool| -> String {
        gem_library
            .iter()
            .find(|g| g["name"].as_str() == Some(name) && g["support"].as_bool() == Some(support))
            .unwrap_or_else(|| panic!("gem not found: {name} (support={support})"))["id"]
            .as_str()
            .unwrap()
            .to_owned()
    };

    let herald_id = find_gem_id("Herald of Ice", false);
    let herald_ash_id = find_gem_id("Herald of Ash", false);
    let herald_thunder_id = find_gem_id("Herald of Thunder", false);
    let wind_dancer_id = find_gem_id("Wind Dancer", false);
    let ice_shot_id = find_gem_id("Ice Shot", false);
    // Add four Spirit-reserving groups (>100 total Spirit) and Ice Shot as main socket group, then confirm calcs honors mainSocketGroup.
    let with_heralds = session.call(json!({
        "cmd": "apply",
        "label": "Add Spirit skills to exceed 100 Spirit",
        "ops": [
            {"kind": "add_gem", "id": herald_id, "level": 10, "quality": 0},
            {"kind": "add_gem", "id": herald_ash_id, "level": 10, "quality": 0},
            {"kind": "add_gem", "id": herald_thunder_id, "level": 10, "quality": 0},
            {"kind": "add_gem", "id": wind_dancer_id, "level": 10, "quality": 0}
        ]
    }));
    let herald_group = with_heralds["skill_groups"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["name"].as_str() == Some("Herald of Ice"))
        .map(|g| g["id"].as_u64().unwrap())
        .max()
        .expect("Herald of Ice group");

    let with_ice_shot = session.call(json!({
        "cmd": "apply",
        "label": "Add Ice Shot and select as main",
        "ops": [{"kind": "add_gem", "id": ice_shot_id, "level": 18, "quality": 0}]
    }));
    let ice_group = with_ice_shot["skill_groups"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["name"].as_str() == Some("Ice Shot"))
        .map(|g| g["id"].as_u64().unwrap())
        .max()
        .expect("Ice Shot group");
    let main_set = session.call(json!({
        "cmd": "apply",
        "label": "Set Ice Shot main",
        "ops": [{"kind": "skill", "group": ice_group}]
    }));

    // Unclamped reserved Spirit exceeds total Spirit on a bare Ranger with Herald of Ice active.
    let total_spirit = main_set["skill_warnings"]["spirit"]["total"]
        .as_f64()
        .unwrap_or(0.0);
    let reserved_spirit = main_set["skill_warnings"]["spirit"]["reserved"]
        .as_f64()
        .unwrap_or(0.0);
    let unreserved_spirit = main_set["skill_warnings"]["spirit"]["unreserved"]
        .as_f64()
        .unwrap_or(0.0);
    assert!(
        reserved_spirit > total_spirit && unreserved_spirit < 0.0,
        "expected Spirit shortfall: total={total_spirit}, reserved={reserved_spirit}, unreserved={unreserved_spirit}"
    );
    assert!(
        (reserved_spirit - (total_spirit - unreserved_spirit)).abs() < 0.05,
        "reserved={reserved_spirit} should match total - unreserved ({})",
        total_spirit - unreserved_spirit
    );

    // active_replace_preview on a Spirit-over-budget replacement also reports accurate Spirit shortfall.
    let preview = session.call(json!({
        "cmd": "active_replace_preview",
        "group": herald_group,
        "index": 1,
        "id": herald_id
    }));
    assert!(
        preview["candidate"]["spirit_shortfall"]
            .as_f64()
            .unwrap_or(0.0)
            > 0.0,
        "expected candidate.spirit_shortfall > 0: {preview}"
    );
    assert!(preview["shortfalls"]
        .as_array()
        .unwrap()
        .iter()
        .any(|s| s["kind"] == "spirit" && s["missing"].as_f64().unwrap_or(0.0) > 0.0));

    // calcs with omitted skill defaults to build.mainSocketGroup (Ice Shot, not group 1).
    let calcs = session.call(json!({"cmd": "calcs", "mode": "EFFECTIVE"}));
    assert_eq!(calcs["skill"].as_u64(), Some(ice_group));
}

#[test]
fn phase3_to_5_session_skills_runes_anoints_and_undo_to_work_with_real_pob2() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));
    let gem_id = |name: &str| {
        opened["gem_library"]
            .as_array()
            .unwrap()
            .iter()
            .find(|g| g["name"].as_str() == Some(name) && g["support"] == false)
            .and_then(|g| g["id"].as_str())
            .map(str::to_string)
            .unwrap_or_else(|| panic!("gem missing: {name}"))
    };
    let herald_id = gem_id("Herald of Ice");
    let herald_added = session.call(json!({
        "cmd": "apply",
        "label": "Add Herald",
        "full": true,
        "ops": [{"kind": "add_gem", "id": herald_id, "level": 18, "quality": 0}]
    }));
    let herald_group = herald_added["skill_groups"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["name"].as_str() == Some("Herald of Ice"))
        .map(|g| g["id"].as_u64().unwrap())
        .max()
        .expect("Herald group");

    // 1. Spirit items list contains Herald of Ice and gem count updates safely.
    assert!(
        herald_added["skill_warnings"]["spirit"]["items"]
            .as_array()
            .is_some_and(
                |items| items.iter().any(|item| item["name"] == "Herald of Ice"
                    && item["spirit"].as_f64().unwrap_or(0.0) > 0.0)
            ),
        "expected Herald of Ice in spirit.items: {}",
        herald_added["skill_warnings"]
    );
    let updated_count = session.call(json!({
        "cmd": "apply",
        "label": "Gem count x2",
        "ops": [{"kind": "gem", "group": herald_group, "index": 1, "level": 18, "quality": 0, "enabled": true, "count": 2}]
    }));
    let count_gem = updated_count["gems"]
        .as_array()
        .unwrap()
        .iter()
        .find(|g| g["group"].as_u64() == Some(herald_group) && g["index"].as_u64() == Some(1))
        .unwrap();
    assert_eq!(count_gem["count"].as_u64(), Some(2));

    // 2. duplicate_group & move_group round-trip cleanly.
    let before_count = updated_count["skill_groups"].as_array().unwrap().len();
    let duplicated = session.call(json!({
        "cmd": "apply",
        "label": "Duplicate group",
        "ops": [{"kind": "duplicate_group", "group": herald_group}]
    }));
    assert_eq!(
        duplicated["skill_groups"].as_array().unwrap().len(),
        before_count + 1
    );
    let moved = session.call(json!({
        "cmd": "apply",
        "label": "Move group",
        "ops": [{"kind": "move_group", "from": herald_group + 1, "to": herald_group}]
    }));
    assert_eq!(
        moved["skill_groups"].as_array().unwrap().len(),
        before_count + 1
    );

    // 3. item_runes & socket_runes round-trip through PoB2 Item:UpdateRunes() and BuildAndParseRaw().
    let armour_text =
        "Item Class: Body Armours\nRarity: Rare\nTest Coat\nMaraketh Cuirass\nItem Level: 75\n";
    let with_armour = session.call(json!({
        "cmd": "apply",
        "label": "Add body armour",
        "ops": [{"kind": "add_item", "text": armour_text, "slot": "Body Armour"}]
    }));
    let armour_id = with_armour["item_slots"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["name"] == "Body Armour")
        .and_then(|s| s["item"].as_u64())
        .expect("equipped body armour id");
    let runes_query = session.call(json!({"cmd": "item_runes", "id": armour_id}));
    let limit = runes_query["socket_limit"].as_u64().unwrap_or(0);
    assert!(
        limit >= 1,
        "expected armour socket_limit >= 1: {runes_query}"
    );
    let iron_rune = runes_query["options"]
        .as_array()
        .unwrap()
        .iter()
        .find(|opt| opt["name"] == "Iron Rune")
        .expect("Iron Rune option missing")
        .clone();
    assert_eq!(iron_rune["kind"], "Rune");
    let socketed = session.call(json!({
        "cmd": "apply",
        "label": "Socket Iron Rune",
        "ops": [{"kind": "socket_runes", "id": armour_id, "sockets": 1, "runes": ["Iron Rune"]}]
    }));
    assert!(socketed["items"].is_array());
    let armour_info = session.call(json!({"cmd": "item_info", "id": armour_id}));
    assert_eq!(armour_info["sockets"].as_u64(), Some(1));
    assert_eq!(armour_info["runes"][0].as_str(), Some("Iron Rune"));
    assert!(armour_info["lines"]
        .as_array()
        .unwrap()
        .iter()
        .any(|l| l["kind"] == "rune"));

    // 4. rank_anoints returns sorted notables with positive deltas.
    let ranked = session.call(json!({"cmd": "rank_anoints", "metric": "CombinedDPS"}));
    let rows = ranked["rows"].as_array().unwrap();
    assert!(rows.len() > 20, "expected many anointable notables");
    assert!(
        rows[0]["delta"].as_f64().unwrap_or(0.0) > 0.0,
        "expected positive top anoint delta: {}",
        rows[0]
    );
    assert!(!rows[0]["recipe"].as_array().unwrap().is_empty());
    assert!(rows.windows(2).all(
        |pair| pair[0]["delta"].as_f64().unwrap() + 1e-6 >= pair[1]["delta"].as_f64().unwrap()
    ));
    assert_eq!(
        session.call(json!({"cmd": "rank_anoints", "metric": "CombinedDPS"})),
        ranked
    );
    let full = session.call(json!({"cmd": "rank_anoints", "metric": "FullDPS"}));
    assert_eq!(full["metric"], "FullDPS");
    let full_base = full["base"].as_f64().unwrap();
    assert!((full_base - stat(&socketed, "FullDPS")).abs() < 1e-6);
    assert!(full["rows"].as_array().unwrap().iter().all(|row| {
        let delta = row["delta"].as_f64().unwrap();
        let percentage = row["pct"].as_f64().unwrap();
        (percentage - delta / full_base * 100.0).abs() < 1e-6
    }));

    // 5. Multi-step undo_to steps back cleanly in one reload.
    let undo_before = socketed["history"]["undo"].as_array().unwrap().len();
    assert!(undo_before >= 3);
    let rewound = session.call(json!({"cmd": "undo_to", "steps": 2}));
    assert_eq!(
        rewound["history"]["undo"].as_array().unwrap().len(),
        undo_before - 2
    );
    assert_eq!(rewound["history"]["redo"].as_array().unwrap().len(), 2);
}

#[test]
fn craft_from_item_populates_existing_gear_affixes_and_stats() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));

    // 1. Add a ring with known base, rarity, ilvl, quality, prefix, and suffix, then round-trip through craft_from_item.
    let bases = session.call(json!({"cmd": "item_bases"}));
    let ring_base = bases["types"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["type"] == "Ring")
        .unwrap()["bases"][0]["name"]
        .as_str()
        .unwrap()
        .to_owned();
    let initial = session.call(json!({
        "cmd": "craft",
        "spec": {"base": ring_base, "rarity": "RARE", "name": "Temp Band", "ilvl": 76}
    }));
    let life_tier = initial["prefixes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["group"] == "IncreasedLife")
        .unwrap()["tiers"][0]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let fire_tier = initial["suffixes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["group"] == "FireResistance")
        .unwrap()["tiers"][0]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let crafted = session.call(json!({
        "cmd": "craft",
        "spec": {
            "base": ring_base,
            "rarity": "RARE",
            "name": "Ember Band",
            "ilvl": 76,
            "quality": 10,
            "prefixes": [{"id": life_tier, "range": 0.75}],
            "suffixes": [{"id": fire_tier, "range": 0.25}]
        }
    }));
    let added = session.call(json!({
        "cmd": "apply",
        "label": "Add ring for craft_from_item",
        "ops": [{"kind": "add_item", "text": crafted["text"], "slot": "Ring 1"}]
    }));
    let ring_id = slot_item(&added, "Ring 1");
    let loaded = session.call(json!({"cmd": "craft_from_item", "id": ring_id}));
    assert_eq!(loaded["type"], "Ring");
    assert_eq!(loaded["spec"]["base"], ring_base);
    assert_eq!(loaded["spec"]["rarity"], "RARE");
    assert_eq!(loaded["spec"]["ilvl"], 76);
    assert_eq!(loaded["spec"]["prefixes"][0]["id"], life_tier);
    assert_eq!(loaded["spec"]["suffixes"][0]["id"], fire_tier);
    assert!(
        (loaded["spec"]["prefixes"][0]["range"].as_f64().unwrap() - 0.75).abs() <= 0.05,
        "{loaded}"
    );
    assert!(
        (loaded["spec"]["suffixes"][0]["range"].as_f64().unwrap() - 0.25).abs() <= 0.05,
        "{loaded}"
    );
    assert_eq!(loaded["result"]["chosen"].as_array().unwrap().len(), 2);

    // 2. Existing non-crafted item from fixture (Storm String bow) also extracts its base, type, and modifiers cleanly.
    let bow_id = item_named(&opened, "Storm String")["id"].clone();
    let from_bow = session.call(json!({"cmd": "craft_from_item", "id": bow_id}));
    assert_eq!(from_bow["type"], "Bow");
    assert_eq!(from_bow["spec"]["base"], "Recurve Bow");
    assert_eq!(from_bow["spec"]["rarity"], "RARE");
    assert!(
        !from_bow["result"]["chosen"].as_array().unwrap().is_empty(),
        "expected matched modifiers on existing Storm String bow: {from_bow}"
    );
}

#[test]
fn skill_buffs_never_stack_mutually_exclusive_or_impossible_conditions() {
    let mut session = Session::start();
    let ranger = session.call(json!({"cmd": "open", "xml": RANGER_XML}));

    // 1. Direct Config mutations enforce mutual exclusion (e.g. FullLife vs LowLife).
    let full = session.call(json!({
        "cmd": "apply",
        "label": "Full Life",
        "ops": [{"kind": "settings", "changes": [{"key": "conditionFullLife", "value": true}]}]
    }));
    assert_eq!(full["config"]["conditionFullLife"], true);
    let low = session.call(json!({
        "cmd": "apply",
        "label": "Low Life",
        "ops": [{"kind": "settings", "changes": [{"key": "conditionLowLife", "value": true}]}]
    }));
    assert_eq!(low["config"]["conditionLowLife"], true);
    assert!(
        low["config"].get("conditionFullLife").is_none(),
        "FullLife should clear when LowLife is set: {}",
        low["config"]
    );
    session.call(json!({"cmd": "undo"}));
    session.call(json!({"cmd": "undo"}));

    // 2. Enemy FullLife (Ambush) and Enemy LowLife (Execute I) never stack simultaneously under smart_buffs.
    let find_support = |report: &Value, name: &str| {
        report["gem_library"]
            .as_array()
            .unwrap()
            .iter()
            .find(|g| g["name"] == name && g["support"] == true)
            .unwrap_or_else(|| panic!("support missing: {name}"))["id"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    let ambush_id = find_support(&ranger, "Ambush");
    let execute_id = find_support(&ranger, "Execute I");
    let both_equipped = session.call(json!({
        "cmd": "apply",
        "label": "Equip Ambush + Execute I",
        "ops": [
            {"kind": "add_gem", "group": 1, "id": ambush_id, "level": 1, "quality": 0},
            {"kind": "add_gem", "group": 1, "id": execute_id, "level": 1, "quality": 0}
        ]
    }));
    let smart_on = session.call(json!({
        "cmd": "apply",
        "label": "Enable smart buffs",
        "ops": [{"kind": "smart_buffs", "active": true}]
    }));
    let enemy_full = smart_on["config"].get("conditionEnemyFullLife") == Some(&json!(true));
    let enemy_low = smart_on["config"].get("conditionEnemyLowLife") == Some(&json!(true));
    assert!(
        enemy_full ^ enemy_low,
        "Ambush + Execute must pick exactly one mutually exclusive enemy life condition: {}",
        smart_on["config"]
    );
    assert!(
        stat(&smart_on, "CombinedDPS") > stat(&both_equipped, "CombinedDPS"),
        "smart_buffs should raise DPS via the stronger valid condition"
    );

    // 3. Persistent buff group (Herald of Ice) evaluates Direstrike (LowLife) & Mysticism (FullEnergyShield) smartly:
    //    - Ranger has 0 ES -> Mysticism's FullEnergyShield is blocked ("Build has no Energy Shield").
    //    - With conditionFullLife + "30% more Damage while on Full Life", Direstrike clears FullLife when evaluating LowLife
    //      so FullLife + LowLife never stack simultaneously.
    //    - Under Chaos Inoculation, Direstrike's LowLife buff is blocked ("Chaos Inoculation keeps you on Full Life").
    let herald_id = ranger["gem_library"]
        .as_array()
        .unwrap()
        .iter()
        .find(|g| g["name"] == "Herald of Ice" && g["support"] == false)
        .unwrap()["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let with_herald = session.call(json!({
        "cmd": "apply",
        "label": "Add Herald of Ice",
        "ops": [
            {"kind": "group", "group": 1, "full_dps": true},
            {"kind": "add_gem", "id": herald_id, "level": 10, "quality": 0}
        ]
    }));
    let herald_group = with_herald["skill_groups"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|g| g["name"] == "Herald of Ice")
        .map(|g| g["id"].as_u64().unwrap())
        .max()
        .expect("Herald of Ice group");

    assert_eq!(stat(&with_herald, "EnergyShield"), 0.0);
    let herald_rank = session.call(json!({
        "cmd": "gem_power",
        "group": herald_group,
        "metric": "FullDPS",
        "buffs_active": true
    }));
    let herald_rows = herald_rank["rows"].as_array().unwrap();
    let mysticism = herald_rows
        .iter()
        .find(|r| r["name"] == "Mysticism I")
        .expect("Mysticism I in Herald support rows");
    assert!(
        mysticism["buff_applied"].is_null(),
        "Mysticism FullEnergyShield must not apply on 0-ES build: {mysticism}"
    );
    assert!(
        mysticism["buff_blocked"]
            .as_str()
            .unwrap_or("")
            .contains("no Energy Shield"),
        "{mysticism}"
    );

    let direstrike = herald_rows
        .iter()
        .find(|r| r["name"] == "Direstrike I")
        .expect("Direstrike I in Herald support rows");
    assert_eq!(direstrike["buff_applied"], true, "{direstrike}");
    assert!(direstrike["delta"].as_f64().unwrap() > 0.0, "{direstrike}");

    // Mutual exclusion test during ranking: enable FullLife + 30% more Damage while on Full Life.
    // Ranking Direstrike I (LowLife) must clear FullLife rather than stacking 30% more FullLife + 50% inc LowLife!
    let full_life_build = session.call(json!({
        "cmd": "apply",
        "label": "Enable Full Life + 30% more Full Life dmg",
        "ops": [{
            "kind": "settings",
            "changes": [
                {"key": "conditionFullLife", "value": true},
                {"key": "customMods", "value": "30% more Damage while on Full Life"}
            ]
        }]
    }));
    let full_life_rank = session.call(json!({
        "cmd": "gem_power",
        "group": herald_group,
        "metric": "FullDPS",
        "buffs_active": true
    }));
    let full_life_dire = full_life_rank["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["name"] == "Direstrike I")
        .expect("Direstrike I under Full Life");
    let dire_id = full_life_dire["id"].as_str().unwrap().to_owned();
    let predicted_low_dps = full_life_dire["value"].as_f64().unwrap();
    // Directly equipping Direstrike I + switching Config to LowLife (which clears FullLife) must match the predicted DPS.
    let actual_low_build = session.call(json!({
        "cmd": "apply",
        "label": "Equip Direstrike I on Low Life",
        "ops": [
            {"kind": "add_gem", "group": herald_group, "id": dire_id, "level": 1, "quality": 0},
            {"kind": "settings", "changes": [{"key": "conditionLowLife", "value": true}]}
        ]
    }));
    assert!(
        (stat(&actual_low_build, "FullDPS") - predicted_low_dps).abs() < 0.05,
        "Direstrike ranking should match non-stacked LowLife DPS (predicted {predicted_low_dps} vs actual {}, FullLife baseline {})",
        stat(&actual_low_build, "FullDPS"),
        stat(&full_life_build, "FullDPS")
    );
    session.call(json!({"cmd": "undo"}));

    // 4. Enable Chaos Inoculation: LowLife becomes impossible so Direstrike I is blocked.
    session.call(json!({
        "cmd": "apply",
        "label": "Enable CI",
        "ops": [{"kind": "settings", "changes": [{"key": "customMods", "value": "Maximum Life becomes 1, Immune to Chaos Damage"}]}]
    }));
    let ci_rank = session.call(json!({
        "cmd": "gem_power",
        "group": herald_group,
        "metric": "FullDPS",
        "buffs_active": true
    }));
    let ci_direstrike = ci_rank["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["name"] == "Direstrike I")
        .expect("Direstrike I in CI rows");
    assert!(
        ci_direstrike["buff_applied"].is_null(),
        "Direstrike LowLife buff must not apply under CI: {ci_direstrike}"
    );
    assert!(
        ci_direstrike["buff_blocked"]
            .as_str()
            .unwrap_or("")
            .contains("Chaos Inoculation"),
        "{ci_direstrike}"
    );
    assert!(
        ci_direstrike["delta"].as_f64().unwrap().abs() < 1e-6,
        "Blocked LowLife buff should give zero fake DPS: {ci_direstrike}"
    );
}

#[test]
fn poe2_1_0_classes_and_third_weapon_set() {
    let mut session = Session::start();
    let shadow = session.call(json!({
        "cmd": "open",
        "creation": {"class": "Shadow", "level": 30},
        "full": true
    }));
    assert_eq!(shadow["engine"], "0.25.0");
    assert_eq!(shadow["tree"], "1_0");
    assert_eq!(shadow["class"], "Shadow");

    let duelist = session.call(json!({
        "cmd": "apply",
        "label": "Switch to Duelist",
        "full": true,
        "ops": [{"kind": "class", "class": "Duelist"}]
    }));
    assert_eq!(duelist["class"], "Duelist");
    let asc_names: Vec<&str> = duelist["ascendancies"]["choices"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|c| c["name"].as_str())
        .collect();
    assert!(asc_names.contains(&"Master at Arms"), "{asc_names:?}");
    assert!(asc_names.contains(&"Knight"), "{asc_names:?}");

    let third_unlocked = session.call(json!({
        "cmd": "apply",
        "label": "Unlock third weapon set",
        "full": true,
        "ops": [{"kind": "settings", "changes": [{"key": "customMods", "value": "Gain an additional Weapon Set"}]}]
    }));
    assert_eq!(third_unlocked["weapon_set_count"], 3);
    assert_eq!(third_unlocked["points"]["weapon_set_count"], 3);

    let set3 = session.call(json!({
        "cmd": "apply",
        "label": "Weapon Set III",
        "ops": [{"kind": "weapon_set", "set": 3}]
    }));
    assert_eq!(set3["weapon_set"], 3);

    let candidate_node = third_unlocked["tree_nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| {
            n["reachable"] == true
                && n["allocated"] != true
                && n["ascendancy"].is_null()
                && n["kind"].as_str() != Some("Keystone")
                && n["kind"].as_str() != Some("Socket")
        })
        .and_then(|n| n["id"].as_str())
        .and_then(|s| s.parse::<u64>().ok())
        .expect("reachable passive for Weapon Set III");

    let alloc3 = session.call(json!({
        "cmd": "apply",
        "label": "Allocate Weapon Set III passive",
        "full": true,
        "ops": [{"kind": "passive", "node": candidate_node, "allocate": true, "alloc_mode": 3}]
    }));
    assert!(
        alloc3["points"]["weapon_set_3"].as_u64().unwrap() >= 1,
        "expected >= 1 Weapon Set III point allocated, got {}",
        alloc3["points"]
    );
    let candidate_id = candidate_node.to_string();
    let node_row = alloc3["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"].as_str() == Some(candidate_id.as_str()))
        .expect("allocated node in report");
    assert_eq!(node_row["alloc_mode"], 3);

    let undone = session.call(json!({"cmd": "undo"}));
    assert_eq!(undone["points"]["weapon_set_3"], 0);
}

#[test]
fn full_audit_planner_backend_regressions() {
    let mut session = Session::start();
    let opened = session.call(json!({"cmd": "open", "xml": RANGER_XML}));

    // 1. rank_anoints with TotalEHP keeps base gear/passives (positive base, not stripped)
    //    and marks any passive-tree-allocated anointable notable as allocated = true.
    let ehp_base = opened["stats"]["TotalEHP"].as_f64().unwrap();
    assert!(ehp_base > 0.0);
    let anoint_list = session.call(json!({"cmd": "anoints"}));
    let first_unalloc_notable =
        anoint_list["anoints"]
            .as_array()
            .unwrap()
            .iter()
            .find_map(|entry| {
                let id = entry["id"].as_u64()?;
                let s = id.to_string();
                let node = opened["tree_nodes"]
                    .as_array()?
                    .iter()
                    .find(|n| n["id"].as_str() == Some(s.as_str()))?;
                (node["allocated"] != true && node["reachable"] == true).then_some(id)
            });
    if let Some(notable_id) = first_unalloc_notable {
        session.call(json!({
            "cmd": "apply",
            "label": "Allocate anointable notable",
            "ops": [{"kind": "passive", "node": notable_id, "allocate": true}]
        }));
        let ranked = session.call(json!({"cmd": "rank_anoints", "metric": "TotalEHP"}));
        assert!((ranked["base"].as_f64().unwrap() - ehp_base).abs() < ehp_base);
        let row = ranked["rows"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["id"].as_u64() == Some(notable_id))
            .expect("notable row");
        assert_eq!(row["allocated"], true);
        session.call(json!({"cmd": "undo"}));
    }

    // 2. Switching allocMode on an already-allocated Weapon Set I passive to Set II when disconnected is rejected.
    let fresh = session
        .call(json!({"cmd": "open", "creation": {"class": "Ranger", "level": 30}, "full": true}));
    let start_reachable = fresh["tree_nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| {
            n["reachable"] == true && n["allocated"] != true && n["kind"].as_str() != Some("Socket")
        })
        .and_then(|n| n["id"].as_str()?.parse::<u64>().ok())
        .expect("reachable node");
    let after_set1 = session.call(json!({
        "cmd": "apply",
        "label": "Alloc Set I",
        "full": true,
        "ops": [{"kind": "passive", "node": start_reachable, "allocate": true, "alloc_mode": 1}]
    }));
    let second_node = after_set1["tree_nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| {
            n["reachable"] == true && n["allocated"] != true && n["kind"].as_str() != Some("Socket")
        })
        .and_then(|n| n["id"].as_str()?.parse::<u64>().ok())
        .expect("second reachable node");
    session.call(json!({
        "cmd": "apply",
        "label": "Alloc second Set I",
        "ops": [{"kind": "passive", "node": second_node, "allocate": true, "alloc_mode": 1}]
    }));
    let err = refusal(
        &mut session,
        json!({
            "cmd": "apply",
            "label": "Disconnect switch",
            "ops": [{"kind": "passive", "node": second_node, "allocate": true, "alloc_mode": 2}]
        }),
    );
    assert!(err.contains("disconnect"), "unexpected error: {err}");

    // 3. gear_comparison normalizes Weapon 1 Swap to Weapon 1 for pre_equip_shortfalls.
    let set2_xml = RANGER_XML
        .replace(r#"<ItemSet id="1">"#, r#"<ItemSet id="1" weaponSet="2">"#)
        .replace(
            r#"<Slot name="Weapon 1" itemId="1" active="true"/>"#,
            r#"<Slot name="Weapon 1 Swap" itemId="1" active="true"/>"#,
        );
    let high_req_bow = "Item Class: Bows
Rarity: Rare
Viper Reach
Cultist Bow
--------
Item Level: 34
--------
+25 to Dexterity
40% increased Physical Damage";
    let swap_cmp = one_shot_with(json!({
        "xml": set2_xml,
        "slot": "Weapon 1 Swap",
        "item": high_req_bow,
    }));
    assert_eq!(
        swap_cmp["pre_equip_shortfalls"]["Dex"], 15,
        "expected Dex shortfall on Weapon 1 Swap: {swap_cmp}"
    );

    // 4. unequip preview includes comparison_base alongside stats.
    let unequip = session.call(json!({
        "cmd": "preview",
        "op": { "kind": "unequip", "slot": "Weapon 1" }
    }));
    assert!(
        unequip["comparison_base"].is_object()
            && !unequip["comparison_base"].as_object().unwrap().is_empty(),
        "expected non-empty comparison_base for unequip preview: {unequip}"
    );
    assert!(
        unequip["stats"].is_object(),
        "expected stats for unequip preview: {unequip}"
    );
}
