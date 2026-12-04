# Factorio Mod Manager - Windows Build Script
# Run this on a Windows machine with Rust + Node.js installed

# Prerequisites check
Write-Host "Checking prerequisites..." -ForegroundColor Cyan

$rustOk = $null -ne (Get-Command "cargo" -ErrorAction SilentlyContinue)
$nodeOk = $null -ne (Get-Command "node" -ErrorAction SilentlyContinue)
$pnpmOk = $null -ne (Get-Command "pnpm" -ErrorAction SilentlyContinue)

if (-not $rustOk) {
    Write-Host "ERROR: Rust not found. Install from https://rustup.rs/" -ForegroundColor Red
    exit 1
}
if (-not $nodeOk) {
    Write-Host "ERROR: Node.js not found. Install from https://nodejs.org/" -ForegroundColor Red
    exit 1
}
if (-not $pnpmOk) {
    Write-Host "Installing pnpm..." -ForegroundColor Yellow
    npm install -g pnpm
}

Write-Host "All prerequisites OK" -ForegroundColor Green

# Install dependencies
Write-Host "`nInstalling dependencies..." -ForegroundColor Cyan
pnpm install

# Build
Write-Host "`nBuilding Factorio Mod Manager for Windows..." -ForegroundColor Cyan
pnpm tauri build

Write-Host "`nBuild complete!" -ForegroundColor Green
Write-Host "Installer location:" -ForegroundColor Cyan
Get-ChildItem "src-tauri\target\release\bundle" -Recurse -Include "*.msi","*.exe" | 
    Where-Object { $_.Name -notlike "factorio-mod-manager.exe" } |
    ForEach-Object { Write-Host "  $($_.FullName)" -ForegroundColor White }
