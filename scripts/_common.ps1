<#
Shared helpers for the Windows packaging scripts. Dot-source with:

    . (Join-Path $PSScriptRoot '_common.ps1')

The download logic lives here rather than in each script because it is easy to
get subtly wrong: these are multi-GB files over connections that drop, and a
half-finished download that looks like a cached one gets silently shipped.
#>

function Write-Step { param([string] $Message) Write-Host "`n== $Message" -ForegroundColor Green }
function Write-Note { param([string] $Message) Write-Host "   $Message" -ForegroundColor DarkGray }
function Get-Mb { param([long] $Bytes) return [math]::Round($Bytes / 1MB) }

function Get-RemoteSize {
    param([string] $Url)

    $length = 0
    foreach ($line in (& curl.exe -sIL $Url)) {
        if ($line -match '(?i)^content-length:\s*(\d+)') { $length = [int64] $Matches[1] }
    }
    return $length
}

function Invoke-Download {
    param(
        [string] $Url,
        [string] $Destination,
        [switch] $Force
    )

    $name = Split-Path -Leaf $Destination
    # Multi-GB downloads get interrupted. Without comparing against the real size,
    # a half-finished file looks exactly like a cached one and gets bundled.
    $expected = Get-RemoteSize $Url

    if ((Test-Path $Destination) -and -not $Force) {
        $have = (Get-Item $Destination).Length
        if ($expected -gt 0 -and $have -eq $expected) {
            Write-Note "$name already cached ($(Get-Mb $have) MB) - skipping download"
            return
        }
        if ($expected -gt 0) {
            Write-Note "$name is incomplete ($(Get-Mb $have) of $(Get-Mb $expected) MB) - resuming"
        }
    }

    # --no-progress-meter: the progress bar redraws with carriage returns, which
    # turns into tens of thousands of useless lines in a CI log or a redirect.
    # -C - resumes, so a retry continues rather than starting over.
    Write-Note "downloading $name (large file, this takes a while)"
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        & curl.exe -L --fail --no-progress-meter --retry 5 --retry-delay 5 --retry-all-errors -C - $Url -o $Destination
        if ($LASTEXITCODE -eq 0) { break }
        if ($attempt -eq 3) { throw "Download failed after 3 attempts ($Url), curl exit $LASTEXITCODE" }
        Write-Note "attempt $attempt failed (curl exit $LASTEXITCODE) - retrying"
        Start-Sleep -Seconds 5
    }

    if ($expected -gt 0) {
        $have = (Get-Item $Destination).Length
        if ($have -ne $expected) {
            throw "$name is $have bytes, expected $expected - download incomplete."
        }
    }
}
