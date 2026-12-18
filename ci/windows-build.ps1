# Startup script of the temporary Windows VM that ci/windows-vm.sh creates from the image ci/windows-image makes. It builds the standard and Widevine
# Windows packages from the source in the build's bucket folder, uploads them to <folder>/dist/, and writes
# <folder>/result ("done" or "failed: <reason>") last. Its output goes to the VM's serial port 1.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$work = 'C:\flowr-build'
# GCE runs the startup script at every boot: a restart must not start a second build.
if (Test-Path $work) { exit 0 }
New-Item -ItemType Directory -Path $work | Out-Null

function Get-Metadata([string]$Key) {
    Invoke-RestMethod -Headers @{ 'Metadata-Flavor' = 'Google' } -Uri "http://metadata.google.internal/computeMetadata/v1/instance/attributes/$Key"
}

# The exit code tells a native command's failure: under 'Stop', Windows PowerShell 5.1 would throw on any stderr line,
# which gcloud's progress and npm's warnings are. The message leaves out the arguments, which may hold a password.
function Invoke-Checked([string]$Command, [string[]]$Arguments, [int[]]$SuccessCodes = @(0)) {
    $ErrorActionPreference = 'Continue'
    & $Command @Arguments 2>&1 | ForEach-Object { "$_" }
    if ($SuccessCodes -notcontains $LASTEXITCODE) { throw "$Command $($Arguments[0]) exited with code $LASTEXITCODE" }
}

function Read-Secret([string]$Name) {
    $ErrorActionPreference = 'Continue'
    $value = & gcloud secrets versions access latest "--secret=$Name" "--project=$secretsProject"
    if ($LASTEXITCODE -ne 0) { throw "The VM's service account can't read the secret $Name in $secretsProject" }
    return ($value -join "`n").Trim()
}

function Update-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

$prefix = Get-Metadata 'flowr-build-prefix'
$secretsProject = Get-Metadata 'flowr-secrets-project'
$result = 'done'

try {
    Set-Location $work
    Invoke-Checked gcloud @('storage', 'cp', "$prefix/source.zip", "$work\source.zip")
    Expand-Archive "$work\source.zip" -DestinationPath "$work\src"
    Set-Location "$work\src"

    Set-ExecutionPolicy Bypass -Scope Process -Force
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
    # The flowr-desktop-windows-builder image (ci/windows-image) holds the VS Build Tools, Python and git.
    Update-Path
    # electron-builder.widevine.js signs through $PYTHON3, unquoted in a shell command: a space in the path breaks it.
    $env:PYTHON3 = (Get-Command python.exe -CommandType Application | Select-Object -First 1).Source
    if ($env:PYTHON3 -match ' ') { throw "Python's path has a space ($env:PYTHON3): remake the image (ci/windows-image)" }

    # .nvmrc may name only a minor version (v22.23): nodejs.org's index lists the newest patch first.
    $nvmrc = (Get-Content .nvmrc -Raw).Trim()
    # The parentheses make Windows PowerShell 5.1 pass the releases one by one, not the whole array as one object.
    $node = (Invoke-RestMethod 'https://nodejs.org/dist/index.json') |
        Where-Object { $_.version -eq $nvmrc -or $_.version -like "$nvmrc.*" } |
        Select-Object -First 1
    if (-not $node) { throw "nodejs.org has no release matching .nvmrc ($nvmrc)" }
    Invoke-WebRequest "https://nodejs.org/dist/$($node.version)/node-$($node.version)-win-x64.zip" -OutFile "$work\node.zip" -UseBasicParsing
    Expand-Archive "$work\node.zip" -DestinationPath $work
    $env:Path = "$work\node-$($node.version)-win-x64;$env:Path"

    # package-lock.json fetches some packages from npm.taktik.be, which serves logged-in users only.
    $auth = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$(Read-Secret 'ci-repo-username'):$(Read-Secret 'ci-repo-password')"))
    $env:NPM_CONFIG_USERCONFIG = "$work\npmrc"
    Set-Content -Path $env:NPM_CONFIG_USERCONFIG -Value "//npm.taktik.be/repository/npm/:_auth=$auth"

    # npm.cmd, not npm: under Windows PowerShell 5.1, npm.ps1 rebuilds its arguments from the caller's command line.
    Invoke-Checked npm.cmd @('ci')
    Invoke-Checked npm.cmd @('run', 'install-app-deps')
    Invoke-Checked npm.cmd @('run', 'build')
    Invoke-Checked npx.cmd @('electron-builder', '--config', 'electron-builder.common.js', '--win', '--publish', 'never')
    # Widevine swaps in castlabs' Electron, so it comes after the standard packages.
    Invoke-Checked npm.cmd @('run', 'install-widevine')
    Invoke-Checked npm.cmd @('run', 'copy-header')
    Invoke-Checked $env:PYTHON3 @('-m', 'pip', 'install', '--upgrade', 'castlabs-evs')
    Invoke-Checked $env:PYTHON3 @('-m', 'castlabs_evs.account', 'reauth', '-A', (Read-Secret 'castlabs-evs-username'), '-P', (Read-Secret 'castlabs-evs-password'))
    Invoke-Checked npx.cmd @('electron-builder', '--config', 'electron-builder.widevine.js', '--win', '--publish', 'never')
    Remove-Item $env:NPM_CONFIG_USERCONFIG

    Get-ChildItem dist\*.exe, dist\*.zip | Format-Table Name, Length
    Invoke-Checked gcloud @('storage', 'cp', 'dist\*.exe', 'dist\*.zip', "$prefix/dist/")
} catch {
    $result = "failed: $_"
    Write-Output "Windows build $result"
}

Set-Content -Path "$work\result" -Value $result -NoNewline
try { Invoke-Checked gcloud @('storage', 'cp', "$work\result", "$prefix/result") } catch { Write-Output "Result upload failed: $_" }
