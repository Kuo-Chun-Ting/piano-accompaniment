// Served only by Playwright at the IFrame API URL. Chromium captures real tab audio.
window.YT = {
  Player: class {
    constructor(target, { videoId, events }) {
      this.id = videoId
      this.video = document.createElement('video')
      this.video.style.width = '100%'
      this.video.style.height = '100%'
      this.video.onclick = () => this.video.paused ? this.video.play() : this.video.pause()
      this.video.onplaying = () => events.onStateChange({ data: 1 })
      this.video.onpause = () => events.onStateChange({ data: 2 })
      target.replaceWith(this.video)
      this.video.onloadedmetadata = events.onReady
      this.video.onerror = events.onError
      // The local static server doesn't support byte ranges. Seek in memory.
      fetch('/clip-check.webm').then(response => response.blob()).then(file => {
        if (this.video.isConnected) this.video.src = URL.createObjectURL(file)
      })
    }

    getVolume() { return this.video.volume * 100 }
    setVolume(value) { this.video.volume = value / 100 }
    mute() { this.video.muted = true }
    unMute() { this.video.muted = false }
    isMuted() { return this.video.muted }
    getVideoUrl() { if (!this.loading) return 'https://youtu.be/' + this.id }
    getVideoData() { return { title: 'Piano Study' } }
    getDuration() { return this.video.duration }
    getPlaybackRate() { if (!this.loading) return this.video.playbackRate }
    getCurrentTime() { return this.stalled ? this.start : this.video.currentTime }
    getPlayerState() {
      if (this.loading) return -1
      if (this.video.ended) return 0
      if (this.video.seeking || this.video.readyState < 3) return 3
      return this.video.paused ? 2 : 1
    }

    loadVideoById({ videoId, startSeconds }) {
      if (videoId !== this.id) throw new Error('Unexpected video')
      this.start = startSeconds
      this.stalled = this.video.hasAttribute('data-stalled')
      // loadVideoById clears the IFrame metadata until playback resumes.
      this.loading = true
      this.video.requestVideoFrameCallback(() => { this.loading = false })
      this.video.currentTime = this.start
      void this.video.play()
    }

    seekTo(seconds) { this.video.currentTime = seconds }
    playVideo() { void this.video.play() }
    pauseVideo() { this.video.pause() }
    destroy() {
      this.video.pause()
      URL.revokeObjectURL(this.video.src)
      this.video.remove()
    }
  },
}
window.onYouTubeIframeAPIReady()
