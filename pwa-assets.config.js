import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...preset,
    transparent: { ...preset.transparent, padding: 0 },
    maskable: { ...preset.maskable, sizes: [] },
    apple: { ...preset.apple, padding: 0 },
  },
  images: ['public/pwa-icon.svg'],
})
