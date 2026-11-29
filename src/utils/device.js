import { IS_ANDROID_APP } from './version'

const DEV_DEVICE_KEY = 'alek-weather-dev-device'
const DEV_DEVICES = ['iphone', 'android', 'tablet', 'desktop']

export const DEV_DEVICE = (() => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  try {
    const param = new URLSearchParams(window.location.search).get('device')?.toLowerCase()
    if (param === 'auto') sessionStorage.removeItem(DEV_DEVICE_KEY)
    else if (DEV_DEVICES.includes(param)) sessionStorage.setItem(DEV_DEVICE_KEY, param)
    const stored = sessionStorage.getItem(DEV_DEVICE_KEY)
    return DEV_DEVICES.includes(stored) ? stored : null
  } catch {
    return null
  }
})()

export const IS_PHONE = (() => {
  if (IS_ANDROID_APP) return true
  if (DEV_DEVICE) return DEV_DEVICE === 'iphone' || DEV_DEVICE === 'android'
  if (typeof window === 'undefined') return false
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const shortest = Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0)
  return coarse && shortest > 0 && shortest < 600
})()

export const IS_DESKTOP = (() => {
  if (IS_ANDROID_APP || IS_PHONE) return false
  if (DEV_DEVICE) return DEV_DEVICE === 'desktop'
  if (typeof window === 'undefined') return false
  const ua = navigator.userAgent
  if (/Android|iPhone|iPad|iPod/i.test(ua) || /Mobi/i.test(ua)) return false
  if (ua.includes('Macintosh') && navigator.maxTouchPoints > 1) return false
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches
})()

export const LOW_END = (() => {
  if (IS_DESKTOP || typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)) return false
  const cores = navigator.hardwareConcurrency ?? 0
  const memory = navigator.deviceMemory ?? 0
  return (cores > 0 && cores <= 4) || (memory > 0 && memory <= 2)
})()
