# Repeatable Windows smoke test for Lumina using a disposable WebView2 and data profile.
param(
    [ValidateSet('all', 'clean', 'upgrade')][string]$Mode = 'all',
    [switch]$KeepProfile
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'src-tauri\target\release\lumina.exe'

if (Get-Process -Name 'PathOfExile*' -ErrorAction SilentlyContinue) {
    throw 'Keep Path of Exile 2 closed while running the Lumina Windows smoke test.'
}
if (Get-Process -Name 'lumina' -ErrorAction SilentlyContinue) {
    throw 'Close running Lumina instances before starting the smoke test.'
}
if (-not (Test-Path $exe)) {
    throw "Lumina binary not found at $exe. Run pnpm build and cargo build --locked --release --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml first."
}
if (-not (Test-Path (Join-Path $root 'dist\index.html'))) {
    throw 'Frontend dist/ is missing. Run pnpm build (or corepack pnpm build) first.'
}

$scratch = Join-Path ([System.IO.Path]::GetTempPath()) ("lumina-smoke-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + "-" + $PID)
New-Item -ItemType Directory -Path $scratch -Force | Out-Null
Write-Host "Lumina Windows smoke test (release, mode=$Mode)"
Write-Host "Disposable profile: $scratch"

$exitCode = 0
try {
    & node (Join-Path $PSScriptRoot 'smoke-windows.mjs') $exe $scratch $Mode
    $exitCode = $LASTEXITCODE
} finally {
    Get-Process -Name 'lumina' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    if ($exitCode -eq 0 -and -not $KeepProfile) {
        Start-Sleep -Milliseconds 300
        Remove-Item -Path $scratch -Recurse -Force -ErrorAction SilentlyContinue
    } elseif ($exitCode -ne 0) {
        Write-Host "Preserved failed smoke profile at: $scratch"
    }
}
if ($exitCode -ne 0) { exit $exitCode }
