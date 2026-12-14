import { defineEventHandler, getHeader, getRouterParam, setHeader } from 'h3'
import { PIANO_AUDIO_TYPE } from '../../../../shared/audio/referenceAudio'
import { audioScoreJobs } from '../../../utils/audioScoreJobs'
import { sendRangeFile } from '../../../services/rangeFile'

export default defineEventHandler(async (event) => {
  const path = await audioScoreJobs().audioPath(getRouterParam(event, 'id') ?? '')
  setHeader(event, 'Cache-Control', 'private, no-store')
  await sendRangeFile(event.node.res, path, PIANO_AUDIO_TYPE, getHeader(event, 'range'), event.method === 'HEAD')
})
