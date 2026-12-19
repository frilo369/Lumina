# Lumina 0.2.10 · Comparing Smart searches

## What changed

The previous retry logic counted priced rows even if Lumina could not convert them. It discarded the other result. A broader query could therefore replace the original sample with weaker evidence.

Both windows now evaluate the initial and broader samples through the same price analysis before local display filters. A default rare equipment check can retry once when fewer than four asks or fewer than three known sellers support the sample. Pending pages, low rate-limit capacity, draft edits, cancellation and exact matching prevent an automatic retry.

To select the broader sample automatically, Lumina requires more usable asks and more distinct known sellers. The count of sellers with recent asks must hold or improve. If the original has priced evidence, a new stale-rate or majority-old warning blocks replacement. These thresholds are conservative heuristics.

Use **View original** or **View broader** to switch searches. Each page retains its own submitted draft, listing exclusions, link and pagination. Both follow the same local sample and currency choices. The secondary median and ask count are visible before switching. Finish or undo edits first. A new search replaces the pair.

**Different price bands** appears when the middle halves do not overlap, each sample has at least two asks, the currency is the same and no conversion is flagged stale. Treat that as a reason to inspect the listings. The difference cannot establish the value of one omitted affix.

## Checks on December 14, 2026

- 306 frontend and four proxy tests passed. The native suite passed 76 app, 23 integration and nine installer tests. TypeScript, formatting, Clippy and the offline data audit passed.
- Edge checked 30 dashboard and 12 HUD layouts. Selected axe WCAG A and AA checks reported no violations. The price desk fixture simulated a 21 Exalted median from two asks and an 11 Exalted median from five. Switching twice left the request count at two. The copied link and price followed the active query. Cancellation notices cleared before the new capture.
- With 40 listings and 12,001 Exchange rows, the 95th percentile for checkbox, tolerance, listing and sort interactions ranged from 5.5 to 11 ms through layout, excluding paint.
- Replayed the two anonymized December 13 Trade samples with scripts/live-price-fixture.ts. The medians, buyout bounds and direct Exchange conversion passed. No fresh Trade requests, interactive editor launch or in-game focus tests were performed. The two Vite bundle size warnings remain.

## Windows package

Release assets passed the Edge price desk walkthrough. The upgrade smoke test passed on a disposable Windows profile with two restarts, migration, partial save recovery, Journal retention and all nine planner tabs. Verified all 1,165 staged files in Lumina_0.2.10_x64-setup.exe.

SHA-256 204d1fd437654a73961aecf4ae40339d0bcea17380d5996236d31584b3e9b5e2
