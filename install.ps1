# ---------- Couchwave installer for Windows ----------
# In PowerShell:  irm https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.ps1 | iex
# Installs Node.js, yt-dlp and ffmpeg if they're missing (with winget), downloads the newest Couchwave release
# into your Couchwave folder, starts it with the PC, lets friends on your home network in, and starts it.
# Run it again to update: config.json and data\ are kept. Optional: $env:COUCHWAVE_DIR (where to install),
# $env:COUCHWAVE_PORT (the port for a new install; otherwise the first free one from 3000), $env:COUCHWAVE_NO_BROWSER (don't open a browser at the end),
# $env:COUCHWAVE_COUNT_ME (yes or no: the answer to the one question a new install asks, see docs/INSTALL.md#counting-servers).

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Url = 'https://raw.githubusercontent.com/Hoyle95/couchwave/main/install.ps1'
$Dir = if ($env:COUCHWAVE_DIR) { $env:COUCHWAVE_DIR } else { Join-Path $HOME 'Couchwave' }
$Task = if ($env:COUCHWAVE_TASK) { $env:COUCHWAVE_TASK } else { 'Couchwave' }
$User = if ($env:COUCHWAVE_FOR) { $env:COUCHWAVE_FOR } else { $env:USERNAME }

function Step($text) { Write-Host ''; Write-Host "==> $text" -ForegroundColor Cyan }
function Has($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Refresh-Path {
  $all = @($env:Path -split ';') + ([Environment]::GetEnvironmentVariable('Path', 'Machine') -split ';') + ([Environment]::GetEnvironmentVariable('Path', 'User') -split ';')
  $env:Path = ($all | Where-Object { $_ } | Select-Object -Unique) -join ';'
}
function Port {
  try { $p = (Get-Content (Join-Path $Dir 'config.json') -Raw | ConvertFrom-Json).port } catch { $p = $null }
  if ($null -ne $p) {
    $n = 0.0
    $number = [double]::TryParse("$p", [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$n)
    if ($number -and $n -eq [math]::Floor($n) -and $n -ge 1 -and $n -le 65535) { return [int]$n }
    return 3000
  }
  if ($env:COUCHWAVE_PORT -and -not (Test-Path (Join-Path $Dir 'config.json'))) { return [int]$env:COUCHWAVE_PORT }
  return 3000
}
function Free($port) {
  node -e "const s = require('net').createServer(); s.once('error', () => process.exit(1)); s.listen($port, () => s.close(() => process.exit(0)))" 2>$null
  return $LASTEXITCODE -eq 0
}
function IsCouchwave($port) {
  try {
    $body = (Invoke-WebRequest "http://localhost:$port/manifest.json" -UseBasicParsing -TimeoutSec 2).Content
    if ($body -is [byte[]]) { $body = [Text.Encoding]::UTF8.GetString($body) }
    return ($body | ConvertFrom-Json).name -eq 'Couchwave'
  } catch { return $false }
}

if ($env:COUCHWAVE_PORT -and -not (Test-Path (Join-Path $Dir 'config.json')) -and
  -not ($env:COUCHWAVE_PORT -match '^[0-9]{1,5}$' -and [int]$env:COUCHWAVE_PORT -ge 1 -and [int]$env:COUCHWAVE_PORT -le 65535)) {
  throw "COUCHWAVE_PORT should be a number from 1 to 65535, not '$env:COUCHWAVE_PORT'. Nothing was changed."
}

# ---------- One question, for a new install only (no answer, like with no window to ask in, means no) ----------
if (-not $env:COUCHWAVE_COUNT_ME -and -not (Test-Path (Join-Path $Dir 'config.json')) -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
  Step 'One question before we start'
  Write-Host "  May Couchwave count this server? Once a day it would send Couchwave's maker its Couchwave version,"
  Write-Host "  operating system, CPU type and whether it's in Docker, so we know how many servers are out there."
  Write-Host '  Nothing about you, your room or your friends, and no IP address is kept. You can change your mind'
  Write-Host '  any time with "countMe" in config.json. More: https://github.com/Hoyle95/couchwave/blob/main/docs/INSTALL.md#counting-servers'
  while (-not $env:COUCHWAVE_COUNT_ME) {
    $answer = Read-Host '  Count this server? Type y or n'
    if ($answer -match '^\s*(y|yes)\s*$') { $env:COUCHWAVE_COUNT_ME = 'yes' }
    elseif ($answer -match '^\s*(n|no)\s*$') { $env:COUCHWAVE_COUNT_ME = 'no' }
  }
}
$CountMe = $env:COUCHWAVE_COUNT_ME -match '^y'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host 'Couchwave needs administrator rights once, to start with the PC and let friends on your network in.'
  Write-Host 'Windows will ask; the install carries on in a new window.'
  $quoted = { param($s) "'" + ("$s" -replace "'", "''") + "'" }
  $again = "`$env:COUCHWAVE_DIR=$(& $quoted $Dir); `$env:COUCHWAVE_FOR=$(& $quoted $User); `$env:COUCHWAVE_PORT=$(& $quoted $env:COUCHWAVE_PORT); `$env:COUCHWAVE_COUNT_ME=$(& $quoted $env:COUCHWAVE_COUNT_ME); irm $(& $quoted $Url) | iex"
  Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit', '-Command', $again
  return
}

Step 'Checking for Node.js, yt-dlp and ffmpeg'
Refresh-Path
function NodeOk { (Has node) -and ([int](((node --version) -replace '^v', '').Split('.')[0]) -ge 22) }
$needed = @()
if (-not (NodeOk)) { $needed += 'OpenJS.NodeJS.LTS' }
if (-not (Has yt-dlp)) { $needed += 'yt-dlp.yt-dlp' }
function Install-Tool($id) {
  if (-not (Has winget)) { throw "winget isn't on this PC. Install 'App Installer' from the Microsoft Store, then run this again." }
  Write-Host "  installing $id"
  winget install --exact --id $id --silent --accept-source-agreements --accept-package-agreements --disable-interactivity | Out-Null
  Refresh-Path
}
foreach ($id in $needed) { Install-Tool $id }
if (-not (Has ffmpeg)) { Install-Tool 'Gyan.FFmpeg' }
foreach ($tool in 'node', 'yt-dlp', 'ffmpeg') {
  if (-not (Has $tool)) { throw "$tool still can't be found after installing it. Restart the PC, then run this again." }
}
if (-not (NodeOk)) { throw "Couchwave needs Node.js 22 or newer, and this PC still finds $(node --version) first ($((Get-Command node).Source)). Uninstall the old Node.js, then run this again." }
Write-Host "  Node.js $(node --version), yt-dlp $(yt-dlp --version)"

Step 'Downloading the newest Couchwave'
$headers = @{ 'User-Agent' = 'Couchwave installer' }
if ($env:GITHUB_TOKEN) { $headers.Authorization = "Bearer $env:GITHUB_TOKEN" }
$releases = Invoke-RestMethod 'https://api.github.com/repos/Hoyle95/couchwave/releases?per_page=10' -Headers $headers
$release = $releases | Where-Object { -not $_.draft } | Select-Object -First 1
$asset = $release.assets | Where-Object { $_.name -like 'couchwave-*.zip' } | Select-Object -First 1
if (-not $asset) { throw "Couldn't find the Couchwave download on GitHub. Try again in a few minutes." }
if ("$($asset.digest)" -notmatch '^sha256:([0-9a-f]{64})$') { throw "GitHub gave no checksum to check the Couchwave download against, so it wasn't installed. Try again in a few minutes." }
$sum = $Matches[1].ToLower()
$zip = Join-Path $env:TEMP $asset.name
Invoke-WebRequest $asset.browser_download_url -OutFile $zip -UseBasicParsing
if ((Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne $sum) {
  Remove-Item $zip -Force
  throw "The Couchwave download doesn't match its checksum, so it wasn't installed. Try again in a few minutes."
}
Write-Host "  $($release.tag_name)"

if (Test-Path (Join-Path $Dir 'server.js')) {
  Step "Stopping the Couchwave in $Dir, to update it"
  # Asked the way node server.js --stop asks, so none of the folder's code runs with administrator rights
  $requests = Join-Path $Dir 'data\requests'
  if ((IsCouchwave (Port)) -and (Test-Path $requests) -and (Select-String -Path (Join-Path $Dir 'server.js') -Pattern "'--stop'" -SimpleMatch -Quiet)) {
    $ask = Join-Path $requests ("{0}-install" -f [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    [IO.File]::WriteAllText("$ask.tmp", '{"stop":true}')
    Move-Item "$ask.tmp" "$ask.json" -Force
    for ($i = 0; $i -lt 50 -and -not (Test-Path "$ask.reply"); $i++) { Start-Sleep -Milliseconds 200 }
    Remove-Item "$ask.json", "$ask.reply" -Force -ErrorAction SilentlyContinue
  }
  Stop-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  if (IsCouchwave (Port)) {
    # Only this Couchwave: the start.cmd (or node --watch) above the server named in data\running.json
    try { $id = [int](Get-Content (Join-Path $Dir 'data\running.json') -Raw | ConvertFrom-Json).pid } catch { $id = 0 }
    $top = $null
    for ($up = 0; $id -and $up -lt 4; $up++) {
      $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id"
      if (-not $p -or $p.Name -notin 'node.exe', 'cmd.exe') { break }
      $top = $p
      if ($p.Name -eq 'cmd.exe') { break }
      $id = $p.ParentProcessId
    }
    if ($top) { taskkill /PID $top.ProcessId /T /F | Out-Null }
    Start-Sleep -Seconds 2
  }
}

Step "Installing it in $Dir"
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
Expand-Archive -Path $zip -DestinationPath $Dir -Force
Remove-Item $zip -Force
$config = Join-Path $Dir 'config.json'
if (-not (Test-Path $config)) {
  $port = Port
  if (-not $env:COUCHWAVE_PORT) {
    while (-not (Free $port) -and $port -lt 3100) { $port++ }
    if ($port -ne 3000) { Write-Host "  port 3000 is already used by something else, so Couchwave gets port $port" }
  }
  $password = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 12 | ForEach-Object { [char]$_ })
  [ordered]@{ password = $password; port = $port; countMe = [bool]$CountMe } | ConvertTo-Json | Set-Content $config -Encoding ascii
}

Step 'Letting friends on your home network in'
$port = Port
Get-NetFirewallRule -DisplayName $Task -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $Task -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private | Out-Null
Write-Host "  port $port, on networks Windows calls private"

Step 'Starting Couchwave, and with the PC from now on'
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c start.cmd' -WorkingDirectory $Dir
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $User -LogonType S4U
Register-ScheduledTask -TaskName $Task -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $Task
$port = Port
$up = $false
for ($i = 0; $i -lt 60 -and -not $up; $i++) { if (IsCouchwave $port) { $up = $true } else { Start-Sleep -Seconds 1 } }
$password = try { (Get-Content $config -Raw | ConvertFrom-Json).password } catch { '' }
$ips = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
  Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
  ForEach-Object { $_.IPv4Address.IPAddress } | Where-Object { $_ -and $_ -notlike '169.254.*' } | Select-Object -Unique

Write-Host ''
if ($up) { Write-Host 'Couchwave is running!' -ForegroundColor Green }
elseif (-not (Free $port)) {
  Write-Host "Couchwave is installed, but port $port is used by another program, so it can't start." -ForegroundColor Yellow
  Write-Host "  Pick another port: change ""port"" in $config, then run this line again."
}
else { Write-Host "Couchwave is installed, but it hasn't started yet. If it doesn't, the reason is in $Dir\data\server.log" -ForegroundColor Yellow }
Write-Host "  Open it:          http://localhost:$port"
foreach ($ip in $ips) { Write-Host "  Friends at home:  http://${ip}:$port" }
if ($password) { Write-Host "  Room password:    $password   (in $config)" }
Write-Host "  It starts with the PC. To stop it, double-click stop.cmd in $Dir."
if (Test-Path (Join-Path $Dir 'update.cmd')) { Write-Host "  To update later, double-click update.cmd in $Dir (or run this line again)." }
else { Write-Host '  Run the same line again any time to update.' }
Write-Host '  To let friends in from the internet, see'
Write-Host '  https://github.com/Hoyle95/couchwave/blob/main/docs/INSTALL.md#letting-friends-in'
if ($up -and -not $env:COUCHWAVE_NO_BROWSER) { try { Start-Process "http://localhost:$port" } catch {} }
