$ErrorActionPreference = "Stop"

$Repo = "psudeep/dev-tool-box"
$AppName = "Dev Toolbox"
$ApiUrl = "https://api.github.com/repos/$Repo/releases/latest"

Write-Host "Checking GitHub Releases ($Repo, Windows)..." -ForegroundColor Cyan

$Headers = @{
  "User-Agent" = "Dev-Toolbox-Installer"
  "Accept"     = "application/vnd.github+json"
}
if ($env:GH_TOKEN) {
  $Headers["Authorization"] = "Bearer $($env:GH_TOKEN)"
}

try {
  $Release = Invoke-RestMethod -Uri $ApiUrl -Headers $Headers
} catch {
  Write-Error "Could not fetch release metadata from $ApiUrl. Ensure a GitHub Release with Windows assets is published."
  exit 1
}

$Version = ($Release.tag_name -replace '^[vV]', '')
$Asset = $Release.assets | Where-Object { $_.name -match '\.exe$' -and $_.name -match 'Setup|x64' } | Select-Object -First 1
if (-not $Asset) {
  $Asset = $Release.assets | Where-Object { $_.name -match '\.exe$' } | Select-Object -First 1
}

if (-not $Asset) {
  Write-Error "No Windows (.exe) installer found in release v$Version. Check https://github.com/$Repo/releases"
  exit 1
}

$TempDir = Join-Path $env:TEMP ("dev-toolbox-install-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null
$InstallerPath = Join-Path $TempDir $Asset.name

try {
  Write-Host "Downloading $($Asset.name) (v$Version)..." -ForegroundColor Cyan
  Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $InstallerPath -UseBasicParsing

  # Close any running instance before upgrading
  Get-Process -Name "Dev Toolbox" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 500

  Write-Host "Installing $AppName v$Version..." -ForegroundColor Cyan
  Start-Process -FilePath $InstallerPath -ArgumentList "/S" -Wait

  $InstalledExe = Join-Path $env:LOCALAPPDATA "Programs\dev-toolbox\Dev Toolbox.exe"
  if (-not (Test-Path $InstalledExe)) {
    $InstalledExe = Join-Path $env:LOCALAPPDATA "Programs\Dev Toolbox\Dev Toolbox.exe"
  }

  Write-Host ""
  Write-Host "✓ $AppName v$Version installed!" -ForegroundColor Green
  Write-Host "  Update anytime via the in-app 'Restart to Update' ticker or by re-running this command."

  if (Test-Path $InstalledExe) {
    Start-Process -FilePath $InstalledExe
  }
} finally {
  if (Test-Path $TempDir) {
    Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
