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
taktik.ci runs [ci/cloudbuild.yaml](ci/cloudbuild.yaml) on every commit on `base`. To release: bump `version` in `package.json` and merge into `base`.

- **GitHub release:** every package CI builds goes to the release `v<version>`, created as a draft if needed ([ci/github-release.sh](ci/github-release.sh)). CI never adds files to a published release. Add the macOS packages by hand (see above), then publish it.
- **Linux:** the standard and Widevine x64 `.deb` go to the GitHub release; the Widevine one also goes to Nexus apt (`apt.taktik.be`). Built only when Nexus or the GitHub release lacks that version. `_BUILD_ARM64: 'true'` adds arm64.
- **Windows:** the native add-ons only compile on Windows, so [ci/windows-vm.sh](ci/windows-vm.sh) starts a temporary Windows Server Core VM that runs [ci/windows-build.ps1](ci/windows-build.ps1), uploads the `.exe` and `.zip` to the release, then deletes the VM. Runs only when the release is missing a Windows file, after the Linux packages.
- **Test branch:** a branch other than `base` with its own trigger builds only Windows, into a draft release `test-<branch>-<commit>` for each commit. Delete those drafts by hand when done.

### One-time setup (GCP project `taktik-dev`)
- Secret `flowr-desktop-github-token`: a fine-grained GitHub token for `taktik/flowr-desktop` with **Contents: Read and write**.
- Secrets `castlabs-evs-username` and `castlabs-evs-password`: the castlabs login for Widevine signing.
- A bucket, with a lifecycle rule that deletes objects after 1 day (a build cut short leaves its folder), and a service account for the VM.
- Access: the VM's account gets `roles/secretmanager.secretAccessor` on the `ci-repo-*` and `castlabs-evs-*` secrets and `roles/storage.objectAdmin` on the bucket. The Cloud Build account gets `roles/secretmanager.secretAccessor` on `flowr-desktop-github-token`, `roles/compute.instanceAdmin.v1`, `roles/iam.serviceAccountUser` on the VM's account, and `roles/storage.objectAdmin` on the bucket. Their names go in `_WIN_BUCKET` and `_WIN_VM_SERVICE_ACCOUNT`, on the flowr-desktop entry in build-manager-config.
- The VM image: run [ci/windows-image/create.sh](ci/windows-image/create.sh) (about 30 min). It installs VS Build Tools, Python and git ([setup.ps1](ci/windows-image/setup.ps1)). Run it again only when those tools need an update; Node comes from `.nvmrc` at build time.

The VM has a public IP for its downloads: check that the `default` network doesn't open RDP (port 3389) to everyone.

Until this exists, the build ends red after the `.deb` is on Nexus.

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
