import type { Ref } from 'vue'
import WheelGestures, { type WheelEventState } from 'wheel-gestures'
import { findScorePage, paginateScore, type ScorePage } from '~/shared/ui/scorePages'

/** Space kept above and below each page's lines, in sheet pixels. */
const PAGE_MARGIN = 24
/** Physical keys, so they work whatever input method is on. */
const NEXT_PAGE_KEYS = new Set(['ArrowRight', 'ArrowDown', 'PageDown', 'Space'])
const PREVIOUS_PAGE_KEYS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp'])
/** How long a page takes to slide over, in milliseconds. */
const SLIDE_MS = 300
/** Letting go faster than this, in pixels per millisecond, turns the page however short the swipe. */
const FLICK_SPEED = 0.4
/** Finger travel, in pixels, before a touch counts as a swipe rather than a tap. */
const TOUCH_SLOP = 10
/** Finger samples this recent, in milliseconds, give the speed at release. */
const SPEED_WINDOW_MS = 100

type Motion = 'rest' | 'drag' | 'slide'

interface ReadingModeOptions {
  /** Element shown fullscreen. */
  root: Ref<HTMLElement | null>
  /** Scrolling area that holds the score sheet and its `.system-row` lines. */
  stage: Ref<HTMLElement | null>
  /** Holds one `[data-reading-neighbor]` element for the previous page (-1) and one for the next (1). */
  neighbors: Ref<HTMLElement | null>
  /** Whether reading mode may start now. */
  canEnter: () => boolean
  /** Runs before the controls disappear, e.g. to pause playback. */
  beforeEnter: () => void
}

/**
 * Reading mode is for playing from the score alone: only the score and an Exit button stay,
 * and the score turns page by page like paper instead of scrolling. A swipe drags the page with the
 * neighbouring page beside it; letting go past half the width, or with a flick, slides it over.
 * Turning past the last page shows the first, and back from the first shows the last.
 */
export function useReadingMode({ root, stage, neighbors, canEnter, beforeEnter }: ReadingModeOptions) {
  const reading = ref(false)
  const exitIdle = ref(false)
  const pages = shallowRef<ScorePage[]>([])
  const pageIndex = ref(0)
  const scale = ref(1)
  const sheetHeight = ref(0)
  const stageWidth = ref(0)
  /** Where the live sheet sits in the stage, so the neighbour copies line up with it. */
  const sheetBox = shallowRef({ left: 0, top: 0, width: 0 })
  /** Sideways shift that centres the scaled sheet in the window, in screen pixels. */
  const centre = ref(0)
  /** Sideways shift of the shown page while it is dragged or sliding, in screen pixels. */
  const offset = ref(0)
  const motion = ref<Motion>('rest')
  /** The line that begins the shown page; pages are rebuilt around it when the window changes size. */
  let anchorRow = 0
  /** Page shown once the current slide ends. */
  let slideTarget = 0
  let slideTimer: ReturnType<typeof setTimeout> | undefined
  let exitTimer: ReturnType<typeof setTimeout> | undefined
  let observer: ResizeObserver | undefined
  let wheel: ReturnType<typeof WheelGestures> | undefined
  let wheelDragging = false
  let touch: { id: number, x: number, y: number, swiping: boolean, samples: { x: number, t: number }[] } | undefined
  /** Whether the browser last reported our element as fullscreen. */
  let fullscreen = false
  /** Fullscreen requests and exits run one after another; the browser loses a request made while it is still leaving. */
  let fullscreenQueue: Promise<void> = Promise.resolve()
  let fullscreenPending = 0

  function wrap(index: number): number {
    const count = pages.value.length
    return ((index % count) + count) % count
  }

  function pageStyle(page: ScorePage, shift: number) {
    return {
      transform: `translate(${centre.value + shift}px, ${-page.start * scale.value}px) scale(${scale.value})`,
      clipPath: `inset(${page.start}px 0 ${Math.max(0, sheetHeight.value - page.end)}px 0)`,
      transition: motion.value === 'slide' ? `transform ${SLIDE_MS}ms cubic-bezier(.2, .8, .2, 1)` : 'none',
    }
  }

  const sheetStyle = computed(() => {
    const page = pages.value[pageIndex.value]
    return reading.value && page ? pageStyle(page, offset.value) : undefined
  })

  /** Copies of the sheet, one page to the left and one to the right, that slide in beside the shown page. */
  function neighborStyle(side: -1 | 1) {
    const page = pages.value[wrap(pageIndex.value + side)]
    if (!reading.value || pages.value.length < 2 || !page) return { display: 'none' }
    const { left, top, width } = sheetBox.value
    return { left: `${left}px`, top: `${top}px`, width: `${width}px`, ...pageStyle(page, offset.value + side * stageWidth.value) }
  }

  function sheet(): HTMLElement | null {
    return stage.value?.querySelector<HTMLElement>('.score-sheet:not([data-reading-neighbor] *)') ?? null
  }

  function rows(): HTMLElement[] {
    return [...(sheet()?.querySelectorAll<HTMLElement>('.system-row') ?? [])]
  }

  /** The first line not hidden behind the toolbar in the scrolling view. */
  function topVisibleRow(): number {
    const area = stage.value
    if (!area) return 0
    const top = area.querySelector('[data-score-controls]')?.getBoundingClientRect().bottom ?? area.getBoundingClientRect().top
    return Math.max(0, rows().findIndex(row => row.getBoundingClientRect().bottom > top))
  }

  /** A one-page score has nothing to slide in, so it is not copied. */
  function copyNeighbors(element: HTMLElement) {
    for (const holder of neighbors.value?.querySelectorAll<HTMLElement>('[data-reading-neighbor]') ?? []) {
      if (pages.value.length < 2) {
        holder.replaceChildren()
        continue
      }
      const copy = element.cloneNode(true) as HTMLElement
      copy.removeAttribute('style')
      holder.replaceChildren(copy)
    }
  }

  /** Renews one part of the copies. Nothing is laid out again, so the open page and a running slide stay as they are. */
  function refreshNeighbors(selector: string) {
    const current = sheet()?.querySelector(selector)
    if (!current) return
    for (const copy of neighbors.value?.querySelectorAll(selector) ?? []) copy.replaceWith(current.cloneNode(true))
  }

  function layoutPages() {
    const area = stage.value
    const element = sheet()
    if (!area || !element?.offsetWidth) return
    settle()
    const boxes = rows().map(row => ({ top: row.offsetTop, bottom: row.offsetTop + row.offsetHeight }))
    // Shrink further when the title with the first line, or any single line, is taller than the window.
    const tallest = Math.max(1, (boxes[0]?.bottom ?? 0) + PAGE_MARGIN, ...boxes.map(box => box.bottom - box.top + 2 * PAGE_MARGIN))
    stageWidth.value = area.clientWidth
    scale.value = Math.min(1, area.clientWidth / element.offsetWidth, area.clientHeight / tallest)
    centre.value = (area.clientWidth - element.offsetWidth * scale.value) / 2 - element.offsetLeft
    sheetHeight.value = element.offsetHeight
    sheetBox.value = { left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth }
    pages.value = paginateScore(boxes, area.clientHeight / scale.value, PAGE_MARGIN)
    pageIndex.value = findScorePage(pages.value, anchorRow)
    copyNeighbors(element)
  }

  /** Ends a slide at once, as if its animation had finished. */
  function settle() {
    clearTimeout(slideTimer)
    if (motion.value === 'slide') {
      pageIndex.value = slideTarget
      anchorRow = pages.value[slideTarget]?.firstRow ?? anchorRow
    }
    offset.value = 0
    motion.value = 'rest'
  }

  /** Shows the page that holds a bar, counted from 1. The same line is kept when the window changes size and when reading ends. */
  function showBar(bar: number) {
    const row = rows().findIndex(item => Number(item.dataset.lastBar) >= bar)
    // A page held by a finger is not taken away.
    if (row < 0 || motion.value === 'drag') return
    settle()
    anchorRow = row
    pageIndex.value = findScorePage(pages.value, row)
  }

  /** Slides from wherever the page is now: 1 to the next page, -1 to the previous, 0 back into place. */
  function slide(step: -1 | 0 | 1) {
    clearTimeout(slideTimer)
    slideTarget = step ? wrap(pageIndex.value + step) : pageIndex.value
    motion.value = 'slide'
    offset.value = -step * stageWidth.value
    slideTimer = setTimeout(settle, SLIDE_MS)
  }

  /** Keys turn with the same slide; a turn while one is still sliding finishes that one first. */
  async function turnPage(step: -1 | 1) {
    if (pages.value.length < 2) return
    settle()
    // Let the page come to rest on screen first, so the slide animates from there.
    await nextTick()
    void stage.value?.offsetWidth
    slide(step)
  }

  function startDrag() {
    settle()
    motion.value = 'drag'
  }

  function drag(distance: number) {
    offset.value = Math.max(-stageWidth.value, Math.min(stageWidth.value, distance))
  }

  /** Past half the width, or let go with a flick in the same direction, turns; otherwise springs back. */
  function release(speed: number) {
    if (motion.value !== 'drag') return
    const distance = offset.value
    const flick = Math.abs(speed) >= FLICK_SPEED && Math.sign(speed) === Math.sign(distance)
    const turn = distance !== 0 && pages.value.length > 1 && (Math.abs(distance) > stageWidth.value / 2 || flick)
    slide(turn ? (distance < 0 ? 1 : -1) : 0)
  }

  /** Two-finger trackpad swipes, with momentum told apart from the fingers by wheel-gestures. */
  function onWheel({ axisDelta: [deltaX, deltaY], axisMovement, axisVelocity, isMomentum, isEnding, previous }: WheelEventState) {
    if (!reading.value) return
    if (!wheelDragging && !isMomentum && Math.abs(deltaX) > Math.abs(deltaY)) {
      wheelDragging = true
      startDrag()
    }
    if (!wheelDragging) return
    const fingersLifted = isMomentum && previous && !previous.isMomentum
    if ((isEnding && !isMomentum) || fingersLifted) {
      wheelDragging = false
      release(axisVelocity[0])
    }
    else {
      drag(axisMovement[0])
    }
  }

  function onPointerDown(event: PointerEvent) {
    if (!reading.value || event.pointerType === 'mouse' || !event.isPrimary) return
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY, swiping: false, samples: [{ x: event.clientX, t: event.timeStamp }] }
  }

  function onPointerMove(event: PointerEvent) {
    if (!touch || event.pointerId !== touch.id) return
    const distance = event.clientX - touch.x
    if (!touch.swiping) {
      if (Math.abs(distance) < TOUCH_SLOP || Math.abs(distance) <= Math.abs(event.clientY - touch.y)) return
      touch.swiping = true
      startDrag()
    }
    touch.samples = [...touch.samples.filter(sample => event.timeStamp - sample.t <= SPEED_WINDOW_MS), { x: event.clientX, t: event.timeStamp }]
    drag(distance)
  }

  function onPointerUp(event: PointerEvent) {
    const current = touch
    if (!current || event.pointerId !== current.id) return
    onPointerMove(event)
    touch = undefined
    if (!current.swiping) return
    const recent = current.samples.filter(sample => event.timeStamp - sample.t <= SPEED_WINDOW_MS)
    const first = recent[0]
    const elapsed = first ? event.timeStamp - first.t : 0
    release(first && elapsed > 0 ? (event.clientX - first.x) / elapsed : 0)
  }

  function onPointerCancel() {
    if (touch?.swiping) slide(0)
    touch = undefined
  }

  function showExit() {
    exitIdle.value = false
    clearTimeout(exitTimer)
    exitTimer = setTimeout(() => { exitIdle.value = true }, 2000)
  }

  async function enter() {
    if (reading.value || !canEnter()) return
    beforeEnter()
    anchorRow = topVisibleRow()
    reading.value = true
    showExit()
    // iPhone has no element fullscreen; there the page controls are only hidden.
    queueFullscreen(() => reading.value ? root.value?.requestFullscreen?.() : undefined)
    await nextTick()
    // Pages replace scrolling; the view leaves its scroll position behind and shows one page at a time.
    stage.value?.scrollTo({ top: 0, left: 0 })
    layoutPages()
    if (stage.value) {
      wheel = WheelGestures({ preventWheelAction: 'x', reverseSign: [true, true, false] })
      wheel.observe(stage.value)
      wheel.on('wheel', onWheel)
    }
    if (typeof ResizeObserver === 'undefined' || !stage.value) return
    observer = new ResizeObserver(layoutPages)
    observer.observe(stage.value)
    const element = sheet()
    if (element) observer.observe(element)
  }

  async function leave() {
    if (!reading.value) return
    settle()
    reading.value = false
    clearTimeout(exitTimer)
    observer?.disconnect()
    wheel?.disconnect()
    wheel = undefined
    wheelDragging = false
    touch = undefined
    pages.value = []
    fullscreen = false
    queueFullscreen(() => document.fullscreenElement ? document.exitFullscreen() : undefined)
    // Show the line being played, or the first of a page turned by hand, just below the toolbar.
    await nextTick()
    const area = stage.value
    const row = rows()[anchorRow]
    if (!area || !row) return
    const top = area.querySelector('[data-score-controls]')?.getBoundingClientRect().bottom ?? area.getBoundingClientRect().top
    area.scrollTop += row.getBoundingClientRect().top - top - 12
  }

  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
    if (reading.value) {
      if (event.key !== 'Escape' && event.target instanceof Element) {
        if (event.target.closest('input, [role=slider], [contenteditable]')) return
        if (event.code === 'Space' && event.target.closest('button')) return
      }
      if (event.code === 'Escape' || event.key === 'Escape') void leave()
      else if (NEXT_PAGE_KEYS.has(event.code)) void turnPage(1)
      else if (PREVIOUS_PAGE_KEYS.has(event.code)) void turnPage(-1)
      else return
      event.preventDefault()
      return
    }
    // Sliders such as the score line progress keep F working; text fields do not.
    const target = event.target
    const typing = target instanceof HTMLElement && (target.isContentEditable
      || target.matches('textarea, select, input:not([type=range], [type=checkbox], [type=radio], [type=button])'))
    if (event.code === 'KeyF' && !typing) void enter()
  }

  function queueFullscreen(change: () => Promise<void> | undefined) {
    fullscreenPending++
    fullscreenQueue = fullscreenQueue
      .then(change)
      .catch(() => {})
      .finally(() => { fullscreenPending-- })
  }

  /** Leaving fullscreen the browser's own way leaves reading mode too; our own requests and exits do not. */
  function onFullscreenChange() {
    const ours = document.fullscreenElement === root.value
    const wasOurs = fullscreen
    fullscreen = ours
    if (wasOurs && !ours && !fullscreenPending) void leave()
  }

  onMounted(() => {
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    document.addEventListener('fullscreenchange', onFullscreenChange)
  })
  onBeforeUnmount(() => {
    void leave()
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    document.removeEventListener('fullscreenchange', onFullscreenChange)
  })

  return { reading, exitIdle, pageIndex, pageCount: computed(() => pages.value.length), sheetStyle, neighborStyle, enter, leave, showBar, showExit, refreshNeighbors, turnPage }
}
