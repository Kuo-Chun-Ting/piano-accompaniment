import type { IFetchError } from 'ofetch'
import { AUDIO_BUSY_MESSAGE, AUDIO_SIZE_ERROR } from './job'
import { AUDIO_DURATION_ERROR } from './uploadWav'

export function isMissingJobError(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null && 'statusCode' in cause && cause.statusCode === 404
}

export function getUploadErrorMessage(cause: unknown): string {
  const response = cause as IFetchError<{ data?: { code?: string } }>
  switch (response?.statusCode) {
    case 409: return AUDIO_BUSY_MESSAGE
    case 413: return AUDIO_SIZE_ERROR
    case 400: return response.data?.data?.code === 'WAV_TOO_LONG' ? AUDIO_DURATION_ERROR : 'Choose a valid WAV file and try again.'
    case 415: return 'Choose a WAV file.'
    default: return 'We couldn’t confirm your upload. Please try again later.'
  }
}
