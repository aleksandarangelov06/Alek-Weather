import { IS_ANDROID_APP } from './version'

export const APK_URL =
  'https://github.com/aleksandarangelov06/Alek-Weather/releases/latest/download/AlekWeather.apk'

export const isAndroidWeb = () =>
  !IS_ANDROID_APP &&
  typeof navigator !== 'undefined' &&
  /Android/i.test(navigator.userAgent)
