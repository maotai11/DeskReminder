param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
  [int]$ProbeLeadSec = 120,
  [int]$ResumeLatencyThresholdSec = 30,
  [int]$TimeoutSec = 600,
  [switch]$AutoHibernate,
  [switch]$RequireManualToast,
  [switch]$TemplateOnly,
  [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"

function Add-Result {
  param([System.Collections.ArrayList]$List, [string]$Name, [bool]$Pass, [string]$Detail)
  [void]$List.Add([PSCustomObject]@{ name = $Name; pass = $Pass; detail = $Detail })
}

function Read-Jsonl([string]$filePath) {
  $items = @()
  if (-not (Test-Path $filePath)) { return $items }
  foreach ($line in (Get-Content -Path $filePath)) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    try { $items += ($line | ConvertFrom-Json) } catch {}
  }
  return $items
}

$results = [System.Collections.ArrayList]::new()
$reportDir = Join-Path $ProjectRoot "reports"
New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
$logFile = Join-Path $reportDir "hibernate-real-e2e.jsonl"
if (Test-Path $logFile) { Remove-Item $logFile -Force }

if ($TemplateOnly) {
  $report = [PSCustomObject]@{
    generatedAt = (Get-Date).ToString("o")
    projectRoot = $ProjectRoot
    probeLeadSec = $ProbeLeadSec
    resumeLatencyThresholdSec = $ResumeLatencyThresholdSec
    requireManualToast = [bool]$RequireManualToast
    overallPass = $false
    checks = @(
      [PSCustomObject]@{
        name = "real_hibernate_validation_pending"
        pass = $false
        detail = "Template report only. Run without -TemplateOnly on target machine."
      }
    )
  }

  $json = $report | ConvertTo-Json -Depth 8
  if ($OutFile -ne "") {
    $outDir = Split-Path -Parent $OutFile
    if ($outDir) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
    $json | Set-Content -Path $OutFile -Encoding UTF8
  }
  Write-Output $json
  exit 0
}

$exe = Get-ChildItem -Path (Join-Path $ProjectRoot "release\win-unpacked") -Filter "*.exe" -File -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) {
  Add-Result -List $results -Name "packaged_exe_found" -Pass $false -Detail "please run npm run package:win first"
  $overall = $false
} else {
  Add-Result -List $results -Name "packaged_exe_found" -Pass $true -Detail $exe.FullName

  $env:DESKREMINDER_E2E_LOG = $logFile
  $args = @("--e2e-hibernate-probe", "--e2e-probe-lead-sec=$ProbeLeadSec")
  $proc = Start-Process -FilePath $exe.FullName -ArgumentList $args -PassThru
  Add-Result -List $results -Name "process_started" -Pass $true -Detail "PID=$($proc.Id)"

  $probeReady = $false
  $probeDeadline = (Get-Date).AddSeconds(60)
  while ((Get-Date) -lt $probeDeadline) {
    Start-Sleep -Seconds 2
    $items = Read-Jsonl $logFile
    if ($items | Where-Object { $_.event -eq 'hibernate_probe_ready' }) {
      $probeReady = $true
      break
    }
  }
  Add-Result -List $results -Name "probe_ready" -Pass $probeReady -Detail ($(if ($probeReady) { "probe task scheduled" } else { "probe not ready in time" }))

  if ($probeReady) {
    if ($AutoHibernate) {
      Add-Result -List $results -Name "hibernate_trigger_mode" -Pass $true -Detail "auto shutdown /h"
      shutdown /h
    } else {
      Add-Result -List $results -Name "hibernate_trigger_mode" -Pass $true -Detail "manual"
      Write-Host "請現在手動讓系統進入休眠/睡眠，恢復後腳本會繼續驗證。"
      Write-Host "建議等待至少 60 秒再喚醒。"
      Read-Host "完成後按 Enter 繼續監測"
    }

    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    $resumeSeen = $false
    $reminderSeen = $false
    $manualToastSeen = $false
    $resumeTs = $null
    $reminderTs = $null

    while ((Get-Date) -lt $deadline) {
      Start-Sleep -Seconds 2
      $items = Read-Jsonl $logFile

      $resumeEvent = $items | Where-Object { $_.event -eq 'power_resume' } | Select-Object -Last 1
      if ($resumeEvent) {
        $resumeSeen = $true
        if (-not $resumeTs) { $resumeTs = [datetime]$resumeEvent.ts }
      }

      $reminderEvent = $items | Where-Object { $_.event -eq 'reminder_fired' } | Select-Object -Last 1
      if ($reminderEvent) {
        $reminderSeen = $true
        if (-not $reminderTs) { $reminderTs = [datetime]$reminderEvent.ts }
      }

      if ($RequireManualToast) {
        $manualToast = $items | Where-Object { $_.event -eq 'toast_action' -and $_.source -eq 'os_toast' } | Select-Object -Last 1
        if ($manualToast) { $manualToastSeen = $true }
      }

      if ($resumeSeen -and $reminderSeen -and ((-not $RequireManualToast) -or $manualToastSeen)) {
        break
      }
    }

    Add-Result -List $results -Name "resume_event_seen" -Pass $resumeSeen -Detail "power_resume in log"
    Add-Result -List $results -Name "reminder_event_seen" -Pass $reminderSeen -Detail "reminder_fired in log"

    if ($resumeSeen -and $reminderSeen -and $resumeTs -and $reminderTs) {
      $latencySec = [math]::Round((($reminderTs - $resumeTs).TotalSeconds), 2)
      $latencyPass = $latencySec -le $ResumeLatencyThresholdSec
      Add-Result -List $results -Name "resume_to_reminder_latency" -Pass $latencyPass -Detail "${latencySec}s <= ${ResumeLatencyThresholdSec}s"
    } else {
      Add-Result -List $results -Name "resume_to_reminder_latency" -Pass $false -Detail "insufficient events"
    }

    if ($RequireManualToast) {
      Add-Result -List $results -Name "manual_toast_action_seen" -Pass $manualToastSeen -Detail "source=os_toast"
    }
  }

  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
  $overall = -not ($results | Where-Object { -not $_.pass })
}

$report = [PSCustomObject]@{
  generatedAt = (Get-Date).ToString("o")
  projectRoot = $ProjectRoot
  probeLeadSec = $ProbeLeadSec
  resumeLatencyThresholdSec = $ResumeLatencyThresholdSec
  requireManualToast = [bool]$RequireManualToast
  overallPass = $overall
  checks = $results
}

$json = $report | ConvertTo-Json -Depth 8
if ($OutFile -ne "") {
  $outDir = Split-Path -Parent $OutFile
  if ($outDir) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
  $json | Set-Content -Path $OutFile -Encoding UTF8
}
Write-Output $json
