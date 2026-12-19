# Lumina stabilization plan

Work in the existing checkout and preserve user work. Treat each phase as a set of reproducible issues and verification gates, not a claim of exhaustive bug coverage. Do not package or install as part of this plan without a separate request.

| Phase | Work | Exit evidence |
| --- | --- | --- |
| 1. Price Check correctness | Compare request payload, submitted criteria and results across default filters, manual origins, retries, cancellation, league switches and pagination. Add representative weapon, armour, jewellery, gem and special-item fixtures where data is known. Keep prices and estimated asking-price evidence distinct. | Repeatable offline fixture verifies each changed query and its corresponding results. Signed-in and live Trade checks are tracked separately. |
| 2. Overlay reliability | Regress first-open focus, keyboard focus across async changes, narrow/high-DPI layout, control position, and switching tabs without resetting work. | Offline browser matrix plus native Windows unit tests; real in-game hotkey check remains separate and opt-in. |
| 3. Currency and Field Guide | Audit active-league item grouping, conversion freshness and missing data; verify guide navigation, pins, reading position and readability without changing tracked rewards automatically. | Fixtures prove no cross-league pricing, stale rates are labeled, and zone changes do not throw readers off a surviving card. |
| 4. Build Planner | Compare tree and gem-search responsiveness to standalone with comparable data, and verify embedded start, restore, switching, and normal quit with unsaved builds. | Windows tests demonstrate visible, interactive planner and clean save/cancel behavior; use measured timings before claiming performance parity. |
| 5. Lumina Craft and release readiness | Reconcile the existing crafting coverage ledger with supported mechanics and patch data. Prioritize wrong previews before adding breadth; review desktop navigation and test combined workflows. | Explain unsupported actions rather than guessing rules or odds. Record test results and outstanding live/release checks; no installer unless requested. |

## Current checkpoint

The first phase has offline coverage for the requested default gear filters, Total DPS on documented attack-weapon data, Fractured/Any origin switching, response cancellation, and pagination query integrity. Broader special-item parity and live Trade remain open. Stabilizing keyboard continuity in pagination is the next Phase 2 fix.
