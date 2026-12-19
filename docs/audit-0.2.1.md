# Lumina 0.2.1 audit

Checked 12 December 2026 on Windows. This review covers the desktop app, overlay, data pipeline, planner, editor migration and installer. The starting checkout already contained an unfinished 0.2.0 update to PoE2 1.0 and PoB2 0.25.0. The current build incorporates it.

## Findings and fixes

| Area | Finding | Change |
| --- | --- | --- |
| Game catalog | The local pin was two revisions behind the published archive. The builder missed weapon ranges, support effects, Atlas passives and area links. | Verified the archive length and SHA-256 against [ExileData](https://data.exiledata.dev/poe2/1.0.0.2.5/manifest.json). Schema 6 includes readable weapon speed and crit, gem tags and restrictions, 274 Atlas nodes and clickable area and boss links. |
| Search | The search tokenizer discarded the number in Act 6. Identically named quest and trade copies of Crimson Copper prevented a unique match. | Preserve numeric search terms and omit the Conquerors quest copy from currency lookup. |
| Trade and Exchange | The market lookup table still targeted 0.5.5.10. One empty league category aborted a refresh. | Rebuilt [Trade2 stats](https://www.pathofexile.com/api/trade2/data/stats), currency artwork and category identities for Conquerors of Wraeclast and Standard. Separate observed identities from offline matches. Keep Verisium materials in the provider’s anvil category. |
| Planner | The Skills handler ignored Set III and the statistics sidebar displayed Set I instead. | Enable Set III for eligible reports and preserve two-set controls elsewhere. Tests cover Shadow, Duelist, the third set and 1.0 tree. |
| Full editor | The Rust verifier expected a different archive than Python staged. Upgrade discovery skipped the 0.24.0 folder. | Both read one checksum. Migration checks the previous 0.25.0 and 0.24.0 stores before older versions. Tested a legacy Ranger build and editor settings in a temporary profile. |
| Guide and Atlas | Old release labels remained. Empty Act 5 and 6 reward sets appeared complete. The home page stopped suggesting rewards after Act 1. | Fixed progress and suggestions, expanded Oriath area matching, and added a five-step Conquerors route independent of the 34 permanent milestones. [GGG full release notes](https://pathofexile2.com/community/post/683) |
| Dashboard | The welcome instructions obscured most of the artwork. Price checking was nested inside Exchange. | Reorganized navigation, added direct inspection and journey links, moved hotkeys into a separate strip, and unified selections, forms and typography across ten pages. |
| Overlay | The empty inspector showed the default key even if disabled. Preview repeated the same trade buttons. | Show the configured shortcut, recent captures, current area and a criteria summary. Added a Conquerors filter and clearer selected rows. The HUD loads no dashboard illustrations. |

## Verification

- The [live patch feed](https://data.exiledata.dev/current.json) matched 1.0.0.2.5. SQLite integrity and search counts passed for 24,022 records, including 1,398 gem records and 11,250 modifiers. The currency atlas has 735 names and the Trade2 dictionary has 4,271 templates. Record counts include variants.
- 251 TypeScript tests, 4 proxy tests, 69 Rust unit tests, 23 planner and engine integration tests, 9 installer tests and the separately invoked editor smoke test passed. TypeScript checks, formatting and Clippy passed. pnpm reported no known advisories for the installed JavaScript dependencies.
- Tested layout in Edge at 1260 × 840 and 680 × 520 and checked all four HUD tabs at 1280 × 840, 960 × 600 and 428 × 720 with sample data. Verified the 22 Conquerors materials in the directory and the HUD. The release WebView2 upgrade walkthrough passed two restarts with legacy builds, partially damaged saves and journal retention.
- Verified the setup product version, checksum and compressed payload. All 1,165 files matched staged files byte for byte. Setup SHA-256 is `dd2f4cc97ea7078164e8654ccba725f4a60ff2cfc8f349940df535942e6a4f99`.

## Remaining coverage

- PoE2 was running, so the clean simulated-game walkthrough was skipped. Live foreground behavior, display-mode differences and frame times remain unverified. Native upgrade tests used disposable data. The installer was built locally and left uninstalled.
- The guide tracks 20 permanent or choice rewards across Acts 1–4. Acts 5–6 include location and boss references. Exact quest turn-ins and rewards need in-game confirmation. No unverified rewards were added to progress totals.
- The provider returned no priced Fragments in either checked league during the category rebuild. Offline item names remain available. Live listings, account authorization and every league price were not individually verified.
- Vite reported two JavaScript chunks above 500 kB before compression. The app uses separate dashboard and inspector entry points, but they still share sizable data and rendering modules. Measure startup before changing the loading strategy.
