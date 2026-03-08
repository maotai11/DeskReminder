param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
  [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"

function New-CheckResult {
  param(
    [string]$Name,
    [bool]$Pass,
    [string]$Detail
  )

  [PSCustomObject]@{
    name = $Name
    pass = $Pass
    detail = $Detail
  }
}

$results = @()

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$results += New-CheckResult -Name "node_installed" -Pass ([bool]$nodeCmd) -Detail ($(if ($nodeCmd) { node -v } else { "node not found" }))

$distMain = Join-Path $ProjectRoot "dist/main/main.js"
$results += New-CheckResult -Name "dist_main_exists" -Pass (Test-Path $distMain) -Detail $distMain

$distRenderer = Join-Path $ProjectRoot "dist/renderer/index.html"
$results += New-CheckResult -Name "dist_renderer_exists" -Pass (Test-Path $distRenderer) -Detail $distRenderer

$dataDir = Join-Path $ProjectRoot "data"
$writable = $true
try {
  New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
  $probe = Join-Path $dataDir ".probe"
  "ok" | Set-Content -Path $probe -Encoding UTF8
  Remove-Item $probe -Force
} catch {
  $writable = $false
}
$results += New-CheckResult -Name "portable_data_writable" -Pass $writable -Detail $dataDir

$settingsFile = Join-Path $dataDir "settings.json"
$results += New-CheckResult -Name "settings_file_present_or_creatable" -Pass ((Test-Path $settingsFile) -or $writable) -Detail $settingsFile

$packagedExe = Get-ChildItem -Path (Join-Path $ProjectRoot "release\\win-unpacked") -Filter "*.exe" -File -ErrorAction SilentlyContinue | Select-Object -First 1
$results += New-CheckResult -Name "packaged_exe_exists" -Pass ([bool]$packagedExe) -Detail ($(if ($packagedExe) { $packagedExe.FullName } else { "not found" }))

$installerExe = Get-ChildItem -Path (Join-Path $ProjectRoot "release") -Filter "*.exe" -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notlike "*Setup*.blockmap" } | Select-Object -First 1
$results += New-CheckResult -Name "installer_or_portable_exists" -Pass ([bool]$installerExe) -Detail ($(if ($installerExe) { $installerExe.FullName } else { "not found" }))

$e2eReport = Join-Path $ProjectRoot "reports\\packaged-e2e-report.json"
$e2ePass = $false
if (Test-Path $e2eReport) {
  try {
    $e2eJson = Get-Content -Path $e2eReport -Raw | ConvertFrom-Json
    $e2ePass = [bool]$e2eJson.overallPass
  } catch {
    $e2ePass = $false
  }
}
$results += New-CheckResult -Name "packaged_e2e_report_pass" -Pass $e2ePass -Detail $e2eReport

$sleepReport = Join-Path $ProjectRoot "reports\\sleep-stress-report.json"
$sleepPass = $false
if (Test-Path $sleepReport) {
  try {
    $sleepJson = Get-Content -Path $sleepReport -Raw | ConvertFrom-Json
    $sleepPass = [bool]$sleepJson.overallPass
  } catch {
    $sleepPass = $false
  }
}
$results += New-CheckResult -Name "sleep_stress_report_pass" -Pass $sleepPass -Detail $sleepReport

$manualReport = Join-Path $ProjectRoot "reports\\manual-toast-validation-report.json"
$results += New-CheckResult -Name "manual_toast_report_present" -Pass (Test-Path $manualReport) -Detail $manualReport

$hibernateReport = Join-Path $ProjectRoot "reports\\hibernate-real-report.json"
$results += New-CheckResult -Name "hibernate_real_report_present" -Pass (Test-Path $hibernateReport) -Detail $hibernateReport

$allPass = -not ($results | Where-Object { -not $_.pass })
$report = [PSCustomObject]@{
  generatedAt = (Get-Date).ToString("o")
  projectRoot = $ProjectRoot
  overallPass = $allPass
  checks = $results
}

$json = $report | ConvertTo-Json -Depth 6

if ($OutFile -ne "") {
  $outDir = Split-Path -Parent $OutFile
  if ($outDir) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
  $json | Set-Content -Path $OutFile -Encoding UTF8
}

Write-Output $json
