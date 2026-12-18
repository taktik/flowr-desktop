[![Build Status](https://travis-ci.com/taktik/flowr-desktop.svg?branch=base)](https://travis-ci.com/taktik/flowr-desktop)
<p align="center">
  <img src="static/app-icons/icon.png" width="256">
</p>

<div align="center">
  <h1>Flowr Desktop</h1>

Flowr Desktop is an Flowr client for PC, Mac or Linux. It also is an embedded privacy-focused web browser.

</div>

# Features

- Flowr
- [Wexond](https://github.com/wexond/wexond)  **2.1.0** A privacy-focused, extensible and beautiful web browser

## Running

Before running flowr-desktop, please ensure you have [`Node.js`](https://nodejs.org/en/) installed on your machine.

When running on Windows, make sure you have build tools installed. You can install them by running as **administrator**:

```bash
$ npm i -g windows-build-tools
```

Firstly, run this command to install all needed dependencies. If you have encountered any problems, please report it. I will try to help as much as I can.

```bash
$ npm run setup
```

The given command below will serve renderer files in the development mode.

```bash
$ npm run dev
```
and in another terminal
```bash
$ npm start
```

## Other commands

You can also run other commands, for other tasks like building the app or linting the code, by using the commands described below.
Also take a look at the [build](#build) script.

### Usage:

```bash
$ npm run <command>
```

#### List of available commands:

| Command          | Description                                 |
| ---------------- | ------------------------------------------- |
| `setup`          | install dependency and configure compilation tools. |
| `build`          | Bundles flowr-desktop's source in production mode. |
| `compile-win32`  | Compiles flowr-desktop binaries for Windows.       |
| `compile-darwin` | Compiles flowr-desktop binaries for macOS.         |
| `compile-linux`  | Compiles flowr-desktop binaries for Linux.         |
| `lint`           | Lints code.                                          |
| `lint-fix`       | Fixes eslint errors if any                           |
| `start`          | Starts flowr-desktop.                              |
| `dev`            | Build and serves project in the development mode       |

#### Known issues

##### compile-darwin

```
$ spctl --assess --type execute --verbose --ignore-cache --no-cache /Users/loris/Documents/taktik/flowr-pc-client/dist/mac/flowr-desktop.app
/Users/loris/Documents/taktik/flowr-pc-client/dist/mac/flowr-desktop.app: rejected
```

This error is caused by the signing mechanism for OSX applications. To temporarily disable it run:

```bash
$ sudo spctl --master-disable
```

You should re-enable it afterwards with:

```bash
$ sudo spctl --master-enable
```

##### getUserMedia (on OSX)
VSCode terminal does not have enough permission to request access to camera capabilities.
Using the native terminal does the trick.
A reference to this issue can be found [here](https://github.com/electron/electron/issues/14801#issuecomment-615219188)

```
DOMException: Could not start video source
```

#### Translation

The browser is available in English (default) and French. 
Translation are located in `src/wexdond/local`.
We used [i18n-manager](https://github.com/gilmarsquinelato/i18n-manager) to edit local directory.


# <a id="build"></a> Build and publish
**/!\\ Widevine builds require special attention. Please check the dedicated [section below](#widevine) /!\\**
## Installation
When making several builds, always ensure that the modules are properly installed.
```
$ rm -rf node_modules # if setup was already done, just to be sure
$ npm run setup # (Regular)
$ npm run setup-widevine # (Widevine linux/OSX)
$ npm run setup-widevine-win # (Widevine Windows)
```
## Actual build
```
$ npm run compile-$platform # (Regular)
$ npm run compile-widevine-$platform # (Widevine)
```
Where $platform is one of [win32, darwin, linux].

The builds may automatically be published on github. For this you need to setup a GH_TOKEN env variable with a [Github auth token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token), and then add the following flag to the build command: "--publish always".
```
$ npm run compile-win32 -- --publish always # note the additional "--" to pass the flag to the actual command
```

Each package gets the ffmpeg binary for its own platform and architecture: ffmpeg-static installs only the build machine's, so `script/ffmpeg-for-target.js` downloads the right one into each package after packing.

The native add-ons (node-window-manager, extract-file-icon) are compiled by `npm install` for the machine that runs it, and can't be compiled for another platform. So build the Windows packages on Windows, and the macOS packages on a Mac of the same architecture. `script/check-native-addons.js` fails a Windows or macOS package whose add-ons were built for another platform. Linux packages can be built anywhere: those add-ons are never loaded on Linux.

### Build for Mac
```
nvm use && rm -rf node_modules && npm run setup && npm run build && npm run cm
```
### Build for Mac with Widevine support
```
nvm use && rm -rf node_modules && npm run setup-widevine && npm run build && npm run cwm
```

### Build for Linux
```
nvm use && rm -rf node_modules && npm run setup && npm run build && npm run cl
```
### Build for Linux with Widevine support
```
nvm use && rm -rf node_modules && npm run setup-widevine && npm run build && npm run cwl
```

### Build for Windows (On Windows)
```
nvm use 22.23.0 ; rd .\node_modules -Recurse -Force ; npm run setup ; npm run build ; npm run cw
```
### Build for Windows with Widevine support (On Windows)
```
nvm use 22.23.0 ; rd .\node_modules -Recurse -Force ; npm run setup-widevine ; npm run build ; npm run cww
```

### Helpers (linux/OSX only)
Two script are available to help build and publish
```
$ ./script/build help # build for a given platform
$ ./script/maven help # publish to taktik's maven repository
```

## Packages on CI
taktik.ci (Cloud Build, set up in build-manager-config) runs [ci/cloudbuild.yaml](ci/cloudbuild.yaml) on every commit on `base`. The version is the one in `package.json`. To release a version: bump `version` in `package.json` and merge into `base`.

Every package goes to the GitHub release `v<version>` ([ci/github-release.sh](ci/github-release.sh)). CI creates it as a draft when it doesn't exist, and uploads only the files it doesn't hold yet. Someone then adds the macOS packages, still built by hand as above, and publishes the release. A branch other than `base` that has its own trigger builds only the Windows packages, into a draft release `test-<branch>-v<version>`.

### Linux
CI builds the standard and Widevine x64 `.deb`, uploads both to the GitHub release, and publishes the Widevine one to the APT repository on Nexus (`apt.taktik.be`). Set the `_BUILD_ARM64` substitution to `'true'` to build and publish arm64 too. Nexus refuses to replace a version it already has, so the build first asks Nexus, and builds nothing when it already has that version.

### Windows
Cloud Build has no Windows workers, and the native add-ons compile only on Windows. So the `build-windows` step ([ci/windows-vm.sh](ci/windows-vm.sh)) starts a temporary Windows Server 2022 Core VM (no desktop) from the image `flowr-desktop-windows-builder`, whose startup script [ci/windows-build.ps1](ci/windows-build.ps1) builds the standard and Widevine `.exe` and `.zip`. The step uploads them to the GitHub release and deletes the VM. It runs after the Linux packages are published, takes about 20–30 minutes (estimated, not measured yet), and starts the VM only when the release lacks one of the four files.

### One-time setup
The substitutions `_WIN_BUCKET` and `_WIN_VM_SERVICE_ACCOUNT` are set on the flowr-desktop entry in build-manager-config; `_WIN_ZONE` and `_WIN_MACHINE_TYPE` have defaults. Until the setup below exists, the GitHub and Windows steps fail and say what is missing, after the `.deb` is published to Nexus. Someone with rights on `taktik-dev` sets up, once:
- the secret `flowr-desktop-github-token`: a GitHub token allowed to write the releases of `taktik/flowr-desktop`, readable by the Cloud Build service account;
- the image `flowr-desktop-windows-builder`, with VS 2022 C++ Build Tools, Python and git: [ci/windows-image/create.sh](ci/windows-image/create.sh) makes it from [ci/windows-image/setup.ps1](ci/windows-image/setup.ps1) in about 30 minutes. Run it again when those tools need updating; it replaces the previous image. Storing it costs about $1–2.50 a month (estimated). Node isn't in the image: the build installs the `.nvmrc` version;
- a bucket for the source, packages and result marker of each Windows build, kept under the build's ID and deleted after it;
- the castlabs EVS login, for Widevine signing, as the secrets `castlabs-evs-username` and `castlabs-evs-password`;
- a service account for the VM, allowed to read the secrets `ci-repo-username`, `ci-repo-password` and both `castlabs-evs-*`, and to read and write the bucket;
- on the Cloud Build service account: `roles/compute.instanceAdmin.v1`, `roles/iam.serviceAccountUser` on the VM's service account, and read and write on the bucket.

The VM gets an external IP on the `default` network for its downloads. If that network allows RDP from anywhere (`default-allow-rdp`), the VM is reachable on port 3389 while it runs, though it has no password set.
## <a id="widevine"></a> Special notes on widevine builds
OSX and Windows builds require VMP signing for Widevine CDM support. Please read the below section(s) first, but if you need it more info can be found [here](https://github.com/castlabs/electron-releases/wiki/EVS).

### Installation
Python 3.7+ **MUST** be installed.
A requirement for the build scripts to work on all platforms is to define the PYTHON3 environment variable to target the python3 executable (example: "/usr/local/bin/python3").
Then
```
$ PYTHON3 -m pip install --upgrade castlabs-evs
```

An account has already been created, log in (its credentials can be found the usual Taktik way).
This operation is to be renewed periodically (at least once every month).
```
$ PYTHON3 -m castlabs_evs.account reauth
```

However if you ever need to create a new account then use
```
$ PYTHON3 -m castlabs_evs.account signup
```

Once this is done, the build may be performed accordingly to described in the sections above
