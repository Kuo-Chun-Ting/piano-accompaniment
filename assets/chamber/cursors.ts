import { tapOnly } from '~/shared/salon/chamber'
import grip from './hands/closed-84.png'

type Hand = 'point' | 'open' | 'closed'
const draggable = new Set(['Weight', 'Pull', 'Knob', 'Lid', 'Prop', 'window', 'curtain', 'next', 'back'])

export function handPose(target: string, held = false): Hand | undefined {
  if (target === 'orbit' || target === 'floor') return held ? 'closed' : undefined
  if (tapOnly(target) || /^key\d+$/.test(target)) return 'point'
  if (draggable.has(target) || /^book\d+$/.test(target)) return held ? 'closed' : 'open'
}

export function pullTravel(pixels: number, stroke: number): number {
  return .032 * Math.min(1, Math.max(0, pixels / Math.max(1, stroke)))
}

// Keep a second click on the same thin cord. A tap has no initial displacement.
export function pullReturn(seconds: number, displacement: number): number {
  const t = Math.max(0, seconds) / .24
  if (t >= 1) return 0
  return displacement * (1 - t) ** 3 + .004 * Math.sin(Math.PI * t) ** 2
}

// The mouse can travel beyond a physical stop. Only those short strokes
// need a hand projected onto the part instead of the native cursor.
export function contactHand(canvas: HTMLCanvasElement) {
  const image = new Image()
  image.className = 'room-contact'
  image.alt = ''
  image.hidden = true
  image.src = grip
  canvas.after(image)

  function hide(): void {
    image.hidden = true
    delete canvas.dataset.contact
  }

  function show(x: number, y: number, angle: number): void {
    if (!image.naturalWidth) return
    image.style.transform = `translate3d(${x - 15}px,${y - 13}px,0) rotate(${angle}rad)`
    image.hidden = false
    canvas.dataset.contact = ''
  }

  return { show, hide, dispose() { hide(); image.remove() } }
}

// A short click should show the same downstroke as a sustained press.
export function pressFrame(elapsed: number, released = Infinity): number {
  const down = elapsed / 86
  const up = 1 - (elapsed - Math.max(released, 90)) / 115
  return Math.round(5 * Math.max(0, Math.min(down, 1, up)))
}

export function fingertip() {
  let cancel = (): void => {}

  function press(event: PointerEvent): void {
    cancel()
    if (event.pointerType !== 'mouse' || (event.shiftKey && event.target instanceof HTMLCanvasElement) || event.button !== 0 || event.ctrlKey || !(event.target instanceof Element)) return
    const target = event.target.closest<HTMLElement>('button:not(:disabled),a[href],.room-song input,.room-canvas[data-hand=point]')
    if (!target || matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const start = performance.now()
    const controller = new AbortController()
    const options = { signal: controller.signal, capture: true }
    let released = Infinity
    let frame = 0
    cancel = () => {
      controller.abort()
      cancelAnimationFrame(frame)
      target.style.removeProperty('--fingertip')
    }
    const draw = (): void => {
      const elapsed = performance.now() - start
      const index = pressFrame(elapsed, released)
      if (!index && elapsed >= 90) return cancel()
      if (target instanceof HTMLCanvasElement && target.dataset.hand !== 'point') return cancel()
      target.style.setProperty('--fingertip', index ? `var(--hand-press${index})` : 'var(--hand-point)')
      if (index < 5 || released !== Infinity) frame = requestAnimationFrame(draw)
    }
    window.addEventListener('pointerup', up => {
      if (up.pointerId !== event.pointerId) return
      released = performance.now() - start
      cancelAnimationFrame(frame)
      draw()
    }, options)
    window.addEventListener('blur', cancel, { signal: controller.signal })
    window.addEventListener('pointercancel', cancel, options)
    target.addEventListener('pointerleave', cancel, { signal: controller.signal })
    draw()
  }
  return { press, cancel: () => cancel() }
}
