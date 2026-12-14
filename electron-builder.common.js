/* globals module require */

const placeFfmpegForTarget = require('./script/ffmpeg-for-target')

module.exports = {
  appId: 'org.taktik.flowr.pcClient',
  productName: 'flowr-desktop',
  artifactName: '${productName}-${version}-${os}-${arch}.${ext}',
  nsis: {
    include: 'static/installer.nsh',
    oneClick: false,
    allowToChangeInstallationDirectory: true
  },

  asar: false,
  // node-window-manager and extract-file-icon are N-API addons, built once by npm install;
  // electron-builder can't rebuild them for another platform, and Linux never loads them.
  npmRebuild: false,
  afterPack: placeFfmpegForTarget,
  directories: {
    output: 'dist',
    buildResources: 'static/app-icons'
  },
  files: ['build/**/*', 'package.json', 'script/beid/**/*'],
  linux: {
    category: 'Network',
    target: [
      {
        target: 'deb',
        arch: ['x64', 'arm64']
      }
    ]
  },
  deb: {
    depends: ['ffmpeg']
  },
  win: {
    target: [
      {
        target: 'zip',
        arch: ['x64']
      },
      {
        target: 'nsis',
        arch: ['x64']
      }
    ]
  },
  mac: {
    category: 'public.app-category.navigation'
  }
}
