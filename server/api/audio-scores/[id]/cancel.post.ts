import { defineEventHandler, getRouterParam } from 'h3'
import { audioScoreJobs } from '../../../utils/audioScoreJobs'

export default defineEventHandler(event => audioScoreJobs().cancel(getRouterParam(event, 'id') ?? ''))
