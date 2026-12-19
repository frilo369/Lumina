# Lumina 0.2.8 · Price checker verification

Local Windows build tested on 13 December 2026.

## Live Trade and Exchange

The opt-in test generated real search filters from the built-in boots example and sent the query through Lumina's Rust client. It fetched the first ten listings and verified that the second ten had distinct IDs belonging to the next page. It then passed anonymized price amounts and currency IDs to the overlay analysis and independently recalculated the median.

| Query in Conquerors of Wraeclast | Reported matches | Two pages checked | Sample median |
| --- | ---: | ---: | ---: |
| Boots with 18–22% movement speed | 10,000+ | 20 of 20 in range | 1 Orb of Alchemy |
| Same movement range with a 2–5 Exalted Orb buyout | 4,879 | 20 of 20 within both bounds | 2 Exalted Orbs |

The two searches ran at 02:49 and 02:56 UTC. They are separate cheapest-first asking-price samples. They do not predict completed sales or the value of an individual rare item. The first sample used the movement filter alone. Other copied modifiers were deliberately left off.

The public Exchange test read a completed hour with 2,155 market rows. It found six direct currency pairs for the selected league. The Alchemy to Exalted pair had volumes of 11,499 and 7,860. The direct ratio of about 0.68354 matched the overlay's rounded display of 0.68 Ex. Without rate data, the checker kept the original 1 Alch and provided no unsupported Journal conversion. Standard did not have a matching pair in the initial test hour. No Standard conversion was inferred.

## What changed

- The old 200-character search ID limit could break pagination. Both successful live searches exceeded it at 251 and 279 characters. Search and pagination now share validation and preserve the opaque ID.
- Invalid responses no longer appear as a market with zero matches. Duplicate IDs are removed. Null rows for expired listings can be skipped. Cached searches respect the requested page size.
- Default searches match gem level and Waystone tier exactly, including named uncut gems and tiered Waystone names. Min+ lets players broaden these deliberately. Gem and Waystone changes were verified with fixtures.
- Filter edits, sorting and expanding a listing preserve the other result rows. The checker indexes names by market snapshot and league. Changing a sort reuses displayed values.

## Performance

Release assets in headless Edge with 40 listing fixtures and 12,001 Exchange rows. Each figure is based on 30 interactions after six warmups, from input to layout, excluding paint. Values vary with system load.

| Action | Median | 95th percentile |
| --- | ---: | ---: |
| Toggle a filter | 2.8 ms | 3.2 ms |
| Change tolerance | 3.3 ms | 4.5 ms |
| Expand or collapse a listing | 3.3 ms | 6.8 ms |
| Sort | 6.0 ms | 7.3 ms |

The earlier 12,001-row run measured a 31.4 ms median for sorting. The final run preserved the unrelated listing node in all 120 interactions. The benchmark also checks a known conversion to confirm the market data loaded.

The running game and Lumina 0.2.6 were left alone. A passive 120-second observation saw no inspector openings, so Windows focus behavior remains inconclusive. The guarded native walkthrough, interactive bundled editor, game frame times and movement during overlay use were not tested in this pass.

## Repeat the checks

- `pwsh -File scripts/check.ps1` passed 389 regular tests, the offline data audit, TypeScript, Rust formatting and Clippy. The two separate live tests passed. The build retained Vite's large JavaScript bundle warning.
- `pwsh -File scripts/check-live-prices.ps1` uses the built-in fixture. Add `-TradeOnly -ExaltedBounds` for the second query. These commands contact live services. The regular suite never runs them. Only aggregate amounts and public Exchange rows are saved under test-results.
- `python scripts/check-price-desk.py --dist --bench` runs against the Vite production build with local data. Omit `--bench` for the interaction suite. Both the interaction suite and the 30 desktop and 12 HUD layout checks passed with the selected axe accessibility rules.
- After closing the game and existing Lumina windows, the native walkthrough can be run with `pwsh -File scripts/smoke-windows.ps1 -Mode all`. For manual play testing, use `scripts/check-inspector-focus.ps1` and compare game frame times with the panel closed, open and refreshing under matching conditions.

## Verified installer

Verified all 1,165 staged files in `Lumina_0.2.8_x64-setup.exe`. No installation or publication was performed.

SHA-256 `f352eed70a164186357cf21875a83725104504eeb79373a740e2ab833f213d6a`
