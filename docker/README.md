# flowr-desktop in Docker and k3s

Runs the Linux build of flowr-desktop in a container, one per screen machine, managed by k3s. This is a prototype:
tested on k3s in Docker on an Apple Silicon Mac (k3d), not yet on a real screen machine. What it can't do on each
platform: [LIMITATIONS.md](LIMITATIONS.md).

Two ways to reach the screen:

- **Wayland (`k3s/wayland`)**: a compositor container (cage) runs next to the app and drives the screen. The machine
  needs only k3s, no desktop session. This is how signage platforms such as balena do it.
- **The host's X server (`k3s/base`)**: the app draws on the X session the machine already runs.

| File | What it is |
| --- | --- |
| `Dockerfile` | Builds the Linux app and packs it on Debian, running as uid 1000 |
| `seccomp-chromium.json` | Docker's default seccomp profile plus `clone`, `setns` and `unshare`, which Chromium's sandbox needs |
| `compositor/Dockerfile` | cage, the Wayland compositor (target `compositor`), and a test variant with a virtual screen, VNC and grim (target `test`) |
| `k3s/base` | The DaemonSet for screen machines: the host's X server, network and data folders |
| `k3s/wayland` | The base with a cage compositor container instead of the host's X server |
| `k3s/wayland-test` | `k3s/wayland` with a virtual screen, for a k3s without a display |
| `k3s/test-display`, `test-display/Dockerfile` | `k3s/base` with a stand-in X screen (Xvfb, a window manager, VNC, ImageMagick) |
| `run-on-mac.sh` | Runs the image on a Mac in an XQuartz window: about 1 frame per second, for a quick look only |

## Build the images

From the repository root. The lockfile fetches some packages from npm.taktik.be, so the build needs the npmrc with
that login; it is mounted for `npm ci` only and is not stored in the image.

```bash
docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc -t flowr-desktop:dev .
```

```bash
docker build --target compositor -t flowr-compositor:dev docker/compositor
```

Images are built for the architecture of the machine that builds them. For both amd64 and arm64, use
`docker buildx build --platform linux/amd64,linux/arm64` and push to a registry.

## What a screen machine needs

- **k3s**, with the machine labelled `flowr.taktik.be/screen=true`. The DaemonSet starts one flowr-desktop on each
  labelled machine.
- **The seccomp profile** at `/var/lib/kubelet/seccomp/profiles/flowr-chromium.json`. Without it, Docker's default
  profile blocks the namespaces Chromium isolates web pages with, and the app exits at once ("Zygote process exited
  prematurely"). The container also keeps the `SYS_CHROOT` capability for the same reason. Running Chromium with
  `--no-sandbox` instead would turn that isolation off.
- **The screen**, one of:
  - With `k3s/wayland`: nothing on the host. The compositor container is privileged and opens `/dev/dri` and
    `/dev/input` itself, as uid 1000; the app container stays unprivileged. Not yet tried on a real machine (see
    LIMITATIONS.md).
  - With `k3s/base`: an X session with a window manager on display `:0`, which accepts uid 1000
    (`xhost +SI:localuser:<the user with uid 1000>`). Electron's kiosk mode needs the window manager to go full
    screen; a bare kiosk can run Xorg with `matchbox-window-manager`.
- **Persistent data** in `/var/lib/flowr-desktop/`, created on first start:
  - `flowr/`: the config and `device.json`, the id FlowR knows this machine by. Losing it makes the machine a new,
    unprovisioned device.
  - `flowr-electron/`: browser data, cache and `log.log`.
- **Host networking**: the device id includes the machine's real MAC address, and multicast streams and casting need
  the machine's network.

## Deploy

```bash
kubectl apply -k docker/k3s/wayland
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
docker build --target test -t flowr-compositor:test docker/compositor
```

`k3d image import` reports success but imports nothing when Docker Desktop uses the containerd image store, so import
each image with `ctr`:

```bash
for i in flowr-desktop:dev flowr-compositor:test flowr-compositor:dev busybox:1.37; do docker pull -q $i 2>/dev/null; docker save --platform linux/arm64 $i | docker exec -i k3d-flowr-kiosk-server-0 ctr -n k8s.io images import --digests -; done
```

```bash
kubectl label node k3d-flowr-kiosk-server-0 flowr.taktik.be/screen=true && kubectl apply -k docker/k3s/wayland-test
```

The virtual screen runs at 1920×1080 and 60 frames per second. Take a screenshot:

```bash
kubectl -n flowr exec ds/flowr-desktop -c compositor -- sh -c 'grim /tmp/s.png && cat /tmp/s.png' > screen.png
```

or use it in a browser after `kubectl -n flowr port-forward ds/flowr-desktop 6080:6080`:
`http://localhost:6080/vnc.html?autoconnect=1&resize=scale` (noVNC; no password, so forward it to localhost only).
Without k3s, the same works with two containers sharing a volume as `/run/user/1000`: `flowr-compositor:test`
published on `127.0.0.1:6080`, and `flowr-desktop:dev` with `--ozone-platform=wayland`,
`XDG_RUNTIME_DIR=/run/user/1000` and `WAYLAND_DISPLAY=wayland-0`.

From inside k3d, the Mac is `host.k3d.internal`.
