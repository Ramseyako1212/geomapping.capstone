
$Host.UI.RawUI.WindowTitle = 'WashQueue npm run test:whitebox'
try {
  $Host.UI.RawUI.BufferSize = New-Object System.Management.Automation.Host.Size(140, 4000)
} catch {}
try {
  $Host.UI.RawUI.WindowSize = New-Object System.Management.Automation.Host.Size(120, 38)
} catch {}
$Host.UI.RawUI.ForegroundColor = 'Gray'
$Host.UI.RawUI.BackgroundColor = 'Black'
Clear-Host
cd 'C:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\packages\backend'

Write-Host 'PS packages\backend>' -NoNewline -ForegroundColor DarkGreen
Write-Host ' npm run test:whitebox'
npm run test:whitebox
Write-Host ''

Set-Content -Path 'C:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\Documents\whitebox-figures\_capture\done.flag' -Value 'done'
Start-Sleep -Seconds 12
