# Lumina 0.2.35 modifier review

December 21, 2026. The 85 distinct English phrases left by 0.2.34 correspond to 99 phrase and origin combinations. Of those phrases, eight now support numeric bounds, 32 offer an optional presence check and 45 stay unfiltered. Both automatic settings are unchanged.

## How to read the evidence

I traced the [EE2 v1.0.104 English data](https://github.com/Kvan7/Exiled-Exchange-2/blob/a025aebee21c7cda8076186806df482bba791204/renderer/public/data/en/stats.ndjson) through the [parser](https://github.com/Kvan7/Exiled-Exchange-2/blob/a025aebee21c7cda8076186806df482bba791204/renderer/src/parser/stat-translations.ts#L252-L344), [filter builder](https://github.com/Kvan7/Exiled-Exchange-2/blob/a025aebee21c7cda8076186806df482bba791204/renderer/src/web/price-check/filters/create-stat-filters.ts#L393-L440) and [query serializer](https://github.com/Kvan7/Exiled-Exchange-2/blob/a025aebee21c7cda8076186806df482bba791204/renderer/src/web/price-check/trade/pathofexile-trade.ts#L1460-L1506). This is a source review of the matcher and initial roll for each phrase. User selections, item context and later calculations can change the final query. I did not run the EE2 desktop client.

Each # represents a copied number. The ID column abbreviates explicit.stat_123 as explicit.123 and lists all reference origins. EE2 averages two or four numbers and takes the first otherwise. With no numbers, only a nonzero constant supplies a roll. A matcher value can also be an option tag. None of these 85 records sets trade.option, so those tags do not turn into separate Trade options. An opposite outcome with no number cannot be corrected by a sign change.

The live column applies to the shared Trade ID, not every spelling or polarity. Offline means no live probe for the ID. Empty means no available sample for the tested constraint. Presence-only rows start unchecked, never submit bounds and require checking the listing. Skipped rows remain unmatched.

## Live checks

Fifteen anonymous Instant Buyout queries used the native Trade path in Conquerors of Wraeclast. Ten returned ten rows each. The other five were inconclusive. These are first-page observations and may overlap. The tests isolated the stat and did not impose a class or use the clipboard. They verify filter behaviour and visible effects, not sale prices.

- All 100 rows showed the expected effect and corresponding stat suffix. 91 had the requested origin. An explicit Rage request returned one explicit, eight desecrated and one fractured hash. Trade put several of these in the explicit text list. Do not rely on an origin label alone.
- All ten results per exact search showed the requested 3 seconds, 11% or +5%. The timer has a literal 1 in the [Trade dictionary](https://www.pathofexile.com/api/trade2/data/stats) but accepts a numeric constraint. The Abyss effectiveness cap of 100% is fixed. The rune also agrees with ModRunes.lua in bundled PoB2. These checks support positive signs even where EE2 marks older forms negative.
- The Ruby-only ID and Cold Exposure returned no rows. Exact 4.6-second Rage, 2 sockets and 10-second Guard checks also returned none. In the broader samples I saw fractional Rage delays and three sockets. Failed exact searches are insufficient to infer a scale or a universal restriction.
- The synthetic comparison now resolves 10,980 of 11,032 reference combinations, including 158 presence-only matches. The 52 unresolved combinations represent 45 phrases. The script uses a flask fixture for the Guard suffix. A synthetic ID hit does not verify the roll or imply that the item exists.

## Phrase decisions

| # | EE2 English matcher | Reference IDs | EE2 initial roll | Lumina | Reason | Live ID evidence |
|---|---|---|---|---|---|---|
| 1 | #% increased chance to find Desecrated Currency | explicit.1710200734 | first roll | Numeric | Use the variable roll. | Positive rolls |
| 2 | #% reduced chance to find Desecrated Currency | explicit.1710200734 | Negate first roll | Numeric | Use the variable roll. | Positive rolls |
| 3 | 1% to Maximum Cold Resistance per # Blue Support Gems Socketed | explicit.3481131474 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 4 | 1% to Maximum Fire Resistance per # Red Support Gems Socketed | explicit.3810671395 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 5 | 1% to Maximum Lightning Resistance per # Green Support Gems Socketed | explicit.4155166839 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 6 | Abyss Pits in Map are #% less likely to have no Rewards | explicit.4256531808, desecrated.4256531808 | first roll | Skipped | No-reward probability and guaranteed rewards cannot be replaced by twice as likely. | Offline |
| 7 | Abyss Pits in Area are #% less likely to have no Rewards | explicit.4256531808, desecrated.4256531808 | first roll | Skipped | No-reward probability and guaranteed rewards cannot be replaced by twice as likely. | Offline |
| 8 | Abyss Pits in Map always have Rewards | explicit.4256531808, desecrated.4256531808 | Constant -100 | Skipped | No-reward probability and guaranteed rewards cannot be replaced by twice as likely. | Offline |
| 9 | Abyss Pits in Area always have Rewards | explicit.4256531808, desecrated.4256531808 | Constant -100 | Skipped | No-reward probability and guaranteed rewards cannot be replaced by twice as likely. | Offline |
| 10 | Abyssal Monsters have #% reduced Effectiveness for each closed Pit | explicit.664606484 | Negate first roll | Numeric | Use the written direction and exclude the fixed cap. | 11% exact |
| 11 | Abyssal Monsters have #% increased Effectiveness for each closed Pit | explicit.664606484 | Negate first roll | Numeric | Use the written direction and exclude the fixed cap. | 11% exact |
| 12 | Adapt # times to the highest Elemental Damage Type of each Hit you take | explicit.356428267 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 13 | Ambushing Hits inflict Corrupted Blood equal to #% of Damage | explicit.2530234429, fractured.2530234429 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 14 | Ambushing Hits with this Weapon inflict Corrupted Blood on Hit equal to #% of Damage dealt | implicit.435806025 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 15 | #% chance for Attack Hits to apply Incision | explicit.300723956, fractured.300723956, desecrated.300723956 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 16 | Attacks cannot inflict Bleeding | implicit.2055966527 | No roll | Skipped | Zero is not a guaranteed absence filter. EE2 skips a zero constant without a roll. | Offline |
| 17 | #% chance to Blind Chilled enemies on Hit | explicit.3450276548 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 18 | #% more Immobilisation buildup | explicit.266106022 | first roll | Skipped | More or less buildup is not an inability to cause buildup. | Offline |
| 19 | #% less Immobilisation buildup | explicit.266106022 | Negate first roll | Skipped | More or less buildup is not an inability to cause buildup. | Offline |
| 20 | Chance to Block Attack Damage is Unlucky | explicit.2957287092, rune.2957287092 | No roll | Skipped | Opposite Lucky / Unlucky outcome. | Offline |
| 21 | Critical Hit chance is Unlucky against Parried enemies | rune.935518591 | No roll | Skipped | Opposite Lucky / Unlucky outcome. | Offline |
| 22 | Critical Hits Impale # times | explicit.3571024603 | first roll | Presence only | Verify the amount on the listing. | Presence |
| 23 | Cursed Enemies killed by you, or by Allies in your Presence, have a #% chance to explode, dealing a quarter of their maximum Life as Chaos damage | explicit.939568070 | first roll | Skipped | Kills by allies differ from your kills. | Offline |
| 24 | Cursed Enemies killed by Allies in your Presence have a #% chance to explode, dealing a quarter of their maximum Life as Chaos damage | explicit.939568070 | first roll (tag 0) | Skipped | Kills by allies differ from your kills. | Offline |
| 25 | #% of damage Blocked is Recouped as Mana | explicit.2875218423, rune.2875218423 | first roll | Presence only | Verify the amount on the listing. | Presence |
| 26 | Damage of Enemies Hitting you is Lucky while you are on Low Life | explicit.3753748365 | No roll | Skipped | Opposite Lucky / Unlucky outcome. | Offline |
| 27 | #% increased chance to manifest additional Unique Boss Shards within Delirium Fog | explicit.3962960008 | first roll | Skipped | Shards and bosses are different targets. | Offline |
| 28 | #% reduced chance to manifest additional Unique Boss Shards within Delirium Fog | explicit.3962960008 | Negate first roll | Skipped | Shards and bosses are different targets. | Offline |
| 29 | Eat a Soul when you Hit a Unique Enemy, no more than once every # seconds | explicit.2103621252 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 30 | Every # seconds, gain a Verisium Infusion | implicit.3326854490 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 31 | Expeditions contain # Additional Bosses encased in ice in Map | explicit.1183698646 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 32 | Expeditions contain # Additional Verisium Sentries in Map | explicit.1109460697 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 33 | Expeditions contain # Vaal Relics in Map | explicit.2852112245 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 34 | Expeditions contain # buried Strongboxes in Map | explicit.181823691 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 35 | #% Surpassing Chance for Fissures to Branch an additional time | explicit.2439995214, implicit.2439995214 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 36 | Gain Guard equal to #% of Current Runic Ward for # seconds when Effect ends | explicit.3069759106 | average of 2 | Presence only | Never average percent with seconds. | 10 empty |
| 37 | #% chance to grant Volatility on Critical Hit | explicit.2931872063 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 38 | Grants # additional Skill Slots | implicit.958696139 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 39 | Has # to # Fire damage, # to # per Boss's Face Broken | explicit.1955786041 | average of 4 | Skipped | Fire and physical damage are distinct. Averaging all four values loses meaning. | Offline |
| 40 | Has # Sockets | implicit.4077843608 | first roll | Presence only | Verify the amount on the listing. | Presence. 2 empty |
| 41 | Hits with Empowered Attacks Impale # times | explicit.2459521163 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 42 | Hits with this Weapon Impale # times | explicit.3386654651 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 43 | Hits with this Weapon Impale Frozen Enemies # times | explicit.2380815789 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 44 | Inactive Ammunition Skills Overload a bolt every # seconds | explicit.1482706356 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 45 | Inflict Cold Exposure on Hit, lowering Total Cold Resistance by #% | explicit.3005701891 | first roll | Presence only | Verify the amount on the listing. | Empty |
| 46 | Inflict Elemental Exposure on Hit, lowering Total Elemental Resistances by #% | explicit.533542952 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 47 | Inherent Rage loss starts # seconds later | explicit.3987691524, fractured.3987691524, desecrated.3987691524 | first roll | Presence only | Verify the amount on the listing. | Mixed origins. 4.6 empty |
| 48 | Intimidate enemies for # seconds when they Hit you | implicit.2163604775 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 49 | Lightning Damage of Enemies Hitting you is Unlucky | explicit.4224965099 | No roll | Skipped | Opposite Lucky / Unlucky outcome. | Offline |
| 50 | Lightning Damage of Enemies Hitting you is Unlucky during effect | explicit.3246948616 | No roll | Skipped | Opposite Lucky / Unlucky outcome. | Offline |
| 51 | Abysses have a #% chance to contain 4 additional Pits | explicit.2890355696 | first roll | Skipped | Pits inside an Abyss and additional Abysses are different. | Offline |
| 52 | Players and Monsters fire # additional Projectiles | explicit.1309819744, desecrated.1309819744 | first roll | Skipped | Player projectiles would be searched as monster projectiles. | Offline |
| 53 | Players fire # additional Projectiles | explicit.1309819744, desecrated.1309819744 | first roll (tag 0) | Skipped | Player projectiles would be searched as monster projectiles. | Offline |
| 54 | Physical Damage of Enemies Hitting you is Unlucky | explicit.2424163939 | No roll | Skipped | Opposite Lucky / Unlucky outcome. | Offline |
| 55 | #% to amount of Damage Prevented by Deflection if you haven't Deflected a Hit Recently | rune.967155385 | Negate first roll | Numeric | Use the observed sign on runes. | +5% exact |
| 56 | #% chance to Purify on Killing Blow | implicit.824444452 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 57 | Slaying Rare Monsters in Map pauses the Delirium Mirror Timer for # seconds | explicit.2323782229 | first roll | Numeric | Use the variable roll. | 3 seconds exact |
| 58 | Slaying Rare Monsters in Area pauses the Delirium Mirror Timer for # seconds | explicit.2323782229 | first roll | Numeric | Use the variable roll. | 3 seconds exact |
| 59 | Slaying Rare Monsters in your Maps pauses the Delirium Mirror Timer for # seconds | explicit.2323782229 | first roll | Numeric | Use the variable roll. | 3 seconds exact |
| 60 | The first # unearthed Runic Monsters will be Rare Monsters in Map | explicit.3963944561 | first roll | Presence only | Verify the amount on the listing. | Offline |
| 61 | Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Ignited Ground | explicit.2626360934 | No roll | Skipped | A single Chilled Ground ID cannot require the listed surfaces. | Offline |
| 62 | Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Shocked Ground | explicit.2626360934 | No roll | Skipped | A single Chilled Ground ID cannot require the listed surfaces. | Offline |
| 63 | Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Ignited and Chilled Ground | explicit.2626360934 | No roll | Skipped | A single Chilled Ground ID cannot require the listed surfaces. | Offline |
| 64 | Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Shocked and Chilled Ground | explicit.2626360934 | No roll | Skipped | A single Chilled Ground ID cannot require the listed surfaces. | Offline |
| 65 | Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Ignited and Shocked Ground | explicit.2626360934 | No roll | Skipped | A single Chilled Ground ID cannot require the listed surfaces. | Offline |
| 66 | Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Ignited, Shocked, and Chilled Ground | explicit.2626360934 | No roll | Skipped | A single Chilled Ground ID cannot require the listed surfaces. | Offline |
| 67 | Wind Skills which can be boosted by Elemental Ground Surfaces have #% chance to count as being boosted by Shocked Ground | explicit.1555892157 | first roll (tag 0) | Skipped | An Ignited Ground roll cannot distinguish the requested ground effects. | Offline |
| 68 | Wind Skills which can be boosted by Elemental Ground Surfaces have #% chance to count as being boosted by Chilled Ground | explicit.1555892157 | first roll (tag 0) | Skipped | An Ignited Ground roll cannot distinguish the requested ground effects. | Offline |
| 69 | Wind Skills which can be boosted by Elemental Ground Surfaces have: #% chance to count as being boosted by Ignited Ground, #% chance to count as being boosted by Shocked Ground | explicit.1555892157 | average of 2 (tag 0) | Skipped | An Ignited Ground roll cannot distinguish the requested ground effects. | Offline |
| 70 | Wind Skills which can be boosted by Elemental Ground Surfaces have: #% chance to count as being boosted by Ignited Ground, #% chance to count as being boosted by Chilled Ground | explicit.1555892157 | average of 2 (tag 0) | Skipped | An Ignited Ground roll cannot distinguish the requested ground effects. | Offline |
| 71 | Wind Skills which can be boosted by Elemental Ground Surfaces have: #% chance to count as being boosted by Shocked Ground, #% chance to count as being boosted by Chilled Ground | explicit.1555892157 | average of 2 (tag 0) | Skipped | An Ignited Ground roll cannot distinguish the requested ground effects. | Offline |
| 72 | Wind Skills which can be boosted by Elemental Ground Surfaces have: #% chance to count as being boosted by Ignited Ground, #% chance to count as being boosted by Shocked Ground, #% chance to count as being boosted by Chilled Ground | explicit.1555892157 | first roll (tag 0) | Skipped | An Ignited Ground roll cannot distinguish the requested ground effects. | Offline |
| 73 | You can only Socket # Emerald Jewel in this item | explicit.853326030 | first roll (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 74 | You can only Socket # Sapphire Jewel in this item | explicit.853326030 | first roll (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 75 | You can only Socket # Emerald Jewels in this item | explicit.853326030 | first roll (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 76 | You can only Socket # Sapphire Jewels in this item | explicit.853326030 | first roll (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 77 | You can only Socket # Ruby and # Emerald Jewel in this item | explicit.853326030 | average of 2 (tag 1) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 78 | You can only Socket # Ruby and # Sapphire Jewel in this item | explicit.853326030 | average of 2 (tag 1) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 79 | You can only Socket # Ruby and # Emerald Jewels in this item | explicit.853326030 | average of 2 (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 80 | You can only Socket # Ruby and # Sapphire Jewels in this item | explicit.853326030 | average of 2 (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 81 | You can only Socket # Emerald and # Sapphire Jewel in this item | explicit.853326030 | average of 2 (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 82 | You can only Socket # Emerald and # Sapphire Jewels in this item | explicit.853326030 | average of 2 (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 83 | You can only Socket # Ruby, # Emerald, and # Sapphire Jewel in this item | explicit.853326030 | first roll (tag 1) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 84 | You can only Socket # Ruby, # Emerald, and # Sapphire Jewels in this item | explicit.853326030 | first roll (tag 0) | Skipped | The Ruby-only ID cannot require these colours or their separate counts. | Empty |
| 85 | #% of your current Energy Shield is added to your Armour for determining your Physical Damage Reduction from Armour | explicit.3322550838 | first roll | Presence only | Verify the amount on the listing. | Offline |
