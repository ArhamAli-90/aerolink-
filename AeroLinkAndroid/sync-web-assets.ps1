# Sync AeroLink web portal files into Android app assets
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$destRoot = Join-Path $PSScriptRoot "app\src\main\assets\www"

if (Test-Path $destRoot) {
    Remove-Item -Recurse -Force $destRoot
}
New-Item -ItemType Directory -Path $destRoot -Force | Out-Null

$filesToCopy = @(
    "index.html",
    "admin.html",
    "security.html",
    "tailwind.bundle.css",
    "styles.css",
    "world-clock.css",
    "app-screens.css",
    "app-mobile.css",
    "boot.js",
    "api.js",
    "script.js",
    "world-clock.js",
    "auth-portal.js",
    "booking-core.js",
    "aerolink-app.js",
    "aerolink-search.js",
    "public-site.js",
    "public-site.css",
    "manifest.json"
)

foreach ($file in $filesToCopy) {
    $src = Join-Path $repoRoot $file
    # A missing file would ship a broken app, so stop instead of skipping it.
    if (-not (Test-Path $src)) { throw "Missing web file: $file" }
    Copy-Item -Path $src -Destination (Join-Path $destRoot $file) -Force
}

foreach ($dir in @("frames", "images", "icons")) {
    $srcDir = Join-Path $repoRoot $dir
    if (Test-Path $srcDir) {
        Copy-Item -Path $srcDir -Destination (Join-Path $destRoot $dir) -Recurse -Force
    }
}

$totalFiles = (Get-ChildItem -Recurse -File $destRoot | Measure-Object).Count
$totalBytes = (Get-ChildItem -Recurse -File $destRoot | Measure-Object -Property Length -Sum).Sum
$totalMb = [Math]::Round($totalBytes / 1MB, 2)
Write-Host "Synced $totalFiles files ($totalMb MB) into $destRoot"
