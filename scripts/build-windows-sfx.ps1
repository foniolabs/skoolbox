<#
.SYNOPSIS
    Packs the Windows installer and the model weights into one self-extracting exe.

.DESCRIPTION
    NSIS cannot build an installer that carries the model. makensis is a 32-bit
    process, and both the model file it must memory-map and the installer it
    writes have to fit in ~2 GB of address space; a 2.4 GB model fails outright,
    and even a 2.0 GB one leaves too little room to write the output. Splitting
    the weights across several files pushes the failure later but does not avoid
    it, because the output itself then exceeds the limit.

    So the weights ship beside the installer instead, inside a 7-Zip self
    extracting archive: teachers still download and run a single .exe. It
    extracts to a temp folder, runs the ordinary installer, and moves the weights
    into the app-data folder where ai/runtime.rs looks for them.

.PARAMETER Installer
    The NSIS installer to wrap. Defaults to the most recent build output.

.PARAMETER GgufPath
    Model weights to ship. Defaults to the staged or cached download.

.NOTES
    Build the installer WITHOUT the model first:
        ./scripts/stage-windows-runtime.ps1 -SkipModel
        npm run tauri build -- --config src-tauri/tauri.windows.offline.conf.json
        ./scripts/build-windows-sfx.ps1
#>
[CmdletBinding()]
param(
    [string] $Installer,
    [string] $GgufPath,
    [string] $GgufUrl = 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    [string] $OutputPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RepoRoot  = Split-Path -Parent $PSScriptRoot
$CacheDir  = Join-Path $env:LOCALAPPDATA 'skoolbox-build'
$BundleDir = Join-Path $RepoRoot 'src-tauri\target\release\bundle'
# Must match MODEL_FILE in src-tauri/src/ai/runtime.rs.
$ModelName = 'skoolbox-qwen.gguf'
# Must match the identifier in tauri.conf.json: Tauri resolves app_data_dir() to
# %APPDATA%\<identifier>.
$AppDataName = 'com.foniolabs.skoolbox'
$SdkUrl = 'https://www.7-zip.org/a/lzma2501.7z'

. (Join-Path $PSScriptRoot '_common.ps1')

New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null

# ── Tools ────────────────────────────────────────────────────────────────────
Write-Step 'Locating 7-Zip'

$sevenZip = $null
foreach ($candidate in @(
        (Get-Command 7z -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1),
        "$env:ProgramFiles\7-Zip\7z.exe",
        "${env:ProgramFiles(x86)}\7-Zip\7z.exe",
        (Join-Path $CacheDir '7zr.exe'))) {
    if ($candidate -and (Test-Path $candidate)) { $sevenZip = $candidate; break }
}
if (-not $sevenZip) {
    # Standalone extractor, no install needed - this is what CI runners get.
    $sevenZip = Join-Path $CacheDir '7zr.exe'
    Write-Note 'downloading 7zr.exe'
    & curl.exe -L --fail --no-progress-meter 'https://www.7-zip.org/a/7zr.exe' -o $sevenZip
    if ($LASTEXITCODE -ne 0) { throw "Could not download 7zr.exe (curl exit $LASTEXITCODE)" }
}
Write-Note $sevenZip

# The installer-style SFX module is not in the 7-Zip "extra" package any more;
# it ships in the LZMA SDK.
$sfxModule = Join-Path $CacheDir '7zSD.sfx'
if (-not (Test-Path $sfxModule)) {
    Write-Step 'Fetching SFX module from the LZMA SDK'
    $sdk = Join-Path $CacheDir 'lzma-sdk.7z'
    if (-not (Test-Path $sdk)) {
        & curl.exe -L --fail --no-progress-meter $SdkUrl -o $sdk
        if ($LASTEXITCODE -ne 0) { throw "Could not download the LZMA SDK (curl exit $LASTEXITCODE)" }
    }
    & $sevenZip e $sdk "-o$CacheDir" 'bin\7zSD.sfx' -y | Out-Null
    if (-not (Test-Path $sfxModule)) { throw 'LZMA SDK did not contain bin\7zSD.sfx' }
}

# ── Inputs ───────────────────────────────────────────────────────────────────
Write-Step 'Collecting inputs'

if (-not $Installer) {
    $nsisDir = Join-Path $BundleDir 'nsis'
    if (-not (Test-Path $nsisDir)) { throw "No installer found. Build one first (see NOTES in this script)." }
    $Installer = (Get-ChildItem $nsisDir -Filter '*.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}
if (-not (Test-Path $Installer)) { throw "Installer not found: $Installer" }

if (-not $GgufPath) {
    $cached = Join-Path $CacheDir (Split-Path -Leaf ([uri] $GgufUrl).AbsolutePath)
    foreach ($candidate in @((Join-Path $RepoRoot "src-tauri\resources\runtime\$ModelName"), $cached)) {
        if (Test-Path $candidate) { $GgufPath = $candidate; break }
    }
    # Nothing local: fetch it, so CI needs no separate download step.
    if (-not $GgufPath) {
        Invoke-Download -Url $GgufUrl -Destination $cached
        $GgufPath = $cached
    }
}
if (-not (Test-Path $GgufPath)) { throw "Model weights not found: $GgufPath" }

Write-Note "installer: $(Split-Path -Leaf $Installer) ($(Get-Mb (Get-Item $Installer).Length) MB)"
Write-Note "weights:   $(Split-Path -Leaf $GgufPath) ($(Get-Mb (Get-Item $GgufPath).Length) MB)"

# ── Staging ──────────────────────────────────────────────────────────────────
Write-Step 'Staging payload'

$staging = Join-Path $env:TEMP "skoolbox-sfx-$PID"
if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
New-Item -ItemType Directory -Force -Path $staging | Out-Null

$installerName = Split-Path -Leaf $Installer
Copy-Item $Installer (Join-Path $staging $installerName)
Copy-Item $GgufPath (Join-Path $staging $ModelName)

# Nothing else goes in: the installer places the weights itself, via the
# NSIS_HOOK_POSTINSTALL macro in src-tauri/installer-hooks.nsh. An earlier
# version drove that from a setup.cmd here, which meant the SFX had to launch
# cmd.exe through its config - more quoting to get wrong, and a console window
# flashing in a teacher's face.

# ── Archive ──────────────────────────────────────────────────────────────────
Write-Step 'Building archive'

# -mx0 (store): the weights are already quantised and the installer is already
# compressed, so compression costs many minutes and saves almost nothing.
$archive = Join-Path $env:TEMP "skoolbox-sfx-$PID.7z"
if (Test-Path $archive) { Remove-Item $archive -Force }
& $sevenZip a -t7z -mx0 $archive "$staging\*" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "7-Zip failed to create the archive (exit $LASTEXITCODE)" }
Write-Note "archive: $(Get-Mb (Get-Item $archive).Length) MB"

# No BeginPrompt: it is a plain system message box, and the installer's own welcome
# page already lets the teacher cancel.
#
# RunProgram must be a BARE filename. SfxSetup.cpp sets the working directory to
# the extraction folder and then launches `dirPrefix + RunProgram`, where
# dirPrefix is ".\" by default - so an absolute path or surrounding quotes
# produce nonsense like `.\"C:\...\setup.exe"` and Windows reports "the system
# cannot find the file specified". It also understands no prefixes such as
# "hidcon:". Its own built-in default is the bare name "setup.exe".
$config = @"
;!@Install@!UTF-8!
Title="SkoolBox"
RunProgram="$installerName"
;!@InstallEnd@!
"@
$configPath = Join-Path $env:TEMP "skoolbox-sfx-$PID-config.txt"
Set-Content -Path $configPath -Value $config -Encoding ascii

# ── Branding ─────────────────────────────────────────────────────────────────
# The SFX module carries 7-Zip's icon, so without this the file a school
# downloads looks like a generic archive rather than SkoolBox. Uses the Windows
# resource API directly so the build needs no extra tooling.
function Set-ExeIcon {
    param([string] $ExePath, [string] $IconPath)

    if (-not ('Win32.Res' -as [type])) {
        Add-Type -Namespace Win32 -Name Res -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
public static extern IntPtr BeginUpdateResource(string pFileName, bool bDeleteExistingResources);
[DllImport("kernel32.dll", SetLastError=true)]
public static extern bool UpdateResource(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, byte[] lpData, uint cbData);
[DllImport("kernel32.dll", SetLastError=true)]
public static extern bool EndUpdateResource(IntPtr hUpdate, bool fDiscard);
'@
    }

    $ico = [IO.File]::ReadAllBytes($IconPath)
    $count = [BitConverter]::ToUInt16($ico, 4)

    # Existing resources are kept: wiping them would take the manifest with them,
    # and an unmanifested file named "...Setup.exe" trips Windows' installer
    # detection and starts demanding administrator rights.
    $handle = [Win32.Res]::BeginUpdateResource($ExePath, $false)
    if ($handle -eq [IntPtr]::Zero) { throw "BeginUpdateResource failed on $ExePath" }

    # RT_GROUP_ICON is the .ico header followed by a 14-byte entry per image:
    # the .ico's 16-byte entry with the file offset replaced by a resource id.
    $group = New-Object byte[] (6 + 14 * $count)
    [Array]::Copy($ico, 0, $group, 0, 6)

    foreach ($i in 0..($count - 1)) {
        $entry = 6 + 16 * $i
        $size = [BitConverter]::ToUInt32($ico, $entry + 8)
        $offset = [BitConverter]::ToUInt32($ico, $entry + 12)
        $image = New-Object byte[] $size
        [Array]::Copy($ico, $offset, $image, 0, $size)

        $id = [uint16]($i + 1)
        # RT_ICON = 3
        if (-not [Win32.Res]::UpdateResource($handle, [IntPtr]3, [IntPtr][int]$id, 0, $image, $size)) {
            throw "UpdateResource failed for icon $id"
        }

        $g = 6 + 14 * $i
        [Array]::Copy($ico, $entry, $group, $g, 12)
        [Array]::Copy([BitConverter]::GetBytes($id), 0, $group, ($g + 12), 2)
    }

    # RT_GROUP_ICON = 14. Id 1: the shell shows the lowest-numbered group.
    if (-not [Win32.Res]::UpdateResource($handle, [IntPtr]14, [IntPtr]1, 0, $group, $group.Length)) {
        throw "UpdateResource failed for the icon group"
    }
    if (-not [Win32.Res]::EndUpdateResource($handle, $false)) { throw "EndUpdateResource failed" }
}

Write-Step 'Branding the wrapper'
$brandedModule = Join-Path $env:TEMP "skoolbox-sfx-$PID.sfx"
Copy-Item $sfxModule $brandedModule -Force
$iconPath = Join-Path $RepoRoot 'src-tauri\icons\icon.ico'
Set-ExeIcon -ExePath $brandedModule -IconPath $iconPath
Write-Note "applied $(Split-Path -Leaf $iconPath)"

# ── Emit ─────────────────────────────────────────────────────────────────────
Write-Step 'Writing self-extracting installer'

if (-not $OutputPath) { $OutputPath = Join-Path $BundleDir 'SkoolBox-Setup-offline.exe' }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $OutputPath) | Out-Null
if (Test-Path $OutputPath) { Remove-Item $OutputPath -Force }

# An SFX is just the module, the config and the archive concatenated.
$out = [IO.File]::Create($OutputPath)
try {
    foreach ($part in @($brandedModule, $configPath, $archive)) {
        $in = [IO.File]::OpenRead($part)
        try { $in.CopyTo($out, 1MB) } finally { $in.Close() }
    }
}
finally { $out.Close() }

Remove-Item $staging -Recurse -Force
Remove-Item $archive, $configPath, $brandedModule -Force

Write-Step "Built $(Split-Path -Leaf $OutputPath): $(Get-Mb (Get-Item $OutputPath).Length) MB"
Write-Host "  $OutputPath"
