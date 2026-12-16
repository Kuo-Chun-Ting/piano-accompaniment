import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test as base, type Browser, type BrowserContext } from '@playwright/test'
import { apiOrigin } from '../../shared/ui/apiOrigin'

export { expect, type Page } from '@playwright/test'

export const backend = 'http://127.0.0.1:3400'
type Tool = 'bs-roformer-infer' | 'transkun' | 'all-in-one-infer' | 'transcribe-lyrics.py'

interface ApiTraffic {
  jobs: string[]
  unexpected: string[]
  inference: (tool: Tool, action: 'hold' | 'fail' | 'release') => void
}

async function guardApi(context: BrowserContext, api: ApiTraffic): Promise<void> {
  if (!process.env.STATIC_API_ORIGIN) return
  const origin = apiOrigin(process.env.STATIC_API_ORIGIN)

  // Page mocks run first. Check their destination even when they fulfill the request.
  context.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname.startsWith('/api/') && url.origin !== origin) {
      api.unexpected.push(`Wrong API origin: ${request.url()}`)
    }
  })
  await context.route(url => url.origin === origin || url.pathname.startsWith('/api/'), async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin || !url.pathname.startsWith('/api/')) {
      api.unexpected.push(request.url())
      return route.abort()
    }
    const response = await route.fetch({ url: backend + url.pathname + url.search, maxRedirects: 0 })
    if (request.method() === 'POST' && url.pathname === '/api/audio-scores' && response.status() === 202) {
      api.jobs.push((await response.json()).id)
    }
    await route.fulfill({ response })
  })
}

export const test = base.extend<{ api: ApiTraffic, newPage: Browser['newPage'] }>({
  api: async ({ request }, use) => {
    const controls = new Set<string>()
    const api: ApiTraffic = {
      jobs: [],
      unexpected: [],
      inference(tool, action) {
        const file = join(process.env.E2E_CONTROL_DIR!, tool)
        controls.add(file)
        if (action === 'release') rmSync(file, { force: true })
        else writeFileSync(file, action)
      },
    }
    try {
      await use(api)
    } finally {
      for (const file of controls) rmSync(file, { force: true })
      // Cancel any unfinished work, then remove terminal records left by failed/cancelled jobs.
      const pending = []
      for (const id of api.jobs) {
        const url = backend + '/api/audio-scores/' + id
        const response = await request.delete(url)
        if (response.status() === 202) pending.push(url)
        else expect(response.status()).toBe(404)
      }
      if (process.env.E2E_CONTROL_DIR) {
        await expect.poll(async () => {
          const response = await request.get(backend + '/api/ready')
          return response.json()
        }, { timeout: 15_000 }).toEqual({ ready: true, busy: false })
      }
      for (const url of pending) {
        expect([202, 404]).toContain((await request.delete(url)).status())
      }
    }
    expect(api.unexpected, 'Unexpected API requests').toEqual([])
  },
  context: async ({ context, api }, use) => {
    await guardApi(context, api)
    await use(context)
  },
  newPage: async ({ browser, api }, use) => {
    await use(async options => {
      const page = await browser.newPage(options)
      await guardApi(page.context(), api)
      return page
    })
  },
})
