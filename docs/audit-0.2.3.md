# Lumina 0.2.3 · December 12, 2026

## Comparing drops

The inspector now compares recent captures of identified gear in the same item class. Item Price Check adds the session shortlist, relevant saved candidates and recent inspections. You can also paste alternatives into a temporary comparison on desktop. Changing the reference affects the displayed differences. Saved minimums always compare against saved gear.

The table distinguishes copied stats, requirements and uncertain modifiers. It shows recorded asking prices with their available league and time information. It does not infer a sale value or predict total character damage. Use Compare in Gear for the Path of Building calculation. The overlay only applies item targets when the selected build has one unambiguous goal for that class. The desktop uses the selected loadout and slot. Sample gear on Overview runs in an isolated dialog and leaves existing saves alone.

## Data and packaging

- The [published index](https://data.exiledata.dev/index.json) and [1.0.0.2.7 manifest](https://data.exiledata.dev/poe2/1.0.0.2.7/manifest.json) matched the staged archive. The catalog has 24,022 records. Base, unique and gem art input tables were unchanged. The currency atlas was regenerated with 735 names.
- [Trade2](https://www.pathofexile.com/api/trade2/data/stats) supplied 4,342 grouped templates, up from 4,271. The category index has 455 distinct observed identities across Standard and Conquerors of Wraeclast, up from 292. Seven Fragment names had quotes. Prices remain league-specific and time-sensitive.
- After packaging 0.2.3, the [live game feed](https://data.exiledata.dev/current.json) advanced to 1.0.0.2.8. The corresponding archive manifest returned HTTP 404 during this build. The follow-up [0.2.4 data refresh](audit-0.2.4.md) closed this gap. The strict live check reports the gap. The separate published archive check passed.
- The installer passed a byte comparison against all 1,165 staged files. SHA-256 is `fd18cd75e870a3b644102d251f69aa3477c61ed5a06c72c35fe66f880a0fce12`.

## Verification

- 262 TypeScript, 4 proxy, 69 Rust unit, 23 planner integration and 9 installer tests passed. The separate portable editor test passed. Total 368. Type checks, formatting and Clippy passed. Vite still warns about large JavaScript chunks.
- Headless Edge verified 30 desktop layouts, 12 overlay layouts and comparison interactions including the four-column limit, invalid pastes, changing references, temporary demo state and inspecting a chosen drop.
- Two earlier Windows walkthroughs exposed assumptions in the test helper. The empty inspector intentionally displays recent captures, so the check now verifies removal of the active item outside history. The helper now finds windows by process and title and tracks the dashboard handle across tray dismissal.
- The full release walkthrough passed. A disposable Windows test window at 125% scaling observed 9 shows, 9 hides and 0 foreground activations. It exercised two same-class captures, price and proxy recovery, shortcuts, log rotation, tray reopening, offline restart and two upgrade restarts. This does not measure actual game frame times. The remaining Field Guide coverage limits in [the 1.0 audit](audit-0.2.1.md) still apply.
