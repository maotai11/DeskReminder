param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
  [switch]$BuildPackage,
  [switch]$AutoSimulate,
  [int]$TimeoutSec = 60,
  [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"

function Add-Result {
  param(
    [System.Collections.ArrayList]$List,
    [string]$Name,
    [bool]$Pass,
    [string]$Detail
  )
  [void]$List.Add([PSCustomObject]@{ name = $Name; pass = $Pass; detail = $Detail })
}

$results = [System.Collections.ArrayList]::new()
$reportDir = Join-Path $ProjectRoot "reports"
New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
$e2eLog = Join-Path $reportDir "packaged-e2e-toast-actions.jsonl"
if (Test-Path $e2eLog) { Remove-Item $e2eLog -Force }

Push-Location $ProjectRoot
try {
  if ($BuildPackage) {
    npm run package:win | Out-Host
  }

  $unpackedDir = Join-Path $ProjectRoot "release\win-unpacked"
  $exe = Get-ChildItem -Path $unpackedDir -Filter "*.exe" -File -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $exe) {
    Add-Result -List $results -Name "packaged_exe_found" -Pass $false -Detail "No exe found in $unpackedDir"
    throw "packaged exe not found"
  }

  Add-Result -List $results -Name "packaged_exe_found" -Pass $true -Detail $exe.FullName

  $installer = Get-ChildItem -Path (Join-Path $ProjectRoot "release") -Filter "*.exe" -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notlike "*win-unpacked*" } | Select-Object -First 1
  Add-Result -List $results -Name "installer_artifact_found" -Pass ([bool]$installer) -Detail ($(if ($installer) { $installer.FullName } else { "installer exe not found" }))

  $args = @("--e2e-toast")
  if ($AutoSimulate) {
    $args += "--e2e-auto-action=complete"
  }

  $env:DESKREMINDER_E2E_LOG = $e2eLog
  $proc = Start-Process -FilePath $exe.FullName -ArgumentList $args -PassThru
  Add-Result -List $results -Name "packaged_process_started" -Pass $true -Detail "PID=$($proc.Id)"

  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  $actionSeen = $false
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    if (Test-Path $e2eLog) {
      $content = Get-Content -Path $e2eLog -Raw
      if ($content -match 'toast_action') {
        $actionSeen = $true
        break
      }
    }
  }

  Add-Result -List $results -Name "toast_action_observed" -Pass $actionSeen -Detail ($(if ($actionSeen) { "toast_action event logged" } else { "no toast_action observed within timeout" }))

  if (-not $proc.HasExited) {
    Stop-Process -Id $proc.Id -Force
  }
  Add-Result -List $results -Name "packaged_process_stopped" -Pass $true -Detail "stopped"
}
catch {
  Add-Result -List $results -Name "script_exception" -Pass $false -Detail $_.Exception.Message
}
finally {
  Pop-Location
}

$overall = -not ($results | Where-Object { -not $_.pass })
$report = [PSCustomObject]@{
  generatedAt = (Get-Date).ToString("o")
  projectRoot = $ProjectRoot
  autoSimulate = [bool]$AutoSimulate
  overallPass = $overall
  checks = $results
}

$json = $report | ConvertTo-Json -Depth 6
if ($OutFile -ne "") {
  $outDir = Split-Path -Parent $OutFile
  if ($outDir) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
  $json | Set-Content -Path $OutFile -Encoding UTF8
}
Write-Output $json
