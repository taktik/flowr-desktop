# syntax=docker/dockerfile:1
# Build from the repository root (the npmrc holds the npm.taktik.be login the lockfile needs):
# docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc -t flowr-desktop .

FROM node:22.23-bookworm AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci
COPY . .
# electron-builder names the folder linux-unpacked on x64 and linux-arm64-unpacked on arm64.
RUN npm run build \
  && npx electron-builder --config electron-builder.common.js --linux dir --publish never \
  && mv dist/linux*-unpacked /out

FROM debian:bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-dejavu-core \
    fonts-noto-color-emoji \
    libasound2 \
    libatspi2.0-0 \
    libdrm2 \
    libegl1 \
    libgbm1 \
    libgl1 \
    libgl1-mesa-dri \
    libgtk-3-0 \
    libnotify4 \
    libnss3 \
    libpulse0 \
    libsecret-1-0 \
    libuuid1 \
    libx11-xcb1 \
    libxkbcommon0 \
    libxss1 \
    libxtst6 \
    mesa-va-drivers \
    # network-everywhere finds the MAC address in the device id with netstat and ifconfig.
    net-tools \
    xdg-utils \
  && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 1000 flowr
# Chromium isolates its renderers with user namespaces, which the seccomp profile allows (docker/seccomp-chromium.json).
COPY --from=build /out /opt/flowr-desktop

USER flowr
ENV HOME=/home/flowr
# ~/.flowr holds the config and the device id FlowR knows this machine by; ~/.flowr-electron the browser data and log.log.
RUN mkdir -p /home/flowr/.flowr /home/flowr/.flowr-electron
VOLUME ["/home/flowr/.flowr", "/home/flowr/.flowr-electron"]
ENTRYPOINT ["/opt/flowr-desktop/flowr-desktop"]
