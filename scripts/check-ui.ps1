# Run the dashboard and HUD fixtures in headless Edge against a temporary Vite server.
param([int]$Port = 5198, [string]$Axe, [switch]$Bench, [switch]$Extended)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
$prior = $env:PYTHONPATH
$server = $null
try {
    if (Test-Path 'test-results/qa-lib/playwright') {
        $env:PYTHONPATH = (Resolve-Path 'test-results/qa-lib').Path + ';' + $prior
    }
    $options = @('--port', "$Port")
    if ($Axe) { $options += @('--axe', (Resolve-Path -LiteralPath $Axe).Path) }
    $server = Start-Process -FilePath (Get-Command node).Source -WindowStyle Hidden -PassThru -ArgumentList @(
        'node_modules/vite/bin/vite.js', '--strictPort', '--host', '127.0.0.1', '--port', "$Port"
    )
    $ready = $false
    for ($i = 0; $i -lt 50; $i++) {
        Start-Sleep -Milliseconds 200
        if ($server.HasExited) { throw "Vite exited. Check port $Port and node_modules." }
        try {
            $ready = (Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/" -TimeoutSec 2).StatusCode -eq 200
            if ($ready) { break }
        } catch { continue }
    }
    if (!$ready -or $server.HasExited) { throw 'Vite did not start.' }
    foreach ($script in @('scripts/check-price-desk.py', 'scripts/check-layout.py',
            'scripts/check-desktop-overview.py', 'scripts/check-secondary-workspaces.py',
            'scripts/check-support-workspaces.py', 'scripts/check-hud-workspace.py',
            'scripts/check-currency-hud.py', 'scripts/check-economy-board.py',
            'scripts/check-economy-observed-history.py', 'scripts/check-exchange-graphics.py')) {
        python $script @options
        if ($LASTEXITCODE) { throw "$script failed" }
    }
    python scripts/check-economy-web.py --port $Port
    if ($LASTEXITCODE) { throw 'PoE Ninja workspace check failed' }
    if ($Extended) {
        python scripts/check-economy-ad-cosmetics.py
        if ($LASTEXITCODE) { throw 'PoE Ninja embedded page check failed' }
        python scripts/check-guide-planner-ui.py @options --guide-only
        if ($LASTEXITCODE) { throw 'Field Guide keyboard and layout check failed' }
        $checks = @('craft-studio', 'craft-simulator', 'craft-decision', 'craft-emulator',
            'price-anointment', 'inspector-state', 'guide-reward-notice', 'loot-highlight')
        if ($Axe) { $checks += 'craft-catalog' }
        else { Write-Warning 'Supply -Axe to include the craft catalog check.' }
        foreach ($check in $checks) {
            $extra = @('--port', "$Port")
            if ($check -in 'craft-simulator', 'craft-decision', 'price-anointment', 'loot-highlight', 'craft-catalog') {
                $extra = $options
            }
            python "scripts/check-$check.py" @extra
            if ($LASTEXITCODE) { throw "$check failed" }
        }
    }
    if ($Bench) {
        python scripts/check-price-desk.py --port $Port --bench
        if ($LASTEXITCODE) { throw 'Price desk benchmark failed' }
    }
} finally {
    if ($server -and !$server.HasExited) { Stop-Process -Id $server.Id }
    $env:PYTHONPATH = $prior
    Pop-Location
}
