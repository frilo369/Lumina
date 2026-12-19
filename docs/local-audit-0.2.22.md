# Lumina 0.2.22 local audit

The audit used the local working tree, including changes since the last Git commit. No installer or release was created.

## Fixes

- The retirement filter hid Waystone Checker even though it opens Field Guide. Quick search now keeps that action and excludes the retired map timer. The guide and README describe the current navigation.
- Old saves with an active Journal could show timer controls. The dashboard and HUD now block session actions and skip the pace timers. Old sessions remain in storage. Waystone risk checks, batch copying and the currency converter still work independently.
- Currency search now uses the same exact name, league and unique route checks as the game copy shortcut. Manual search does not activate the window through the game copy handler. Leaving PoE Ninja clears any pending currency target.
- An unmatched currency search opens the economy landing page so a previously viewed item cannot be mistaken for a match. The latest workspace selection wins during a slow native transition. A failed transition leaves the current page usable.
- PoE Ninja hides its native pane when section navigation fails so the browser fallback is reachable. Shared styles respect the HTML hidden attribute, including after a successful retry.
- At 428 × 720 the converter title was below the HUD footer. Compact currency controls keep it visible. The keyboard fixture resets disclosures between widths.
- Rust formatting and the editor host's mutable startup argument blocked the project checks. Both application and installer now pass formatting and strict Clippy.

## Saved data and delayed actions

- Restore previously kept the local game-copy options in memory but wrote the imported values to disk. Both options now stay local after restart. Version 2 restore rejects damaged entries that the startup decoders would discard from gear, campaigns, pins, sessions, character lists, watchlists, recent inspections, upgrade goals and craft budgets. Legacy imports still accept older checklist and baseline fields.
- A failed second write could leave the craft library ahead of the active budget. The two writes now share the backup verification and rollback code. A failed edit also restores the previous in-memory library. Quick craft validates before switching budgets and keeps configured base costs, repeat counts and hit chances out of the blank-budget shortcut.
- If Windows accepts a new shortcut but storage fails, Lumina attempts to restore the previous shortcut and reports a failed rollback. The shortcut recorder accepts modified F11. Failed saves preserve the last applied values for automatic checks, paste inspection, recent-item tracking, default currency, pins and proxy settings.
- A delayed Client.txt status could replace the status from a newer watcher. Pending updates now retain the latest status for each watcher and discard unrelated IDs after a switch.
- During a slow PoE Ninja exit the first comparison poll could run before Build Planner opened and cancel the return. Polling now starts on arrival. The regression test holds the transition past the first poll and checks that the comparison still returns.

## Verification

Run `pwsh -File scripts/check.ps1` for app, data, service and installer checks. Run `pwsh -File scripts/check-ui.ps1 -Extended -Bench -Axe test-results/qa-a11y/node_modules/axe-core/axe.min.js` with a local axe installation. The layout fixture renders a legacy build sample for compatibility. The actual HUD navigation fixture checks three tabs.

After `pnpm build`, run `python scripts/check-price-check-stability.py` for Trade, PoB2 handoffs and exact currency navigation, and `python scripts/check-ui-readability.py dist test-results/end-readability --verify` for font, contrast and overflow sampling. The real bundled editor smoke test uses a disposable profile.

The local suites passed 501 TypeScript tests, 7 service tests, 107 native unit tests, 24 PoB2 integration tests, 12 installer tests and the separate bundled editor smoke test. The Edge fixtures in `check-support-workspaces.py` and `check-secondary-workspaces.py` simulate storage failures and delayed Windows events without modifying the real profile. Additional checks covered crafting, inspector state, anointments, campaign reward alerts and loot highlighting.

The follow-up pass covered four failure cases.

- Account status reads can finish in reverse order. Only the latest applicable response updates the panel. Signing in and saving public client settings are serialized. Windows now reports failures when clearing saved settings.
- A new Database query disables old pagination during the debounce and native lookup. This keeps a rapid Next click from skipping the first page.
- Craft inventory and hypothetical plans refuse to replace unreadable or externally changed snapshots. Verified storage writes precede in-memory updates. Compact plan exports avoid whitespace pushing a saved collection past the import limit.
- Setup preserves existing matching shortcuts. It reverses shortcut changes on failure and commits registry changes together. Tests use temporary shortcut folders and a disposable registry key under the current user.

The market board, local observation history and graphics fixtures previously waited for the retired Exchange button. They now mount the archived component inside a disposable browser page after normal navigation has loaded. Only that test page uses the legacy rendering switch. The active PoE Ninja host has a separate simulated bridge fixture for delayed navigation, cancellation, failure and retry.

Live Trade and Exchange, signed-in account flows, in-game focus, and installation on a clean machine were outside the local checks. Vite still warns about large JavaScript chunks.

## Search, startup and background refresh

- Field Guide, Quick Search and the HUD now match tip text, choice notes and caveats. The search index is built on first use for bundled entries. Custom lists can change between calls. The new guide regression brings the TypeScript suite to 502 passing tests.
- In the local Node benchmark, the median time for 100 lookups fell from 71.3 to 8.9 ms for Field Guide and from 94.8 to 24.9 ms for Quick Search. These are eleven batches of the same ten queries, each repeated ten times. The expanded matching rules returned more results in both tests. The benchmark excludes rendering and native database calls.
- Startup and Account can share the pending build list and diagnostics. A backup restore starts its own request. The delayed startup fixture verifies that an older response cannot replace the restored list.
- HUD recaptures share a pending price refresh for the same provider and league. Changing or clearing the league supersedes it. Delayed default-league detection preserves newer preference changes and only adjusts an untouched Trade draft before submission.
- The embedded PoE Ninja script checks changed elements and newly inserted sections. A simulated price cell updated ten times without triggering a document-wide query. The offline fixture also verifies that repurposed controls become visible and account routes remain untouched.

The latest local pass ran 502 TypeScript, 7 service, 107 native, 24 PoB2 integration and 12 installer tests. It also ran the extended Edge checks, including the two new checks separately, the production build, price stability and the price desk benchmark. The separate portable editor launch was covered in the preceding pass.
