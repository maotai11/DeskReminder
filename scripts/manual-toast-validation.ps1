param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
  [int]$TimeoutSec = 180,
  [switch]$TemplateOnly,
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
$logFile = Join-Path $reportDir "manual-toast-validation.jsonl"
if (Test-Path $logFile) { Remove-Item $logFile -Force }

if ($TemplateOnly) {
  $report = [PSCustomObject]@{
    generatedAt = (Get-Date).ToString("o")
    projectRoot = $ProjectRoot
    overallPass = $false
    checks = @(
      [PSCustomObject]@{
        name = "manual_toast_validation_pending"
        pass = $false
        detail = "Template report only. Run without -TemplateOnly on a clean machine and click toast action."
      }
    )
  }

  $json = $report | ConvertTo-Json -Depth 6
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
} else {
  Add-Result -List $results -Name "packaged_exe_found" -Pass $true -Detail $exe.FullName
  $env:DESKREMINDER_E2E_LOG = $logFile
  $proc = Start-Process -FilePath $exe.FullName -ArgumentList @("--e2e-toast") -PassThru
  Add-Result -List $results -Name "process_started" -Pass $true -Detail "PID=$($proc.Id)"

  Write-Host "請在 $TimeoutSec 秒內點擊 Windows 通知按鈕（完成/延後10分鐘/打開編輯）。"
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  $observed = $false
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    if (Test-Path $logFile) {
      $text = Get-Content -Path $logFile -Raw
      if ($text -match '"event":"toast_action"' -and $text -match '"source":"os_toast"') {
        $observed = $true
        break
      }
    }
  }

  Add-Result -List $results -Name "manual_toast_action_observed" -Pass $observed -Detail ($(if ($observed) { "os_toast action logged" } else { "timeout without os_toast action" }))
  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
}

$overall = -not ($results | Where-Object { -not $_.pass })
$report = [PSCustomObject]@{
  generatedAt = (Get-Date).ToString("o")
  projectRoot = $ProjectRoot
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
