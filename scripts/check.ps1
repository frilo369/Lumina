$ErrorActionPreference = 'Stop'

function Invoke-Check([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command $Arguments failed with exit code $LASTEXITCODE." }
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    Invoke-Check pnpm @('check')
    Invoke-Check pnpm @('test')
    Invoke-Check pnpm @('catalog')
    Invoke-Check pnpm @('pob:stage')
    Invoke-Check cargo @('fmt', '--manifest-path', 'src-tauri/Cargo.toml', '--check')
    Invoke-Check cargo @('test', '--locked', '--manifest-path', 'src-tauri/Cargo.toml')
    Invoke-Check cargo @('clippy', '--locked', '--all-targets', '--manifest-path', 'src-tauri/Cargo.toml', '--', '-D', 'warnings')
} finally {
    Pop-Location
}
