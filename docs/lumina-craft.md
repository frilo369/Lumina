# Lumina Craft scope and parity

Archived with version 0.2.44. Lumina now opens [Craft of Exile for PoE2](https://www.craftofexile.com/?game=poe2). The following notes describe the retired local bench. Lumina backups still preserve its data.

See the [PoE 2 parity implementation plan](lumina-craft-parity-plan.md) for sequencing and acceptance checks.

Reference: [Craft of Exile PoE 2 beta overview](https://beta.craftofexile.com/?game=poe2), [feature tour](https://beta.craftofexile.com/whats-new?game=poe2), [help](https://beta.craftofexile.com/help?game=poe2). Lumina uses original UI, implementation and existing local data.

| Area | Available in Lumina Craft | Not represented as game-accurate parity |
| --- | --- | --- |
| Budget | Saved plans, materials and league-scoped rates, explicit ask, keep or replace base, capped try-then-buy comparison, and a reviewed materials-only simulator prefill | Automatic comparison shopping, resale value |
| Calculator | Exact one-/two-draw weighted probabilities and group blocking for a complete pool entered and verified by the user; send the modeled probability to Simulator without running it | Current action-specific probability, modifier weights not supplied by the source, arbitrary multi-step craft models |
| Emulator | Deterministic chosen-affix preview for eligible normal equipment across 27 classes; standard Transmutation, Augmentation, Regal, Exalted and explicit Annulment when it leaves at least one affix; undo/reset | Random value rolls, other equipment classes and actions, rarity-reset Annulment, special currency families and mod interactions |
| Simulator | Compare two independent repeat-attempt plans with caps, optional final buy, exact model spend statistics and seeded trial results; also model a fixed sequence with independent stage odds and capped restarts | Full item-state crafts, conditional success trees, partial-progress recovery and optimizer |
| Modifier data | Read-only bundled equipment bases, item-level prefix/suffix pools, patch label, raw known/zero/unknown weights, and compare versioned snapshots for the exact same base, level and affix side | No preloaded historical patch archive, derived eligibility for special modifier pools |
| Inventory | Explicit local item snapshots, search and editable notes, append-only validated JSON import/export, desktop Price Check capture, and eligible emulator handoff | Account/stash synchronization, live game inventory, item-format editing and arbitrary external inventory formats |

No production build, live Trade request, game mutation, or installer is part of these checks. Test targets use local source or native mocks.

An audited one- or two-draw roll can be sent to Simulator as a single attempt assumption. It preserves entered costs; the budget handoff replaces Strategy A only after confirmation and excludes the one-time base. Rule evidence comes from the bundled catalog, not from a live game query. In addition to the original 11 classes, the pinned 1.0.0.3.3 catalog verifies ordinary ID families for quivers, staves, one- and two-handed maces, quarterstaves, spears, talismans, foci, traps, daggers, bucklers, crest shields, targes, tower shields, and both sword classes confirmed in [GGG’s 1.0 release FAQ](https://pathofexile2.com/en/community/post/93). Each base and selected item level still passes exact catalog checks. The latest-change view shows added, removed, and locked modifiers, plus the material count for the current path; Undo recalculates it from the actual remaining steps. Unique, Runeforged, and other suffix variants are not silently treated as the ordinary base.

## Advanced workflow parity

- **Requirement groups:** The calculator can evaluate Boolean outcome tags with explicit open prefix/suffix counts in its finite audited draw model. Nesting and pool size are bounded. Rarity-dependent or special-currency weight changes are not inferred.
- **Affix state:** The emulator can carry its current rarity, occupied affixes and blocked groups through a bounded action sequence. Eligible bundled weights define the optional seeded model, not confirmed in-game odds. A preview can be saved as a hypothetical plan, kept apart from copied game items, or handed to Budget for one path's material quantities.
- **Branching routes:** Simulator supports bounded success/failure branch graphs with input costs, explicit odds and per-route results. This is an exact model of the user's graph, not a simulation of undocumented special mechanics.
- **Archives:** The local Modifier Data archive can retain explicitly saved snapshots and compare only exact matching contexts. Lumina does not ship an independent historical archive; a saved or imported snapshot is labeled accordingly.
- **Unverified or not implemented:** Full action-specific state and probability coverage; real item property/socket/flag editing and numeric rerolls; official curated historical archives; broad special-currency interactions and optimization. A version match requires the precise game rules and complete compatible data, not merely a similar-looking UI.

## Visual routes and bounded values

- Branching Simulator has a visual route editor with draggable nodes, keyboard positioning/focus, and live success/failure links from the existing route fields. The layout is a model diagram, not an inferred game mechanic.
- The Emulator previews one explicitly chosen Chaos Orb replacement on a supported Rare item under local eligibility and affix-group checks. Removed and added affixes are retained in a saved hypothetical plan; the operation budgets exactly one orb. It does not extrapolate special variants, seeded Chaos odds, or same-group rerolls.
- Preview modifier values can fill in documented integer ranges, without changing the underlying preview, captured item or actual game. It does not simulate Divine Orb rerolls. Calculator numeric thresholds use user-entered contributions and starting values; they remain part of the audited draw model.
- The Modifier Data archive can be transferred as a versioned bundle. Merge never replaces local entries, marks transferred provenance, and validates caps and contexts before writing. No older patch archive is implied.

## Verified item copies

Inventory can start a preview from an ordinary advanced Magic or Rare copy when the local catalog matches every named explicit modifier and the exact base, level, and patch. Special flags, unknown or ambiguous mods, and unsupported item properties are rejected. The displayed original rolls and stored copy are kept intact; reset returns to that observed starting state. An explicitly saved hypothetical plan includes a compact starting-rarity and modifier summary, not the raw original copy or any note. Materials count the previewed actions, not the starting affixes.

## Stateful preview trials

The sequence builder can repeat the same plan from a fresh copy of the current preview. It uses deterministic local seeds and the existing catalog model, not live-game odds. It reports misses and illegal or blocked trials separately so an invalid route cannot silently look like a normal miss. The target rate is conditional on the trials that completed. An exact modifier target can also require open prefix/suffix slots; a target may consist of open slots alone. Slots are assessed against the actual rarity at each step. Simulated currency usage includes paid steps before a blocked trial, and the item preview is unchanged. Chaos variants can be included with an exact removal and replacement. Fracturing can be included with an exact modifier to lock. These special outcomes are never sampled, even when the other steps in a trial use the local seeded model.

## Reference handoff and reproducible planning

Craft of Exile's [developer docs](https://beta.craftofexile.com/developers) document a PoE 2 item-import URL, not an API or licensed source/database distribution. From Inventory, a user can choose and confirm sending a particular observed item text to the site; no side-by-side lookup is sent by default, and private notes are not included. This is a handoff, not a price/odds integration.

Lumina Craft also preserves named branching routes and layout, models explicitly uniform independent integer rerolls with reviewed ranges and targets, and previews Normal- or Magic-to-Rare Alchemy by replacing the existing explicit modifiers with four chosen eligible affixes. The supported Alchemy Omens constrain the prefix/suffix split and are counted as separate materials. No random Alchemy or Divine Orb game distribution is inferred. Saved hypothetical plans include the four chosen affixes in one action and can retain manually chosen value notes.

## What comes from the game files

The read-only audit `python scripts/audit-craft-catalog.py --check src/craft-source-audit.json` matches the bundled PoE 2 1.0.0.3.3 catalog. Of 2,682 equipment prefix/suffix definitions outside the Essence rows, all have numeric metadata; the raw weight field contains 4,192 zero and 3,201 one entries. Those flags do not give relative server probabilities.

[PoE2DB's catalog](https://poe2db.tw/us/Modifiers) is useful for cross-checking names, levels, tags and ranges. [Its weightings page](https://poe2db.tw/us/weightings) and [Craft of Exile's methodology](https://www.craftofexile.com/weightings?game=poe2) describe community recombinator estimates and trade-listing inference for other classes. Listing estimates can be biased. No PoE2DB weights or page data were bulk-imported into Lumina. Controlled local trial counts may be entered manually in Calculator to report an observed rate and sampling interval; no automatic game actions, telemetry, or inference of server weights is involved.

Cross-check: the bundled level-71 of Magma ring entry and [PoE2DB's ring page](https://poe2db.tw/us/Rings) both describe 36-40% Fire Resistance. The local raw ring entry is 1; the site displays a community weight of 1,000. Lumina uses the former as evidence of catalog eligibility, and does not import the latter as a server probability.
