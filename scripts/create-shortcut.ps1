$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath("Desktop")
$lnkName = [string]([char]0x65E0) + [char]0x9650 + [char]0x753B + [char]0x4E2D + [char]0x753B + [char]0x5DE5 + [char]0x4F5C + [char]0x53F0 + ".lnk"
$lnkPath = Join-Path $desktop $lnkName

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($lnkPath)
$sc.TargetPath = Join-Path $root "start.bat"
$sc.WorkingDirectory = $root
$sc.WindowStyle = 7
$sc.Description = "Zoom Montage Studio"
$ico = Join-Path $root "assets\app.ico"
if (Test-Path $ico) {
    $sc.IconLocation = $ico
}
$sc.Save()
Write-Output "Desktop shortcut created: $lnkPath"
