# Lumina 0.2.7 · Overlay price checker

Windows build checked on 13 December 2026. The screenshot in the local test results uses simulated listings.

## Check a drop

1. Copy an identified item in PoE2 and use the configured inspection shortcut. Choose the Trade league and check whether Auto is on. When the overlay has keyboard focus, **P** searches and **F** toggles the editor. On large windows the editor stays beside results. On narrow screens the editor closes after a successful search unless you changed filters during the request.
2. Start with **Smart** for suggested requirements, or use **Base only** for a reference price without modifier requirements. Base searches retain gem level or map tier when present. **At least mine** resets bounds to your copied rolls and uses the selected values as minimums. Higher numerical values can be undesirable for some modifiers. Review the resulting bounds before searching.
3. Choose Exalted, Chaos or Divine in the editor to set a minimum or maximum buyout. Changing the buyout currency clears the old price limits. The buttons on the results side change the display currency locally. **Copy Criteria** copies the edited draft. **Link** copies the last submitted search URL.
4. **Pin estimate** keeps the old median when you change filters. Percentage comparisons require the same currency and league. **Reuse filters** restores the pinned Trade settings. **Undo edits** restores the last submitted settings. Neither sends a request.
5. Expand a listing to compare available numeric properties and inspect modifier origins. **Exclude listing** removes one result from this calculation. **Restore all** undoes exclusions. A new search clears manual exclusions. **Esc** cancels a pending request before closing the overlay.
6. The latest six captures can retain separate drafts, results and comparison settings in the running inspector. Reopening one from History does not refresh Trade. Check its timestamp. A new clipboard capture starts a fresh search. The Currency, Field Guide and Build panels show a return price on wide windows when a median is available.

## Reading the estimate

- The source is a cheapest-first sample of Trade asking prices. **Load more** can move the median. The floor is the lowest included ask. The middle half spans the 25th to 75th percentiles.
- The checker can flag unusually low asks. **Include low asks** puts them back into the calculation. A low listing alone cannot establish seller intent.
- Auto chooses a currency with broad coverage. An explicit display currency stays selected even when no rates are available. Unconvertible listings stay visible. An empty sample produces no estimate to copy or log.
- **Last 24h** uses indexing time relative to the check. **Online** omits AFK accounts. Local selection, sorting and exclusions send no extra requests. The displayed estimate, clipboard summary and Journal valuation use the same selection and submitted draft.

## Verification

- 278 frontend and 4 proxy tests, 69 Rust tests, 23 integration tests and 9 installer tests passed. TypeScript, Rust formatting and Clippy passed. The separate interactive bundled editor test was skipped.
- The offline audit verified the bundled PoE2 1.0.0.2.8 catalog, currency atlas, Trade2 templates and PoB2 0.25.0 archive and files.
- Edge checked 30 desktop layouts and 12 HUD layouts. The dedicated price checker script also exercised the release assets at 1280, 1180, 960 and 428 pixels with a simulated Trade bridge. It covered prices, copies, Journal logging, exclusions, cancellation, rate limits, empty results, offline errors, and restoring a capture. The selected automated WCAG A and AA checks reported no violations.
- PoE2 and another Lumina instance were running. The native Windows walkthrough, in-game focus, actual Trade responses and game frame times remain unverified for this build. The production build still reports two JavaScript bundles above the Vite warning threshold.

Verified all 1,165 staged files in `Lumina_0.2.7_x64-setup.exe`. No installation or publication was performed.

SHA-256 `50446e96e207374e2b75bb2fed5d691fa768a6e994cebc0a4e16655f867c3bdb`
