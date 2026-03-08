$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "src/renderer"
$dst = Join-Path $root "dist/renderer"
New-Item -ItemType Directory -Path $dst -Force | Out-Null
Copy-Item (Join-Path $src "index.html") $dst -Force
Copy-Item (Join-Path $src "styles.css") $dst -Force
