$ErrorActionPreference = 'Stop'

$hasPnpm = [bool](Get-Command pnpm -ErrorAction SilentlyContinue)

function Invoke-Check([string]$Command, [string[]]$Arguments) {
    if ($Command -eq 'pnpm' -and -not $hasPnpm) {
        & corepack pnpm @Arguments
    } else {
        & $Command @Arguments
    }
    if ($LASTEXITCODE -ne 0) { throw "$Command $Arguments failed with exit code $LASTEXITCODE." }
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    Invoke-Check pnpm @('check')
    Invoke-Check pnpm @('test')
    Invoke-Check pnpm @('catalog')
    Invoke-Check pnpm @('pob:stage')
    Invoke-Check python @('scripts/audit-data.py')
    Invoke-Check python @('scripts/build-price-bases.py', '--check')
    Invoke-Check cargo @('fmt', '--manifest-path', 'src-tauri/Cargo.toml', '--check')
    Invoke-Check cargo @('test', '--locked', '--manifest-path', 'src-tauri/Cargo.toml')
    Invoke-Check cargo @('clippy', '--locked', '--all-targets', '--manifest-path', 'src-tauri/Cargo.toml', '--', '-D', 'warnings')
    Invoke-Check cargo @('fmt', '--manifest-path', 'installer/Cargo.toml', '--check')
    Invoke-Check cargo @('test', '--locked', '--manifest-path', 'installer/Cargo.toml')
    Invoke-Check cargo @('clippy', '--locked', '--all-targets', '--manifest-path', 'installer/Cargo.toml', '--', '-D', 'warnings')
} finally {
    Pop-Location
}
