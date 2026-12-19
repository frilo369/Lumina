# EE2 Price Check: Lumina interface coverage

Compared with the local Exiled Exchange 2 v1.0.104 checkout at commit a025aeb: documentation and the actual filter, item-editor, bulk, result, and rate components. This is a feature comparison, not a claim of identical results or feature-complete parity. Query identities and guardrails are covered in [the Trade2 engine audit](trade-reference-parity.md).

| Feature | Lumina behavior |
| --- | --- |
| Header and base/item identity | League and mode remain visible. Base and corruption controls are in Search options. Unidentified uniques can be compared manually by their copied base and available tier, not by guessed identity. Auto-check does not submit unidentified items. |
| Item filters | Copied properties keep actual observed values, bounds, and origin. More Trade filters exposes supported rarity, identification, listing age, and copied/verified condition controls. Foil and Ultimatum controls appear only for the relevant copied evidence. Reference comparison is an opt-in preset, not a replacement for Smart. |
| Exact, pseudo and roll controls | Smart, Base only, Exact Modifiers, eligible presets and known tier snaps remain accessible. Left-click edits, the existing wheel adjustment is still available, and right-click clears just the active numeric bound. No silent seeding on focus. A unique tier-position meter appears only when the copy or verified stat provides actual numeric tier bounds. Unsupported or unmatched modifiers stay identifiable. |
| Results and pricing | Median, sample size, floor and middle range describe cheapest-first asking prices, not sales. More controls expose fetched-view filtering/sort/currency, distribution, criteria, and methodology. The listing drawer shows known stock per listing, properties, seller/fee information, condition tags, and tiers supplied by the listing response. Unknown values are not inferred. Raw listings remain inspectable independently of the estimate. |
| Bulk offers | Supported currency and exact uncut-gem identities have a separate explicit **Open Bulk Trade** action with optional minimum stock. It opens the official Trade2 bulk site. It does not send an automatic request, import sellers, mix bulk stock into regular listing filters, or label offers as completed exchange trades. |
| Saved trend and request limits | Shows an exact saved same-league market series when available, labeled with freshness, observation time and source. The request-limit disclosure describes the last observed normal Trade response or cached receipt, not a live quota counter; the existing cooldown UI remains separate. |
| Socketable preview | The price checker can preview the verified cold, fire, and lightning resistance rune families in copied empty, eligible armour/shield sockets. Current choices are ephemeral. The explicit Save and Clear actions affect one local preset scope at a time. Exact class overrides supported armour/shields, then all supported items; an overfull most-specific preset is not silently replaced with another. A saved preset fills only the hypothetical editor, never the actual copy or Trade request. |
| Catalyst preview | On verified zero-quality Ring/Amulet copies with complete eligible advanced typed-resistance text, the editor previews supported 20% resistance catalysts. Counts are bounded as a worst-case material budget, not a claim of actual catalyst consumption. A cost appears only if all materials have exact positive prices in one fresh saved snapshot for that league. |
| Comparable preview search | Explicitly requests one sample for the same base and the verified projected elemental-resistance minima, never a query for a guessed augment origin. Only supported preview transformations can create this search. Preview replies are isolated from the ordinary result, its exclusions, copy and Journal. Changing the preview, Trade league or its effective query invalidates its previous comparison; returning discards it without requesting or altering the original search. |

## Not full parity

- The editor does not cover replacement of already-filled sockets, general weapon/local DPS recalculation, all socketable families (Soul Cores, Idols, Bonded, legacy), arbitrary catalysts or tier/quality paths. It never infers occupied socket identities from modifier text.
- Extraction profit, external rare-item valuation and in-overlay bulk seller tables are not implemented. A plausible unidentified base is not a resolved unique. Lumina does not combine extraction material estimates with seller asks on an unverified price basis.
- Not all EE2 property exceptions, map/temple/reflection rules, non-English references, browser-overlay interactions, or external graph/report settings map to supported Lumina behavior.
- Desktop and HUD share the presentation and compiler. Offline UI tests use fixtures; they cannot establish signed-in Trade behavior, in-game focus, or live response availability. Public service limits remain enforced by the native transport.

Reference points: EE2 `docs/price-check.md`; `renderer/src/web/price-check/filters`; `item-editor`; `trends`; `trade/TradeListing.vue`; `trade/TradeBulk.vue`; `trade/RateLimiterState.vue`.

### Exact item reference coverage

The Price Checker uses the pinned source's exact base/name pairs and drop groups in both views. Candidate buttons open a separately identified name+base Trade search; the captured unidentified item, result, and query are not mutated. There is no automatic identification, including single-candidate bases. Related links use exact drop-catalog identities and open PoE2DB; related prices and drop odds are not inferred. The bundled data is versioned evidence, not a forecast of future-patch items.

### Additional verified parity

- Waystone searches can use the observed drop chance, monster rarity and effectiveness; the automatic eight-mod minimum requires distinct, observed affix groups, never eight printed effect lines. Named unique socket rules use only the pinned, observed thresholds.
- The observed amulet anointment card lists exact oils/emotions in recipe order, including duplicates, and calculates a materials-only estimate from a fresh, complete same-league snapshot. It does not preview applying an anointment or trigger a search.
- Trade's explicitly unavailable listings stay inspectable but are excluded from price and conversion statistics and do not offer a Whisper action. Demand labels and gem support slots appear only when Trade supplies them; a missing flag does not assert availability.
- Bulk trade remains an explicit official-site handoff. An in-overlay seller feed, extraction-profit estimates, broader what-if craft simulations, and live signed-in/focus parity are not claimed.


### Exact anointment what-if and bulk handoff

For supported editable amulets, the anointment preview joins unambiguous English recipe records to the pinned Trade2 enchantment options already shipped with Lumina. The preview shows recipe order and, when available, a fresh, complete same-league material estimate. It never changes the captured item or original listings. Explicit Search submits a separate same-base query for the chosen enchantment, removes the old anointment constraint from that preview only, and reports comparable asking prices. Protected copies and ambiguous options are not offered.

Bulk Trade independently selects a payment currency and minimum stock, then opens matching offers on official Trade. Selecting the bulk pair does not affect the regular price filter, resubmit an item search, or label offers as sales. The [official developer policy](https://www.pathofexile.com/developer/docs#available-resources) and [API reference](https://www.pathofexile.com/developer/docs/reference#currencyexchange) document aggregate completed-exchange information, not a supported live seller-offer feed for third-party clients. The official site handles those live offers; Lumina does not replay an internal website API or transfer session cookies.


### Catalyst quality targets

Price Check supports 5%, 10%, 15% and 20% what-if quality for verified Fire, Cold, Lightning and Chaos resistance catalysts, plus Flesh and Neural catalysts for flat Life and Mana, on eligible zero-quality jewellery. The comparison includes only regenerated, verified positive stat changes at the selected target. Life and Mana Trade totals include known Strength or Intelligence contributions. Existing quality, missing affix tags, mixed effects and other catalyst families stay out of this calculation. The material figure is a ceiling, not a claim of exact consumption.

The replacement preview now also covers a single plain armour-side socket with one isolated Rune line that uniquely matches a non-bonded resistance rune in the pinned EE2 catalog. It drops the old hypothetical effect and requires a new explicit choice; presets do not replace occupied sockets. Multi-socket order, bonded and unknown effects remain unsupported. Only the new material is budgeted; the old rune is not credited as recovered.

On fully occupied multi-socket equipment, the preview can now replace one verified copied resistance rune at a time, including one of two identical runes, without inferring physical slot order. Every socket must be accounted for by exact, isolated rune effects. Partly accounted, bonded, or unknown sockets remain blocked.
