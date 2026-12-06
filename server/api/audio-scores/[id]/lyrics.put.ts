import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { audioScoreJobs } from '../../../utils/audioScoreJobs'

export default defineEventHandler(async event => ({
  revision: await audioScoreJobs().saveLyrics(getRouterParam(event, 'id') ?? '', await readBody(event)),
}))
