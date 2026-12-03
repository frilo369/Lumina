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
}
