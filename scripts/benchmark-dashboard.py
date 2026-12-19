"""Repeatable local-only timing of Lumina workbook market-table and chart rendering."""
import argparse
import json
import re
from statistics import median
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5198")
    args = parser.parse_args()
    endpoint = urlparse(args.url)
    if endpoint.scheme != "http" or endpoint.hostname not in {"127.0.0.1", "localhost"}:
        parser.error("use a loopback Vite development URL only")
    with sync_playwright() as browser:
        edge = browser.chromium.launch(channel="msedge", headless=True)
        original = {
            "/src/ui.ts": ("shortTime", "significantAmount", "utcHour"),
            "/src/item-insight-lines.ts": ("snapshotFormatter",),
            "/src/exchange-graphics.ts": ("chartDateAxis", "chartTimeAxis"),
            "/src/market-valuation.ts": (r"rateFormatters\[maximumFractionDigits\]",),
        }

        def attach(page, uncached):
            def network(route):
                req = urlparse(route.request.url)
                if req.netloc != endpoint.netloc:
                    return route.abort()
                if not uncached or req.path not in original:
                    return route.continue_()
                response = route.fetch()
                # Benchmark-only path: retain production render functions and
                # parameters, but allocate the original Intl objects each call.
                body = response.text()
                for variable in original[req.path]:
                    body, matches = re.subn(variable + r"\s*\?\?=\s*", "", body, count=1)
                    if matches != 1:
                        raise RuntimeError(f"Uncached benchmark hook missing: {req.path} ({variable})")
                headers = {key: value for key, value in response.headers.items()
                           if key not in {"content-length", "content-encoding", "etag"}}
                route.fulfill(status=response.status, headers=headers, body=body)
            page.route("**/*", network)
            page.goto(args.url)
            page.evaluate(fixture)

        fixture = """async () => {
          const { renderEconomyMarketTable } = await import('/src/economy-market-board.ts')
          const { createExchangeGraphics, renderGraphicsChartSvg } = await import('/src/exchange-graphics.ts')
          const now = Date.UTC(2026, 11, 18, 12)
          Date.now = () => now
          const league = 'Offline speed fixture'
          const quotes = Array.from({length: 600}, (_, i) => ({
            id: 'fixture-' + i, name: 'Fixture currency ' + i, price: i + 1,
            volume: i * 100, trend_pair: 'Exalted Orb', trend: [-0.5, -1, 0, 1, 0.9]
          }))
          const ctx = {
            league, market: undefined, snapshots: [{ league, category: 'Currency',
              primary_name: 'Exalted Orb', quotes, observed_at: now }],
            categories: [{name:'Currency', label:'Currency', items:quotes.map(q=>q.name)}],
            pins: [], base: 'Exalted Orb'
          }
          const settings = createExchangeGraphics('Exalted Orb')
          const series = Array.from({length: 5}, (_, index) => ({
            name: 'Fixture ' + index, color:'#666666', hidden: false, sourceKind:'ggg',
            provenance:'offline fixture', cadence:3600000,
            points:Array.from({length:48}, (_, i)=>({ t:now - (47-i)*3600000, rawValue: i+1,
              pctChange:i*100,label:'offline test' })),
            stats:{start:1,current:48,low:1,high:48,avg:24.5,changePct:4700,spreadPct:4700}
          }))
          const board = () => renderEconomyMarketTable(ctx, '', '')
          const chart = () => renderGraphicsChartSvg(series, settings)
          window.dashboardRenders = { market_table_60: board, exchange_chart_180: chart }
          window.dashboardTrial = (key, loops) => {
            const render = window.dashboardRenders[key]
            const start = performance.now()
            let size = 0
            for (let i = 0; i < loops; i++) size += render().length
            if (!size) throw new Error('missing fixture output')
            return +(performance.now() - start).toFixed(2)
          }
        }"""
        original_page = edge.new_page()
        optimized_page = edge.new_page()
        attach(original_page, True)
        attach(optimized_page, False)
        result = {}
        for key, loops in {"market_table_60": 60, "exchange_chart_180": 180}.items():
            a = original_page.evaluate("(key) => window.dashboardRenders[key]()", key)
            b = optimized_page.evaluate("(key) => window.dashboardRenders[key]()", key)
            if a != b:
                raise RuntimeError(f"Markup changed for {key}; comparison is invalid")
            timings = {"uncached": [], "optimized": []}
            pages = [(original_page, "uncached"), (optimized_page, "optimized")]
            for page, _ in pages:
                page.evaluate("([key,loops]) => window.dashboardTrial(key,loops)", [key, 10])
            for round_idx in range(7):
                for page, role in (pages if round_idx % 2 == 0 else list(reversed(pages))):
                    measurement = page.evaluate("([key,loops]) => window.dashboardTrial(key,loops)", [key, loops])
                    timings[role].append(measurement)
            result[key] = {"markup_identical": True, "markup_size": len(a),
                           **{role: {"median_ms": median(trials), "trials_ms": trials}
                              for role, trials in timings.items()}}
        print(json.dumps(result, indent=2))



if __name__ == "__main__":
    main()
