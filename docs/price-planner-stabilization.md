# Price Check and embedded PoB2 stabilization

The December 18 scope is desktop/in-game Price Check, the bundled native PoB2 editor, and their direct integration. It supersedes the broader phases involving unrelated workspaces for this effort. Preserve the existing dirty checkout, saved builds and live profiles; no installer, release, deployment, commit or push.

## Execution checklist

1. **Price Check correctness:** build on the already verified filter defaults, full DPS rows for supported attack weapons, explicit origin edits, late-response cancellation, result/query pairing, and league/pagination fixtures. Prioritize remaining item-specific query and evidence errors using versioned fixtures. Distinguish asking prices, observations and completed trades.
2. **Editor stability:** use the real hosted editor and disposable profiles. Verify entry, switch/return, clean exit, and save-prompt cancellation. Collect measured baseline and changed timings before claiming a performance improvement. Preserve real builds and avoid synthetic gameplay input.
3. **Integration:** render a truthful handoff from both Price Check entry points. Then investigate a safe, version-aware bridge for two-way item transfer and read-only swap evaluations with a confirmed active build; preserve weapon set, skill and calculation context. Do not pretend a clipboard handoff calculates or equips an item.
4. **Calculation parity:** pinned bundled PoB2 is 0.25.0. [Upstream 0.26.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.26.0) is a separate baseline with new data and mechanics. Use independently staged, version-matched fixtures before attributing a difference to Lumina or refreshing the bundled pin.
5. **Verification:** combine TypeScript, offline fixtures across layouts, native tests, and disposable application smoke. Separate fixture evidence, actual native UI evidence, user-approved live in-game/Trade checks and an eventual signed installer. Document only comparisons that actually ran.

## First implementation: copy inspected gear to the active editor

The old desktop action set state on the retired Gear screen, and the overlay could route back to Price Check. Both now copy the exact inspected gear and open the real Build Planner. The player explicitly pastes in PoB2 Items; there is no simulated keypress, automatic equip, or write to a saved build. Clipboard failures keep the current workspace open. Unidentified and non-equipment captures cannot use the gear handoff.

References: [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2), [official PoE2 Trade](https://www.pathofexile.com/trade2/search/poe2), [poe.ninja](https://poe.ninja/poe2/economy), [PoE2DB](https://poe2db.tw/). Historical estimates are not verified live listing prices. No upstream release is downloaded or installed by this audit.

## Verification checkpoint

- TypeScript type check, 479 app/proxy checks, and five offline Edge HUD sizes passed. The browser fixture verifies the actual overlay button copies the inspected item, opens Build Planner, and submits no additional Trade query; this is not signed-in Trade or gameplay coverage.
- The native host smoke originally failed because its synthetic host skipped the production startup handshake. It now follows hidden attach, staged size, frame readiness, and visibility/hit-test verification. The disposable Ranger fixture passed renderer and native docking checks, with 4.15 s to stable frames and 4.26 s to a responsive docked child in that run. These timings are a baseline, not a before/after speedup.
- Next: test actual edit and save/cancel paths on representative fixture builds, then design direct equipped-item export and compare on a clone of an explicit build. Do not claim calculation parity with 0.26.0 until version-matched tests exist.

## Return shortcut and its boundary

Build Planner's **Price copied item** opens a complete, identified game-format equipment copy in Item Price Check. It reads the clipboard once when clicked, leaves the active build alone, and does not query Trade until requested. A dashboard fixture verifies that the toolbar is outside native editor bounds and checks the inspected item, one read and zero automatic Trade searches.

The bundled PoB2 Items list's own Copy command uses its engine's BuildRaw export. That format starts with Rarity, omits Item Class, and can include editor-only range and variant metadata. Price copied item now accepts normal and rare PoB2 copies when the local catalog resolves exactly one base. Price Check labels the result as a base comparison and excludes all rolls, DPS, item level, and unsupported or ambiguous variants. It does not add a recent capture or shortlist item or submit a Trade request automatically. The PoB2 swap snapshot below is separate from market results.

## Embedded swap comparison check

The bundled native smoke now uses the Items display preview on a copied rare Ruby Ring and runs PoB2's own replacement calculator for Ring 1 and Ring 2. The results distinguish the Life on the two equipped rings, and closing the candidate leaves the original calculation, equipped IDs, item text, dirty flag and saved fixture bytes unchanged. The existing in-editor stat comparison is available before Add to build; this did not originally put numeric deltas on the Price Check screen.

## Equipped base handoff

In the embedded Items tab, **Send equipped base...** lists supported occupied slots from the visible item set. Select a slot, send its base, then choose **Compare equipped base**. The two-minute, single-use handoff uses no clipboard and contains only the selected base, and the desktop catalog must resolve it uniquely before Price Check opens. It sends no Trade query and neither equips nor saves anything. Ambiguous and unique variants still require an in-game copy for exact pricing.

## Swap snapshots in Price Check

For an exact copied game item, paste it in the embedded Items tab, then use **Send swap results to Price Check** and **Import swap results** above the planner. The return handoff is local, expires after two minutes, and cannot be consumed twice. **Import from clipboard** remains a separate fallback for older exports. The snapshot uses PoB2's native replacement calculation for each compatible visible slot and reports Life, Energy Shield, and all four resistances with deltas. It distinguishes effective resistance, the actual cap, and overcap. Older Life and Energy Shield snapshots remain readable. Price Check verifies the full item copy before showing the snapshot; nothing is equipped or saved, and no Trade query is sent. It is a snapshot of the build and item set at copy time, not a continuously updated live comparison. When skills are included in PoB2’s Full DPS calculation, the snapshot shows that actual Full DPS and the slot delta separately from weapon DPS on Trade. If the calculator has no such result, the panel says unavailable rather than inventing DPS or turning missing data into zero.

## Direct preview in the embedded editor

Desktop Price Check's **Preview in PoB2** sends the exact game-format item through a bounded, one-use local handoff. On an open build, the editor opens Items in preview mode without using the clipboard. A modal or existing preview takes priority; dismiss it within two minutes to let the next preview load. Expired handoffs are discarded on read. No gear is equipped or saved, and no Trade request is sent. The manual clipboard path remains available in desktop Price Check.

Price Check presents the current build and each eligible swap as separate table columns. Exact values and signed changes stay visible, and the table has a keyboard-focusable horizontal scroller for small windows. Clear snapshot leaves the inspected item and Trade results alone.

After **Preview in PoB2**, **Send swap results to Price Check** returns to the matching item automatically while Build Planner remains open. The short-lived preview request prevents older results for the same item from being imported automatically. **Import swap results** remains available for manual use.

The overlay’s **Preview in PoB2** sends the exact copy and selected league to desktop Price Check, opens the read-only Build Planner preview, and returns results to the matching desktop comparison. It leaves the clipboard and Trade idle. Gameplay focus and signed-in Trade remain outside these offline checks.

## Windows overlay reliability

The overlay no longer dismisses before the desktop accepts an explicit handoff and can be shown. The hidden Win32 test verifies mouse interaction requests do not activate a passive overlay. Display clamping now preserves the preferred position for when space returns, and dragging starts from the visible position. These checks use synthetic windows and display rectangles, not the running game.

## Follow-up audit: request ownership and delayed responses

- **Trade league discovery (desktop and overlay):** a delayed league list previously changed the draft after a search had begun. Discovery now populates the picker without changing an in-flight search or its filter state. A league discovered within the initial fallback wait remains eligible before submission. A regular search still uses the actual submitted league; explicit overlay league selections stay pinned.
- **Deferred Preview in PoB2 and import:** clipboard, local handoff, and catalog results preserve the initiating navigation revision. A newer navigation action or newer preview request wins; a delayed completion can no longer pull the user back to a workspace they left.
- **Regression sweep:** covers layouts, keyboard, request cancellation, selected filters, query/league/result pairing, pagination, read-only PoB2 swap math, exact-item matching, native docking, one-use handoffs, and Windows focus and geometry. It does not run the game, use signed-in Trade, test real monitor hot-plugging, or install a release. A clean offline run is not a claim that every bug has been found.

Trade asks with absent, malformed, or implausibly future listing times are still available in All asks but no longer count as recent evidence. The estimate and copied summary disclose how many included asks have unknown age, and the Last 24h view shares the same clock-skew rule.

The first fetch and Load more now accept details only for their exact requested Trade IDs and keep their original search order. Repeated IDs do not add asks. Missing details are disclosed separately from unpriced or explicitly gone listings; returned asks still remain available, and partially expired batches are not treated as empty markets.

Incomplete listing details no longer trigger wider filters, and incomplete wider samples do not replace the original comparison. Explicit refreshes stay with the submitted filters. With no further IDs, the empty-details state suggests refreshing or opening Trade rather than telling the user to load an unavailable page.

Price Check now tracks the timestamp and source of the exact conversion used for each currency, rather than the latest unrelated exchange pair. The estimate identifies stale rates even in thin samples, shows mixed provenance when applicable, and hides stale optional conversions that are not needed for the asking-price median. Same-league boundaries are unchanged.

When at least four identified sellers have directly priced or freshly converted asks in a currency, Price Check prefers that evidence over stale conversions. Stale-rate rows remain visible and are labeled if excluded. Thin samples can still use an old rate with a warning; an explicitly selected unit is never silently changed.

Copied estimates and saved asking-price notes now disclose missing Trade listing details, even when a local sample filter is active. This count describes the Trade fetch, not the locally selected asks, and does not change the estimate.

Copied estimates and saved asking-price notes now include the actual submitted Trade search link when its query ID and league match the result. Unsubmitted filter edits and generic Trade links are not represented as the source of the estimate.

If refreshing the identical item and Trade query finds matches but returns none of the requested details, both Price Check views keep the prior listings and identify them as previous results. Changed searches, actual zero-match results, and responses with usable details can still replace the old sample.

Load more preserves the same batch for one retry when Trade returns no details at all. No unfamiliar or missing asks are counted on that failed attempt. A second empty response marks those details missing and lets later batches proceed.

The warning for a kept result after a detail-only refresh failure now follows the estimate into copied and saved price notes. A successful refresh replaces the retained sample and removes that warning.

Copied estimates and saved price notes also identify the retained sample after a rejected Trade request or a rate-limited search. The reason follows the last attempt, without relabeling the original asking prices as new data.

The estimate itself now carries the same previous-results note as Copy estimate. It is tied to the displayed sample, survives the end of a rate-limit countdown, and disappears when a new result succeeds.

Pinned estimates retain a prior-result warning. Their percentage comparison is shown only when the current item, Trade query and league, local sample and exclusion settings, and currency context match the pin. Changing sort alone does not change the comparison.

Reuse filters restores a pin's Trade draft and local sample, unit and inclusion settings without sending a request. Hidden listings can be restored only for the same fetched result. A successful search keeps the selected seller policy and clears old listing exclusions.

New PoB2 swap snapshots identify the source build and active item set in Price Check. Older snapshots remain readable, without an inferred build name. Only display labels travel with the exact-item snapshot, not a build path or save.

Price Check can copy an imported PoB2 comparison as a standalone text summary with the build, item set, baseline and slot changes. The action only copies the shown snapshot for the exact inspected item; it does not include Trade prices, run a search, or modify a build.

Hide unchanged stats makes the PoB2 comparison easier to scan without hiding unavailable values or resistance-cap changes. It is a view-only switch for the current snapshot; Copy comparison still includes every metric.

The PoB2 swap table now holds stat names in place during horizontal scrolling, without pinning the baseline on narrow screens. Long build and item-set names wrap within the panel.

Focus slot shows the baseline beside only the chosen PoB2 slot. It retains keyboard focus, recalculates which rows are unchanged for that view, and does not change the underlying snapshot or its complete copied summary.

An expired PoB2 automatic return now stays in Build Planner with recovery instructions, including when a matching response arrives after the deadline. Retry item preview resends the exact inspected game item on demand without changing the build or querying Trade.

The default-enabled currency copy behavior (disable it in Overlay settings) can open an exact same-league PoE Ninja currency page inside Lumina. The native listener reads only clipboard updates owned by the foreground game process, never intercepts Ctrl+C, and ignores Lumina's own capture. Unknown items, unmapped leagues and ambiguous or absent cached detail routes have no automatic opening.

The currency opener rechecks the Windows clipboard sequence and foreground game window before bringing Lumina forward. A superseded, expired or already-consumed copy no longer activates the Economy panel.

Normal in-game copy also opens the non-activating Price Check overlay for recognized non-currency items by default. The two copy destinations can be disabled independently in Overlay settings. Copying itself does not change the auto-Trade preference.

Automatic copy routing now verifies ownership and reads bounded Unicode text within a single Windows clipboard lock. It retries briefly if the clipboard is busy and rechecks the sequence before opening either destination. This does not alter clipboard contents or register Ctrl+C as a global shortcut.
