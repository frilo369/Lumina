# Trade2 engine reference audit

Reference: Exiled Exchange 2 v1.0.104, commit a025aeb (MIT, copyright Alexander Drozdov). This compares behavior against the inspected source tree, not the v1.0.103 portable binary or live prices. No EE2 source or dependencies are bundled.

| Path | Verified | Deliberate differences and limits |
| --- | --- | --- |
| Trial coins, Ultimatums, Expedition Logbooks | The submitted query uses area level, not item level. Barya and Ultimatum retain the ascendancy threshold and copied upper bound; Logbooks specify the copied minimum. | Optional Ultimatum encounter hints are not ported. |
| Uncut gems | Below level 18, Skill/Spirit gems search adjacent levels (minimum 1). At 18 and above, and at every Uncut Support tier, Smart uses the copied level as a minimum without a maximum. Level comes from the copied property or title. | Min+, Exact roll and manual overrides remain. Cut-gem discriminators and transfigured/lineage variants are not fully covered. |
| Cut gems and lineage | Ice Shot uses an observed level minimum at 19+, observed quality at 16%+, and at least three copied sockets. Clean, single-corrupted and twice-corrupted clipboard states produce the reference default gates; the explicit corruption switch still wins. Rakiata’s Flow uses its exact catalog name and never invents absent values. | The English v1.0.104 PoE2 catalog has no awakened, transfigured or GEM discriminator records, so no alias or discriminator payloads are guessed. |
| Unidentified and unique items | An unidentified unique searches the base and unique rarity, not a visible unique name. Tier 5+ identification is sent as a minimum tier. Identified uniques retain name + base and existing key-roll controls. | The exact Foil Unique clipboard marker is recognized. As upstream leaves the foil-only option off by default, no foil-only filter or copied-data guess is added. Other special-unique exceptions and aliases were not verified. |
| Rare gear | Trade2 excludes mirrored and sanctified listings from ordinary equipment comparisons. Captured locked copies and explicit corrupted searches retain appropriate alternatives. Twice Corrupted is recognized as corrupted. | Lumina keeps its own small set of high-impact modifiers, roll ranges, guest complexity budget and Smart/Exact origin controls. The reference uses separate relaxed/exact filter models; default ranking and filter counts are not claimed to match. |
| Stackables and currency | The exact currency item name is the seller ask identity; observed stack quantity remains separate. Existing seller-aware asking-price analysis and completed official exchange data remain distinct. | EE2's optional stock filter and bulk routes are not equated with Lumina seller asks or completed exchange trades. |

Verification used the shared overlay/Workbench submit function with offline results and direct query fixtures. No gameplay input, credentials, live requests or release are part of this audit.

## Deep implementation checklist

Source edition under audit: EE2 v1.0.104, commit a025aeb, English PoE2 data. A checkmark here means a supported local path with a fixture or existing regression, not equality of live listing counts or a promise that every code branch in the shared PoE1/PoE2 reference applies to PoE2.

| Area | Implemented/verified path | Remaining work or technical boundary |
| --- | --- | --- |
| Capture and query routing | Player-provided English copy, item identity, parsed flags, gem/rune sockets, snapshot controls, regular search vs explicit official bulk browser handoff. Both Workbench and overlay use the shared query compiler. | Non-English copies and PoE1 copy types are outside the current supported data. Unknown affixes remain visible as unmatched; no inferred IDs. |
| Search options | Active league, available/securable/online/offline-inclusive selection, optional recency windows, explicit identification, observed foil-only, supported rarity options, exclude mirrored/sanctified/fractured, Trade-side seller collapse, explicit price bounds. Advanced options preserve the submitted draft until the next search. | EE2 permits alternate collapse implementations; Lumina keeps current seller-aware local evidence and API collapse switch. Positive-only mirror/sanctify/fracture is not claimed: the inspected EE2 path verifies its exclusion/allow behavior. |
| Property filters | Item level, quality, rune/gem sockets, calculated defense and DPS alternatives, block, spirit, optional captured required level and Crossbow reload, observed Waystone pack size/tier/rarity/revives, and exact captured area-level bounds. | Full normalized Q20/local quality projection and gear-slot-specific tier brackets need full affix property data. Do not infer visible-stats-equivalent local values on another base. |
| Special identities | Recognized foil and opt-in uniquefoil; identified/unidentified named/exact base behavior; observed optional Inscribed Ultimatum hints; ordinary Crossbow excludes verified ammunition-lock implicit, while Trarthan Cannon retains exact base and no conflicting NOT. | Remaining unique-specific rules (e.g. Morior Invictus and Darkness Enthroned augments, Emperor's Vigilance base percentile, mastery-related special variants) require dedicated matched PoE2 fixtures and data. |
| Gem filters | Exact named cut/support and lineage, copied level/quality/socket thresholds, corruption behavior, exact/Min+ overrides; uncut adjacent or min-only regular pattern. Verified bulk tags use exact copied uncut tier independently. | No transfigured/awakened/discriminator entries in this pinned English PoE2 GEM dataset. Do not synthesize tags or treat PoE1 special-support exceptions as PoE2. |
| Stat origins and comparable totals | Verified explicit/crafted/implicit/fractured/desecrated/rune alternatives, every enabled effect has its own requirement, exact negatives for Trarthan class split, existing per-effect Count groups, optional verified totals and common Reference comparison for resistance/Life/movement. Global ES totals exclude the distinct local ES ID. Conditional socket Life remains exact and does not silently taint Reference. | Optional profile is not a clone of all EE2 final tweaks or configurable default-all UI. Generic weighted/meta rule editor, condition-aware generalized pseudo filters, fixed empty-modifier alternatives, and stat option dropdowns still need supported value/constituent catalogs. Flat Life/Mana pseudos require their flat roll; ambiguous items preserve only an explicitly marked inspectable subtotal where supported. |
| Numeric/range and unique controls | Manual roll bounds, exact range edit, minimum-only, copied tier where supplied, identity-preserving query profiles, alternate-origin fallbacks that retain requirement count. | EE2 defaults/commercial ranking and sampling are not claimed equivalent; migrating an unverified tier can over-tighten comparison and is not done. |
| Bulk offers and Currency Exchange | Optional minimum stock passed only by user-selected bulk handoff to official website. Pinned names/IDs from 614 exact EE2 ITEM identities, no guessing when absent. Ordinary public Trade asks remain separate from league-specific completed Exchange prices/history. | No automated desktop POST to the undocumented bulk offers endpoint; no injected session cookie, login bypass or rate-limit workaround. On-site sellers, offer groups, and purchase completion are handled by official Trade. |
| Craft preview | Guarded non-local Fire/Cold/Lightning rune preview (12 matched choices) using actually empty copied armour-side sockets and three supported first-use elemental catalysts with complete tagged explicit Ring/Amulet affixes. Separate explicit comparison query uses proven projected minimum totals; no materials or origins masquerade as observed. | No inference about existing socket replacement, bonded/local properties, legacy variants or affix tags; no reverse/complex quality calculation. Full EE2 anoint/rune/catalyst item editor and saved preview presets need verified option/craft metadata and specific fixtures. |
| Separate market/result work | Price-result dedupe, analysis, result evidence/timestamps and fixture coverage retain independent sampling and stable control behavior. | UI/exposure/workbench verification belongs to the UI & results work; this engine checklist does not certify binary packaging or live Trade service results. |

### Reproducible evidence

- Source: EE2 renderer price-check filters, query construction, official Bulk browser handoff, and exact English catalog tags. The subset of exact item-tag data is accompanied by the MIT notice.
- Offline: use the repository test script. The integrated golden tests cover observed advanced payloads through shared submit, ordinary-vs-bulk stock separation, the two crossbow families, verified resolution of projected resistance IDs, plus existing Smart/Exact and seller-aware behavior.
- A follow-up for a remaining feature should first take a version-stamped item copy, bind it to the active Trade schema/correct official ID and assert both intended and contradictory queries on a regression fixture. Preserve the generic query budget and standard rate limits.


## December 18 follow-up on the official v1.0.104 release

The latest stable GitHub release was checked against the pinned a025aeb source. Trade2's public filters confirm exact Tower Shield, Targe, Crest Shield, Buckler and Focus categories; their generic Shield parent is not a substitute when the item class is known. The official veiled switch and pseudo.pseudo_number_of_unrevealed_mods stat are present. Lumina uses a minimum based on exact copied prefix/suffix markers, defaults it on for uniques only like the reference, and doesn't interpret a generic Desecrated condition or a revealed affix as an unrevealed count. Both desktop and overlay share the option and compiler.

This does not certify logged-in results, price parity, or every augmented-item projection. External item links, stock filtering, extraction estimates and unique-specific exceptions remain scoped as described above. No live listing queries were submitted for this metadata check.


### Resistance defaults and Runic Ward

Offline comparisons now send total elemental resistance even for a single small observed elemental roll. A verified dual elemental/Chaos modifier contributes to both totals without requiring the exact dual affix as a third condition. Single crafted-only Chaos and rune-only resistance do not narrow the default search. Individual modifier controls remain available. The optional minimum across Fire, Cold and Lightning is distinct from their sum and only shown when all three copied totals are known and positive.

Runic Ward is an optional equipment filter, not a new default. Listing comparisons use the actual copied Ward value rather than its quality-normalized search target. These checks cover filter selection and offline payloads; they do not establish live price or result parity.


Known total Life (including the copied Strength contribution) is now the default comparison where equipment stat defaults apply. An uncertain subtotal remains available without replacing a trustworthy flat line. Implicit-only movement does not narrow gear searches, while known implicit and rolled movement can combine. Changing a resistance in a craft comparison clears the old optional elemental floor in the projection only.

### Reference defaults for ordinary rare and magic gear

Ordinary armour and jewellery start with verified Life, elemental and Chaos resistance totals, and rolled movement speed when present. Other ordinary affixes stay available, but the initial search does not enable them just to fill a quota. Weapon DPS/Spirit property rules are unchanged. The Smart preset is still a separate choice. This comparison does not cover every special unique, jewel or reference option; it does not certify live Trade prices.

A guest-complexity retry may narrow an untouched initial search only, and it labels the returned sample. An explicit refresh, edited draft, or obsolete request is not retried with different origins. Pagination accepts listing IDs from the submitted query's requested batch only; an unexpected response leaves the previous sample and pending batch intact.

### Price Check comparison by item class

The overlay and dashboard share the captured draft. The comparison below uses the
local EE2 v1.0.104 checkout at `a025aebee21c7cda8076186806df482bba791204`,
especially `renderer/src/web/price-check/filters/create-stat-filters.ts`,
`pseudo/item-property.ts` and `pseudo/maps.ts`. The benchmark compares source
rules and offline Trade2 requests. No signed-in market or upstream executable
was used.

| Copy | Reference point | Lumina initial search |
| --- | --- | --- |
| Attack weapon | Physical share at least 67%, elemental share at least 15%, quality-adjusted damage | Keep those thresholds. With usable DPS add one verified extra projectile or skill level. Local damage and speed stay optional. Listing deltas use copied quality. |
| Wand, staff, sceptre, quiver | Separate local properties and global rolls | Up to two matching global effects, favoring skill levels, appropriate damage or speed. Keep observed Spirit. |
| Armour and jewellery | Life, elemental resistance, Chaos resistance and rolled movement | Keep the supported totals. Add relevant effects such as skill levels, unambiguous Spirit, belt charm slots or shield maximum resistances. Gloves, foci and jewellery with few totals can use a damage or speed roll. The Life, resists & speed preset restores the narrower set of effects. |
| Named unique | Name, base and variable rolls | At most one high-priority positive explicit roll with a known, nonconstant bracket containing the copy. Key rolls remains manual. Unknown unique identity is never inferred. |
| Jewel, relic, flask or charm | Category rules and usable modifiers | Up to three ranked jewel or Sanctum relic effects, up to two recovery, charge or duration effects. Reduced charges per use is a supported negative roll. |
| Tablet and Waystone | Tablet uses, optional map properties and verified affix counts | One supported map effect plus the copied minimum uses where available. Without a count allow up to two. Conflicting counts are omitted. Waystones keep tier and verified high affix count. |
| Gems, currency, trial items and logbooks | Level, base and area identity | Retain existing level, quality, socket, item and area rules. Bulk offers remain separate. |

These defaults supersede the earlier ordinary gear defaults. The class choices are Lumina heuristics. The default comparison can be
edited before submission. The inspector keeps suggested rows together as the
player changes selections. The submitted criteria stay with their sample after
edits or a broadened search. See `tests/price-check.test.ts` and the headless
`scripts/check-price-desk.py` replay for the payload and keyboard fixtures.

## 0.2.33 capture and price check audit

Compared [EE2 v1.0.104](https://github.com/Kvan7/Exiled-Exchange-2/tree/a025aebee21c7cda8076186806df482bba791204/renderer) parser examples and English data against Lumina and the public [Trade filters](https://www.pathofexile.com/api/trade2/data/filters) and [Trade stats](https://www.pathofexile.com/api/trade2/data/stats) on December 21, 2026.

- The owner kept both automatic defaults enabled. A game copy can open the desk, and eligible captures can run an initial query. Ctrl+Q opens the copied item if closed. While unpinned, the same automatic open is protected from an immediate duplicate hotkey for 800 ms, then Ctrl+Q toggles it closed. A pinned overlay recaptures. Manually submit edits before using the new prices.
- Fixed classless gem copies, invisible gem icon characters, split unusable-item headers, Superior normal bases and Unscalable Value annotations. The class-specific Magic base list is rebuilt with the catalog. Manual unidentified Magic and Rare gear searches start with exact base, rarity and observed Tier 5+ when present. Hidden rolls stay excluded. Relics default to exact base.
- Refreshed 4,689 official stat templates, including 194 previously absent ID/origin pairs. The official currency directory and pseudo list matched. The 62 fixed phrases derived from EE2 bind only while the exact numeric template, origin and ID still match. Review the aliases on data updates. The MIT notice is in THIRD-PARTY-NOTICES.txt.
- Fixed partial Exact expansion of dual resistances and loss of manual maxima. Empty enabled property bounds now block submission. Added hourly recency, selected modifier totals from visible listing lines and additional property deltas. Seller searches send area_level under misc_filters. Currency rarity alone no longer turns item level into area level.
- The offline reference replay covers 32 copies, 224 drafts and 764 ID/bound checks. It checks emitted filters and browser links, not equal rankings. Logs include unmatched text. Examples still needing evidence include the numeric multi-bolt wording, level-less granted skills, ambiguous Charm charge wording and legacy variants. Flavour text and instructions may also appear there.
- One live anonymous boots search used the 18–22% movement criterion in Conquerors of Wraeclast. All 12 fetched listings across two pages had that movement roll. An independent calculation on the anonymized fixture and the same completed Exchange hour matched 80.5586515 Exalted. This broad mixed sample cannot price a specific pair of boots. The first offline replay exposed missing sort keys in the anonymous export. The fixture now assigns local row numbers without recording seller identities. No second live request was needed.
- The active upgrade smoke check opens Price Check and verifies normalized state via Settings export, legacy builds via the native planner commands, and opt-outs after restart. Archived data remains covered without exposing retired workspaces. No in-game focus test, account access, purchase or publication was performed.

## 0.2.34 modifier and live audit

The second pass used the same [EE2 English data at a025aeb](https://github.com/Kvan7/Exiled-Exchange-2/tree/a025aebee21c7cda8076186806df482bba791204/renderer/public/data/en) and the December 21 [Trade2 dictionary](https://www.pathofexile.com/api/trade2/data/stats). The current [Trade2 filters](https://www.pathofexile.com/api/trade2/data/filters) distinguish Targes from Tower Shields. Keep the automatic copy and search defaults and saved preferences unchanged.

### What the player sees

- Charm and Flask “increased Charges” maps to maximum charges, as confirmed by the FlaskIncreasedMaxCharges group in PoB2 ModCharm and ModFlask and a live Silver Charm search. Charges gained and per-use costs remain separate. Only the variable part of a cost with a fixed per-use decay is used as the roll.
- Gold, Jade and other Legacy names with an ellipsis use their individual Trade option IDs. Unknown names still appear in the unmatched list. Rune, implicit, enchant and relic phrases retain their supported origins. Negative effects are converted to the direction of the target template.
- The generated tables now contain 71 constant phrases, 185 one-roll variants and 30 count variants that can check only for the effect. A two-bolt copy returned ten single-bolt examples on Trade. The 21 affected effect templates therefore show Presence only for singular and plural wording, start off and never send count bounds. Verify the actual count manually.
- The initial searches using levelled skill IDs without a level returned zero Parry Targes and zero Raise Shield Tower Shields. The same categories without that requirement showed the skills. Keep those level-less skills and Spear Throw visible as informational text. Trade also returns a property named Grants Skill whose value is a skill name. The native listing parser now handles that layout alongside numeric and levelled entries.
- Only a complete flavour section for the named Unique is skipped. The catalog supplies 508 named entries. Unknown final sections stay visible. Older Waystone headers stay separate from current searchable properties.

### Evidence and limits

After the fixes, 18 nonempty anonymous Instant Buyout searches in Conquerors of Wraeclast returned 180 first-page rows. Search results overlap. These are row observations, not distinct items or completed sales. The test constructed English modifier sections from the returned public item data. It did not read a player clipboard or exercise game focus.

| Comparison | Rows | Evidence |
| --- | ---: | --- |
| Rings, gloves, bows, belts and amulets | 100 | Five discovery searches and five follow-ups using a returned roll. Verified explicit Life, global and local attack speed, Strength and Fire Resistance against both visible values and IDs. The first ring page was all Magic so the replay supports Magic as well as Rare seeds. |
| Silver Charms, crossbows and Mageblood | 30 | Maximum charges of at least 51%, additional bolt presence and Legacy of Gold. |
| Two selected modifiers | 30 | Exact and Smart gloves with 116–148 Life and 7–11% attack speed, then Smart Mageblood with both Gold and Jade. Each row satisfied both criteria. |
| Targes and Tower Shields | 20 | Ten visible Parry grants and ten Raise Shield grants without submitting the empty skill filters. The last check resumed after the 600-second cooldown. |

The offline audit independently replayed 795 modifier lines against stat IDs present on the same listing. Another 20 lines were the unindexed skills. No unmatched lines remained in this sample. An ID check alone does not prove a roll, the market value or the completeness of all possible item types.

The 32 upstream item copies left no unmatched modifier warnings across 230 drafts and 771 submitted ID/bound checks. The separate synthetic matrix substituted 17 for each placeholder and inferred a class. Of 11,032 current wording/origin combinations, 10,933 selected the reference ID, including 81 presence-only cases. The remaining 99 combinations cover 85 distinct phrases. Examples include different socket colours sharing a Ruby-only template, conditional effects on different targets, and multi-roll or threshold wording with only one Trade field. Do not map these by similarity. The matrix checks ID coverage, not live price accuracy.

### Reproduce

- Run `node --import tsx --import ./tests/support/assets.mjs scripts/audit-price-reference.ts <EE2 checkout> --matrix` for item and synthetic coverage. It prints all unresolved phrases. Regenerate both alias files with `python scripts/build-price-aliases.py <EE2 English stats.ndjson>`. Update bases and flavour sections together with `python scripts/build-price-bases.py`.
- Run `node --import tsx --import ./tests/support/assets.mjs scripts/check-live-comparables.ts` to replay the five discovery and follow-up pairs. Run the same command separately with `--variants`, `--controls` (uses the saved glove seed), or `--skills`. The offline `--audit` mode rechecks all 18 saved pages. Files under test-results/comparables contain the query and item evidence without accounts, messages, listing IDs or search IDs.
- Only add `--live` for an explicitly requested public check. Use one mode at a time. The ignored Rust test uses the native search and fetch path, a shared limiter within the run and 15 seconds between searches. Stop on cooldown. Once the wait has elapsed use `--resume` with `--live` to skip already saved requests with identical payloads. Never count an empty or blocked search as a pass.

## 0.2.36 listing text checks

The [0.2.35 review](price-modifiers-0.2.35.md) left 45 distinct English phrases across 52 origin combinations. These remain unsupported as direct Trade filters. The reviewed set in `src/listing-phrases.json` follows the English EE2 v1.0.104 matrix. The offline `--matrix` check asserts set equality and exercises item copy for each unresolved combination. Review any difference before changing the list. Do not import arbitrary new text automatically.

Select a phrase under **Listing text** and run Search. Exact numbers start on. Clear that checkbox to allow different rolls of the same sign. Conditions, actors, colours, direction, literal numbers and the complete sequence of Wind ground effects still have to agree. Matching ignores capitalization and whitespace. Every enabled phrase must occur in a visible modifier group on the same listing. A matching hash alone, flavour text, notes or omitted details cannot satisfy a phrase. A copied origin is not required.

Trade searches by ordinary supported criteria. With a local requirement, Lumina requests ungrouped listings and applies seller grouping locally after matching. It keeps raw pages for Load more. A different text selection requires resubmitting the draft even when the server payload is identical. Smart widening and origin retries stay off for these searches. Narrow by base or another supported modifier when possible. The cheapest fetched pages can miss relevant items, and zero visible matches does not establish zero supply. The Trade link and total describe the larger candidate set. A copied estimate includes the local rule and sample counts.

### Public Trade checks

Conquerors of Wraeclast, instant buyout, 20 searches and 170 fetched rows. Searches can overlap. The 17 diagnostic searches used ambiguous IDs to collect examples independently of Lumina's actual queries. Three returned no rows. Of 140 diagnostic rows, 69 contained one of seven reviewed phrases.

| Observed wording | Diagnostic result |
| --- | --- |
| Physical damage is Unlucky | 10 of 10 |
| Lightning damage is Unlucky | 10 ordinary and 10 during effect, separated correctly |
| More Immobilisation buildup | 10 any roll, 3 at exactly 16% |
| Cursed enemies killed by you or allies | 10 any roll, none matched allies alone |
| Wind counts as Ignited Ground | 9 of 10, excluding Chilled Ground |
| Wind with three separate ground chances | 10 of 10, preserving all three rolls |

Three more searches used Lumina's compiled queries without an ambiguous stat. The Sunken Vessel and The Black Cat each matched the expected text on 10 of 10 fetched listings. The first 10 Prospero's Coins had no matching Immobilisation text. The remaining 38 phrases have synthetic positive coverage only. Observed counterexamples included Lucky versus Unlucky, Physical versus Fire, and four Abysses versus four Pits.

Replay the saved pages with `node --import tsx --import ./tests/support/assets.mjs scripts/check-live-comparables.ts --text`, then repeat with `--text --extra` and `--text --unique`. Only add `--live` on request. Let the native live test finish before rebuilding the debug tests on Windows. The running executable holds a file lock. The packaged Edge fixture in `scripts/check-price-desk.py` covers zero matches on page one, a later match, draft edits and changing from exact to any roll.

## 0.2.37 shared Trade identifiers

On 21 December 2026 the public Trade checks completed 17 Conquerors of Wraeclast searches and 10 Standard searches with all seller statuses. Eight searches returned 170 rows in total. The other 19 returned none, including all ten Standard queries. Different price orders and newest-first results overlap. Counts are observations, not unique listings, prices or market shares. One extra diagnostic identifier from PoB2 (2070837434) was rejected by Trade and removed from the probes. A rate limit interrupted the run. The remaining searches were made after the cooldown. Neither error counts as a completed search.

### Follow-up on all 38 phrases

Numbers refer to one-based entries in [the listing phrase file](../src/listing-phrases.json). Only direct observations of the complete modifier qualify as positive evidence. Seven other phrases already had live evidence in 0.2.36.

| Entries | Wording or family | Evidence |
| --- | --- | --- |
| 1–4 | Abyss rewards in Map or Area | The negative bound still produced twice as likely. It cannot prove guaranteed rewards or less chance of no rewards. |
| 5 | Attacks cannot inflict Bleeding | No matching implicit observed. |
| 7 | Less Immobilisation buildup | No negative roll in the probe. More is distinct. |
| 8–9 | Unlucky block or parried critical chance | The rune block sample showed Lucky. The earlier parry rune sample also showed Lucky. |
| 11 | Cursed enemies killed by allies alone | No matching row. The earlier coin sample included the player. |
| 12 | Lucky enemy damage on Low Life | Prior listings said Unlucky. |
| 13–14 | Increased or reduced Delirium boss shards | The prior tablet sample changed boss spawns. No shard wording observed. |
| 15 | Fire damage per face broken | The catalog has a HandWraps affix. Excluding the Strength-based variant produced no listing. |
| 18 | Four additional Pits | Prior tablets added Abysses. |
| 19–20 | Players or players and monsters fire projectiles | No supporting explicit or desecrated row. |
| 23 | Shocked Ground | 52 observations across Berek's Grip and Loreweave. |
| 24 | Ignited and Chilled Ground | 10 Loreweave observations. |
| 25 | Shocked and Chilled Ground | 2 Loreweave observations. |
| 26 | Ignited and Shocked Ground | 4 Loreweave observations. |
| 27 | All three grounds guaranteed | The Taming showed three chances on seven identified rows. Guaranteed wording was absent. |
| 28–32 | One or two specific ground chances | No matching chance subsets. A three-roll line cannot prove the requested subset wording. |
| 34–45 | Numbered Emerald, Sapphire or mixed jewel restrictions | No numbered Loreweave listings in either league. Unnumbered restrictions are distinct. |

The 17 shared stat identifiers now require a matching visible line from an allowed origin whenever their indexed wording is enabled. Trade still applies the submitted numeric bounds. The existing opt-in local filters check full text across origins. Both checks precede seller grouping, outlier removal and estimates. A missing line or changed wording can exclude an item. The external Trade link retains the broader server criteria.

Only 26 of 130 Loreweave row observations with the shared Wind identifier had Chilled Ground alone. The checker rejected the other 104 for that condition. It also excluded all 60 older rows replayed against six different indexed wordings for luck, Immobilisation, curse kills and single-ground chance. The packaged HUD fixture checks shared-ID filtering and matched text highlighting.

Replay with `node --import tsx --import ./tests/support/assets.mjs scripts/check-live-comparables.ts --review` using the saved evidence. Separate carrier modes are `--carriers`, `--carriers --pages` and `--carriers --standard`. Only add `--live` on explicit request. Use `--resume` after the full cooldown. The test-only native helper fetches up to four pages, discards seller details and strips the audit settings before sending the query.
