import { apiOrigin } from './shared/ui/apiOrigin'
import { APPEARANCE_STORAGE_KEY } from './shared/ui/appearance'

const staticOrigin = process.env.STATIC_API_ORIGIN

export default defineNuxtConfig({
  runtimeConfig: { public: { apiOrigin: staticOrigin === undefined ? '' : apiOrigin(staticOrigin) } },
  routeRules: { '/studio': { prerender: true } },
  nitro: staticOrigin === undefined ? {} : { output: { dir: '.output/static' } },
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
  vite: { optimizeDeps: { include: ['three', 'three/addons/loaders/GLTFLoader.js', 'three/addons/geometries/RoundedBoxGeometry.js', 'three/addons/objects/Reflector.js', 'vexflow', 'zod', 'jspdf', 'wheel-gestures'] } },
  typescript: {
    strict: true,
  },
})
