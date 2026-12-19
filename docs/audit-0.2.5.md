# Lumina 0.2.5 · December 12, 2026

## Fixes

- Build Planner preserves blank lines, indentation and trailing whitespace when applying, undoing, redoing and reopening notes. HTML discards a newline just after an opening textarea tag. The PoB2 XML reader also trims text nodes. Lumina accounts for both behaviors while keeping the upstream XML format. Whitespace recovery applies to the exact wrapper written by the bundled engine.
- Notes stays read-only until the right build and revision have loaded. A failed read offers Retry. Restore applies pending edits to the current build draft first and stops if the draft cannot be updated.
- Backup restore checks for missing core sections and malformed campaign data in v2 exports before offering to replace a workspace. Empty v1 state is rejected. Partial legacy v1 state remains readable. Individual records still go through the normal compatibility decoders.
- Keyboard users can tab to the search preview and scroll its contents. Moving focus away cancels a pending Enter action while catalog results arrive. Planner gem images now expose their names and Notes color buttons keep their labels readable independently of the swatch.

## Checks

| Coverage | Result |
| --- | --- |
| Frontend and proxy | 264 and 4 tests passed. TypeScript passed. pnpm audit reported no known vulnerabilities. |
| Windows app and PoB2 | 69 unit, 3 engine and 20 session tests passed. Formatting and Clippy passed. |
| Setup | 9 tests passed. All 1,165 packaged files matched the staged release. |
| Edge | 30 desktop and 12 sample HUD layouts passed, including comparisons, delayed search, backup download, damaged input, cancellation, restore and reload. |
| WebView2 upgrade | Two restarts of the same disposable profile passed, covering legacy migration, partial corruption, journal retention, offline search, all nine planner tabs and Notes undo/redo. |
| Accessibility | axe-core 4.10.3 found no violations for the WCAG 2.0 and 2.1 A/AA tags in 27 desktop and preview states at two sizes, 12 HUD samples and nine planner states. Automated checks do not establish full accessibility. |
| Data | Live game, published archive and bundled catalog agreed on PoE2 1.0.0.2.8. The audit verified 24,022 records, 735 currency identities, 4,345 Trade2 templates and the PoB2 0.25.0 archive and tree. |

Run `pwsh -File scripts/check.ps1`, `python scripts/check-layout.py` with Vite running, and `pwsh -File scripts/smoke-windows.ps1 -Mode upgrade` for the repeatable checks. The separate accessibility scan used a temporary development dependency.

PoE2 was running during final Windows validation. The clean global hotkey and clipboard run and the separate portable editor launch were skipped. In-game focus, frame timing, authenticated account access and live trades remain unverified. Vite still warns about two JavaScript bundles over 500 kB. Setup was verified locally without installing or publishing it.

Installer SHA-256 is `39d4b1a9f10f4d4fd7a2d54ca1b42ea5a351ae5069175446da3473c21441fbf4`.
