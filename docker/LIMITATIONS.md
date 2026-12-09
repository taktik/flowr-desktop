# flowr-desktop in Docker: limitations per platform

What the container can and can't do on each host. Check this list before merging the Docker support or offering it
to a customer.

## All platforms

- **The image runs the Linux build.** Whatever the host, the app inside is flowr-desktop for Linux.
- **The window-handling native module is a stub.** `node-window-manager` and `extract-file-icon` only have Windows
  and macOS code, so on Linux they compile to empty modules. Features that move or find other applications' windows
  (`src/wexond/main/app-window.ts`, `process-window.ts`) don't work. The `.deb` has the same gap.
- **The VLC player needs a Linux helper.** The `vlc` pipeline starts an external program set in FlowR's player
  settings (`pipeline.metadata.applicationPath`), which talks JSON over its input and output. A Windows `.exe` can't
  run in the container, and the image has no Linux version of that helper. Use the default `ffmpeg` pipeline: its
  ffmpeg binary is in the image.
- **No Widevine image yet.** The image uses the standard Electron. A Widevine image would build with
  `electron-builder.widevine.js`; on Linux, Widevine is software-only (L3), so protected HD content may be capped.
- **Seccomp profile required.** Without `docker/seccomp-chromium.json`, Docker's default profile blocks Chromium's
  sandbox and the app exits at start. The container also keeps `SYS_CHROOT`. `--no-sandbox` would work around both
  by turning off the isolation of web pages, so don't use it.
- **No auto-update inside the container.** A new version is a new image, rolled out by k3s (or `docker pull`).
- **Data must be a volume.** `~/.flowr` holds the config and the device id. A container without it becomes a new,
  unprovisioned device at each start.

## Linux (the target: screen machines with k3s)

- **The Wayland variant (`k3s/wayland`) is untried on real hardware.** On k3d it runs at 60 frames per second with a
  virtual screen. On a real machine, cage must open the GPU and input devices with `LIBSEAT_BACKEND=noop` as uid 1000
  in a privileged container: this needs the device files readable by uid 1000 (groups `video`, `render`, `input`,
  whose numbers differ per distribution) and no other program holding the display. Expect to adjust it on the first
  machine.
- **Touch and keyboard** reach the app through cage, which reads `/dev/input`; not tried.
- **With `k3s/base`, needs an X session with a window manager.** The app draws on the host's X server through `/tmp/.X11-unix`, and
  kiosk mode needs a window manager to go full screen. The X server must accept uid 1000
  (`xhost +SI:localuser:<user with uid 1000>`). Wayland-only sessions aren't covered.
- **GPU and sound need device access.** Hardware video decoding needs `/dev/dri`, sound needs `/dev/snd` or the
  host's PulseAudio/PipeWire socket. Kubernetes gives devices only through privileged mode or a device plugin (for
  example `squat/generic-device-plugin`); neither is in the manifest yet. Without them: video on the CPU, no sound.
- **Device id uses the host's MAC only with host networking.** The DaemonSet sets `hostNetwork: true`. In plain
  Docker without `--network host`, the MAC in the id is the container's and changes with each new container (the id
  itself is kept in `~/.flowr`).
- **Hardware video decoding is off by default in Chromium on Linux.** With `/dev/dri` in the container, it also needs
  the flags `--use-gl=angle --use-angle=gl --enable-features=AcceleratedVideoDecodeLinuxGL`
  ([Chromium's VA-API doc](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/gpu/vaapi.md)); not tried yet.
- **X11 shared memory.** The host X server's MIT-SHM extension only works when the container shares the host's IPC
  namespace (`hostIPC: true`, x11docker's documented route). Without it drawing still works over the socket; not
  measured on a real machine.
- **Production signage stacks use Wayland instead of X11.** balena's browser block (v3) runs Chromium with
  `--ozone-platform=wayland` against a Weston container, sharing the socket through `/run`, with `/dev/dri` and a
  privileged container. A cage or Weston compositor in a second container is the alternative to needing an X session
  on the host.
- **One screen per machine.** The DaemonSet runs one app per labelled machine, on display `:0`.
- **Not tested on a real machine yet**: only k3s in Docker on a Mac (k3d), with a virtual screen.

## macOS (for trying the image only)

- **Needs XQuartz** (`brew install --cask xquartz`): macOS has no X server, and Docker's Linux VM has no screen.
  `docker/run-on-mac.sh` opens XQuartz to TCP connections from this Mac only.
- **Unusable for video: about 1 frame per second.** Every frame travels as a raw image over TCP from Docker's VM to
  XQuartz, without X's shared-memory shortcut. Measured: 1 fps in XQuartz, 60 fps for the same image drawing to a
  screen inside Docker. XQuartz is good for a quick look at the settings page, nothing more.
- **No GPU, and no tool fixes it.** Docker Desktop's Linux VM has no access to the Mac's GPU, and XQuartz only offers
  an OpenGL too old for Chromium, so the script starts the app with `--disable-gpu`. Podman's libkrun gives Vulkan
  compute only, not rendering ([Podman Desktop](https://podman-desktop.io/docs/podman/gpu)); OrbStack has no GUI
  support ([docs](https://docs.orbstack.dev/machines)).
- **Smoothest option on a Mac:** keep the screen inside Docker (`k3s/wayland-test`, measured 60 fps) and watch it over
  VNC or with screenshots.
- **No sound.** The container has no audio device and XQuartz carries none.
- **The device id's MAC is the Docker VM's**, not the Mac's.
- The native macOS build is the way to run flowr-desktop on a Mac.

## Windows (for trying the image only)

- **Needs WSL2 with WSLg** (Windows 11, or Windows 10 with the Store version of WSL), which shows Linux windows on
  the Windows desktop. Run the container from a WSL shell with WSLg's display and sound:
  `-e DISPLAY=:0 -e PULSE_SERVER=/mnt/wslg/PulseServer -v /tmp/.X11-unix:/tmp/.X11-unix -v /mnt/wslg:/mnt/wslg`.
  Older Windows: a separate X server such as VcXsrv, as with XQuartz.
- **Smooth display expected (not measured).** WSLg passes windows through shared memory across the VM boundary, not
  as pixel copies over TCP ([WSLg](https://github.com/microsoft/wslg)).
- **GPU only with extra setup (not tested).** Microsoft's
  [container sample](https://github.com/microsoft/wslg/blob/main/samples/container/Containers.md) passes `/dev/dxg`,
  mounts `/usr/lib/wsl` with `LD_LIBRARY_PATH=/usr/lib/wsl/lib`, and for video decoding `/dev/dri` with
  `LIBVA_DRIVER_NAME=d3d12`. Without it, rendering and video run on the CPU.
- **k3s doesn't run on Windows**, and Windows containers can't show windows. Windows kiosks keep the Windows installer.
- **Not tested at all.**
