# Lumina 0.2.12 | Seller influence on price checks

## What changed

A seller listing several items could move the sample median and make an independent low ask appear isolated. The existing 0.2.11 working tree is saved in local Git at eaaf9c4. This pass preserves its Trade query work and changes how Lumina evaluates fetched listings in Smart and Exact Modifiers.

With **1 per Seller** on, Lumina uses each known account’s cheapest eligible offer. In a simulated boots search one account listed at 9, 10, 10 and 11 Exalted Orbs. Three others listed at 16, 18 and 20. The four-account median was **17 Ex**. The seven-listing median was **11 Ex**. Neither number predicts a sale.

The results show both medians when repeats exist. **Include repeats** and **One per seller** recalculate locally. Repeats remain inspectable and hiding a counted ask promotes the next eligible one. A new search follows its submitted settings again. This switch cannot recover listings omitted by Trade.

## Calculation and safeguards

- Both views share the analysis in `src/price-check.ts`. Smart still chooses relevant comparisons and Exact Modifiers keeps the selected constraints. The search controller measures usable evidence after exclusions.
- Compare prices in a common currency first. When counting one per seller, automatic currency selection considers distinct seller coverage. Ties prefer fresher listings, then listing ID.
- Trim account names and ignore case. Rust preserves missing names as empty strings. Anonymous offers stay separate and add no known sellers to the confidence check.
- Flag a low band only across a drop greater than 45% from the next independent ask. Allow at most two known sellers below the gap and at most one third of known sellers, with at least three others above. Keep anonymous low asks and allow manual inclusion. This is a heuristic. A genuine bargain can still fall below the cutoff.
- The active sample drives the range, chart, copied note and Journal. A concentration warning still describes the underlying offers. Accounts are only a proxy for independent sellers.
- Accessibility checks exposed mismatched visible and spoken labels. The dashboard, Field Guide and overlay now use the visible action names. The Field Guide test also checks the reward and character context.

## Verification

- 320 frontend and 4 proxy tests passed. Cases include casing, missing names, hiding the cheapest offer, mixed currencies, sparse evidence, chart counts and saved estimates.
- Headless Edge passed the price desk, 30 dashboard layouts and 12 HUD layouts with axe. The repeat toggle kept the request count unchanged. Automated checks cannot establish full accessibility.
- With 12,001 Exchange rows and 40 listings, the 95th percentile for input through layout was 4.3 ms for checkboxes, 4.0 ms for tolerance, 7.6 ms for listing changes and 7.2 ms for sorting. Each control had 30 measured edits. These timings exclude paint.
- Offline data audit covered PoE2 1.0.0.3.3, 24,022 records, 735 currencies, 4,617 Trade2 templates and the PoB2 0.25.0 portable archive.
- No live Trade or Exchange requests, game session or portable editor launch were used. No user decision is required. The low-price cutoff remains a candidate for calibration against real searches.

## Windows build

113 native and installer tests passed, with three opt-in checks skipped. Formatting and Clippy passed. Vite warned about chunks over 500 kB. The packaged price desk passed with axe after correcting the test to close the filter drawer before inspecting results below 1180 px. The disposable upgrade profile passed two restarts, partial save recovery, Journal retention and planner navigation.

Verified all 1,165 staged files in `Lumina_0.2.12_x64-setup.exe` (462,915,809 bytes). SHA-256 `7ae60acd70beb08e91850dd9c711bc4a4dee10ff8f1ab7ae4676b509f17f948d`. No installation or publication was performed.
