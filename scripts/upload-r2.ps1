# Upload a Windows installer to the skoolbox-downloads R2 bucket
# (served at https://download.skoolbox.xyz). Uses rclone's multipart upload,
# so it handles files far past Wrangler's 300 MB limit.
#
# The R2 API token is read at the prompt and only lives in this process's
# environment — nothing is written to disk.

param(
  [string]$File = "$PSScriptRoot\..\src-tauri\target\release\bundle\SkoolBox-Setup-offline.exe",
  [string]$Name = "SkoolBox_0.1.0_x64-offline-setup.exe",
  [string]$Bucket = "skoolbox-downloads",
  [string]$AccountId = "c3e2682c09f9feb83830c3d234742e77"
)

$ErrorActionPreference = "Stop"

$rclone = (Get-Command rclone -ErrorAction SilentlyContinue).Source
if (-not $rclone) { $rclone = "$env:LOCALAPPDATA\Microsoft\WinGet\Links\rclone.exe" }
if (-not (Test-Path $rclone)) { throw "rclone not found. Install it with: winget install Rclone.Rclone" }
if (-not (Test-Path $File)) { throw "Installer not found: $File" }

$keyId = Read-Host "R2 Access Key ID"
$secret = Read-Host "R2 Secret Access Key" -AsSecureString
$secretPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
  [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret))

$env:RCLONE_CONFIG_R2_TYPE = "s3"
$env:RCLONE_CONFIG_R2_PROVIDER = "Cloudflare"
$env:RCLONE_CONFIG_R2_ACCESS_KEY_ID = $keyId
$env:RCLONE_CONFIG_R2_SECRET_ACCESS_KEY = $secretPlain
$env:RCLONE_CONFIG_R2_ENDPOINT = "https://$AccountId.r2.cloudflarestorage.com"
$env:RCLONE_CONFIG_R2_NO_CHECK_BUCKET = "true"

try {
  & $rclone copyto $File "r2:$Bucket/$Name" `
    --s3-chunk-size 64M --s3-upload-concurrency 4 --progress `
    --header-upload "Content-Type: application/vnd.microsoft.portable-executable" `
    --header-upload "Content-Disposition: attachment; filename=`"$Name`""
  if ($LASTEXITCODE -ne 0) { throw "rclone exited with code $LASTEXITCODE" }
  Write-Host "`nUploaded: https://download.skoolbox.xyz/$Name" -ForegroundColor Green
}
finally {
  Remove-Item Env:RCLONE_CONFIG_R2_ACCESS_KEY_ID, Env:RCLONE_CONFIG_R2_SECRET_ACCESS_KEY -ErrorAction SilentlyContinue
}
