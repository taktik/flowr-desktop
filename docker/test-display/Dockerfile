# Stand-in screen for machines without a Linux display (a Mac, CI): a virtual X server on :0 shared through
# /tmp/.X11-unix with a kiosk window manager (Electron's full screen needs one on X11), a VNC server on 5900 to watch it, and ImageMagick for screenshots (`import -window root shot.png`). A kiosk uses its own display instead.
FROM debian:bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends imagemagick matchbox-window-manager x11vnc xvfb \
  && rm -rf /var/lib/apt/lists/*
ENV SCREEN_SIZE=1920x1080x24
# macOS Screen Sharing refuses a VNC server without a password.
ENV VNC_PASSWORD=flowr
# -ac: any local client may connect; acceptable only because this display exists for tests.
CMD Xvfb :0 -screen 0 "$SCREEN_SIZE" -ac -nolisten tcp & \
  sleep 1 && (matchbox-window-manager -display :0 -use_titlebar no &) && \
  exec x11vnc -display :0 -forever -shared -passwd "$VNC_PASSWORD" -rfbport 5900 -quiet
