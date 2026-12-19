import type { IFetchError } from 'ofetch'
import type { ErrorCode } from '../ui/language'

export function isMissingJobError(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null && 'statusCode' in cause && cause.statusCode === 404
}

export function getUploadErrorCode(cause: unknown): ErrorCode {
  const response = cause as IFetchError<{ data?: { code?: string } }>
  switch (response?.statusCode) {
    case 409: return 'busy'
    case 413: return 'size'
    case 400: return response.data?.data?.code === 'WAV_TOO_LONG' ? 'WAV_TOO_LONG' : 'valid'
    case 415: return 'wav'
    default: return 'upload'
  }
}
