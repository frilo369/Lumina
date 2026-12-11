use std::{env, fs};

fn main() {
    println!("cargo:rerun-if-changed=../package.json");
    println!("cargo:rerun-if-changed=../src-tauri/icons/icon.ico");
    println!("cargo:rerun-if-changed=setup.manifest");

    let package: serde_json::Value =
        serde_json::from_slice(&fs::read("../package.json").expect("read Lumina package.json"))
            .expect("parse Lumina package.json");
    let version = package["version"].as_str().expect("Lumina package version");
    println!("cargo:rustc-env=LUMINA_SETUP_VERSION={version}");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut number = 0_u64;
        let parts: Vec<_> = version
            .split('.')
            .map(|part| {
                part.parse::<u16>()
                    .expect("numeric Windows version component")
            })
            .collect();
        assert_eq!(parts.len(), 3, "expected a three-part Lumina version");
        for part in parts {
            number = (number << 16) | u64::from(part);
        }
        number <<= 16;

        use winresource::VersionInfo::{FILEVERSION, PRODUCTVERSION};
        winresource::WindowsResource::new()
            .set_icon("../src-tauri/icons/icon.ico")
            .set("ProductName", "Lumina Setup")
            .set("FileDescription", "Lumina Installer")
            .set("CompanyName", "FrYiLo")
            .set("OriginalFilename", "lumina-setup.exe")
            .set("FileVersion", version)
            .set("ProductVersion", version)
            .set_version_info(FILEVERSION, number)
            .set_version_info(PRODUCTVERSION, number)
            .set_manifest_file("setup.manifest")
            .compile()
            .expect("compile Windows setup resources");
    }
}
