# Repeatable Windows smoke test for Lumina using a disposable WebView2 and data profile.
param(
    [ValidateSet('all', 'clean', 'upgrade', 'editor', 'numbers', 'economy-live', 'solved-live', 'solved-auth', 'solved-restart', 'craft-live')][string]$Mode = 'all',
    [switch]$KeepProfile,
    [string]$Executable
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$exe = if ($Executable) { $Executable } else { Join-Path $root 'src-tauri\target\release\lumina.exe' }

if ($Mode -in @('all', 'clean', 'numbers') -and (Get-Process -Name 'PathOfExile*' -ErrorAction SilentlyContinue)) {
    throw 'Keep Path of Exile 2 closed while running the Lumina Windows smoke test.'
}
if ($Mode -in @('all', 'clean', 'numbers') -and (Get-CimInstance Win32_Process -Filter "Name = 'lumina.exe'" |
        Where-Object CommandLine -NotMatch '(?:^|\s)--pob-(?:worker|session)(?:\s|$)')) {
    throw 'Close running Lumina instances before starting the smoke test.'
}
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    throw "Lumina binary not found at $exe. Run pnpm build and cargo build --locked --release --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml first."
}
$exe = (Resolve-Path -LiteralPath $exe).ProviderPath

$tempRoot = (Resolve-Path -LiteralPath ([System.IO.Path]::GetTempPath())).ProviderPath
$scratch = Join-Path $tempRoot ("lumina-smoke-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
Write-Host "Lumina Windows smoke test (release, mode=$Mode)"
Write-Host "Disposable profile: $scratch"

$exitCode = 1
try {
    & node (Join-Path $PSScriptRoot 'smoke-windows.mjs') $exe $scratch $Mode
    $exitCode = $LASTEXITCODE
} finally {
    if ($exitCode -eq 0 -and -not $KeepProfile) {
        Start-Sleep -Milliseconds 300
        $profile = Get-Item -LiteralPath $scratch
        if ($profile.FullName -eq $scratch -and -not ($profile.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
        }
    } elseif ($exitCode -ne 0) {
        Write-Host "Preserved failed smoke profile at: $scratch"
    }
}
if ($exitCode -ne 0) { exit $exitCode }
