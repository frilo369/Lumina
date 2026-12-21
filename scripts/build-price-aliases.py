"""Resolve reviewed English EE2 phrases to current Trade templates."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("stats", type=Path, help="EE2 renderer/public/data/en/stats.ndjson")
args = parser.parse_args()
src = Path(__file__).resolve().parents[1] / "src"
rows = json.loads((src / "trade-stats-data.json").read_bytes())["stats"]
templates = {suffix: text for text, suffix, mask, local in rows
             if "e" in mask and not local and text.count("#") == 1 and "|" not in suffix}
literal = {text.casefold() for text, *_ in rows}
options = defaultdict(set)
# Only reviewed one-roll synonyms. Similar phrases for different conditions, multi-roll
# variants, and options with different meanings must not be inferred from a shared hash.
gear = set("""314741699 388617051 4259875040 3417711605 2653955271 818778753
3764198549 4116806996 3841984913 2797971005 3695891184 820939409 1368271171
821021828 3552135623 554145967 1568848828 2023107756 2442647190 3041288981
2267564181 1373370443 2079437353 447757144 212649958""".split())
area = set("""3078574625 2895378479 2017682521 624534143 2778285247 2390685262
2777224821 472809816 3836551197 632698321 2789248444 2624927319 2694800111
4219583418 2975078312 2722831300 2571125745 2388936716 4098286334 2224050171
2504358770 1090596078 3753446846 28208665 937291386 588512487 3049505189
2440265466 3873704640 3815617979 1825943485 1352729973 689816330 4279535856
267210597 3793155082 3550168289 159726667 2065500219 1751584857 2550456553
3732878551 2282052746 1031644647 3979184174 4219853180 3371085671 2433436306
2889272422 1640965354 1210760818 1345835998 1769611692 3350944114 551040294
3465791711 1710200734 664606484""".split())
# These English counts, durations and chances refer to the same indexed effect.
# The reference template has no numeric placeholder. Never manufacture a bound.
effect_only = {
    "presence": set("""3481131474 3810671395 4155166839 356428267 2530234429
300723956 3450276548 3571024603 2875218423 2103621252 2439995214 2931872063
2459521163 3386654651 2380815789 1482706356 3005701891 533542952 3987691524
3322550838""".split()),
    "implicit-presence": set("435806025 3326854490 958696139 4077843608 2163604775 824444452".split()),
    "area-presence": set("1183698646 1109460697 2852112245 181823691 2323782229 3963944561".split()),
}
gear_presence = set("1967051901 3423006863 1434716233 664024640 3868118796 1980802737".split())
area_presence = set("""1827854662 2396719220 2734787892 1653625239 231864447
2839545956 120737942 3762913035 4104094246""".split())
presence = gear_presence | area_presence
variants = defaultdict(set)
by_id = {suffix: text for text, suffix, mask, local in rows if "e" in mask and not local}
origin_codes = {"implicit": "i", "enchant": "n", "rune": "r", "sanctum": "s"}
for line in args.stats.read_text(encoding="utf8").splitlines():
    stat = json.loads(line)
    trade = stat.get("trade") or {}
    origins = trade.get("ids") or {}
    ids = origins.get("explicit") or []
    if trade.get("option") or trade.get("inverted"):
        continue
    for mode, numbers in effect_only.items():
        pool, code = ("implicit", "i") if mode == "implicit-presence" else ("explicit", "e")
        targets = origins.get(pool, [])
        if len(targets) != 1:
            continue
        suffix = targets[0].split(".", 1)[1]
        if suffix.removeprefix("stat_") not in numbers:
            continue
        template = stat["ref"]
        if "#" in template or not any(name == template and ident == suffix and code in mask
                                      and not local for name, ident, mask, local in rows):
            continue
        for matcher in stat["matchers"]:
            text = matcher["string"].strip()
            if text.count("#") == 1 and not matcher.get("negate") and "value" not in matcher:
                # A live exact 3 second search matched the timer on every row,
                # despite the stat directory spelling this as a fixed 1 second.
                kind = "area-duration" if suffix == "stat_2323782229" else mode
                variants[text.casefold()].add((suffix, template, kind, 1))
    if not ids:
        # The non-explicit constant phrases must agree on the same hash across
        # origins and exactly match both the reference and current numeric text.
        suffixes = {stat_id.split(".", 1)[1] for pool in origins for stat_id in origins[pool]}
        if len(suffixes) != 1 or not origins.keys() <= origin_codes.keys():
            continue
        suffix = suffixes.pop()
        template = stat["ref"]
        codes = "".join(sorted(origin_codes[pool] for pool in origins))
        if codes in ("s", "i") and "an additional " in template.lower() and "#" not in template:
            if any(ident == suffix and name == template and not local and mask == codes
                   for name, ident, mask, local in rows):
                for matcher in stat.get("matchers", []):
                    text = matcher["string"].strip()
                    if text.count("#") == 1 and "# additional " in text and text.casefold() not in literal:
                        mode = "relic-presence" if codes == "s" else "implicit-presence"
                        variants[text.casefold()].add((suffix, template, mode, 1))
        if template.count("#") != 1 or not any(
                ident == suffix and name == template and not local and sorted(mask) == list(codes)
                for name, ident, mask, local in rows):
            continue
        for matcher in stat.get("matchers", []):
            text = matcher["string"].strip()
            if (matcher.get("value") == 100 and not matcher.get("negate") and "#" not in text
                    and text.casefold() not in literal and "\n" not in text):
                options[text].add((suffix, template, 100, codes))
        continue
    if len(ids) != 1:
        continue
    suffix = ids[0].removeprefix("explicit.")
    number = suffix.removeprefix("stat_")
    if number in gear | area | presence and suffix in by_id:
        template = by_id[suffix]
        for matcher in stat.get("matchers", []):
            text = matcher["string"].strip()
            if (text.count("#") != 1 or text.casefold() in literal or "\n" in text
                    or "value" in matcher or template.count("#") != int(number not in presence)):
                continue
            # Some upstream "reduced" variants omit negate despite the positive target.
            if ("reduced" in text or "slower" in text) and not matcher.get("negate"):
                continue
            if number in presence and "# additional " not in text:
                continue
            mode = ("area-presence" if number in area_presence else "presence" if number in gear_presence
                    else "area" if number in area else "gear")
            # Both EE2 short forms are marked negative. Trade and live Abyss
            # Tablet lines use a positive increased roll with a fixed 100% cap.
            negate = matcher.get("negate") if number != "664606484" else "reduced" in text
            variants[text.casefold()].add((suffix, template, mode, -1 if negate else 1))
    if suffix not in templates:
        continue
    for matcher in stat.get("matchers", []):
        text = matcher["string"].strip()
        value = matcher.get("value")
        if not isinstance(value, int) or value == 0 or matcher.get("negate"):
            continue
        if "#" in text or "\n" in text or text.casefold() in literal:
            continue
        options[text].add((suffix, templates[suffix], value))
aliases = {text: next(iter(matches)) for text, matches in sorted(options.items()) if len(matches) == 1}
(src / "price-aliases.json").write_text(json.dumps(aliases, indent=2, ensure_ascii=False) + "\n",
                                         encoding="utf8", newline="\n")
print(len(aliases), "fixed-value aliases")
variants = {text: next(iter(matches)) for text, matches in sorted(variants.items()) if len(matches) == 1}
(src / "price-variants.json").write_text(json.dumps(variants, indent=2, ensure_ascii=False) + "\n",
                                          encoding="utf8", newline="\n")
print(len(variants), "one-roll or presence aliases")
