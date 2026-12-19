# Lumina Craft: PoE 2 parity plan

**Target:** the public PoE 2 tools in [Craft of Exile 2](https://beta.craftofexile.com/?game=poe2), checked against its [feature tour](https://beta.craftofexile.com/whats-new?game=poe2) and [help](https://beta.craftofexile.com/help?game=poe2). PoE 1-only features are out of scope. The native workspace is the product; the existing browser handoff is a comparator, not parity.

| Order | Deliverable | Starting point and remaining work | Acceptance check |
|---|---|---|---|
| 1 | Versioned evidence and rules | Keep catalog pin, raw versus inferred weights, exact base/level/variant, rule ID and evidence source together. Enumerate supported classes, actions and action pairs at the target patch. Add licensed or user-importable compatible versioned evidence; never use 0/1 eligibility flags as game odds. | Golden rule fixtures per patch; reject mismatches, missing pools and undocumented fallbacks. |
| 2 | Item state and emulator | The ordinary class list has expanded beyond the original 11; more special classes and starting states remain. Support copied Magic/Rare items with lossless observed text, plus separate hypothetical generation and property, quality, socket, rune, flag, implicit and modifier editing. Add recoverable undo, last changes and clear history without mutating the observed copy. | Round-trip representative ordinary/special bases, keep original immutable, test conflicts, restrictions, occupied slots, and all irreversible effects offline. |
| 3 | Action coverage | From basic orb actions, add the Greater/Perfect floors, more Omen side/target rules, Essences and their crafted-mod limit, Chance, Divine bounds/distributions where established, fracturing/corruption, desecration, infusers, quality/sockets, catalysts, special runes and conversions, anointments, recombination, and patch/league actions. Record every action by base, rarity, version, required inputs, candidate pool, effect, interactions and confidence. | Accepted/rejected combinations match patch fixtures; atomic mutation and undo; exact consumed materials; explicitly unsupported cases stay blocked. |
| 4 | Calculator | Bring catalog-derived eligible pools and state into AND/OR/NOT and numeric targets. Support open affix/prefix/suffix as result requirements; compare methods and probabilities, show retained/blocked reasons and costs. Make route/probability handoff reviewable and preserve the declared-model and measured-input modes. | Analytic small-pool fixtures match simulation within declared error; all zero/unknown/estimated cases distinguished. |
| 5 | Stateful simulator | Branch on actual post-action state, not only user-entered binary probabilities. Add multi-gate conditions, restart/partial retention, descriptions, runtime flow highlighting, cancel/progress, result distributions and representative item outcomes that can return to Emulator. Add starting-base price and per-route breakdown. | Replay seed reproduces outcomes and cost, state remains legal, canceled jobs leave no results marked complete. Cross-check with documented/observable comparator examples on matching patches. |
| 6 | Data browser and historical compare | Enrich search/filtering, raw item/ID/base tags, modifier tiers/ranges/groups/weights. Compare patch snapshots with coverage and source labels. Record changed fields rather than claim absence from a missing pool. | Compatible patch comparison distinguishes changed, added, removed and unknown; imported fixtures cannot overwrite existing data. |
| 7 | Workflow polish and parity review | Shared item context across Calculator/Emulator/Simulator, inventory grid and import/export, compact/fullscreen layout, pinned methods, classic/advanced item view, links and tooltips, league/default currency/custom rates, optional filtering/sorting/output settings, and localization where data is available. Preserve keyboard and narrow-window access. | Side-by-side feature checklist marked verified, partial, unsupported or evidence unavailable per fixture; offline regression, accessibility, and performance checks. No installer without owner request. |

## Patch-specific coverage to track

Use the [public changelog](https://beta.craftofexile.com/changelog) alongside the feature tour; the current comparator lists PoE 2 data 1.0.0.5.2, while this checkout's pinned catalog is 1.0.0.3.3. Do not use the comparator's newer outcomes as evidence for an older ruleset.

- Inventory special bases and pools explicitly: Waystones, Tablets, Relics, Strongboxes, Jewels, Charms, Trap, attribute variants, Grasping Mail and the Genesis Tree pool, the special ring/amulet families and rune-specific groups. Mark a class unverified rather than silently routing it through an ordinary gear pool.
- Cross-check individual families from 1.0 and earlier patch sets: Forgemarks and locked or fractured outcomes; bloodmarked affixes and amulet bloodvial exclusivity; Flux and desecration/reveal restrictions; Essence of the Breach and Potent Liquid Contempt; Orbs of Sacrifice, Vaal Infusers, Sanctification, Corruption Upgrade implicits, socketable-derived pseudo stats, and special quality/catalyst behavior. Include retained/overwritten mods and local property recalculation, not just menu entries.
- Each currency/base entry in the acceptance ledger needs a legal fixture, a rejected fixture, effect and materials assertions, a patch/evidence reference, and separate labels for deterministic rules versus probability coverage. Historical or community-derived values stay visibly distinct from current client evidence.

## Verification boundaries

- Start with the official in-client description shipped in the pinned catalog for deterministic rules; use published notes and the public tool to cross-check. Record which version each example represents.
- For relative weights, [PoE2DB's methodology](https://poe2db.tw/us/weightings) and [Craft of Exile's weighting notes](https://www.craftofexile.com/weightings?game=poe2) describe community measurement and trade-listing inference. Licensed estimates can support a clearly labeled model, but must not be sold as official server odds. No undocumented endpoints, copied application engine, game automation, or scraping private data.
- Verify parity per feature and patch, not by feature count or a matching screen. A missing complete pool, missing source permission, or unexplained result remains an explicit gap.

## Currency implementation

See the [currency coverage ledger](lumina-craft-currency-coverage.md) for the named tier rules, supported workflows, and outstanding action families.

### Alchemy and Omens

- Alchemy accepts supported Normal and previewed Magic gear. It replaces existing explicit modifiers, stages four legal choices, and commits one undoable step. Optional Sinistral/Dextral Omens constrain the result to three of the named side plus one of the opposite side on the supported standard bases.
- The match to the pinned currency descriptions is deterministic only; outcomes are selected, not rolled. Saved plans identify the Omen and budget one orb plus one Omen when used.
