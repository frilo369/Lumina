# Lumina 0.2.2 · December 12, 2026

This local build follows [the PoE2 1.0 audit](audit-0.2.1.md).

## Changes

- Overview uses an original eclipse panorama. The overlay loads none of the large dashboard banners in the tested layouts.
- Ctrl+K previously moved focus away from typing and skipped guide rows. The new list keeps focus in the input, filters by source, previews the selected result and opens a matching database record directly. Mixed-case exact matches rank first in SQLite. Choosing a guide also leaves the Waystone checker.
- Currency previews use the loaded market data, with the league, source, age and stale indicator. Missing observations stay unpriced. Search does not initiate a trade request.
- Gear cards break down elemental and chaos resistances. Uncertain modifiers are marked for review. Small panels show the inspected item's name before the price filters.
- Shortcut help adapts to the active panel and configured keys. Trade cancellation retains priority on Escape. This adds no global shortcuts or game interaction.

## Verification

- 257 TypeScript, 4 proxy, 69 Rust unit, 23 planner integration and 9 installer tests passed. The separate portable editor test passed too. Type checks, formatting and Clippy passed.
- Headless Edge passed 12 sample HUD layouts at 1280 × 840, 960 × 600 and 428 × 720. Desktop checks covered guide selection from the risk checker, currency navigation, shortcuts, dialog dismissal and editing. The release WebView2 upgrade test passed two restarts with legacy and partly damaged data, journal retention, offline SQLite selection and guide navigation.
- The [ExileData manifest](https://data.exiledata.dev/current.json) matched PoE2 1.0.0.2.5. The audit counted 24,022 catalog records, 735 currency names and 4,271 Trade2 templates. The portable editor and tree matched PoB2 0.25.0.
- Setup contains 1,165 files, compared byte for byte with the staged release. SHA-256 is `b1cb413b520655383b11207117adb09a7f287a700eaec6340b12fffa622f695a`.

## Limits

PoE2 was running. The simulated-game walkthrough, actual in-game focus, frame times and exclusive fullscreen remain unverified. The installer was verified locally and left uninstalled. Live account authorization and every market price were outside the automated checks. The previous audit's limits on Acts 5–6 reward verification and missing Fragments quotes still apply. Vite still flags large JavaScript chunks.
