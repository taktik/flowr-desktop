# The screen for flowr-desktop: cage, a kiosk Wayland compositor that shows every window full screen. It creates its
# socket in $XDG_RUNTIME_DIR, a folder shared with the flowr-desktop container, so the host needs no desktop session.
FROM debian:trixie-slim AS compositor
RUN apt-get update \
  && apt-get install -y --no-install-recommends cage \
  && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --uid 1000 flowr && install -d -o flowr -g flowr -m 0700 /run/user/1000
USER flowr
ENV XDG_RUNTIME_DIR=/run/user/1000
# cage stops when its child does; the apps it shows connect to its socket from the other container.
ENTRYPOINT ["cage", "--", "sleep", "infinity"]

# For a machine without a screen (a Mac, CI): a virtual output, a VNC server on 127.0.0.1:5900, the same screen in a
# browser through noVNC on port 6080 (/vnc.html), and grim for screenshots (`grim /tmp/shot.png`).
FROM compositor AS test
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends grim novnc python3-websockify wayvnc wlr-randr \
  && rm -rf /var/lib/apt/lists/*
USER flowr
ENV WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman SCREEN_MODE=1920x1080
ENTRYPOINT ["cage", "--", "sh", "-c", "wlr-randr --output HEADLESS-1 --custom-mode \"$SCREEN_MODE\" && websockify --web /usr/share/novnc 6080 127.0.0.1:5900 & exec wayvnc 127.0.0.1 5900"]
