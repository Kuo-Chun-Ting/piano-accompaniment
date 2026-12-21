export function canRecordClip(): boolean {
  const { userAgent, maxTouchPoints, mediaDevices } = navigator
  const desktop = /Windows NT|Macintosh|X11/.test(userAgent) && !/Android|Mobile/.test(userAgent)
  const chrome = /Chrome\//.test(userAgent) && !/Edg\/|OPR\//.test(userAgent)
  if (!desktop || !chrome || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return false
  return Boolean(window.isSecureContext && typeof mediaDevices?.getDisplayMedia === 'function'
    && 'setCaptureHandleConfig' in mediaDevices
    && window.MediaStreamTrack && 'getCaptureHandle' in window.MediaStreamTrack.prototype
    && window.AudioContext && window.AudioWorkletNode)
}
