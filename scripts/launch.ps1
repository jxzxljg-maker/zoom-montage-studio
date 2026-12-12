$ErrorActionPreference = "SilentlyContinue"
$root = Split-Path -Parent $PSScriptRoot
$py = Join-Path $root "backend\.venv\Scripts\python.exe"
$backendDir = Join-Path $root "backend"

# Start backend silently if port 8765 is not listening
$bPort = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue
if (-not $bPort) {
    Start-Process -FilePath $py -ArgumentList "main.py" -WorkingDirectory $backendDir -WindowStyle Hidden
}

# Start frontend silently if port 5173 is not listening
$fPort = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
if (-not $fPort) {
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c pnpm dev:web" -WorkingDirectory $root -WindowStyle Hidden
}

# Wait until both ports are ready (up to ~12 seconds)
for ($i = 0; $i -lt 36; $i++) {
    Start-Sleep -Milliseconds 350
    $okB = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue
    $okF = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
    if ($okB -and $okF) { break }
}

# Open in clean standalone Edge App Window (falls back to default browser)
$edgeCandidates = @(
    (Join-Path $env:ProgramFiles "Microsoft\Edge\Application\msedge.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Microsoft\Edge\Application\msedge.exe")
)
$edge = $edgeCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

if ($edge) {
    Start-Process -FilePath $edge -ArgumentList "--app=http://localhost:5173"
} else {
    Start-Process "http://localhost:5173"
}
