import { audioScoreJobs } from '../utils/audioScoreJobs'

const CLEANUP_INTERVAL_MS = 10 * 60 * 1000

export default defineNitroPlugin((app) => {
  const cleanup = setInterval(() => {
    audioScoreJobs().removeExpired().catch(error => console.error('[audio-score] cleanup', error))
  }, CLEANUP_INTERVAL_MS)
  cleanup.unref()
  app.hooks.hook('close', () => {
    clearInterval(cleanup)
    audioScoreJobs().close()
  })
})
