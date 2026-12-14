import { constrainPanel, placePanel, type PanelPlacement, type PanelPoint } from '~/shared/ui/scorePanel'
import type { ScoreEditor } from './useScoreEditor'
import type { Ref } from 'vue'

export function useScorePanel(panel: Ref<HTMLElement | undefined>, sheet: HTMLElement, editor: ScoreEditor) {
  const pinned = ref(false)
  const position = shallowRef<PanelPlacement>({ left: 0, top: 0 })
  const dragging = ref(false)
  const constrained = ref(false)
  const top = ref(0)
  let detached = false
  let grab: { id: number; dx: number; dy: number } | undefined
  let frame = 0
  const stage = sheet.closest<HTMLElement>('[data-workspace-scroll]')
  const controls = stage?.querySelector<HTMLElement>('[data-score-controls]')
  const style = computed(() => ({
    left: position.value.left + 'px',
    top: position.value.top + 'px',
    '--arrow-y': position.value.arrowY === undefined ? undefined : position.value.arrowY + 'px',
    '--panel-top': top.value + 'px',
  }))

  function bounds(): Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'> {
    top.value = (controls?.getBoundingClientRect().bottom ?? 0) + 8
    return { top: top.value, left: 10, right: window.innerWidth - 10, bottom: window.innerHeight - 10 }
  }

  function moveTo(point: PanelPoint, area = bounds()): void {
    const element = panel.value
    if (!element) return
    position.value = constrainPanel(point, element.getBoundingClientRect(), area)
  }

  function place(reveal = false): void {
    const element = panel.value
    if (!element || !stage) return
    const mobile = window.innerWidth <= 620
    const area = bounds()
    constrained.value = element.offsetHeight >= Math.floor(area.bottom - area.top)
    const target = editor.selection?.kind === 'details' ? sheet.querySelector('h2') :
      sheet.querySelector('.segment.chosen .suggested') ?? sheet.querySelector('.note-anchor, .chord-anchor, .segment.chosen')
    if (!target) return
    if (reveal) {
      const rect = target.getBoundingClientRect()
      const bottom = mobile ? window.innerHeight - element.offsetHeight - 18 : area.bottom
      if (rect.top < area.top || rect.bottom > bottom) stage.scrollTop += rect.y - (area.top + bottom) / 2
      if (rect.left < 0 || rect.right > window.innerWidth) stage.scrollLeft += rect.x - window.innerWidth / 2
    }
    if (mobile) return
    if (detached) return moveTo(position.value, area)
    position.value = placePanel(target.getBoundingClientRect(), element.getBoundingClientRect(), area)
  }

  function togglePin(): void {
    pinned.value = !pinned.value
    detached = true
    moveTo(position.value)
  }

  function startDrag(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || window.innerWidth <= 620) return
    if ((event.target as Element).closest('button, input, select, label, textarea, a')) return
    const element = panel.value!
    const rect = element.getBoundingClientRect()
    grab = { id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top }
    element.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function drag(event: PointerEvent): void {
    if (grab?.id !== event.pointerId) return
    const left = event.clientX - grab.dx
    const top = event.clientY - grab.dy
    if (!dragging.value && Math.hypot(left - position.value.left, top - position.value.top) < 5) return
    dragging.value = true
    detached = true
    moveTo({ left, top })
  }

  function stopDrag(event: PointerEvent): void {
    if (grab?.id !== event.pointerId) return
    grab = undefined
    dragging.value = false
  }

  function onScroll(): void {
    if (!detached) place()
  }

  function revealSelection(): void {
    cancelAnimationFrame(frame)
    place(true)
    frame = requestAnimationFrame(() => place(true))
  }

  watch(() => editor.selection, () => {
    detached = pinned.value
    grab = undefined
    dragging.value = false
  })
  watch([() => editor.selection, () => editor.note], revealSelection, { flush: 'post' })
  watch(panel, (element, _, onCleanup) => {
    if (!element) return
    const observer = new ResizeObserver(() => place())
    observer.observe(element)
    window.addEventListener('resize', revealSelection)
    window.addEventListener('scroll', onScroll, true)
    onCleanup(() => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', revealSelection)
      window.removeEventListener('scroll', onScroll, true)
    })
  }, { flush: 'post' })

  return { pinned, togglePin, style, side: computed(() => position.value.side), constrained, dragging, startDrag, drag, stopDrag }
}
