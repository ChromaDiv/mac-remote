# Desk Remote installer for Windows.
#
#   Install or update (PowerShell):  irm https://mac-remote.macremote-signal.workers.dev/install.ps1 | iex
#   Uninstall:                       $env:DESKREMOTE_UNINSTALL=1; irm https://mac-remote.macremote-signal.workers.dev/install.ps1 | iex
#
# Downloads the latest release from https://github.com/ChromaDiv/mac-remote/releases, checks it
# against the published SHA-256 checksums, puts Desk Remote in %LOCALAPPDATA%\Programs\Desk Remote,
# adds it to the Start menu and to sign-in, and opens it. No admin rights needed.
& {
  $ErrorActionPreference = "Stop"
  $ProgressPreference = "SilentlyContinue"
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $Repo = "ChromaDiv/mac-remote"
  $Zip = "DeskRemote-windows-x64.zip"
  $Dir = Join-Path $env:LOCALAPPDATA "Programs\Desk Remote"
  $Data = Join-Path $env:LOCALAPPDATA "DeskRemote"
  $StartMenu = Join-Path ([Environment]::GetFolderPath("Programs")) "Desk Remote.lnk"
  $RunKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"

  function Stop-DeskRemote {
    Get-Process DeskRemote -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    # The agent's Node runtime from this install folder.
    Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($Dir, [StringComparison]::OrdinalIgnoreCase) } |
      Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
  }

  if ($env:DESKREMOTE_UNINSTALL) {
    Remove-Item Env:\DESKREMOTE_UNINSTALL
    Write-Host "Uninstalling Desk Remote..."
    Stop-DeskRemote
    Remove-Item -Recurse -Force $Dir -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force $Data -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force (Join-Path $env:USERPROFILE ".config\mac-remote") -ErrorAction SilentlyContinue
    Remove-Item -Force $StartMenu -ErrorAction SilentlyContinue
    Remove-ItemProperty -Path $RunKey -Name "Desk Remote" -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force "HKCU:\Software\DeskRemote" -ErrorAction SilentlyContinue
    Write-Host "Done. You can also remove Desk Remote from your phone's home screen."
    return
  }

  if ([Environment]::OSVersion.Version.Major -lt 10) { throw "Desk Remote needs Windows 10 or 11." }
  if (-not [Environment]::Is64BitOperatingSystem) { throw "Desk Remote needs 64-bit Windows." }

  # Resolve "latest" to one version first, so the app and its checksums come from the same release.
  $Tag = $null
  try {
    $Tag = (Invoke-RestMethod "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "desk-remote-installer" }).tag_name
  } catch { }
  if ($Tag) { $Base = "https://github.com/$Repo/releases/download/$Tag" } else { $Base = "https://github.com/$Repo/releases/latest/download"; $Tag = "latest" }

  $Tmp = Join-Path ([IO.Path]::GetTempPath()) ("desk-remote-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $Tmp | Out-Null
  try {
    Write-Host "Downloading Desk Remote $Tag for Windows..."
    try {
      Invoke-WebRequest "$Base/$Zip" -OutFile (Join-Path $Tmp $Zip) -UseBasicParsing
      Invoke-WebRequest "$Base/SHA256SUMS.txt" -OutFile (Join-Path $Tmp "SHA256SUMS.txt") -UseBasicParsing
    } catch { throw "Download failed. Check your internet connection and try again." }

    $Line = Get-Content (Join-Path $Tmp "SHA256SUMS.txt") | Where-Object { $_ -match "\s\*?$([regex]::Escape($Zip))$" } | Select-Object -First 1
    if (-not $Line) { throw "This release has no Windows download yet." }
    $Expected = ($Line -split '\s+')[0].ToLower()
    $Actual = (Get-FileHash (Join-Path $Tmp $Zip) -Algorithm SHA256).Hash.ToLower()
    if ($Expected -ne $Actual) { throw "The download is corrupted (checksum mismatch). Try again." }

    Write-Host "Installing to $Dir..."
    Stop-DeskRemote
    if (Test-Path $Dir) { Remove-Item -Recurse -Force $Dir }
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    Expand-Archive (Join-Path $Tmp $Zip) $Dir -Force
    Get-ChildItem -Recurse $Dir | Unblock-File -ErrorAction SilentlyContinue
  } finally {
    Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
  }

  $Exe = Join-Path $Dir "DeskRemote.exe"
  if (-not (Test-Path $Exe)) { throw "The download is incomplete. Try again." }

  # Start menu shortcut and start at sign-in.
  $Shell = New-Object -ComObject WScript.Shell
  $Link = $Shell.CreateShortcut($StartMenu)
  $Link.TargetPath = $Exe
  $Link.WorkingDirectory = $Dir
  $Link.Description = "Control this PC from your phone"
  $Link.Save()
  Set-ItemProperty -Path $RunKey -Name "Desk Remote" -Value "`"$Exe`" --background"

  Start-Process $Exe
  Write-Host ""
  Write-Host "Desk Remote is running (look for its icon in the system tray, near the clock)."
  Write-Host "Scan the QR code in the window that opened with your iPhone or Android phone."
  Write-Host "If Windows asks whether Node.js may use the network, choose Allow: that's how your phone connects."
}
