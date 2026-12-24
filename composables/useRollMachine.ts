import { BEATS_IN_VIEW, placeRoll, type KeySpan, type RollPlace, type RollSpace } from '~/shared/roll/rollGeometry'
import { createRollScene, type RollScene } from '~/shared/roll/rollScene'
import type { Hole } from '~/shared/roll/rollNotes'

/** Decides each frame which beat stands at the bar. Returns null while the roll is out of sight. */
export type Director = (seconds: number) => number | null
export type RollMachine = ReturnType<typeof useRollMachine>

const AWAY_SECONDS = 0.28
const IN_SECONDS = 0.95
/** Something still changing after the last movement gets a few more frames. */
const SETTLE_MS = 300
const UNMEASURED: RollSpace = { ceiling: 132, line: 600, keys: { left: 0, width: 1000 } }

/** One machine serves the whole page. Changing the song only changes the paper. */
export function useRollMachine(canvas: Ref<HTMLCanvasElement | undefined>) {
  const scene = shallowRef<RollScene>()
  const failed = ref(false)
  const day = useRollDay()
  const layout = shallowRef<RollPlace>(placeRoll(UNMEASURED))
  let director: Director | undefined
  let winding: { from: number, to: number, seconds: number, at: number, done: () => void } | undefined
  let wound = 0
  let frame = 0
  let last = 0
  let movedAt = 0
  let drawn = NaN

  onMounted(() => {
    try {
      scene.value = createRollScene(canvas.value!, redraw)
      blank()
    } catch {
      failed.value = true
    }
    resize()
    window.addEventListener('resize', resize)
    frame = requestAnimationFrame(tick)
  })
  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
    scene.value?.dispose()
  })
  watch([day, scene], () => {
    scene.value?.setDay(day.value)
    redraw()
  })

  function resize(): void {
    scene.value?.resize(window.innerWidth, window.innerHeight, layout.value)
    redraw()
  }
  /** The paper hangs between the controls and the keyboard, and both change with the window and with editing. */
  function place(space: RollSpace): void {
    const { ceiling, line, keys } = layout.value
    if (Math.abs(space.ceiling - ceiling) < 1 && Math.abs(space.line - line) < 1 && space.keys.left === keys.left && space.keys.width === keys.width) return
    layout.value = placeRoll(space)
    resize()
  }
  /** Follows the keyboard while it slides, without laying out the page again. */
  function slide(keys: KeySpan): void {
    if (failed.value) layout.value = placeRoll({ ...layout.value, keys })
    else if (scene.value?.setKeys(keys)) redraw()
  }

  function tick(now: number): void {
    frame = requestAnimationFrame(tick)
    const seconds = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    wind(seconds)
    const beat = director ? director(seconds) : 0
    if (beat === null || !scene.value) return
    const next = beat + wound
    if (next !== drawn) movedAt = now
    drawn = next
    if (now - movedAt < SETTLE_MS) scene.value.render(next)
  }

  function wind(seconds: number): void {
    if (!winding) return
    winding.at = Math.min(1, winding.at + seconds / winding.seconds)
    const { from, to, at, done } = winding
    wound = from + (to - from) * (1 - (1 - at) ** 3)
    // The old song fades as it is pulled away. The next one arrives already lit.
    scene.value?.setLight(to < 0 ? 1 - at : 1)
    if (at < 1) return
    winding = undefined
    done()
  }
  function startWinding(from: number, to: number, seconds: number): Promise<void> {
    winding?.done()
    if (!scene.value || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      winding = undefined
      wound = 0
      scene.value?.setLight(1)
      return Promise.resolve()
    }
    return new Promise(done => { winding = { from, to, seconds, at: 0, done } })
  }

  function windAway(): Promise<void> {
    return startWinding(wound, -BEATS_IN_VIEW / 2, AWAY_SECONDS)
  }
  function windIn(): void {
    wound = -BEATS_IN_VIEW
    void startWinding(wound, 0, IN_SECONDS)
  }

  function hang(next: Hole[]): void {
    scene.value?.setHoles(next)
    redraw()
  }
  function blank(): void {
    hang([])
    winding?.done()
    winding = undefined
    wound = 0
    scene.value?.setLight(1)
  }

  function direct(next: Director | undefined): void {
    director = next
    redraw()
  }
  function redraw(): void {
    drawn = NaN
  }

  return { canvas, scene, failed, day, layout, hang, blank, windAway, windIn, direct, redraw, place, slide }
}
