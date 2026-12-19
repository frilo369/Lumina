# Lumina 0.2.9 · Cycle 1

## What changed

The parser already preserved original modifier groups, item properties and Trade2 origin masks. The old matcher treated every conditional line as origin-specific, rewarded special origins in its priority score and could select a resistance total alongside its contributors. The previous flow offered manual widening after a sparse search.

- Smart compares the same indexed effect across supported origins. The companion attack speed fixture uses explicit.stat_299996 and desecrated.stat_299996 as alternatives in one requirement. Local weapon speed has its own ID. Socket-dependent and rune rows retain their existing restrictions. Unmapped lines stay visible for review.
- Exact Modifiers applies to the selected effects. Supported shared totals expand into individual rows. Edited totals retain their own bounds. Each row can override the global mode. Exact roll remains a separate numeric choice. Use Smart to rebuild suggestions.
- Recommendations account for copied tier position, small rolls, boots movement, weapon skill levels and active performance properties. Aggregate resistance and attributes suppress redundant automatic component filters. Local rolls remain available in the editor. Weapon comparisons use copied physical, elemental or combined DPS when available.
- Both windows use market-search.ts. Simultaneous identical requests in a window share a promise. Cancel and capture serials protect result rendering. With fewer than four hits, a fresh default rare equipment query can make one additional request if the limiter allows it. It drops a secondary requirement or widens secondary bounds while retaining core performance, class and corruption. The broader result must increase both total matches and priced rows. The submitted criteria, display and exported sample carry the change.
- The sample is cheapest-first. Floor, median and middle half describe asking prices. Sparse evidence, stale conversions, concentration, price dispersion and unusual tails affect the warnings. High asks remain inspectable. A thin sample can still be copied as an observation with a warning. No comparable prices means no median.
- Currency marks reuse the local atlas with accessible names, tooltips and text fallback. Shared controls, tables, navigation, settings copy, focus, reduced motion and the compact filter and result bars received a design pass. Plain-text copies retain units.

## Verification

302 frontend tests and four proxy tests passed. The offline audit checked 24,022 records, 735 currencies and 4,617 Trade2 templates. Rust formatting and Clippy passed for both crates, with 76 app, 23 integration and nine installer tests passing. TypeScript and the production Vite build passed. Vite still flags two large bundles.

Headless Edge checked 30 dashboard layouts and 12 HUD layouts, with no violations reported by the selected axe WCAG A/AA rules. The dedicated price desk fixture checks mode changes without a request, icon rendering, samples, restore, pagination, errors, cooldowns, cancellation and switching captures before a delayed response arrives. An early test looked for the wrong casing in styled text. The final test checks the new item in the DOM and absence of prior listings. The benchmark uses 40 asks and 12,001 Exchange rows and excludes painting.

## Scope

The Trade and Exchange fixtures in the regular suite use simulated responses. No fresh live server comparison, completed-sale calibration, game focus test, physical DPI change or interactive portable editor check was performed. The ranking and four-hit threshold are heuristics. Narrow markets and build-specific affixes still warrant reviewing the original rolls and seller sample. No software was installed for the player or published.

## Windows package

The release executable passed the disposable Windows upgrade walkthrough including two restarts, partial save recovery, Journal retention, all nine planner tabs, Notes undo and redo, keyboard search and offline records. The installer was verified against all 1,165 staged files.

Lumina_0.2.9_x64-setup.exe · 462,907,103 bytes

SHA-256 122dc7696f5a78f68ef5eec1742f79987e9ed1707b114f6720bac1223e072c42
