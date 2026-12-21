import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Orange padding (not white) around the logo for Android adaptive icons and iPhone home screens
const orange = { background: '#f97316' }

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: orange },
    apple: { ...minimal2023Preset.apple, resizeOptions: orange },
  },
  images: ['public/icon.svg'],
})
