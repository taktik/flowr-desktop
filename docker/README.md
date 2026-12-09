# flowr-desktop in Docker and k3s

Runs the Linux build of flowr-desktop in a container, one per screen machine, managed by k3s. This is a prototype:
tested on k3s in Docker on an Apple Silicon Mac (k3d), not yet on a real screen machine. What it can't do on each
platform: [LIMITATIONS.md](LIMITATIONS.md).

| File | What it is |
| --- | --- |
| `Dockerfile` | Builds the Linux app and packs it on Debian, running as uid 1000 |
| `seccomp-chromium.json` | Docker's default seccomp profile plus `clone`, `setns` and `unshare`, which Chromium's sandbox needs |
| `k3s/base` | The DaemonSet for screen machines: the host's X server, network and data folders |
| `k3s/test-display` | The base with a stand-in screen, for a k3s without a display |
| `test-display/Dockerfile` | That stand-in screen: Xvfb, a kiosk window manager, VNC and ImageMagick |
| `run-on-mac.sh` | Runs the image on a Mac, in an XQuartz window |

## Build the image

From the repository root. The lockfile fetches some packages from npm.taktik.be, so the build needs the npmrc with
that login; it is mounted for `npm ci` only and is not stored in the image.

```bash
docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc -t flowr-desktop:dev .
```

The image is built for the architecture of the machine that builds it. For both amd64 and arm64, use
`docker buildx build --platform linux/amd64,linux/arm64` and push to a registry.

## What a screen machine needs

- **k3s**, with the machine labelled `flowr.taktik.be/screen=true`. The DaemonSet starts one flowr-desktop on each
  labelled machine.
- **The seccomp profile** at `/var/lib/kubelet/seccomp/profiles/flowr-chromium.json`. Without it, Docker's default
  profile blocks the namespaces Chromium isolates web pages with, and the app exits at once ("Zygote process exited
  prematurely"). The container also keeps the `SYS_CHROOT` capability for the same reason. Running Chromium with
  `--no-sandbox` instead would turn that isolation off.
- **An X session with a window manager** on display `:0`. The app draws on the host's X server through
  `/tmp/.X11-unix`, and Electron's kiosk mode needs a window manager to go full screen. Any desktop session works; a
  bare kiosk can run Xorg with `matchbox-window-manager`. The X server must accept uid 1000:
  `xhost +SI:localuser:<the user with uid 1000>`.
- **Persistent data** in `/var/lib/flowr-desktop/`, created on first start:
  - `flowr/`: the config and `device.json`, the id FlowR knows this machine by. Losing it makes the machine a new,
    unprovisioned device.
  - `flowr-electron/`: browser data, cache and `log.log`.
- **Host networking**: the device id includes the machine's real MAC address, and multicast streams and casting need
  the machine's network.

## Deploy

```bash
kubectl apply -k docker/k3s/base
```

To update, change the image in the DaemonSet; k3s replaces the container on every screen machine.

## Try it on a Mac

k3d runs k3s in Docker. Keep its kubeconfig out of `~/.kube/config`:

```bash
k3d cluster create flowr-kiosk --kubeconfig-update-default=false --kubeconfig-switch-context=false --k3s-arg "--disable=traefik@server:0" -v "$PWD/docker/seccomp-chromium.json:/var/lib/kubelet/seccomp/profiles/flowr-chromium.json@server:0"
```

```bash
export KUBECONFIG=$(k3d kubeconfig write flowr-kiosk)
```

```bash
docker build -t flowr-test-display:dev docker/test-display
```

`k3d image import` reports success but imports nothing when Docker Desktop uses the containerd image store, so import
each image with `ctr`:

```bash
for i in flowr-desktop:dev flowr-test-display:dev busybox:1.37; do docker pull -q $i 2>/dev/null; docker save --platform linux/arm64 $i | docker exec -i k3d-flowr-kiosk-server-0 ctr -n k8s.io images import --digests -; done
```

```bash
kubectl label node k3d-flowr-kiosk-server-0 flowr.taktik.be/screen=true && kubectl apply -k docker/k3s/test-display
```

Watch the screen with a VNC viewer on `localhost:5900` after
`kubectl -n flowr port-forward ds/flowr-desktop 5900:5900`, or take a screenshot:

```bash
kubectl -n flowr exec ds/flowr-desktop -c test-display -- sh -c 'DISPLAY=:0 import -window root png:-' > screen.png
```

From inside k3d, the Mac is `host.k3d.internal`.

## Not done yet

- **GPU and sound.** Hardware video decoding needs `/dev/dri`, and sound needs `/dev/snd` or the host's
  PulseAudio/PipeWire socket. A container only gets device access through privileged mode or a device plugin (for
  example `squat/generic-device-plugin`), so this depends on the machines. Without `/dev/dri`, video decodes on the CPU.
- **Widevine.** The image uses the standard Electron. A Widevine image would build with
  `electron-builder.widevine.js`; on Linux Widevine is software-only (L3), as with the `.deb`.
- **Tested only on k3d on a Mac**: no real screen, GPU, sound, kiosk session or multicast.
