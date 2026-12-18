# Startup script of the VM that ci/windows-image/create.sh turns into the flowr-desktop-windows-builder image.
# It installs the tools that are slow to install (VS 2022 C++ Build Tools, Python, git), then generalizes Windows
# with GCESysprep, which shuts the VM down. Node isn't here: ci/windows-build.ps1 installs the .nvmrc version.
# create.sh reads the "flowr-image-setup:" line from the serial port.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# The exit code tells a native command's failure: under 'Stop', Windows PowerShell 5.1 would throw on any stderr line.
function Invoke-Checked([string]$Command, [string[]]$Arguments, [int[]]$SuccessCodes = @(0)) {
    $ErrorActionPreference = 'Continue'
    & $Command @Arguments 2>&1 | ForEach-Object { "$_" }
    if ($SuccessCodes -notcontains $LASTEXITCODE) { throw "$Command $($Arguments[0]) exited with code $LASTEXITCODE" }
}

try {
    Set-ExecutionPolicy Bypass -Scope Process -Force
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
    Invoke-Expression ((New-Object Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    # git: npm run install-widevine installs castlabs' Electron from a GitHub URL.
    # 1641 and 3010: installed, reboot wanted; sysprep's shutdown covers it.
    Invoke-Checked choco @('install', '-y', '--no-progress', 'git', 'python312', 'visualstudio2022-workload-vctools') @(0, 1641, 3010)
    Write-Output 'flowr-image-setup: done'
} catch {
    Write-Output "flowr-image-setup: failed: $_"
    exit 1
}

GCESysprep
