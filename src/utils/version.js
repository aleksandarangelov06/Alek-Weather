import { version } from '../../package.json'

export const APP_VERSION = version
export const ANDROID_VERSION = '2.5'
export const APP_CHANNEL = 'Beta'
export const APP_VERSION_LABEL = APP_CHANNEL ? `${APP_VERSION} ${APP_CHANNEL}` : APP_VERSION
export const ANDROID_VERSION_LABEL = APP_CHANNEL ? `${ANDROID_VERSION} ${APP_CHANNEL}` : ANDROID_VERSION
export const IS_ANDROID_APP =
  typeof location !== 'undefined' && location.hostname === 'appassets.androidplatform.net'
