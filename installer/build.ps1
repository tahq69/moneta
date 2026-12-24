# Builds the installer: <OutDir>\Moneta-Setup-<Version>.exe and checksums.txt.
# Inno Setup is downloaded once into tmp\ and checked against a fixed SHA-256, so every PC
# and CI use the same compiler and nothing has to be installed.
param(
    [Parameter(Mandatory)] [ValidatePattern('^\d+\.\d+\.\d+$')] [string] $Version,
    [Parameter(Mandatory)] [string] $Exe,
    [Parameter(Mandatory)] [string] $OutDir,
    [switch] $TestBuild
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # makes the download much faster
# Started by Task from PowerShell 7 (as on GitHub), this inherits its module folders, and Windows PowerShell
# cannot load those modules: Get-FileHash and others are then missing. Only its own are needed.
$env:PSModulePath = "$PSHOME\Modules"

$innoVersion = '7.1.1'
$innoSha256 = '116cc1548c861f2f9bb9aef9b3017ed834e49804b6435853a8b6ba2e8f76ba67'

$root = Split-Path $PSScriptRoot
$inno = Join-Path $root "tmp\inno-$innoVersion"
$iscc = Join-Path $inno 'tools\ISCC.exe'
if (-not (Test-Path $iscc)) {
    New-Item -ItemType Directory -Force (Join-Path $root 'tmp') | Out-Null
    $zip = "$inno.zip"
    Invoke-WebRequest -UseBasicParsing -OutFile $zip `
        "https://api.nuget.org/v3-flatcontainer/tools.innosetup/$innoVersion/tools.innosetup.$innoVersion.nupkg"
    if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $innoSha256) { throw 'Inno Setup does not match its checksum' }
    Expand-Archive $zip $inno -Force
}

$exePath = (Resolve-Path $Exe).Path
New-Item -ItemType Directory -Force $OutDir | Out-Null
$out = (Resolve-Path $OutDir).Path
$options = @('/Qp', "/DAppVersion=$Version", "/DExe=$exePath", "/O$out")
if ($TestBuild) { $options += '/DTestBuild' }
& $iscc @options (Join-Path $PSScriptRoot 'moneta.iss')
if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed with code $LASTEXITCODE" }

# The format of sha256sum; the app reads it before it installs an update.
$name = "Moneta-Setup-$Version.exe"
$hash = (Get-FileHash (Join-Path $out $name) -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText((Join-Path $out 'checksums.txt'), "$hash *$name`n")
Write-Output "$name  $hash"
