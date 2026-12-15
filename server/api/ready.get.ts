import { defineEventHandler, setHeader } from 'h3'
import { isAudioScoreBusy } from '../utils/audioScoreJobs'

// The container starts Nitro only after the models are ready.
export default defineEventHandler(event => {
  setHeader(event, 'Cache-Control', 'no-store')
  return { ready: true, busy: isAudioScoreBusy() }
})
