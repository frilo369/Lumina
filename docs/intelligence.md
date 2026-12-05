# Lumina data integration

## Audit and implementation order

1. The original inspector parsed English clipboard text and compared a small set of unconditional visible stats. It had no patch catalog or stable affix identifiers. The new catalog is a separate read-only SQLite resource with a full-text index, source metadata and base-specific modifier pools.
2. The official GGG exchange digests cover selected currency pairs. The separate poe.ninja estimate panel adds listings, cross-rates and trend data through a shared proxy with bounded requests and stale-cache fallback.
3. The original Build Planner treated GGG .build JSON as checkpoints. PoB2 XML and share codes now go to a separate, pinned local worker. The imported build library stores source XML independently from the checkpoint planner.
4. Workbench brings together patch-specific catalog facts, exact cached quotes and a selected character’s equipment comparison. The inspector does only local lookups after its window is shown. Character simulations start on request in the dashboard.

## Game catalog

The catalog is built from the ExileData PoE2 0.5.5.10 archive and was matched against its documented live-patch feed. Settings can check that feed on demand. The database covers released bases, authored unique metadata, modifiers and group weights, gems and sampled level requirements, currencies and essence rules, character classes, ascendancies, passive nodes, areas, boss names and the glossary. Permanent campaign rewards and boss guidance still come from Lumina’s curated Field Guide. [ExileData patch downloads](https://docs.exiledata.dev/downloads)

The bundled database has one patch and one schema. Search works offline. The builder omits records explicitly marked with a DNT placeholder name. For entries with an unknown drop source, confirm availability in game. Exact modifier identification requires compatible text and ranges, and some hybrid, special, legacy or unannotated modifiers are unresolved. Tier numbers come from the copied advanced header. Roll percentages describe the selected affix’s printed range. Base weights are raw data, and the crafting section shows candidate examples from the standard pool. Jewel slot exceptions and incomplete or ambiguous affix sets are excluded.

PoE2DB provides contextual reference links. The inspector and Workbench link an identified unique to its named page and other copied items to their base when available. Catalog affixes and passive nodes link to the corresponding indexes. The Field Guide links to the gem and Atlas references. Lumina opens these pages in the browser on request. [PoE2DB](https://poe2db.tw/us/)

The inspector’s Currency tab and Exchange’s Currency directory browse the same 697-name PoE2 0.5.5.10 atlas offline. The directory reads item descriptions, rune and Soul Core effects, socket targets and limits from the local SQLite catalog. The atlas is regenerated with `python scripts/build-currency-icons.py --patch 0.5.5.10 --cache <scratch-folder>` with Pillow installed. Use a fresh source cache for a new patch. [PoE2DB Currency Exchange](https://poe2db.tw/us/Currency_Exchange) · [Stackable Currency](https://poe2db.tw/us/Stackable_Currency) · [GGG 0.5.5 notes](https://www.pathofexile.com/forum/view-thread/4000864)

Use `pnpm catalog` to ensure the pinned resource exists, or `python scripts/build-catalog.py --archive C:/path/to/pinned.zip` with a local copy. To update, review the new patch manifest and change `scripts/catalog-source.json`. The builder verifies the archive size and SHA-256, constructs a complete database, checks SQLite integrity and atomically replaces the earlier file. A failed build leaves the earlier catalog usable. Catalog updates ship in new installers. Lumina does not mix two patch datasets at runtime.

## Economy proxy

[poe.ninja API documentation](https://poe.ninja/docs/api) permits the public economy routes and recommends a shared backend. The server in `services/economy-proxy.mjs` uses only documented PoE2 economy league and overview endpoints. It coalesces requests, limits concurrency, honors cache directives and ETags, and applies backoff with stale fallback. It has no account access, build/profile requests or gameplay actions. Desktop caches are scoped to the proxy origin, league and category. No polling is required.

To run a local development proxy in PowerShell:

```powershell
$env:LUMINA_PROXY_CONTACT = 'https://github.com/frilo369'
node services/economy-proxy.mjs
```

Set `http://127.0.0.1:4388` in **Settings → Data sources** and select **Test saved proxy**. Choose **Check price** after inspecting an item in Workbench, or select **Load market estimates** in Exchange to browse a category. The initial league is the first league reported by poe.ninja. For distribution, run the same service behind an HTTPS endpoint and use that origin in Settings. This repository does not contain a deployed proxy.

Rare equipment and unresolved unique variants have no estimated price in Workbench. Uncut gems require an exact level match. The proxy receives a league and category for a price check. Lumina matches the copied item locally. The bundled poe.ninja category index records item names observed in Forbidden Rites and Standard during PoE2 0.5.5.10. It routes exact matches such as Liquid Verisium to the right category. Rebuild the index with `node scripts/build-currency-markets.mjs "Forbidden Rites" Standard`, using current trade league names when the patch changes. **Checked** is when Lumina or its proxy observed the provider response. Listing counts and volume describe the provider’s aggregates. The inspector uses saved quotes only and reuses up to three small parsed snapshots while their files stay current. For leagues or categories without verified detail routes, the browser link opens the poe.ninja economy home. A session captures the loot estimates and expenses entered by the player. Build cost estimates include only priced gear found in fresh saved snapshots.

**Value this stack** carries the copied quantity into the Currency directory. Stack estimates and Crafting Bench conversions use the latest available direct, completed-hour trades from GGG for the selected league. A saved manual unit price keeps its original denomination and uses a direct currency pair when the budget changes denominations. If the conversion is unavailable, the line remains unpriced. [GGG Currency Exchange API](https://www.pathofexile.com/developer/docs/reference#currencyexchange)

## Path of Building 2

[Upstream release v0.23.1](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.23.1) is pinned to `7d6f530cbdab20389ff8bc6ba97a37ac27f74e41`. `pnpm pob:stage` verifies the source archive and stages Lua, data and the upstream license. The Windows build links LuaJIT from source. The worker runs on request, accepts bounded PoB2 XML as data, checks the runtime version and returns structured results. Original builds remain intact during previews and when saving a variant.

The workspace covers build creation, skills and supports, gear, the full searchable passive tree, imported loadout selection, configuration, and player and minion calculation output. Previews use the upstream engine and can be saved under a separate name. Lumina exports the saved XML or a compatible share code. For a pobb.in link Lumina retrieves the build from the documented raw endpoint when the player chooses to import it. [pobb.in public API](https://github.com/Dav1dde/pasteofexile#public-api)

The complete upstream desktop editor is available through **Full PoB2 editor**. On first use, Lumina verifies the bundled portable release, extracts it to local app data, and applies its native editor layout. Advanced editing uses the themed PoB2 window and an editable copy of the selected build. Export the edited copy in PoB2 and import it in Lumina to bring changes back. The bundled calculator and existing library stay available offline.

Equipment comparisons can target empty active slots. The requirement check also evaluates available attributes with the replaced slot empty, so attributes from the candidate itself do not hide an equipment shortfall.

Market snapshots retain their source and league across restarts. A saved league can still be selected after it leaves the live feed. Refresh follows HTTP revalidation rules, and a saved observation keeps the provider’s timestamp. The proxy cache retains up to 40 responses and 24 MiB of response bodies.

The game catalog and calculation engine have separate version pins. A catalog match describes the catalog patch. A stat comparison describes the imported build under the pinned PoB2 release. The test build checks item-swap and gem scenario parity against fresh imports with the equipment and gem changes applied. Standalone PoB2 GUI parity and live in-game results need separate validation.

Run `pwsh -File scripts/check.ps1` for TypeScript, proxy behavior, Rust unit tests, native PoB2 parity tests and Clippy. Run `pnpm setup` for the Windows installer. The first build needs Python to prepare assets and may fetch two pinned archives. The installed application needs neither Python nor Node for the catalog and PoB2.

## Windows verification

Run `pwsh -File scripts/smoke-windows.ps1` (or `pnpm smoke:windows`) after building `dist/` and `cargo build --locked --release --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml`. It launches Lumina with disposable `WEBVIEW2_USER_DATA_FOLDER` and `LUMINA_DATA_DIR` folders and covers all 12 pages at 1260 px and 680 px, keyboard navigation, dialog dismissal, error and failed-save recovery, the native inspector (zero foreground activations and DPI scaling), shortcut conflict/disable/rebind, disposable `Client.txt` replay, controlled market recovery, Crafting Bench conversions, tray close/reopen/quit, proxy-stopped offline restart, and upgrade migration with journal retention warnings. Run it on an unlocked desktop to also exercise live `SendInput` hotkeys and focus-change auto-dismiss against the desktop test window.

An isolated release build also passed the per-user NSIS install, bundled resource check, normal shutdown and uninstall, and the catalog builder rejected a bad checksum while preserving the previous database.

## GGG account

Use **PoE2 Account** in the dashboard to authorize Lumina in your browser. Configure `LUMINA_GGG_CLIENT_ID` with Lumina’s approved public client ID at build time or in the environment before starting the application. Register the exact loopback URI `http://127.0.0.1:17691/callback`. Use `LUMINA_GGG_CALLBACK_PORT` if the registered URI uses a different port. A client secret is unnecessary. GGG currently says it cannot process new application registrations. [Registration status](https://www.pathofexile.com/developer/docs) · [Authorization reference](https://www.pathofexile.com/developer/docs/authorization)

Lumina reads the basic profile, PoE2 character list and details, and the account’s available PoE2 leagues. It defaults to the character marked current by GGG when present. Optional filter access reads online PoE2 filters and their validation. The dashboard can open a local campaign checklist from the selected character’s name. The GGG API returns snapshots and documents inventory and stash reads for PoE1 only. [Account API reference](https://www.pathofexile.com/developer/docs/reference)

The account connection uses PKCE and a short-lived loopback listener. Requests go to GGG from the Rust process. Lumina keeps access tokens and account snapshots only in memory. Disconnect clears the local connection. Use **Manage GGG access** to revoke consent on GGG’s website. Account API reads happen on demand and use a short in-memory cache to avoid repeated requests.
