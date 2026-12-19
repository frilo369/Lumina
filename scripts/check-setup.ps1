# Build once, check the packaged files, then exercise the release on an isolated profile.
param([string]$Axe, [string]$ExistingSha256)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
$prior = $env:PYTHONPATH
try {
    $options = @('--dist')
    if ($Axe) { $options += @('--axe', (Resolve-Path -LiteralPath $Axe).Path) }
    if (Test-Path 'test-results/qa-lib/playwright') {
        $env:PYTHONPATH = (Resolve-Path 'test-results/qa-lib').Path + ';' + $prior
    }
    $digest = $ExistingSha256
    if (!$digest) {
        pnpm run setup | ForEach-Object {
            Write-Host $_
            if ($_ -match '^\s*SHA-256\s+([0-9a-f]{64})\s*$') { $digest = $Matches[1] }
        }
        if ($LASTEXITCODE -or !$digest) { throw 'Setup build failed or missing SHA-256' }
    }
    python scripts/verify-setup.py --sha256 $digest --write-sum
    if ($LASTEXITCODE) { throw 'Setup verification failed' }
    python scripts/check-price-desk.py @options
    if ($LASTEXITCODE) { throw 'Release price desk test failed' }
    pwsh -File scripts/smoke-windows.ps1 -Mode upgrade
    if ($LASTEXITCODE) { throw 'Upgrade smoke test failed' }
} finally {
    $env:PYTHONPATH = $prior
    Pop-Location
}
