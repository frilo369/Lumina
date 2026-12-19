# Lumina and overlay readability audit

Scope: the active Lumina desktop workspaces and the Item Price Check, Currency and Field Guide overlay tabs. This pass changes Lumina-owned typography, colors, icon sizing and responsive controls. It does not restyle the separate PoE Ninja website or change the bundled PoB2 editor's own fonts.

- Desktop surfaces: Overview, Database, Craft, Field Guide, Build Planner host, PoE Ninja host, Account, Settings, and populated Item Price Check at 720, 980 and 1440 CSS pixels.
- Overlay: Price Check with results, Currency and Field Guide at 360, 428 and 1280 CSS pixels, including higher pixel density on narrow fixtures.
- Preserve Figtree for working text and Cinzel for display titles. Use roughly 12 px as a supporting-label floor, not as a body-text target; key fields and results use larger type.
- Increase the small Price Check actions and numeric controls to at least 30 px tall, with larger glyphs in small buttons. Keep the seller status, stale age, exclusions and selected settings readable in text, not only with tint.
- Confirm captions and controls wrap inside the available space rather than causing workspace overflow. Test normal refresh, cooldown, narrow filters, and keyboard focus with the existing offline fixtures.

Run the repeatable measurement with `python scripts/check-ui-readability.py <dist> <output> --verify`. It emits screenshots plus JSON. The contrast check samples only opaque solid backgrounds and uses 4.5:1 for ordinary text; gradients, images, third-party pages, native child content and live game backdrops are not covered by that numerical check. Passing this smoke test is not a full accessibility certification.

## Measured comparison

| Fixture | Distinct text samples below 12 px, before → after | Controls below the 24 × 28 px project target, before → after |
|---|---:|---:|
| Desktop Price Check (1440 px) | 36 → 5 | 20 → 0 |
| Overlay Price Check (360 px) | 35 → 7 | 30 → 0 |
| Overlay Currency (360 px) | 19 → 1 | 6 → 0 |
| Overlay Field Guide (360 px) | 10 → 0 | 2 → 0 |

No unexpected horizontal overflow or below-threshold solid-background contrast was measured in the 36 final fixtures. A few compact, non-primary labels remain below 12 px; sections with long summaries and the touched controls have separate wrap and interaction checks.
