<#
.SYNOPSIS
  Prepare WashQueue custom domain on Fly.io (Hostinger DNS).

.EXAMPLE
  .\scripts\setup-fly-domain.ps1 -Domain "washqueue.com"

  Creates TLS certs, prints Hostinger DNS records, and sets Fly secrets:
    https://washqueue.com          -> PWA + API  (washqueue-api)
    https://www.washqueue.com      -> same
    https://admin.washqueue.com    -> Admin      (washqueue-admin)
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Domain,

  [string]$ApiApp = "washqueue-api",
  [string]$AdminApp = "washqueue-admin"
)

$ErrorActionPreference = "Stop"
$fly = Join-Path $env:USERPROFILE ".fly\bin\flyctl.exe"
if (-not (Test-Path $fly)) {
  throw "flyctl not found at $fly. Install Fly CLI first."
}

$Domain = $Domain.Trim().ToLowerInvariant().TrimStart("https://").TrimStart("http://").TrimEnd("/")
if ($Domain -notmatch '^[a-z0-9.-]+\.[a-z]{2,}$') {
  throw "Invalid domain: $Domain"
}

$root = "https://$Domain"
$www = "https://www.$Domain"
$admin = "https://admin.$Domain"
$apiUrl = "$root/api"

Write-Host ""
Write-Host "=== WashQueue domain setup ===" -ForegroundColor Cyan
Write-Host "  PWA + API : $root"
Write-Host "  WWW       : $www"
Write-Host "  Admin     : $admin"
Write-Host ""

Write-Host "1) Adding TLS certificates on Fly..." -ForegroundColor Yellow
& $fly certs add $Domain -a $ApiApp
& $fly certs add "www.$Domain" -a $ApiApp
& $fly certs add "admin.$Domain" -a $AdminApp

Write-Host ""
Write-Host "2) Certificate / DNS hints from Fly (copy into Hostinger DNS):" -ForegroundColor Yellow
& $fly certs show $Domain -a $ApiApp
Write-Host "---"
& $fly certs show "www.$Domain" -a $ApiApp
Write-Host "---"
& $fly certs show "admin.$Domain" -a $AdminApp

Write-Host ""
Write-Host "3) Setting Fly secrets (URLs + CORS)..." -ForegroundColor Yellow
$cors = "$root,$www,$admin,https://$ApiApp.fly.dev,https://$AdminApp.fly.dev"
& $fly secrets set `
  "BACKEND_URL=$root" `
  "FRONTEND_URL=$root" `
  "ADMIN_URL=$admin" `
  "CORS_ORIGINS=$cors" `
  -a $ApiApp

Write-Host ""
Write-Host "4) Hostinger DNS checklist (Domains -> DNS / DNS Zone)" -ForegroundColor Green
Write-Host @"

  Type    Name     Target / Value
  ------  -------  ------------------------------------------
  A/AAAA  @        (values from: fly certs show $Domain -a $ApiApp)
  CNAME   www      $ApiApp.fly.dev
  CNAME   admin    $AdminApp.fly.dev

  Or use the exact A / AAAA / CNAME rows Fly printed above.
  Save DNS. Wait 5-60 minutes, then re-check:
    fly certs check $Domain -a $ApiApp
    fly certs check admin.$Domain -a $AdminApp

"@

Write-Host "5) Google Cloud Console (OAuth Web client)" -ForegroundColor Green
Write-Host @"

  Authorized JavaScript origins:
    $root
    $www

  Authorized redirect URIs:
    $root/google-auth-callback.html
    $www/google-auth-callback.html

  (Keep existing fly.dev entries until you confirm the new domain works.)

"@

Write-Host "6) Redeploy admin so API URL matches the domain" -ForegroundColor Yellow
Write-Host @"

  cd apps\admin-web
  # In fly.toml set:
  #   NEXT_PUBLIC_API_URL = "$apiUrl"
  fly deploy --ha=false --yes

"@

Write-Host "7) After DNS is green, smoke-test:" -ForegroundColor Cyan
Write-Host @"

  $root/health
  $root/
  $admin/
  $root/download/WashQueue.apk

"@

Write-Host "Done preparing Fly side. Finish Hostinger DNS + Google OAuth, then redeploy admin." -ForegroundColor Cyan
