#!/bin/zsh
# Runs the flowr-desktop image on a Mac, in a window drawn by XQuartz (brew install --cask xquartz).
# Data stays in ~/.flowr-docker, apart from the native app's ~/.flowr.
set -e
cd "$(dirname "$0")/.."

# The container reaches XQuartz over TCP (host.docker.internal:0), which XQuartz refuses by default.
defaults write org.xquartz.X11 nolisten_tcp -bool false
open -a XQuartz
until /opt/X11/bin/xset -display :0 q >/dev/null 2>&1; do sleep 1; done
# Docker Desktop's connections reach XQuartz from localhost; every other host stays refused.
DISPLAY=:0 /opt/X11/bin/xhost +localhost >/dev/null

mkdir -p ~/.flowr-docker/flowr ~/.flowr-docker/flowr-electron
docker rm -f flowr-desktop >/dev/null 2>&1 || true
# --disable-gpu: XQuartz's OpenGL is too old for Chromium, which renders in software either way.
exec docker run --rm --name flowr-desktop \
  --security-opt seccomp=docker/seccomp-chromium.json \
  --security-opt no-new-privileges \
  --cap-drop ALL --cap-add SYS_CHROOT \
  --shm-size 512m \
  -e DISPLAY=host.docker.internal:0 \
  -v ~/.flowr-docker/flowr:/home/flowr/.flowr \
  -v ~/.flowr-docker/flowr-electron:/home/flowr/.flowr-electron \
  "${IMAGE:-flowr-desktop:dev}" --disable-gpu "$@"
