# Lumina UI overhaul

The design direction is one obvious starting action per screen, with secondary controls available by progressive disclosure rather than repeated in multiple rows. Keep Lumina's visual identity, normal controls, keyboard paths and data-source distinctions. This is source work only; do not create an installer or production package until requested.

- Overview and shell: shorter hero, compact tool links, setup/help/progress disclosures, and full route labels in narrow navigation. Existing search, overlay and workspace routes remain available.
- Build Planner and Field Guide: prioritise Save and Undo/Redo and keep secondary build actions close; guide search and reward actions lead. No build calculations or guide data changed.
- Atlas, Crafting and Database: prioritise batch/check/paste, material entry, and search respectively. Alternate inputs, templates, and category navigation still open on demand.
- Journal, Account and Settings: one Journal start action, valuation details on demand, clear connection state and access information, and correctly described optional Economy proxy settings.
- HUD: keep the quick value and conversion workflows and actionable Field/Build sections up front. Preserve focus and disclosure state when local content refreshes.
- Market and chart speed: cache locale formatters. In seven interleaved offline Edge trials, median CPU-side rendering for 60 warm Market table calls (600 inputs, 45 visible) changed from 269.7 ms to 71.7 ms, and 180 Exchange chart renders (five 48-point series) from 74.8 ms to 43.2 ms. Output compared exactly at a fixed clock. These are renderer timings, not live market latency, native frame rates or a claim about all app screens.

## Verification

TypeScript and the full test command passed (343 frontend and five proxy tests). The standard offline Edge/axe run passed 30 desktop and 12 HUD layouts, Price Desk interactions, comparison, search, backups and map runs. Dedicated UI fixtures cover the narrower changed workflows. The performance fixture is `scripts/benchmark-dashboard.py`. The implemented work was not installed or packaged; no live game interaction was used.

## Dedicated overlay pass

The fresh HUD leads with a single Price Check action, leaves advanced filters closed unless requested, and consolidates shortcut help and secondary tools. At narrow widths the Currency converter takes priority over the browsing list; price and volume data keep their existing source labels and calculation rules.

The native capture state uses generation-aware completion so closing can cancel immediately and older reads cannot complete over newer ones. The inspector preserves successful searches across failed clipboard reads and restores usable keyboard focus after cancellation and tab changes. Stale foreground notifications are ignored and stored placement offsets scale with monitor DPI.

Verified offline: 19 native overlay tests, 84 broader native tests with three intentional skips, explicit mocked clipboard/Trade state coverage, and 30 desktop/12 HUD layout/accessibility fixtures. Focused inspection also covered pin, cancellation, filter disclosure and panel switching in a browser bridge. Actual in-game focus, hotkeys and physical mixed-DPI monitor behavior still require a live pass after a build is requested. Nothing was packaged or installed for this pass.
