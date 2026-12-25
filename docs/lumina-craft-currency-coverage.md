# Lumina Craft: currency coverage

Scope: actions visible in [Craft of Exile's PoE 2 feature tour](https://beta.craftofexile.com/whats-new?game=poe2) and [its changelog](https://beta.craftofexile.com/changelog), with additional exact game items checked against Lumina's bundled 1.0.0.3.3 catalog. Being a catalog item or a Budget material does **not** count as craft support. This is a progress ledger, not a complete enumeration of the comparator's runtime menus.

| Currency | Minimum added modifier level | Working in Lumina Craft | Still missing |
| --- | ---: | --- | --- |
| Orb of Transmutation / Orb of Augmentation | Ordinary pool | Chosen preview and bounded sequence | Verified game odds and unsupported base families |
| Regal Orb / Exalted Orb | Ordinary pool | Chosen preview and bounded sequence | Verified game odds and unsupported base families |
| Greater Orb of Transmutation / Greater Orb of Augmentation | 44 | Chosen preview and bounded sequence | Verified game odds and unsupported base families |
| Perfect Orb of Transmutation / Perfect Orb of Augmentation | 70 | Chosen preview and bounded sequence | Verified game odds and unsupported base families |
| Greater Regal Orb / Greater Exalted Orb | 35 | Chosen preview and bounded sequence | Verified game odds and unsupported base families |
| Perfect Regal Orb / Perfect Exalted Orb | 50 | Chosen preview and bounded sequence | Verified game odds and unsupported base families |
| Chaos Orb / Greater Chaos Orb / Perfect Chaos Orb | Ordinary / 35 / 50 | Chosen atomic removal plus eligible replacement; removal is not subject to the added-modifier floor | Same-group eligibility, standard or Omen-influenced distribution, sequences, unsupported bases |
| Orb of Annulment | Not applicable | Choose a removal from supported Magic/Rare previews with two or more affixes; bounded model | Last-affix rarity change, Omen targeting, protected affixes |
| Orb of Alchemy | Ordinary pool | Chosen four-affix replacement on supported Normal or Magic states | Sampled outcomes and more base families |
| Omen of Sinistral Alchemy / Omen of Dextral Alchemy | Not applicable | Chosen 3:1 or 1:3 split and separate Omen material | Interactions outside supported ordinary three-slot Rare bases |
| Fracturing Orb | Not applicable | Lock one chosen ordinary explicit affix on an unfractured Rare preview with four or more affixes; exclude it from Chaos/Annulment removals | Random roll, imported fractured items and special modifier types |
| Sinistral/Dextral Annulment, Coronation and Exaltation Omens | Not applicable | Restrict the ordinary Orb of Annulment, Regal Orb or Exalted Orb to the stated prefix/suffix side | Paired Omens, tiered-orb interactions and forced-outcome odds |
| Omen of Greater Annulment | Not applicable | Choose two distinct unfractured removals in one step when at least one modifier remains; one orb plus one Omen | Zero-modifier rarity transition, combining with other Omens and roll distribution |
| Verified additive Essences | Exact mapped class/affix floor for this preview | An exact pinned Magic-to-Rare map retains prior modifiers; requires the same affix in the selected ordinary base's eligible catalog | Perfect and special replacement Essences, unsupported variant classes, opaque or missing mappings, unsupported lower item levels |
| Sinistral/Dextral Erasure and Omen of Whittling | Not applicable | Ordinary Chaos restricts the chosen removal by side or lowest modifier level; protected modifiers cannot be selected | Tiered Chaos and combined Omens; when the lowest modifier is fractured, Whittling targets the lowest unfractured modifier |
| Perfect and other verified replacement Essences; Sinistral/Dextral Crystallisation | Exact mapped class/affix floor for this preview | 97 exact class mappings across 21 replacement Essences; remove one chosen eligible modifier and add the guaranteed modifier atomically. Breach output is locked on its two evidenced classes. The optional Crystallisation Omen restricts which side is removed. | Unresolved or conditional effects, other item classes, server probabilities, and replacement on an already-crafted item |
| Omen of Greater Exaltation | Not applicable | Choose two compatible additions on an ordinary Rare item, staged and saved as one Exalted Orb plus one Omen | Tiered Exalts, combined Omens and game odds |
| Verisium Alloys | Exact mapped class/affix floor for this preview | 122 exact class mappings across all 13 named Alloys replace one chosen modifier. Crystallisation can restrict the removal side; mixed attack/cast groups remain exclusive. | Runefather’s Alloy is mapped for maces, quarterstaves, spears, and talismans. Composite effects and random removal odds are not simulated. |
| Orb of Chance; Omen of Chance; Omen of the Ancients | Not applicable | Qualitative outcomes on an untouched Normal preview, conditional on accepted use. Unprotected failure destroys, a protected failure retains the base, and Ancients describes an unnamed result in the same class. | Unique eligibility, exact pools, odds, and mutation of the main item preview are not modeled. The [pinned source file map](https://docs.exiledata.dev/file-map) does not provide a reliable unique-to-exact-base join. |
| Artificer's Orb | Exact pinned ordinary socket limit | Predicts one added augment socket given an explicit current count below the documented cap, for supported ordinary weapons and armour. | No socketed augments, exotic caps, quality, or changes to the Emulator item. |
| Omen of the Blessed with Divine Orb | Exact printed range | Manual what-if on a single bounded numeric range per ordinary implicit line; explicit modifiers and starting state stay untouched. | No random distribution, linked or exotic numerical effects, or modification of the item. |
| Divine Orb | Not applicable | Printed-range what-if and separately labeled uniform worksheet | Native action using verified roll mechanics, linked stats and exceptional numeric values |

[GGG's introduction](https://www.pathofexile.com/forum/view-thread/3826682) establishes all ten tiers and their added-modifier floors. [GGG's 0.5 notes](https://www.pathofexile.com/forum/view-thread/3932540) update Greater Transmutation/Augmentation to 44. The rule table cross-checks published currency tooltips; it does not equate drop level with the minimum added modifier level. The preview requires a matching item level and a legal eligible result. The higher tier cannot change a retained modifier or move the maximum permitted affix counts. Seeded single-add previews remain local illustrations, not server probabilities.

## Outstanding families

- Orb of Chance; deterministic and targeting Omens for Augmentation, Regal, Exalted, Chaos, and Annulment; protection rules for special modifier types.
- Remaining Essence outcomes and crafted-affix limits, including special and corrupted Essences; catalysts and their variants; Distilled Emotions; Vaal Orb, Architect's Orb, Infusers, Sanctification and Orbs of Sacrifice.
- Weapon/armour/focus quality tools; Artificer's Orb, Jeweller's Orbs and socket restrictions; rune, soul core, talisman and socketable effects, including special conversions.
- Desecration and reveal via bones and Omens; bloodvials and bloodmarks; recombination; Flux and Forgemarks; league currencies and their state transitions.
- Unsupported base types and multiplicative interactions between currency families remain separate gaps. A family name doesn't mean each named action in that family is covered.

For each: pin a version and source, test a legal and an illegal case, check material costs and preserved state, and mark preview/simulator/odds separately. Do not infer universal odds from the local eligibility flags or from the fact that a reference tool shows an estimate.

Run the read-only `python scripts/audit-craft-essences.py --check` audit to compare the exact data mapping with the bundled catalog. Runtime eligibility further requires an ordinary supported base and rejects modifier-group conflicts. The current catalog has 455 additive Essence mappings, 97 replacement Essence mappings, and 122 Alloy mappings. The native catalog’s observed patch must match the rule data or Essence and Alloy actions are unavailable. Unmapped outcomes stay unavailable.
