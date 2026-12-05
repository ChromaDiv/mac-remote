# Builds Desk Remote for Windows (x64): the tray app with the input helper built in, a Node
# runtime, the bundled agent with its WebRTC library, and the phone app (for local mode).
#
#   windows\build.ps1 [-Version 1.2.0]
#
# Runs on Windows with the .NET SDK and Node.js. Output: windows\build\DeskRemote\ and
# windows\build\DeskRemote-windows-x64.zip
param([string]$Version = "0.0.0-dev")
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$NodeVersion = if ($env:NODE_VERSION) { $env:NODE_VERSION } else { "22.23.5" }
$Root = Split-Path -Parent $PSScriptRoot
$Build = Join-Path $PSScriptRoot "build"
$App = Join-Path $Build "DeskRemote"
$Cache = Join-Path $Build "cache"

if (Test-Path $App) { Remove-Item -Recurse -Force $App }
New-Item -ItemType Directory -Force -Path $App, $Cache | Out-Null

# Strip any pre-release suffix for the assembly version (1.2.0-ci -> 1.2.0).
$AsmVersion = ($Version -split "-")[0]
if ($AsmVersion -notmatch '^\d+\.\d+\.\d+$') { $AsmVersion = "0.0.0" }

Write-Host "==> C#: tray app with the input helper built in"
dotnet build "$PSScriptRoot\DeskRemote\DeskRemote.csproj" -c Release -nologo -v minimal "-p:Version=$AsmVersion" "-p:InformationalVersion=$Version"
if ($LASTEXITCODE -ne 0) { throw "dotnet build failed" }
$Bin = Join-Path $PSScriptRoot "DeskRemote\bin\Release\net48"
Copy-Item "$Bin\*" $App -Recurse -Exclude "*.pdb", "*.xml"

Write-Host "==> Agent bundle"
Push-Location (Join-Path $Root "agent")
npm run build:js | Out-Null
if ($LASTEXITCODE -ne 0) { throw "agent build failed" }
Pop-Location
$AgentDir = Join-Path $App "agent"
New-Item -ItemType Directory -Force -Path $AgentDir | Out-Null
Copy-Item (Join-Path $Root "agent\dist\agent.js") $AgentDir
$DcVersion = (Get-Content (Join-Path $Root "agent\package.json") | ConvertFrom-Json).dependencies."node-datachannel"
Set-Content -Path (Join-Path $AgentDir "package.json") -Value '{"name":"desk-remote-agent","private":true,"type":"module"}'
Push-Location $AgentDir
npm install --no-save --no-audit --no-fund --omit=dev --os=win32 --cpu=x64 "node-datachannel@$DcVersion" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "npm install node-datachannel failed" }
Pop-Location
if (-not (Test-Path (Join-Path $AgentDir "node_modules\@node-datachannel\win32-x64\package.json")) -and
    -not (Get-ChildItem -Recurse -Filter "*.node" (Join-Path $AgentDir "node_modules\node-datachannel") -ErrorAction SilentlyContinue)) {
  throw "node-datachannel for win32-x64 is missing"
}

Write-Host "==> Phone app (local mode)"
$WebOut = Join-Path $Root "web\out"
if (-not (Test-Path (Join-Path $WebOut "index.html"))) {
  Push-Location (Join-Path $Root "web"); npm run build | Out-Null; Pop-Location
}
Copy-Item $WebOut (Join-Path $App "web") -Recurse

Write-Host "==> Node $NodeVersion (x64)"
$NodeZip = "node-v$NodeVersion-win-x64.zip"
$NodeZipPath = Join-Path $Cache $NodeZip
if (-not (Test-Path $NodeZipPath)) {
  Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/$NodeZip" -OutFile $NodeZipPath
}
# Verify against the official checksums.
$Sums = (Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt" -UseBasicParsing).Content
$Expected = ($Sums -split "`n" | Where-Object { $_ -match " $([regex]::Escape($NodeZip))$" }) -replace '\s.*$', ''
$Actual = (Get-FileHash $NodeZipPath -Algorithm SHA256).Hash.ToLower()
if (-not $Expected -or $Expected.Trim().ToLower() -ne $Actual) { throw "Node checksum mismatch" }
$NodeTmp = Join-Path $Cache "node-extract"
if (Test-Path $NodeTmp) { Remove-Item -Recurse -Force $NodeTmp }
Expand-Archive $NodeZipPath $NodeTmp
New-Item -ItemType Directory -Force -Path (Join-Path $App "node") | Out-Null
Copy-Item (Join-Path $NodeTmp "node-v$NodeVersion-win-x64\node.exe") (Join-Path $App "node\node.exe")
Copy-Item (Join-Path $NodeTmp "node-v$NodeVersion-win-x64\LICENSE") (Join-Path $App "node\LICENSE")
Remove-Item -Recurse -Force $NodeTmp

Write-Host "==> Licenses"
Copy-Item (Join-Path $Root "LICENSE") $App -ErrorAction SilentlyContinue
Copy-Item (Join-Path $Root "web\THIRD_PARTY_NOTICES.md") $App -ErrorAction SilentlyContinue

Write-Host "==> Zip"
$Zip = Join-Path $Build "DeskRemote-windows-x64.zip"
if (Test-Path $Zip) { Remove-Item -Force $Zip }
Compress-Archive -Path "$App\*" -DestinationPath $Zip -CompressionLevel Optimal
Write-Host "Built $Zip ($([math]::Round((Get-Item $Zip).Length / 1MB, 1)) MB)"
