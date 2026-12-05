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
