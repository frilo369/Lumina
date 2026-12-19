# Lumina 0.2.4 · December 12, 2026

This build includes the [desktop and overlay comparison changes](audit-0.2.3.md) and refreshes the offline data after the 1.0.0.2.8 archive became available.

## Data

- The [live game feed](https://data.exiledata.dev/current.json), [published index](https://data.exiledata.dev/index.json), [versioned manifest](https://data.exiledata.dev/poe2/1.0.0.2.8/manifest.json) and bundled SQLite metadata all matched 1.0.0.2.8. The source ZIP was 9,316,235 bytes. The archive passed SHA-256 verification. The database passed integrity and search count checks.
- 24,022 catalog records include 11,250 modifiers and 1,398 gems. Counts include variants. The art inputs for base items, uniques and gems did not change. The currency atlas contains 735 names.
- The [official Trade2 dictionary](https://www.pathofexile.com/api/trade2/data/stats) produced 4,345 grouped templates, up from 4,271 in 0.2.2. The two-league market index identified 455 distinct names with observations, including 7 Fragments. A further 235 offline identities remain available without inventing prices.

## Verification

TypeScript checks and all 266 frontend and proxy tests passed again, along with 69 native unit tests and 9 installer tests. The unchanged planner integrations and separate portable editor test passed during the preceding 0.2.3 run. Headless Edge repeated the 30 desktop layouts, 12 sample HUD layouts and comparison checks. The Windows release package matched all 1,165 staged files. SHA-256 is `74c14ab08183a0f20614e07e53ae24e7c3fee52a03c46c878ec77f6333521610`.

The desktop was locked during the 0.2.4 native inspector check, which used the preview commands and observed 8 shows, 8 hides and 0 foreground activations at 125% scaling. The same UI had already passed the interactive shortcut and focus test in 0.2.3. Actual PoE2 frame times and display modes remain unverified.

The release walkthrough passed the tray reopen, offline restart, log replay, market recovery, keyboard search and both upgrade restarts with a disposable profile.
