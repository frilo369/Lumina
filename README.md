<p align="center">
  <img src="src/assets/emblem.svg" width="72" height="72" alt="Lumina emblem">
</p>
<h1 align="center">Lumina</h1>
<p align="center">
  <strong>An independent Windows companion for Path of Exile 2.</strong>
</p>
<p align="center">
  <strong><a href="https://github.com/frilo369/Lumina/releases/latest">Download for Windows</a></strong> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#data-and-character-builds">Data and character builds</a> ·
  <a href="docs/intelligence.md">Integration guide</a>
</p>

## Quick start

1. Download `Lumina_<version>_x64-setup.exe` from [the latest GitHub Release](https://github.com/frilo369/Lumina/releases/latest) (Windows x64 with Microsoft Edge WebView2 Runtime). Optionally verify the download against `SHA256SUMS.txt`. Because the setup executable is currently unsigned, Windows SmartScreen may show a prompt on first launch.
2. Run Lumina, then select **Preview overlay** on the Overview page. In Path of Exile 2, use windowed or borderless mode.
3. Hover a drop, press **Ctrl+C** in the game, then press **Ctrl+Shift+D** to inspect it.

The overlay opens at 1280×840 logical pixels and fits within the available work area. Use it to price-check items, browse saved currency prices, view pinned guides and area hints, or check build checkpoints and Run Compass targets. Press **Esc** or **Cancel** to stop an active Trade lookup. Press the Lumina shortcut again to close the panel. Use Settings to rebind or disable it. Exclusive fullscreen may cover Lumina. Use borderless or windowed mode if the panel does not appear.

- **Build Library & Overview** serve as Lumina's home hub: manage, create, import, sync, duplicate, switch, and recover builds from one place, inspect overview readiness diagnostics, and keep up to 12 Run Compass build targets synchronized with the overlay.
- **Build Planner** embeds PoB2 0.24.0 calculations across nine workstation tabs: **Overview** (damage composition, build signature, all skill links, defensive layers, weapon sets), **Tree** (Weapon Set I/II brushes, per-point radial heatmap, instant hover paths with live stat deltas, jewel radius & modifier tooltips, attribute node switching), **Gear** (paper doll/list, PoE2 Runes & Soul Cores, PoB2-ranked Anoints, searchable/tag-filtered Crafter, Unique browser, stash & trade links), **Skills** (DPS-ranked support/active gem picker, Spirit reservation breakdown, conditional buff toggles, group presets & reordering), **Config**, **Calcs** (modifier breakdowns & slot/skill deep-links), **Notes**, **Compare** (stats, passives, gear, skills, and configuration diffs), and **History** (snapshot timeline & multi-step undo).
- **Currency Exchange** displays clickable default-currency tiles, named pairs with completed-hour activity in Grinding Gear Games’ public feed, an interactive **Graphics** tab for multi-currency historical comparisons with timeframe filters (plus snapshot-anchored poe.ninja trend estimates when an economy proxy is configured), and an offline **Currency directory** for item effects and stack values by league.
- **Item Price Check (Exchange)** runs live official Trade asking-price queries with toggleable modifier filters, compares visible gear stats against optional manual overlay baselines and guardrails, and sends items directly into **Build Planner → Gear** (`Compare in Gear`).
- **Game Database** searches the bundled game catalog, including gear, gems, currency, passives, bosses, and mechanics. Open equipment bases to browse natural affixes by item level.
- **Crafting Bench** totals material costs and repeat attempts using manual prices or observed direct Exchange pairs from the chosen league.
- **Field Guide** covers selected campaign, Interlude, and endgame encounters. Pin references and keep a separate reward checklist for each character.
- **Atlas Desk** tracks the current Early Access Atlas route and boss-entry objectives by character. Check copied map modifiers or record a map attempt in the active journal.
- **Session Journal** records notes, map attempts, deaths, recorded asking-price estimates, and manual expenses, keeps recent sessions, and exports CSV with separate valuation sources. Select your PoE2 `logs/Client.txt` in Settings to watch for zone transitions, level-ups, and deaths (skipping existing history, waiting safely if `Client.txt` is temporarily absent, retrying brief file locks, and avoiding history replay after log rotation). Quit Lumina from Settings or the Windows tray to stop watching the log.
- **PoE2 Account** shows official account snapshots once a registered GGG public OAuth client is configured. It displays characters, gear, skills, passives, leagues, and opted-in online item filters. See the [account setup guide](docs/intelligence.md#ggg-account).

The Windows release targets English item copy and keyboard/mouse. Data stays in local app storage. The guide is curated and campaign/endgame checklists continue to track Early Access patches. Item comparison is limited to supported English item text and unconditional stats. Treat build thresholds as estimates from the uncapped totals you entered.

Lumina is not affiliated with or endorsed by Grinding Gear Games.

## Data and character builds

Use **Ctrl+K** to search the bundled game catalog. Copy an item with advanced details for the most reliable affix identification. Settings displays the bundled patch and can check the live patch.

In **Exchange → Item Price Check**, paste a complete copy into the paste field or select all and paste to inspect and query Trade asking prices (`Ctrl+Enter` inspects edited text). Open **Recent inspections** or search with **Ctrl+K** to revisit saved copies. Settings controls automatic inspection on paste, recent item storage, and transactional local data backups (while PoB2 builds export separately as XML from Build Planner). Waystone and tablet checks use the modifiers in the copy you supplied.

Save each equipped ring or weapon you want to compare to a separate slot in **Manual overlay baselines & guardrails**. **Stat changes** remembers your chosen slot for that item class and the overlay starts with that choice. You can switch slots in the overlay, then select **+** (`overlay-compare-open`) or **Price Check** to open that item in **Exchange → Item Price Check** or **Build Planner → Gear**. Existing baselines and their thresholds move to slot 1.

In **Build Planner**, create a PoB2 character or import a share code, pobb.in link, or XML file from the Build Library home hub. Edit the passive tree (Weapon Set I/II brushes, per-point heatmap, live path and sidebar hover stat deltas, jewel radius and modifier tooltips, right-click attribute node switching), gear (Runes & Soul Cores, PoB2-ranked Anoints, searchable/tag-filtered Crafter, unique browser), skills (DPS-ranked picker, Spirit breakdown, buff switches, group presets), configuration, calcs, notes, comparisons (including config diffs), and multi-step undo history, then save, export a share code, or recover/export XML safely if a build file is damaged. The bundled engine calculates offline and also powers swap simulations in **Exchange → Item Price Check** and **Gear**. **Full PoB2 editor** opens an editable copy in Lumina’s bundled, themed portable editor. First launch prepares the editor locally and works offline. The right statistics sidebar appears on wider windows; select **All stats** to see PoB2’s full sidebar.

The public GGG exchange view and native official Trade asking-price queries are available by default. The overlay and Item Price Check open PoE2DB references for copied items. To display poe.ninja estimates inside Lumina, save and test an economy proxy in **Settings**. **Check price** refreshes the item’s market context while keeping completed exchange activity, trade asking prices, and player-entered values clearly separated. See the [data integration guide](docs/intelligence.md) for setup and coverage.

<details>
<summary>Development and credits</summary>

Requires Windows with Rust MSVC tooling, WebView2, and pnpm. With pnpm 11, use Node 22.13+.

- `pnpm install`
- `pnpm check`
- `pnpm test`
- `pnpm tauri dev`
- `cargo test --manifest-path src-tauri/Cargo.toml`
- `pnpm run setup`

Run `pwsh -File scripts/check.ps1` for the full local TypeScript, proxy, and Rust check. `pnpm run setup` compiles Lumina's custom themed WebView2 self-extracting installer and matching uninstaller (`installer/` + `scripts/build-setup.py`), writing `src-tauri/target/release/bundle/setup/Lumina_<version>_x64-setup.exe`. Setup requires the Microsoft Edge WebView2 Runtime. Bare `pnpm setup` runs pnpm’s own setup command.

The local installer is unsigned. For public distribution, use trusted, timestamped Authenticode signing with a consistent publisher identity. A signature can establish publisher identity, and SmartScreen reputation can still take time. [Tauri Windows signing](https://v2.tauri.app/distribute/sign/windows/) · [Microsoft SmartScreen guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)

The project bundles Figtree and Cinzel under the SIL Open Font License and Lucide icons under ISC/MIT. See [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) and [LICENSE](LICENSE).

The original hero artwork was made with built-in Codex imagegen and optimized to WebP. Prompt

> Wide cinematic backdrop artwork for the home page of a premium dark fantasy Windows companion named Lumina. Original photorealistic concept painting. Seen from within ruined black gothic stone arches, view onto a desolate foggy mountain valley and a towering weathered cathedral fortress in the right third, thin muted pale gold shaft of light breaking through cold charcoal clouds at the right, faint ember orange near the fortress. Left half extremely dark low contrast and mostly empty to hold white interface typography on top. Restrained near-black and slate with warm desaturated bronze accents, medieval gothic realism, fine film grain. Wide horizontal composition, visual focus on far right, no people, no writing, no symbols, no logos, no UI. 3:1 banner composition.

The 0.1.3 artwork uses the supplied Lumina mockup as its visual reference. The [bundled assets](src/assets) include separate WebP illustrations and a shared SVG emblem.

- **Shrine artwork prompt.** A hooded saint in weathered charcoal stone with a spoked antique brass halo, a worn crimson mantle and a few candles. Place the sculpture in the lower half of a tall cathedral niche and leave the upper half dark for the navigation. Photorealistic stone and restrained warmth, with no lettering or interface.
- **Tool artwork prompt.** Four dark medieval still lifes in a 2×2 grid. Use a battered steel helmet and sword hilt for Workbench, a parchment map and compass for Field Guide, a brass orrery for Build Planner and worn bronze coins for Exchange. Place each subject to the right and keep the left in shadow for readable text.

With Pillow installed, run `python scripts/prepare-art.py --sidebar shrine.png --cards still-lifes.png` to prepare the sidebar, tools and stone texture. Pass a hero image as the positional argument or use `--icon` with a transparent 256 px PNG render of `src/assets/emblem.svg` to regenerate the Windows icon.

</details>
