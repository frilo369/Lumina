# A single opt-in public search, two pages of listings and one completed Exchange hour.
param([switch]$TradeOnly, [switch]$ExaltedBounds)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $options = @()
    if ($ExaltedBounds) { $options += '--bounded' }
    $fixture = pnpm exec tsx --import ./tests/support/assets.mjs scripts/live-price-fixture.ts @options
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the built-in query.' }
    $env:LUMINA_QA_QUERY = ($fixture | Select-Object -Last 1)
    $filter = if ($TradeOnly) { 'trade::tests::live_price_fixture' } else { 'live_price_fixture' }
    $report = cargo test --locked --manifest-path src-tauri/Cargo.toml --bin lumina $filter -- --ignored --nocapture --test-threads=1
    $status = $LASTEXITCODE
    $report | Where-Object { $_ -notmatch 'LUMINA_(SAMPLE|MARKET) ' } | Write-Output
    $sample = $report | Select-String -Pattern 'LUMINA_SAMPLE (\{.*\})'
    if ($sample) {
        New-Item -ItemType Directory -Force test-results | Out-Null
        $filename = if ($ExaltedBounds) { 'test-results/live-bounded.json' } else { 'test-results/live-amounts.json' }
        [IO.File]::WriteAllText((Join-Path (Get-Location) $filename), $sample.Matches[0].Groups[1].Value)
        $market = $report | Select-String -Pattern 'LUMINA_MARKET (\{.*\})'
        $files = $options + @($filename)
        if ($market) {
            [IO.File]::WriteAllText((Join-Path (Get-Location) 'test-results/live-exchange.json'), $market.Matches[0].Groups[1].Value)
            $files += 'test-results/live-exchange.json'
        }
        pnpm exec tsx --import ./tests/support/assets.mjs scripts/live-price-fixture.ts @files
        if ($LASTEXITCODE -ne 0) { throw 'Median cross-check failed.' }
    }
    if ($status -ne 0 -or !$sample) { throw 'Live pricing verification incomplete. See the result above.' }
} finally {
    Remove-Item Env:LUMINA_QA_QUERY -ErrorAction SilentlyContinue
    Pop-Location
}
