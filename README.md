<p align="center">
  <img src="src/assets/emblem.svg" width="76" height="76" alt="Lumina emblem">
</p>

<h1 align="center">Lumina</h1>

<p align="center">
  <strong>An independent, offline-first Windows companion for Path of Exile 2.</strong><br>
  Instant Buyout price checks, an in-game overlay, Craft of Exile, SolvedExile, PoE Ninja, Path of Building 2 and an offline game database.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-x64-1b2638?style=flat-square&logo=windows&logoColor=8ce6d6" alt="Windows x64">
  <img src="https://img.shields.io/badge/PoE2-1.0.1.2.2-1b2638?style=flat-square&labelColor=101826&color=ffcf89" alt="PoE2 1.0.1.2.2">
  <img src="https://img.shields.io/badge/version-0.2.44-1b2638?style=flat-square&labelColor=101826&color=8ce6d6" alt="Version 0.2.44">
  <img src="https://img.shields.io/badge/offline-first-1b2638?style=flat-square&labelColor=101826&color=93ebc2" alt="Offline-First">
</p>

<p align="center">
  <strong><a href="https://github.com/frilo369/Lumina/releases/latest">Download for Windows</a></strong> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <img src="docs/screenshots/overview.png" width="100%" alt="Lumina desktop Overview dashboard">
</p>

---

**Source and downloads** · This branch contains development version 0.2.44. The [Windows installer](https://github.com/frilo369/Lumina/releases/latest) is the latest published build and may have fewer features.

## From clipboard to price check

The [item parser](src/items.ts) reads the copied item. The [price checker](src/price-check.ts) separates the base item from its modifiers before [building a trade search](src/trade-search.ts). A misleading base name can change every listing in the result. [Regression tests](tests/price-check.test.ts#L83) cover overlapping names, ambiguous matches and numeric limits.

## Quick start

1. **Install** — Download `Lumina_<version>_x64-setup.exe` from [Releases](https://github.com/frilo369/Lumina/releases/latest) (Windows x64 with Microsoft Edge WebView2 Runtime).
2. **Display mode** — Set Path of Exile 2 to **Windowed** or **Borderless Fullscreen** (exclusive fullscreen may hide overlays).
3. **Inspect in-game** — Hover an item and press **`Ctrl+C`**. By default Lumina opens Price Check and searches eligible items. If the overlay is closed, press **`Ctrl+Q`** to open it. Check the league, select modifiers and press **Search** to apply edits. For modifiers under **Listing text**, select the phrase and keep **Exact numbers** checked to require the copied rolls. Only fetched listings are checked. **Load more** checks the next page, and the Trade link opens the broader search. **`Ctrl+E`** opens Currency / PoE Ninja. Settings → Overlay controls automatic opening and automatic searches separately.

The median reflects fetched asking prices. Check the seller count, listing ages and middle 50% before pricing a drop. Expand a listing to compare its rolls. **Exact Base** restricts the base type, **Exact Modifiers** restricts origins, and **Exact roll** sets numeric bounds on unedited rows. **Min+** leaves upper bounds open. Edited values and fixed rules can override a preset, so check the displayed bounds.

**Presence only** checks for an effect without comparing its count. For example, a crossbow with two extra bolts can return listings with one extra bolt. These filters start unchecked. Check the count on each listing before relying on the price. Skills shown without a level, such as Parry and Raise Shield, also need a visual check.

Open **Price breakdown** on the desktop or **Breakdown** in the overlay to see which listings counted and why others were excluded. The last 24 hours use listing times relative to the search. This compares a subset of the same asking prices, so a difference does not establish a market trend. A single asking price gives no evidence of a typical range.

Press **`Ctrl+K`** in the Lumina dashboard to jump to tools, saved baselines, currencies, guides or offline database entries.

---

## Features

| Feature | What it does |
| --- | --- |
| **In-Game Overlay** | Non-activating 1.3× scaled HUD (`1664×1092` logical) that keeps PoE2 focused, supports direct keyboard limit editing, pinning, dragging, and one-click **Price Check**, **Currency**, and **Field Guide** tabs. |
| **Instant Buyout Price Check** | Queries official PoE2 Trade **Instant Buyout** (`securable`) listings by default—no in-person sellers unless you opt in—with Smart/Exact origin matching, roll deltas, tier tags (`P2`/`S1`), outlier detection, and one-click **Secure on Trade**. |
| **Built-in PoE Ninja** | Opens `poe.ninja/poe2` natively inside both the desktop app and the overlay **Currency** tab—with **Back**, **Reload**, **Search** and quick jumps to **Divine**, **Exalted** and **Chaos**. The overlay adds **Annul**, copied stack badges, keyboard shortcuts (`R` and `/`) and **Converter & Offline**. Desktop **Retry** reopens the requested page after a panel failure. |
| **SolvedExile** | Open the [full live planner](https://app.solvedexile.com/poe2) from **Workspace** or search for “Solved Exile”. Switch games, edit a build, use the library or export a `.build` from Share. Switching Lumina tabs keeps your session open. The sidebar has Back, Forward, Reload, PoE 2 home, Manual and Sign in &amp; import. |
| **Build Planner (PoB2)** | Bundles **Path of Building 2** (`0.25.0`) offline directly inside Lumina with one-click **Import from In-Game Character** (passives, weapon sets, jewels, quest bonuses, equipped gear, runes, and skills directly from Path of Exile 2), plus safe read-only item swap previews from Price Check. |
| **Craft of Exile** | Open [Craft of Exile for PoE2](https://www.craftofexile.com/?game=poe2) under **Economy & Craft**. Switch between Calculator, Emulator and Simulator on the site. Switching Lumina tabs keeps the page open. The sidebar provides Back, Forward, Reload and PoE 2 home. |
| **Field Guide & Waystones** | Acts 1–6 campaign and endgame boss/reward reference with per-character reward checklists, plus a **Waystone Checker** that scores up to 24 Waystones/Tablets and builds stash search regexes. |
| **Game Database** | Search 24,118 offline records for **PoE2 1.0.1.2.2**, including 11,286 affixes, 5,468 passives, item bases, uniques, gems, Atlas passives, bosses, areas and mechanics. |
| **PoE2 Account** | Optional official GGG OAuth snapshot viewer for characters, gear, skills, passives, leagues, and online item filters. |

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/overlay-price-check.png" alt="In-game overlay Price Check showing Bramble Pace boots and Instant Buyout listings"><br>
      <sub><strong>In-Game Overlay · Price Check</strong> — Smart/Exact filters, roll deltas, tier tags, and Instant Buyout listings at 1.3× scale.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/overlay-currency.png" alt="In-game overlay Currency view showing Converter and Offline directory"><br>
      <sub><strong>In-Game Overlay · Currency</strong> — Live embedded PoE Ninja view plus instant Converter &amp; Offline directory fallback.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screenshots/item-price-check.png" width="60%" alt="Desktop Item Price Check workspace with shortlist and editable modifiers"><br>
      <sub><strong>Item Price Check</strong> — Paste items, shortlist candidates, compare against equipped baselines, and hand off to PoB2.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/field-guide.png" alt="Field Guide showing Acts 1-6 rewards and per-character checklist"><br>
      <sub><strong>Field Guide</strong> — Campaign reward checklists, boss cues, area-linked hints, and the Waystone Checker.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/game-database.png" alt="Offline Game Database for PoE2 1.0.1.2.2"><br>
      <sub><strong>Game Database</strong> — 24,118 searchable offline PoE2 1.0.1.2.2 records with item-level affix browsing.</sub>
    </td>
  </tr>
</table>

---

## Shortcuts

| Context | Key | Action |
| --- | --- | --- |
| **In Path of Exile 2** | `Ctrl+C` | Copy hovered item (currency opens its PoE Ninja page in overlay) |
| **In Path of Exile 2** | `Ctrl+Q` | Open / toggle the in-game overlay on the copied item |
| **In Path of Exile 2** | `Ctrl+E` | Open / toggle the overlay directly on **Currency** |
| **Overlay** | `1` / `2` / `3` | Switch between **Price Check**, **Currency**, and **Field Guide** |
| **Overlay (Price Check)** | `P` / `F` / `T` / `E` | Run search · Toggle filters · Open on Trade · Copy estimate |
| **Overlay (Currency)** | `/` / `R` | Focus PoE Ninja search (or offline filter) · Reload / refresh |
| **Overlay (General)** | `L` / `?` / `Esc` | Pin overlay · Toggle shortcut sheet · Cancel active search or close |
| **Desktop** | `Ctrl+K` | Quick Search across tools, gear, currency, guides & catalog |
| **Inside SolvedExile** | `Ctrl+K` | SolvedExile’s own command palette |

> Settings lets you change or disable the two global overlay shortcuts. Other overlay keys work when Lumina has keyboard focus. While editing a numeric bound, Lumina temporarily handles digits and releases them when you commit, press `Esc`, click away, or pause for 20 seconds.

---

<details>
<summary><strong>Safety, privacy &amp; fair play</strong></summary>

- **Independent companion** — Lumina is not affiliated with or endorsed by Grinding Gear Games.
- **Manual input only** — Read-only clipboard inspection triggered by your explicit shortcuts/settings and optional event-driven `Client.txt` reads. Zero memory reading, zero packet inspection, zero automated game inputs.
- **Overlay mouse input** — While the in-game overlay is open, a temporary Windows mouse filter routes button presses and scrolling over Lumina to the overlay. It records no mouse activity. PoE2 keeps focus during normal use, so Windows can still deliver raw mouse input to the game. Use the overlay in a safe spot.
- **Craft of Exile** requires an internet connection. Lumina opens the site in a separate browser profile when selected. Use the site's save or export controls before reloading. Lumina backups preserve old bench budgets and collections. They do not include the website's data or transfer old plans to the website.
- **SolvedExile** opens online only when selected. Lumina reopens the same WebView2 profile after a restart. SolvedExile controls when your session expires. Save each imported character as a named build before switching builds. Open **Library** to find your saves after restarting. Use **Sign in & import → Continue with Path of Exile** before editing. Choose email on **www.pathofexile.com** and review access. Back in SolvedExile, choose **Import my character** or **Library → Import → Start with your character**, pick a PoE 2 character and use **Save** for a named cloud build. If you already have a SolvedExile account and need to connect PoE, use **Link character access**. Both actions reload the planner. If **This device** is offered, its saves are separate from Lumina backups, PoB2 and your regular browser. Save or use **Share → Download .build** before reloading or leaving the site for its manual. The Path of Exile email flow stays inside Lumina. Other providers can impose browser restrictions. See [SolvedExile accounts and storage](https://app.solvedexile.com/manual/accounts).
- **SmartScreen note** — Local release installers are currently unsigned, so Windows SmartScreen may prompt on first run. Verify integrity against `SHA256SUMS.txt` when attached to a release.
- **More docs** — [Integration guide](docs/intelligence.md) · [UI readability audit](docs/ui-readability-audit.md) · [PoE Ninja web pane](docs/economy-web.md)

</details>

## Development

<details>
<summary><strong>Build instructions and credits</strong></summary>

Requires **Windows**, **Rust (MSVC)**, **WebView2 Runtime**, **Node 22.13+**, and **pnpm**.

```powershell
pnpm install --frozen-lockfile
pnpm check          # TypeScript type-check
pnpm test           # Frontend & proxy unit tests
pnpm catalog        # Prepare the local game database
pnpm pob:stage      # Stage Path of Building resources
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm tauri dev      # Run Lumina in dev mode
pnpm run setup      # Build standalone Windows installer
```

- Run `pwsh -File scripts/check.ps1` for the full local TypeScript, proxy, and Rust verification suite.
- `pnpm run setup` builds `src-tauri/target/release/bundle/setup/Lumina_<version>_x64-setup.exe` using the custom Rust WebView2 installer in [`installer/`](installer/) and [`scripts/build-setup.py`](scripts/build-setup.py). (Note: bare `pnpm setup` invokes pnpm's own command.)
- **Credits**: Bundles **Figtree** and **Cinzel** (SIL Open Font License), **Lucide** icons (ISC/MIT), and **Path of Building 2** (`0.25.0`). See [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt) and [`LICENSE`](LICENSE).

</details>
