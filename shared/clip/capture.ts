interface HandleDevices extends MediaDevices {
  setCaptureHandleConfig(config: { handle?: string; permittedOrigins?: string[] }): void
}

interface TabTrack extends MediaStreamTrack {
  getCaptureHandle(): { handle: string } | null
}

export function matchesTab(stream: MediaStream, handle: string): boolean {
  const video = stream.getVideoTracks()[0] as TabTrack | undefined
  const audio = stream.getAudioTracks()
  return video?.readyState === 'live' && video.getSettings().displaySurface === 'browser'
    && video.getCaptureHandle?.()?.handle === handle && audio.length === 1 && audio[0]?.readyState === 'live'
}

export async function captureTab(signal: AbortSignal): Promise<{ stream: MediaStream; handle: string; stop: () => void }> {
  signal.throwIfAborted()
  const devices = navigator.mediaDevices as HandleDevices
  const handle = crypto.randomUUID()
  devices.setCaptureHandleConfig({ handle, permittedOrigins: [location.origin] })
  let stream: MediaStream | undefined
  let released = false
  function stop(): void {
    stream?.getTracks().forEach(track => track.stop())
    // A late response from an old chooser must not clear the next session's handle.
    if (released) return
    released = true
    signal.removeEventListener('abort', stop)
    devices.setCaptureHandleConfig({})
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    const options = {
      video: { displaySurface: 'browser' }, audio: { suppressLocalAudioPlayback: false, echoCancellation: false },
      preferCurrentTab: true, selfBrowserSurface: 'include', monitorTypeSurfaces: 'exclude',
      surfaceSwitching: 'exclude', systemAudio: 'exclude',
    } as DisplayMediaStreamOptions
    stream = await devices.getDisplayMedia(options)
    signal.throwIfAborted()
    if (!matchesTab(stream, handle)) throw new Error('share')
    return { stream, handle, stop }
  } catch (error) {
    stop()
    throw error
  }
}
