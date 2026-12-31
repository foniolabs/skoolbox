<#
.SYNOPSIS
    Stages the offline AI runtime into src-tauri/resources/runtime/ before `tauri build`.

.DESCRIPTION
    A release installer has to carry everything the app needs to run with no
    internet: the Ollama binary, its inference runners, and the model weights
    that ai/runtime.rs seeds on first launch. None of those live in git (they
    are hundreds of MB to multiple GB), so this script fetches and stages them.

    Ollama's Windows zip is 1.4 GB, but 1.7 GB of the unpacked payload is NVIDIA
    CUDA runners that classroom laptops cannot use. By default those are skipped,
    which leaves ~130 MB: ollama.exe, the CPU runners, and the Vulkan runner
    (which does accelerate the Intel/AMD integrated GPUs these laptops do have).
    Pass -IncludeCuda for a GPU lab machine.

    Run `tauri build` afterwards with the overlay config so the staged files are
    actually bundled:

        npm run tauri build -- --config src-tauri/tauri.windows.offline.conf.json

.PARAMETER GgufPath
    Local .gguf to bundle. Use this once a fine-tuned Martha checkpoint exists.

.PARAMETER GgufUrl
    Download the model from here instead. Defaults to a stock Qwen3-4B-Instruct
    build, which is what the app targets until the fine-tune lands.

.PARAMETER SkipModel
    Stage only the runtime, no weights. Produces a ~150 MB installer that runs
    every non-AI feature; the model can be delivered separately. See NOTES.

.PARAMETER IncludeCuda
    Keep the NVIDIA runners (adds ~1.7 GB). Only worth it on machines with an
    NVIDIA GPU.

.NOTES
    A full bundle is ~2.5 GB, which pushes the installer past the point where
    NSIS and MSI are comfortable. If the installer build fails or the artifact
    is unwieldy, use -SkipModel and ship the weights separately (USB / school
    server), which also matches how schools with no bandwidth actually receive
    software.
#>
[CmdletBinding()]
param(
    [string] $OllamaVersion = 'v0.34.4',
    [string] $GgufPath,
    [string] $GgufUrl = 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    [string] $GgufSha256,
    [switch] $SkipModel,
    [switch] $IncludeCuda,
    [switch] $Force
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RepoRoot   = Split-Path -Parent $PSScriptRoot
$RuntimeDir = Join-Path $RepoRoot 'src-tauri\resources\runtime'
# Must match the `FROM ./skoolbox-qwen.gguf` line in Martha.offline.Modelfile.
$ModelName  = 'skoolbox-qwen.gguf'
$CacheDir   = Join-Path $env:LOCALAPPDATA 'skoolbox-build'

. (Join-Path $PSScriptRoot '_common.ps1')

New-Item -ItemType Directory -Force -Path $RuntimeDir, $CacheDir | Out-Null

# ── 1. Ollama runtime ────────────────────────────────────────────────────────
Write-Step "Staging Ollama $OllamaVersion"

$zipPath = Join-Path $CacheDir "ollama-windows-amd64-$OllamaVersion.zip"
Invoke-Download -Url "https://github.com/ollama/ollama/releases/download/$OllamaVersion/ollama-windows-amd64.zip" -Destination $zipPath -Force:$Force

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $staged = 0
    $skipped = 0
    foreach ($entry in $zip.Entries) {
        if ($entry.FullName.EndsWith('/')) { continue }

        # The CUDA runner directories are the whole reason this zip is 1.4 GB.
        if (-not $IncludeCuda -and $entry.FullName -match '^lib/ollama/cuda_') {
            $skipped += $entry.Length
            continue
        }

        $target = Join-Path $RuntimeDir ($entry.FullName -replace '/', '\')
        $parent = Split-Path -Parent $target
        if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }

        [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
        $staged += $entry.Length
    }
    Write-Note "staged $(Get-Mb $staged) MB of runtime"
    if ($skipped -gt 0) { Write-Note "skipped $(Get-Mb $skipped) MB of CUDA runners (-IncludeCuda to keep them)" }
}
finally {
    $zip.Dispose()
}

$ollamaExe = Join-Path $RuntimeDir 'ollama.exe'
if (-not (Test-Path $ollamaExe)) {
    throw "ollama.exe missing after extraction - the release asset layout may have changed."
}

# ── 2. Model weights ─────────────────────────────────────────────────────────
$modelTarget = Join-Path $RuntimeDir $ModelName

# Clear whatever a previous run staged, including split parts left by an earlier
# experiment. The build config is generated from whatever is on disk, so a stale
# file here is silently bundled into the installer.
Get-ChildItem -Path $RuntimeDir -Filter "$ModelName*" -File -ErrorAction SilentlyContinue |
    Remove-Item -Force

if ($SkipModel) {
    Write-Step 'Skipping model weights (-SkipModel)'
    Write-Note 'The installer will run every non-AI feature; deliver the GGUF separately.'
}
else {
    Write-Step 'Staging model weights'
    if ($GgufPath) {
        if (-not (Test-Path $GgufPath)) { throw "GgufPath not found: $GgufPath" }
        Write-Note "copying $(Split-Path -Leaf $GgufPath)"
        Copy-Item -Path $GgufPath -Destination $modelTarget -Force
    }
    else {
        # Cached under its own name so switching models does not re-download.
        $cached = Join-Path $CacheDir (Split-Path -Leaf ([uri] $GgufUrl).AbsolutePath)
        Invoke-Download -Url $GgufUrl -Destination $cached -Force:$Force
        Copy-Item -Path $cached -Destination $modelTarget -Force
    }

    if ($GgufSha256) {
        Write-Note 'verifying checksum'
        $actual = (Get-FileHash -Path $modelTarget -Algorithm SHA256).Hash
        if ($actual -ne $GgufSha256.ToUpper()) {
            Remove-Item $modelTarget -Force
            throw "Checksum mismatch. Expected $GgufSha256, got $actual"
        }
    }
    Write-Note "model staged as $ModelName ($(Get-Mb (Get-Item $modelTarget).Length) MB)"
}

# ── 3. Overlay build config ──────────────────────────────────────────────────
# Tauri fails the build if a declared resource is missing, so the file list is
# generated from what was actually staged rather than hand-maintained - that
# keeps -SkipModel and -IncludeCuda from breaking the build.
Write-Step 'Writing overlay build config'

# Seeded from the base config so the overlay is self-sufficient: if Tauri ever
# replaces the resources map instead of merging it, entries like the curriculum
# pack would otherwise vanish from the bundle without failing the build.
$baseConfig = Get-Content -Raw -Path (Join-Path $RepoRoot 'src-tauri\tauri.conf.json') | ConvertFrom-Json
$resources = [ordered] @{}
foreach ($property in $baseConfig.bundle.resources.PSObject.Properties) {
    $resources[$property.Name] = $property.Value
}

# Resource keys are relative to src-tauri/ (where tauri.conf.json lives), not to
# the repo root; values are the path inside the bundle's resource dir, which is
# what ai/runtime.rs resolves against.
$tauriDir = Join-Path $RepoRoot 'src-tauri'
Get-ChildItem -Path $RuntimeDir -Recurse -File | Sort-Object FullName | ForEach-Object {
    $relative = $_.FullName.Substring($tauriDir.Length + 1).Replace([char] 92, '/')
    $resources[$relative] = ($relative -replace '^resources/', '')
}

$overlay = [ordered] @{
    bundle = [ordered] @{
        # MSI (WiX) cannot carry a payload this size; NSIS also installs per-user
        # without admin rights, which teacher laptops often lack.
        targets   = @('nsis')
        windows   = [ordered] @{
            # Embeds the full WebView2 installer. The default bootstrapper
            # downloads it at install time, which defeats an offline install on
            # any machine that does not already have WebView2.
            webviewInstallMode = [ordered] @{ type = 'offlineInstaller' }
            # zlib, not the default LZMA. LZMA compresses in a 32 MB window and
            # makensis is a 32-bit process, so on a payload this size it runs out
            # of address space ("error mmapping file ... is out of range"). Model
            # weights are already dense, so LZMA buys almost nothing here anyway.
            # installerHooks: moves the model into app data when the installer is
            # run from the self-extracting archive (see installer-hooks.nsh).
            nsis               = [ordered] @{
                installMode    = 'currentUser'
                compression    = 'zlib'
                installerHooks = 'installer-hooks.nsh'
            }
        }
        resources = $resources
    }
}

$overlayPath = Join-Path $RepoRoot 'src-tauri\tauri.windows.offline.conf.json'
$overlay | ConvertTo-Json -Depth 10 | Set-Content -Path $overlayPath -Encoding utf8
Write-Note "$($resources.Count) resources declared in $(Split-Path -Leaf $overlayPath)"

# ── 4. Summary ───────────────────────────────────────────────────────────────
$total = (Get-ChildItem -Path $RuntimeDir -Recurse -File | Measure-Object -Property Length -Sum).Sum
Write-Step "Runtime staged: $(Get-Mb $total) MB in src-tauri\resources\runtime"
if ($total -gt 2GB) {
    Write-Warning 'Payload is over 2 GB. NSIS gets unreliable near this size - if the bundle step fails, re-stage with -SkipModel and ship the weights separately.'
}
Write-Host ''
Write-Host 'Next:' -ForegroundColor Cyan
Write-Host '  npm run tauri build -- --config src-tauri/tauri.windows.offline.conf.json'
