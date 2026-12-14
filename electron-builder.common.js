/* globals module require */

const placeFfmpegForTarget = require('./script/ffmpeg-for-target')
const checkNativeAddons = require('./script/check-native-addons')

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
  // npm install compiles the native add-ons for the machine it runs on, and electron-builder
  // can't recompile them for another platform: checkNativeAddons fails a package that got the wrong ones.
  npmRebuild: false,
  afterPack: (context) => {
    placeFfmpegForTarget(context)
    checkNativeAddons(context)
  },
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
