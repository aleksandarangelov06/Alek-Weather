# Builds Alek Weather as an Android APK.
#
#   powershell -ExecutionPolicy Bypass -File android\build-apk.ps1            # debug
#   powershell -ExecutionPolicy Bypass -File android\build-apk.ps1 -Release   # signed
#
# -Release needs android\keystore.properties (gitignored).

param([switch]$Release)

$ErrorActionPreference = 'Stop'

$tools   = Join-Path $env:USERPROFILE 'android-tools'
$root    = Split-Path -Parent $PSScriptRoot
$android = $PSScriptRoot
$assets  = Join-Path $android 'app\src\main\assets'

# Keep this file pure ASCII: PowerShell 5.1 reads a BOM-less .ps1 as ANSI.
$jdk = Get-ChildItem (Join-Path $tools 'jdk') -Directory -Filter 'jdk-17*' -ErrorAction SilentlyContinue |
       Sort-Object Name | Select-Object -Last 1
if (-not $jdk) { throw "No JDK 17 under $tools\jdk - see android/README.md for the toolchain setup." }
$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = Join-Path $tools 'sdk'
$gradle           = Join-Path $tools 'gradle-8.7\bin\gradle.bat'

Write-Host '==> Building web app (vite build)' -ForegroundColor Cyan
Push-Location $root
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "vite build failed ($LASTEXITCODE)" }
} finally { Pop-Location }

Write-Host '==> Copying dist/ into APK assets' -ForegroundColor Cyan
if (Test-Path $assets) { Remove-Item -Recurse -Force $assets }
New-Item -ItemType Directory -Force -Path $assets | Out-Null
Copy-Item -Recurse -Force (Join-Path $root 'dist\*') $assets

$variant = if ($Release) { 'Release' } else { 'Debug' }
$flavour = $variant.ToLower()

if ($Release -and -not (Test-Path (Join-Path $android 'keystore.properties'))) {
    throw 'keystore.properties missing; -Release would produce an unsigned APK.'
}

Write-Host "==> Assembling APK (gradle, $flavour)" -ForegroundColor Cyan
Push-Location $android
try {
    & $gradle --no-daemon ":app:assemble$variant"
    if ($LASTEXITCODE -ne 0) { throw "gradle assemble$variant failed ($LASTEXITCODE)" }
} finally { Pop-Location }

$apk = Join-Path $android "app\build\outputs\apk\$flavour\app-$flavour.apk"
$out = if ($Release) { Join-Path $root 'AlekWeather.apk' }
       else { Join-Path $root 'AlekWeather-debug.apk' }
Copy-Item -Force $apk $out

$size = [math]::Round((Get-Item $out).Length / 1MB, 2)
Write-Host ''
Write-Host "==> Done: $out ($size MB)" -ForegroundColor Green
