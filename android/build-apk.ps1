# Builds Alek Weather as an Android APK.
#
#   powershell -ExecutionPolicy Bypass -File android\build-apk.ps1            # debug
#   powershell -ExecutionPolicy Bypass -File android\build-apk.ps1 -Release   # signed
#   ... -Release -Play    # Play Store bundle (.aab): no self-updater
#   ... -Wear             # also the Wear OS app (AlekWeather-wear[-debug].apk)
#
# -Release needs android\keystore.properties (gitignored).

param([switch]$Release, [switch]$Play, [switch]$Wear)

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
# github: the sideloaded APK with the self-updater. play: the Play build without it.
$store = if ($Play) { 'play' } else { 'github' }
$storeTask = (Get-Culture).TextInfo.ToTitleCase($store)

if ($Release -and -not (Test-Path (Join-Path $android 'keystore.properties'))) {
    throw 'keystore.properties missing; -Release would produce an unsigned APK.'
}

$tasks = @(if ($Play) { ":app:bundle$storeTask$variant" } else { ":app:assemble$storeTask$variant" })
if ($Wear) { $tasks += ":wear:assemble$variant" }

Write-Host "==> Building (gradle, $store $flavour$(if ($Wear) { ' + wear' }))" -ForegroundColor Cyan
Push-Location $android
try {
    & $gradle --no-daemon @tasks
    if ($LASTEXITCODE -ne 0) { throw "gradle $($tasks -join ' ') failed ($LASTEXITCODE)" }
} finally { Pop-Location }

if ($Play) {
    $built = Join-Path $android "app\build\outputs\bundle\$store$variant\app-$store-$flavour.aab"
    $out = Join-Path $root "AlekWeather-play$(if (-not $Release) { '-debug' }).aab"
} else {
    $built = Join-Path $android "app\build\outputs\apk\$store\$flavour\app-$store-$flavour.apk"
    $out = if ($Release) { Join-Path $root 'AlekWeather.apk' }
           else { Join-Path $root 'AlekWeather-debug.apk' }
}
Copy-Item -Force $built $out

if ($Wear) {
    $wearApk = Join-Path $android "wear\build\outputs\apk\$flavour\wear-$flavour.apk"
    $wearOut = Join-Path $root "AlekWeather-wear$(if (-not $Release) { '-debug' }).apk"
    Copy-Item -Force $wearApk $wearOut
    Write-Host "==> Wear: $wearOut" -ForegroundColor Green
}

$size = [math]::Round((Get-Item $out).Length / 1MB, 2)
Write-Host ''
Write-Host "==> Done: $out ($size MB)" -ForegroundColor Green
