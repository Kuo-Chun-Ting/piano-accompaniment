import { useI18n } from 'vue-i18n'
import type { RollPlayer } from '~/shared/roll/rollPlayer'
import { positionBeat } from '~/shared/roll/playhead'
import { BEATS_PER_MEASURE } from '~/shared/arrangement/scoreTimeline'
import { normalizePlaybackBpm } from '~/shared/audio/playbackTempo'

export type StudioGrid = { player?: RollPlayer; reading: boolean; selecting: boolean; turnPage: (step: -1 | 1) => void }
type Room = { settings: boolean; orbit: boolean; play: (restart: boolean) => void; move: (event: KeyboardEvent) => boolean }
type Studio = {
  grid: Ref<StudioGrid | undefined>
  room: Ref<Room | undefined>
  inRoom: Ref<boolean>
  sheetOpen: Ref<boolean>
  pressed: () => Element | null
}

function ownsKeys(event: KeyboardEvent, pressed: Element | null): boolean {
  if (event.defaultPrevented || event.isComposing || event.metaKey || event.altKey || event.ctrlKey) return true
  const target = event.target
  if (!(target instanceof Element)) return false
  if (target.closest('input:not([type=range]), textarea, select, a[href], [contenteditable], [role=textbox], [role=menu], [data-beat-slot]')) return true
  // Clicking can replace an icon or return focus to a menu trigger. Tab hands keys back to the control.
  return !pressed && !!target.closest('button, summary, [role=button], input[type=range], [role=slider]')
}

function skip(player: RollPlayer, direction: number, fine: boolean): void {
  const count = player.version.measures.length
  if (!count) return
  if (fine) {
    const total = count * BEATS_PER_MEASURE
    const beat = positionBeat(player.position) + direction
    void player.locate(Math.max(0, Math.min(1, beat / total)))
    return
  }
  const bar = Math.max(0, Math.min(count - 1, player.position.measureIndex + direction))
  void player.locate(bar / count)
}

export function useStudioShortcuts({ grid, room, inRoom, sheetOpen, pressed }: Studio) {
  const volume = ref(100)
  const feedback = ref('')
  const { t } = useI18n()
  let timer: ReturnType<typeof setTimeout> | undefined
  onScopeDispose(() => clearTimeout(timer))

  function show(text: string): void {
    feedback.value = text
    clearTimeout(timer)
    timer = setTimeout(() => { feedback.value = '' }, 1200)
  }

  function handle(event: KeyboardEvent): boolean {
    const score = grid.value
    const player = score?.player
    const piano = inRoom.value ? room.value : undefined
    if (!player || sheetOpen.value || piano?.settings || ownsKeys(event, pressed())) return false
    const key = event.key
    const toggle = event.code === 'Space' || key === ' '
    const faster = key === '+' || key === '='
    const slower = key === '-' || key === '−'
    const arrow = key.startsWith('Arrow')
    if (!toggle && key !== 'Home' && !faster && !slower && !arrow) return false
    if (document.querySelector('dialog[open], .score-controls details[open], .score-controls [aria-expanded=true]')) return false
    if (arrow && !piano && score.selecting) return false
    if (arrow && piano && !piano.orbit) {
      if (!piano.move(event)) return false
      event.preventDefault()
      return true
    }
    if (event.shiftKey && !faster && key !== 'ArrowLeft' && key !== 'ArrowRight') return false
    // The same key must not also move a bookmark or step a focused slider.
    event.preventDefault()
    event.stopPropagation()
    if (arrow && !piano && score.reading) {
      score.turnPage(key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1)
    } else if (toggle || key === 'Home') {
      if (!event.repeat) {
        if (!toggle) player.stop()
        if (piano) piano.play(!toggle)
        else void player.playPause()
      }
    } else if (faster || slower) {
      const bpm = normalizePlaybackBpm(player.bpm + (faster ? 5 : -5))
      player.setTempo(bpm)
      show('♩ = ' + bpm)
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      volume.value = Math.max(0, Math.min(100, volume.value + (key === 'ArrowUp' ? 5 : -5)))
      show(t('clip.volume', { level: volume.value }))
    } else {
      skip(player, key === 'ArrowRight' ? 1 : -1, event.shiftKey)
    }
    return true
  }

  return { volume, feedback, handle }
}
