# Lumina

An independent Windows companion for Path of Exile 2.

## Quick start

Run Lumina, then select **Preview overlay** on the Overview page. In Path of Exile 2, use windowed or borderless mode. Hover a drop, press **Ctrl+C** in the game, then press **Ctrl+Shift+D** to inspect it. Use the overlay tabs to view pinned guides, area hints and unfinished build checkpoints. Press the Lumina shortcut again to close the panel. Use Settings to rebind or disable it. Exclusive fullscreen may cover Lumina. Use borderless or windowed mode if the panel does not appear.

- **Item Workbench** compares visible gear stats against one saved baseline per item class, checks custom resistance and attribute thresholds, and prepares criteria for the official trade site.
- **Field Guide** contains selected Act 1–4 and endgame cards. Pin references, keep a separate checklist for each character, and check copied Waystone and tablet modifiers for common risks.
- **Build Planner** imports GGG’s .build file format and supports manual checkpoints. Import uses the information present in the guide, and checkpoint completion is manual.
- **Currency Exchange** uses public GGG historical digests for selected orb pairs. Rates describe completed-hour aggregate activity for the selected league. Previously fetched snapshots are available offline and carry their original timestamps.
- **Session Journal** records notes, map attempts and deaths, keeps recent sessions and exports CSV. To include supported zone, level and death events, select your PoE2 logs/Client.txt in Settings. The watcher starts at the end of the file. Quit Lumina from Settings or the Windows tray to stop watching the log.

On upgrade from 0.1.1, Lumina imports your saved baseline and its thresholds. Previous reward checkmarks appear under My first character. Campaign checklists are manually selected.

The Windows release targets English item copy and keyboard/mouse. Data stays in local app storage. The guide is curated and the new 1.0 campaign content needs live verification. Item comparison is limited to supported English item text and unconditional stats. Treat build thresholds as estimates from the uncapped totals you entered.

Lumina is not affiliated with or endorsed by Grinding Gear Games.

## Development

Requires Windows with Rust MSVC tooling, WebView2, and pnpm. With pnpm 11, use Node 22.13+.

- pnpm install
- pnpm check
- pnpm test
- pnpm tauri dev
- cargo test --manifest-path src-tauri/Cargo.toml
- pnpm setup

Run `pwsh -File scripts/check.ps1` for the full local TypeScript and Rust check. `pnpm setup` builds a versioned per-user NSIS installer in `src-tauri/target/release/bundle/nsis`.

The local installer is unsigned. For public distribution, use trusted, timestamped Authenticode signing with a consistent publisher identity. A signature can establish publisher identity, and SmartScreen reputation can still take time. [Tauri Windows signing](https://v2.tauri.app/distribute/sign/windows/) · [Microsoft SmartScreen guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)

The project bundles Figtree and Cinzel under the SIL Open Font License and Lucide icons under ISC/MIT. See the third-party notices.

The original hero artwork was made with built-in Codex imagegen and optimized to WebP. Prompt

> Wide cinematic backdrop artwork for the home page of a premium dark fantasy Windows companion named Lumina. Original photorealistic concept painting. Seen from within ruined black gothic stone arches, view onto a desolate foggy mountain valley and a towering weathered cathedral fortress in the right third, thin muted pale gold shaft of light breaking through cold charcoal clouds at the right, faint ember orange near the fortress. Left half extremely dark low contrast and mostly empty to hold white interface typography on top. Restrained near-black and slate with warm desaturated bronze accents, medieval gothic realism, fine film grain. Wide horizontal composition, visual focus on far right, no people, no writing, no symbols, no logos, no UI. 3:1 banner composition.

To update the artwork, run python scripts/prepare-art.py <source image> with Pillow installed.
