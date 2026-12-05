# Lumina

An independent Windows companion for Path of Exile 2.

## Quick start

Run Lumina, then select **Preview overlay** on the Overview page. In Path of Exile 2, use windowed or borderless mode. Hover a drop, press **Ctrl+C** in the game, then press **Ctrl+Shift+D** to inspect it. Use the overlay tabs to browse currency icons and saved prices, view pinned guides and area hints, or check build checkpoints. Press the Lumina shortcut again to close the panel. Use Settings to rebind or disable it. Exclusive fullscreen may cover Lumina. Use borderless or windowed mode if the panel does not appear.

- **Item Workbench** compares visible gear stats against up to four saved baselines per item class, checks custom resistance and attribute thresholds, and prepares criteria for the official trade site.
- **Game Database** searches the bundled game catalog, including gear, gems, currency, passives, bosses, and mechanics. Open equipment bases to browse natural affixes by item level.
- **Crafting Bench** totals material costs and repeat attempts using manual prices or observed direct Exchange pairs from the chosen league.
- **Field Guide** covers selected campaign, Interlude, and endgame encounters. Pin references and keep a separate reward checklist for each character.
- **Atlas Desk** tracks the current Early Access Atlas route and boss-entry objectives by character. Check copied map modifiers or record a map attempt in the active journal.
- **Build Planner** integrates PoB2 calculations and exports PoB2 builds. GGG .build imports and manual checkpoints remain available.
- **Currency Exchange** displays named pairs with completed-hour activity in Grinding Gear Games’ public feed. Search the **Currency directory** for item effects, PoE2 0.5.5 changes, and stack values by league. Open a pair’s history, save it to the watchlist, or send the stack to Crafting Bench. Cached snapshots keep their original timestamps.
- **Loot Filter Workshop** previews and exports a filter, or adds priority rules to a filter you supply. Reopen a Lumina export to edit its settings. The Windows app can save it as a Lumina-named file in your PoE2 filter folder. Select it in PoE2’s UI settings.
- **Session Journal** records notes, map attempts, deaths and manual expenses, keeps recent sessions and exports CSV. Record expenses offline by choosing their league and currency. To include supported zone, level and death events, select your PoE2 logs/Client.txt in Settings. The watcher starts at the end of the file. Quit Lumina from Settings or the Windows tray to stop watching the log.
- **PoE2 Account** shows official account snapshots once a registered GGG public OAuth client is configured. It displays characters, gear, skills, passives, leagues, and opted-in online item filters. See the [account setup guide](docs/intelligence.md#ggg-account).

On upgrade from 0.1.1, Lumina imports your saved baseline and its thresholds. Previous reward checkmarks appear under My first character. Campaign checklists are manually selected.

The Windows release targets English item copy and keyboard/mouse. Data stays in local app storage. The guide is curated and the new 1.0 campaign content needs live verification. Item comparison is limited to supported English item text and unconditional stats. Treat build thresholds as estimates from the uncapped totals you entered.

Lumina is not affiliated with or endorsed by Grinding Gear Games.

## Data and character builds

Use **Ctrl+K** to search the bundled game catalog. Copy an item with advanced details for the most reliable affix identification. Settings displays the bundled patch and can check the live patch.

In **Item Workbench**, paste a complete copy into the empty field or select all and paste to replace the current copy and inspect it. **Ctrl+Enter** inspects edited text. Open **Recent inspections** or search with **Ctrl+K** to revisit saved copies. Settings controls automatic inspection on paste and recent item storage. Waystone and tablet checks use the modifiers in the copy you supplied.

Save each equipped ring or weapon you want to compare to a separate slot in **Equipped gear**. **Stat changes** remembers your chosen slot for that item class and the inspector starts with that choice. You can switch slots in the inspector, then select **Open Workbench** to take that comparison to the dashboard. Existing baselines and their thresholds move to slot 1.

In **Build Planner**, create a PoB2 character or import a share code, pobb.in link, or XML file. Browse the passive tree, try gear, gems and configuration changes, then save a separate variant or export a share code. The bundled engine calculates offline and also powers character comparisons in **Item Workbench**. **Full PoB2 editor** opens an editable copy in Lumina’s bundled, themed portable editor. First launch prepares the editor locally and works offline. In the Tree tab, Alt-click a passive to pin it, compare its effect, or allocate its path. The right panel appears on wider windows. Select **All stats** to see PoB2’s full sidebar.

The public GGG exchange view is available by default. The inspector and Workbench open PoE2DB references for copied items. To display poe.ninja estimates inside Lumina, save and test an economy proxy in **Settings**. **Check price** in Workbench refreshes the item’s category. The inspector shows saved prices and opens poe.ninja in your browser on request. See the [data integration guide](docs/intelligence.md) for setup and coverage.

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

The 0.1.3 artwork uses the supplied Lumina mockup as its visual reference. The [bundled assets](src/assets) include separate WebP illustrations and a shared SVG emblem.

- **Shrine artwork prompt.** A hooded saint in weathered charcoal stone with a spoked antique brass halo, a worn crimson mantle and a few candles. Place the sculpture in the lower half of a tall cathedral niche and leave the upper half dark for the navigation. Photorealistic stone and restrained warmth, with no lettering or interface.
- **Tool artwork prompt.** Four dark medieval still lifes in a 2×2 grid. Use a battered steel helmet and sword hilt for Workbench, a parchment map and compass for Field Guide, a brass orrery for Build Planner and worn bronze coins for Exchange. Place each subject to the right and keep the left in shadow for readable text.

With Pillow installed, run `python scripts/prepare-art.py --sidebar shrine.png --cards still-lifes.png` to prepare the sidebar, tools and stone texture. Pass a hero image as the positional argument or use `--icon` with a transparent 256 px PNG render of `src/assets/emblem.svg` to regenerate the Windows icon.
