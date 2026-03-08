param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
  [int]$Cycles = 8,
  [int]$CycleMs = 5000,
  [int]$TimeoutSec = 180,
  [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"

function Add-Result {
  param([System.Collections.ArrayList]$List, [string]$Name, [bool]$Pass, [string]$Detail)
  [void]$List.Add([PSCustomObject]@{ name = $Name; pass = $Pass; detail = $Detail })
}

$results = [System.Collections.ArrayList]::new()
$reportDir = Join-Path $ProjectRoot "reports"
New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
$logFile = Join-Path $reportDir "sleep-stress-e2e.jsonl"
if (Test-Path $logFile) { Remove-Item $logFile -Force }

$exe = Get-ChildItem -Path (Join-Path $ProjectRoot "release\win-unpacked") -Filter "*.exe" -File -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) {
  Add-Result -List $results -Name "packaged_exe_found" -Pass $false -Detail "please run npm run package:win first"
} else {
  Add-Result -List $results -Name "packaged_exe_found" -Pass $true -Detail $exe.FullName
  $env:DESKREMINDER_E2E_LOG = $logFile
  $args = @("--e2e-sleep-stress", "--e2e-cycles=$Cycles", "--e2e-cycle-ms=$CycleMs")
  $proc = Start-Process -FilePath $exe.FullName -ArgumentList $args -PassThru
  Add-Result -List $results -Name "process_started" -Pass $true -Detail "PID=$($proc.Id)"

  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  $complete = $false
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    if (Test-Path $logFile) {
      $raw = Get-Content -Path $logFile -Raw
      if ($raw -match 'sleep_stress_complete') {
        $complete = $true
        break
      }
    }
  }

  Add-Result -List $results -Name "sleep_stress_complete_event" -Pass $complete -Detail ($(if ($complete) { "complete event found" } else { "timeout" }))

  $cycleCount = 0
  $resumeCount = 0
  if (Test-Path $logFile) {
    $txt = Get-Content -Path $logFile -Raw
    $cycleCount = ([regex]::Matches($txt, '"event":"sleep_cycle"')).Count
    $resumeCount = ([regex]::Matches($txt, '"event":"power_resume"')).Count
  }
  Add-Result -List $results -Name "sleep_cycle_count_ok" -Pass ($cycleCount -ge $Cycles) -Detail "observed=$cycleCount expected>=$Cycles"
  Add-Result -List $results -Name "resume_count_ok" -Pass ($resumeCount -ge $Cycles) -Detail "observed=$resumeCount expected>=$Cycles"

  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
}

$overall = -not ($results | Where-Object { -not $_.pass })
$report = [PSCustomObject]@{
  generatedAt = (Get-Date).ToString("o")
  projectRoot = $ProjectRoot
  cycles = $Cycles
  cycleMs = $CycleMs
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
