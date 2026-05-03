# ============================================================
# update-ip.ps1 — Auto-update backend IP when WiFi changes
# Run this every time you switch WiFi networks:
#   .\scripts\update-ip.ps1
# ============================================================

Write-Host "`n🔍 Detecting current Wi-Fi IP address..." -ForegroundColor Cyan

# Get the Wi-Fi adapter's IPv4 address (only real IPs, not APIPA 169.254.x.x)
$wifiIp = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias "Wi-Fi" -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "169.254.*" } |
    Select-Object -First 1).IPAddress

if (-not $wifiIp) {
    # Fallback: try any connected adapter with a gateway
    $wifiIp = (Get-NetIPConfiguration |
        Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq "Up" } |
        Select-Object -First 1).IPv4Address.IPAddress
}

if (-not $wifiIp) {
    Write-Host "❌ Could not detect a Wi-Fi IP. Are you connected to Wi-Fi?" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Detected IP: $wifiIp" -ForegroundColor Green

# Path to the Flutter config file
$configFile = "$PSScriptRoot\..\apps\mobile-app\lib\config\backend_config.dart"

if (-not (Test-Path $configFile)) {
    Write-Host "❌ Config file not found: $configFile" -ForegroundColor Red
    exit 1
}

# Read current content and find existing IP
$content = Get-Content $configFile -Raw
$currentIpMatch = [regex]::Match($content, "static const String _currentIp = '([^']+)'")
$currentIp = $currentIpMatch.Groups[1].Value

if ($currentIp -eq $wifiIp) {
    Write-Host "ℹ️  IP is already up to date ($wifiIp). No changes needed." -ForegroundColor Yellow
} else {
    Write-Host "📝 Updating IP: $currentIp → $wifiIp" -ForegroundColor Cyan
    $newContent = $content -replace "static const String _currentIp = '[^']+'", "static const String _currentIp = '$wifiIp' // Updated IP - Wi-Fi adapter"
    Set-Content $configFile $newContent -Encoding UTF8
    Write-Host "✅ backend_config.dart updated!" -ForegroundColor Green
}

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host "📱 Your app will connect to: http://$wifiIp:3001/api" -ForegroundColor White
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host ""

# Optional: Check if backend is already running on port 3001
$portInUse = Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue
if ($portInUse) {
    Write-Host "✅ Backend is already running on port 3001." -ForegroundColor Green
    Write-Host "   (Restart it if you changed the IP, as the mobile app reads it at compile time)" -ForegroundColor DarkGray
} else {
    Write-Host "⚠️  Backend is NOT running on port 3001." -ForegroundColor Yellow
    Write-Host "   Start it with: cd packages\backend && npm run dev" -ForegroundColor DarkGray
}

Write-Host ""
Write-Host "🔥 Next steps:" -ForegroundColor Cyan
Write-Host "   1. Make sure the backend is running (npm run dev in packages\backend)" -ForegroundColor White
Write-Host "   2. Hot-restart the Flutter app (press 'R' in terminal, or Shift+R in VS Code)" -ForegroundColor White
Write-Host "   3. Both your PC and phone must be on the SAME Wi-Fi network" -ForegroundColor White
Write-Host ""
