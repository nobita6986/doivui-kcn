param(
    [string]$ServerUrl = "https://live.hrpartner.vn",
    [string]$OutputApk = ""
)

$ErrorActionPreference = "Stop"

$ProjectRoot = $PSScriptRoot
$MainActivity = Join-Path $ProjectRoot "app\src\main\java\com\hrpartner\xuongsoikinh\MainActivity.java"
$BuiltApk = Join-Path $ProjectRoot "app\build\outputs\apk\release\app-release.apk"
if ([string]::IsNullOrWhiteSpace($OutputApk)) {
    $OutputApk = Join-Path (Split-Path $ProjectRoot -Parent) "dist\DoVuiKCN-Mobile-Android.apk"
}

$GradleBat = "C:\Users\Admin\.gradle\wrapper\dists\gradle-9.3.1-bin\23ovyewtku6u96viwx3xl3oks\gradle-9.3.1\bin\gradle.bat"
$SdkDir = "C:\Users\Admin\AppData\Local\Android\Sdk"
$ApksignerBat = Join-Path $SdkDir "build-tools\36.1.0\apksigner.bat"

if (-not (Test-Path $GradleBat)) {
    throw "Gradle 9.3.1 not found at $GradleBat"
}
if (-not (Test-Path $ApksignerBat)) {
    throw "apksigner.bat not found at $ApksignerBat"
}
if (-not (Test-Path $MainActivity)) {
    throw "MainActivity.java not found at $MainActivity"
}

$CleanUrl = $ServerUrl.Trim().TrimEnd('/')
if ([string]::IsNullOrWhiteSpace($CleanUrl) -or ($CleanUrl -notmatch '^https?://')) {
    throw "Invalid -ServerUrl '$ServerUrl'. Expected an http:// or https:// URL."
}

if ([string]::IsNullOrWhiteSpace($env:ANDROID_HOME) -and (Test-Path $SdkDir)) {
    $env:ANDROID_HOME = $SdkDir
}

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$OriginalContent = [System.IO.File]::ReadAllText($MainActivity, $Utf8NoBom)
$Patched = $false
$Pattern = 'private static final String DEFAULT_SERVER_URL = "[^"]*";'
$JavaEscapedUrl = $CleanUrl.Replace('\', '\\').Replace('"', '\"')
$Replacement = "private static final String DEFAULT_SERVER_URL = `"$JavaEscapedUrl`";"

if ($OriginalContent -notmatch $Pattern) {
    throw "Could not locate DEFAULT_SERVER_URL constant in MainActivity.java"
}

try {
    $UpdatedContent = [System.Text.RegularExpressions.Regex]::Replace($OriginalContent, $Pattern, $Replacement, 1)
    if ($UpdatedContent -ne $OriginalContent) {
        Write-Host "Temporarily setting DEFAULT_SERVER_URL = $CleanUrl" -ForegroundColor Cyan
        [System.IO.File]::WriteAllText($MainActivity, $UpdatedContent, $Utf8NoBom)
        $Patched = $true
    } else {
        Write-Host "Building with DEFAULT_SERVER_URL = $CleanUrl" -ForegroundColor Cyan
    }

    Push-Location $ProjectRoot
    try {
        & $GradleBat assembleRelease --no-daemon
        if ($LASTEXITCODE -ne 0) {
            throw "Gradle assembleRelease failed with exit code $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
} finally {
    if ($Patched) {
        Write-Host "Restoring original MainActivity.java" -ForegroundColor DarkGray
        [System.IO.File]::WriteAllText($MainActivity, $OriginalContent, $Utf8NoBom)
    }
}

if (-not (Test-Path $BuiltApk)) {
    throw "Built APK not found at $BuiltApk"
}

$DistDir = Split-Path $OutputApk -Parent
if (-not (Test-Path $DistDir)) {
    New-Item -ItemType Directory -Path $DistDir -Force | Out-Null
}

Copy-Item -Path $BuiltApk -Destination $OutputApk -Force

Write-Host "Verifying APK signature with apksigner..." -ForegroundColor Cyan
& $ApksignerBat verify --print-certs $OutputApk
if ($LASTEXITCODE -ne 0) {
    throw "apksigner verify failed with exit code $LASTEXITCODE"
}

$ApkInfo = Get-Item $OutputApk
Write-Host ("SUCCESS: {0} ({1:N0} bytes)" -f $ApkInfo.FullName, $ApkInfo.Length) -ForegroundColor Green
