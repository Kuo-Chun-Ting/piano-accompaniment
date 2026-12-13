import { APPEARANCE_STORAGE_KEY } from './shared/ui/appearance'

export default defineNuxtConfig({
  compatibilityDate: '2026-07-18',
  buildDir: process.env.NUXT_BUILD_DIR || '.nuxt',
  devtools: { enabled: process.env.NUXT_DEVTOOLS_ENABLED !== 'false' },
  css: ['~/assets/theme.css'],
  app: {
    head: {
      script: [{
        // Apply a saved appearance before first paint.
        innerHTML: `try{var t=localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_KEY)});if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`,
      }],
    },
  },
  vite: { optimizeDeps: { include: ['vexflow', 'zod', 'jspdf', 'wheel-gestures'] } },
  typescript: {
    strict: true,
  },
})
