# Lumina 0.2.6 · Farming and saved tools

Local Windows build checked on 12 December 2026.

## Try a farming session

1. In Atlas Desk, paste a batch of English Waystone copies, choose **Add copy** for each clipboard item, or use **Recent maps**. A batch holds up to 24 items and 65,536 characters. Sort by risk, tier, item rarity or paste order. The original numbers stay attached to each copy.
2. Expand a Waystone to read the modifiers before starting a map. Incomplete, unidentified and unsupported copies get an explanation. Risk checks use the player's ignored groups and can miss unrecognised wording.
3. Start a named run from a checked Waystone. You can also control the timer from the Journal, Atlas Desk or overlay. **Next map** closes the previous timer. Use **Stop** to keep time in town out of the next run. A zone change alone never ends the timer.
4. In **Journal → Map runs**, expand a run to see its events and returns. Compare median, fastest and longest finished timers. Search for a note or cost to find the matching run. Events between timers stay in the session. Estimates keep their original source, league and currency. They do not establish a sale price.
5. Use **Export CSV** for the retained events. The last four columns give the run number, map name, how the timer ended and elapsed seconds. Duration appears once on the start row of each closed run. Older untimed attempts retain their counts. Run history depends on the 1,000 retained events per session.
6. Press **Ctrl+K** and choose **Saved** to reopen a build, gear baseline, craft budget or session. Searching by material also finds relevant budgets. Archived sessions are read-only.

## Verification

- The live data manifest, published archive and local catalog matched PoE2 1.0.0.2.8. Checked 24,022 records, 735 currency atlas entries, 4,345 Trade2 templates and the pinned PoB2 0.25.0 archive and extracted files.
- TypeScript, Rust formatting and Clippy passed. The regular checks passed 271 frontend, 4 proxy, 69 Rust, 23 engine and session integration, and 9 installer tests. The separate bundled editor smoke test passed, bringing the total to 377.
- Edge checked 10 desktop pages across three sizes and four HUD examples across three sizes. Further checks covered batch sorting, clock and header sync, costs, deaths, notes between runs, search, archives and CSV. The optional axe-core scan reported no violations under the selected WCAG 2.0 and 2.1 A and AA rules. Automated checks cannot establish full accessibility.
- The Windows release app passed clean-profile checks including inspector visibility at 125% scale, shortcut rebinding, log replay, overlay timing, pricing recovery, crafting, build import, tray behavior and an offline restart. The inspector showed and hid nine times without taking focus during the test.
- The first upgrade test still expected the older Journal notice. The updated check counts 75 visible events, loads 75 more and verifies both remaining counts. Two restarts passed with a partly damaged test profile, migrated data, planner edits, undo and redo, and Saved search.
- Vite still flags two large JavaScript bundles. In-game frame times and fullscreen focus, authenticated account actions and live trades remain unverified.

## Local installer

Verified all 1,165 staged files in `Lumina_0.2.6_x64-setup.exe`. The file is 462,866,374 bytes.

SHA-256 `3efc30551e9af16368473c2f0a642fdb34575216cd0f9ae47a58a0cefb76c284`

No installation or publication was performed.
