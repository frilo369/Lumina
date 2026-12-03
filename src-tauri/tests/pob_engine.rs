use serde_json::{json, Value};
use std::{
    io::Write,
    process::{Command, Stdio},
};

const XML: &str = include_str!("../../tests/fixtures/pob-witch.xml");
const ITEM: &str = "Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nItem Level: 32\n--------\n+43 to maximum Life\n+10% to Cold Resistance";

fn calculate(input: Value) -> Value {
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
        .write_all(input.to_string().as_bytes())
        .unwrap();
    let output = child.wait_with_output().unwrap();
    assert!(output.status.success());
    let data: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert!(data.get("error").is_none(), "{data}");
    data
}

#[test]
fn native_engine_equipment_and_gem_scenario_match_independent_reloads() {
    let original = calculate(json!({"xml": XML}));
    assert_eq!(original["engine"], "0.23.1");
    assert_eq!(original["tree"], "0_5");
    assert_eq!(original["equipment"][0]["name"], "Ash Walk");
    assert_eq!(original["gems"][0]["name"], "Arc");
    assert!(original["slots"]
        .as_array()
        .unwrap()
        .iter()
        .any(|slot| slot == "Helmet"));
    assert!(original["stats"]["TotalDPS"].as_f64().unwrap() > 5.0);

    let comparison = calculate(json!({"xml": XML, "item": ITEM, "slot": "Boots"}));
    let substituted = XML
        .replace("Ash Walk", "Bramble Pace")
        .replace("Item Level: 30", "Item Level: 32")
        .replace("+23 to maximum Life", "+43 to maximum Life")
        .replace("+18% to Cold Resistance", "+10% to Cold Resistance");
    let equipped = calculate(json!({"xml": substituted}));
    for stat in ["Life", "ColdResist", "TotalDPS", "EnergyShield"] {
        assert_eq!(
            comparison["replacement"][stat], equipped["stats"][stat],
            "{stat}"
        );
        assert_eq!(comparison["stats"][stat], original["stats"][stat], "{stat}");
    }

    let gem = calculate(json!({"xml": XML, "scenario": {
        "kind": "gem", "group": 1, "index": 1, "level": 6, "quality": 0
    }}));
    let edited =
        calculate(json!({"xml": XML.replace("level=\"5\" quality", "level=\"6\" quality")}));
    assert_eq!(gem["replacement"]["TotalDPS"], edited["stats"]["TotalDPS"]);
    assert!(
        gem["replacement"]["TotalDPS"].as_f64().unwrap()
            > original["stats"]["TotalDPS"].as_f64().unwrap()
    );

    let enemy = calculate(json!({"xml": XML, "scenario": {
        "kind": "config", "enemy": "None", "power": false, "frenzy": false, "endurance": false
    }}));
    assert!(
        enemy["replacement"]["TotalDPS"].as_f64().unwrap()
            > original["stats"]["TotalDPS"].as_f64().unwrap()
    );
    let passive = calculate(json!({"xml": XML, "scenario": {
        "kind": "passive", "node": 4739, "allocate": true
    }}));
    assert!(
        passive["replacement"]["TotalDPS"].as_f64().unwrap()
            > original["stats"]["TotalDPS"].as_f64().unwrap()
    );

    // Wrapped Sandals require 17 Intelligence. The Witch has 15 before equipping.
    let self_funding = format!("{ITEM}\n+15 to Intelligence");
    let gate = calculate(json!({"xml": XML, "item": self_funding, "slot": "Boots"}));
    assert_eq!(gate["pre_equip_shortfalls"]["Int"], 2);
    assert!(gate["replacement"]["Int"].as_f64().unwrap() > 17.0);
    let scenario = json!({"kind": "gear", "slot": "Boots", "item": self_funding});
    let preview = calculate(json!({"xml": XML, "scenario": scenario}));
    assert_eq!(
        preview["pre_equip_shortfalls"],
        gate["pre_equip_shortfalls"]
    );
    assert_eq!(preview["comparison_base"], gate["comparison_base"]);
    assert_eq!(preview["replacement"], gate["replacement"]);
}

#[test]
fn studio_reads_the_full_tree_and_saves_real_pob2_variants() {
    let original = calculate(json!({ "xml": XML }));
    let tree = original["tree_nodes"].as_array().unwrap();
    assert!(tree.len() > 2000, "only {} tree nodes", tree.len());
    assert!(tree
        .iter()
        .any(|node| node["id"] == "4739" && node["reachable"] == true));
    assert_eq!(original["skill_groups"][0]["name"], "Arc");
    assert_eq!(original["sets"]["gear"]["active"], 1);
    assert!(original["settings"]
        .as_array()
        .unwrap()
        .iter()
        .any(|row| row["key"] == "enemyIsBoss"));

    let variant = calculate(json!({ "xml": XML, "save": true, "scenario": {
        "kind": "gear", "slot": "Boots", "item": ITEM
    }}));
    assert_eq!(variant["equipment"][0]["name"], "Bramble Pace");
    let reloaded = calculate(json!({ "xml": variant["xml"] }));
    assert_eq!(variant["stats"], reloaded["stats"]);
    assert_eq!(reloaded["equipment"][0]["name"], "Bramble Pace");
    assert_eq!(original["equipment"][0]["name"], "Ash Walk");

    let settings = calculate(json!({ "xml": XML, "save": true, "scenario": {
        "kind": "settings", "changes": [{ "key": "enemyIsBoss", "value": "None" }]
    }}));
    assert_eq!(settings["config"]["enemyIsBoss"], "None");
    let fresh = calculate(json!({ "xml": "", "save": true, "new_character": {
        "class": "Huntress", "level": 20
    }}));
    assert_eq!(fresh["class"], "Huntress");
    assert_eq!(fresh["level"], 20);
    let fresh_reload = calculate(json!({ "xml": fresh["xml"] }));
    assert_eq!(fresh_reload["stats"], fresh["stats"]);

    let added = calculate(json!({ "xml": fresh["xml"], "save": true, "scenario": {
        "kind": "add_gem", "id": "Metadata/Items/Gems/SkillGemArc", "level": 3, "quality": 0
    }}));
    assert_eq!(added["gems"][0]["name"], "Arc");
    assert_eq!(added["gems"][0]["level"], 3);
    assert_eq!(added["skill_groups"][0]["active"], true);
    assert!(added["stats"]["TotalDPS"].as_f64().unwrap() > 0.0);
}
