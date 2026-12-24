import { loadPictures, printPage } from '~/shared/roll/cloth/clothPrint'
import { createClothScene, type ClothFrame, type ClothPose, type ClothScene } from '~/shared/roll/cloth/clothScene'

type Places = {
  canvas: Ref<HTMLCanvasElement | undefined>
  /** Everything the canvas covers. */
  stage: Ref<HTMLElement | undefined>
  /** The page in front of the cloth, which is exactly as large as the hanging part. */
  sheet: Ref<HTMLElement | undefined>
}
type ClothLook = {
  /** The rest of the cloth is wound below, or the sheet ends in a rod. */
  bolt: boolean
  pictures: string[]
}
type Move = {
  /** Until the page can be used, and until the last fold is gone. */
  ready: number
  seconds: number
  pose: (seconds: number) => Omit<ClothPose, 'printed'>
  /** Numbers the cloth from the new page, once nothing moves any more. */
  after?: () => void
  done: () => void
}

const NARROW = 620
const RADII = { wide: { roller: 17, bolt: 23, rod: 11 }, narrow: { roller: 12, bolt: 16, rod: 8 } }
const FALL = { ready: 2.05, seconds: 3 }
const RISE = { ready: 1.6, seconds: 2.5 }
const LIFT_SECONDS = 0.55
/** The page fades in over the print, which leaves once it is covered. */
const HANDOVER_SECONDS = 0.2
/** A slow connection gets the still picture instead of an empty room. */
const PATIENCE_MS = 4000

/** Moves the cloth between pages. Without 3D every move is over at once and a rendered picture stands in. */
export function useRollCloth({ canvas, stage, sheet }: Places, { bolt, pictures }: ClothLook) {
  const failed = ref(false)
  /** The page can be read and used. */
  const still = ref(false)
  const hung = ref(false)
  const calm = ref(false)
  let scene: ClothScene | undefined
  let starting: Promise<void> | undefined
  let move: Move | undefined
  let frame: ClothFrame
  let clock = 0
  let request = 0
  let lit = { dark: 0, beam: 0 }
  let gone = false
  let sizes: ResizeObserver | undefined

  onMounted(() => {
    calm.value = matchMedia('(prefers-reduced-motion: reduce)').matches
    sizes = new ResizeObserver(() => { if (!move) settle() })
    for (const element of [stage.value, sheet.value]) if (element) sizes.observe(element)
    canvas.value?.addEventListener('webglcontextlost', giveUp)
  })
  onBeforeUnmount(() => {
    gone = true
    cancelAnimationFrame(request)
    sizes?.disconnect()
    move?.done()
    scene?.dispose()
  })

  function giveUp(): void {
    failed.value = true
    scene?.dispose()
    scene = undefined
    skip()
  }
  function start(): Promise<void> {
    starting ??= (async () => {
      const made = createClothScene(canvas.value!)
      const late = new Promise<never>((_, reject) => { setTimeout(() => reject(new Error('slow')), PATIENCE_MS) })
      // A scene that arrives after all is not used any more.
      made.then(value => { if (failed.value || gone) value.dispose() }).catch(() => undefined)
      const [ready] = await Promise.race([Promise.all([made, loadPictures(pictures), document.fonts?.ready]), late])
      if (gone) return
      scene = ready
      scene.light(lit.dark, lit.beam)
    })().catch(() => { failed.value = true })
    return starting
  }

  function measure(): void {
    if (!stage.value || !sheet.value) return
    const page = sheet.value.getBoundingClientRect()
    const around = stage.value.getBoundingClientRect()
    const radii = around.width < NARROW ? RADII.narrow : RADII.wide
    frame = { left: page.left - around.left, top: page.top - around.top, width: page.width, height: page.height, roller: radii.roller, lower: bolt ? radii.bolt : radii.rod, bolt }
    scene?.resize(around.width, around.height, frame)
  }
  function print(side: 'first' | 'second', page: HTMLElement): void {
    if (scene && sheet.value) scene.print(side, printPage(page, sheet.value.getBoundingClientRect(), Math.min(2, devicePixelRatio)))
  }

  /** The cloth falls with this page on it. */
  async function drop(page: () => HTMLElement | undefined): Promise<void> {
    still.value = false
    await start()
    hung.value = true
    await laidOut()
    if (gone || !begin()) return
    const { height } = frame
    const found = page()
    if (found) print('second', found)
    await run({
      ...FALL,
      pose: seconds => {
        const shown = Math.max(1, travel('fall', seconds) * height)
        return { shown, paid: height - shown, seam: 0, bend: { part: 'fall', seconds }, arriving: (1 - ease(seconds / 0.32)) }
      },
    })
  }

  /** Call this while the old page is still laid out. The earlier page is the upper one. */
  function remember(page: HTMLElement | undefined, forward: boolean): void {
    if (page) print(forward ? 'first' : 'second', page)
  }
  /** Runs the cloth on to the page below, or back to the one above. */
  async function wind(page: () => HTMLElement | undefined, forward: boolean): Promise<void> {
    still.value = false
    await laidOut()
    if (gone || !begin()) return
    const { height } = frame
    const found = page()
    if (found) print(forward ? 'second' : 'first', found)
    if (!forward) scene?.wind(-height)
    await run({
      ...RISE,
      pose: seconds => {
        const travelled = travel('rise', seconds) * height
        return { shown: height, paid: forward ? travelled : height - travelled, seam: height, bend: { part: 'rise', seconds }, arriving: 0 }
      },
      after: () => { if (forward) scene?.wind(height) },
    })
  }

  /** Winds the whole sheet up again. */
  async function lift(): Promise<void> {
    still.value = false
    if (begin()) {
      const { height } = frame
      await run({
        ready: LIFT_SECONDS, seconds: LIFT_SECONDS,
        pose: seconds => {
          const share = (seconds / LIFT_SECONDS) ** 2
          const shown = Math.max(1, (1 - share) * height)
          return { shown, paid: height - shown, seam: 0, bend: { part: 'rise', seconds }, arriving: ease((share - 0.6) / 0.4) }
        },
      })
    }
    hung.value = false
    still.value = false
  }

  /** Parts that measure themselves need a frame before the page can be printed. */
  async function laidOut(): Promise<void> {
    await nextTick()
    if (!scene || calm.value) return
    for (let frames = 0; frames < 2; frames++) await new Promise(requestAnimationFrame)
  }
  /** False when there is nothing to show moving. Then the page simply appears. */
  function begin(): boolean {
    conclude()
    measure()
    if (scene && !calm.value) return true
    settle()
    still.value = true
    return false
  }
  function run(next: Omit<Move, 'done'>): Promise<void> {
    clock = 0
    let last = performance.now()
    return new Promise(done => {
      move = { ...next, done }
      const step = (now: number): void => {
        if (!move) return
        clock += Math.min(0.05, (now - last) / 1000)
        last = now
        if (clock >= move.ready && !still.value) arrive()
        if (clock >= move.seconds) return finish()
        scene?.render({ ...move.pose(clock), printed: clock < move.ready + HANDOVER_SECONDS })
        request = requestAnimationFrame(step)
      }
      step(last)
    })
  }
  function arrive(): void {
    still.value = true
    move?.done()
  }
  function finish(): void {
    conclude()
    settle()
  }
  function conclude(): void {
    cancelAnimationFrame(request)
    const ended = move
    move = undefined
    ended?.after?.()
    ended?.done()
  }
  /** The cloth at rest, with the page itself in front. */
  function settle(): void {
    if (!scene || !hung.value) return
    measure()
    scene.render({ shown: frame.height, paid: 0, seam: 0, printed: false, arriving: 0 })
  }
  function skip(): void {
    if (!move) return
    clock = Math.max(clock, move.ready)
    if (!still.value) arrive()
    finish()
  }

  function travel(part: 'fall' | 'rise', seconds: number): number {
    return scene?.travel(part, seconds) ?? 1
  }
  function light(dark: number, beam: number): void {
    lit = { dark, beam }
    scene?.light(dark, beam)
    if (!move) settle()
  }

  return { failed, still, hung, calm, drop, remember, wind, lift, skip, light }
}

function ease(share: number): number {
  const t = Math.min(1, Math.max(0, share))
  return t * t * (3 - 2 * t)
}
