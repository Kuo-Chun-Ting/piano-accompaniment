import type { ScoreVersion } from '~/shared/arrangement/types'
import type { PlaybackPosition } from '~/shared/audio/playbackSchedule'
import { beatToX, positionBeat, readAnchors, xToBeat, type Anchor, type BarBox } from '~/shared/roll/playhead'
import { isNotehead, readHeads, type Hole } from '~/shared/roll/rollNotes'
import type { ScoreSeekTarget, ScoreSystem } from '~/shared/ui/scoreSystems'

type PlayheadProps = {
  exact?: boolean, version: ScoreVersion, holes?: Hole[], playbackPosition: PlaybackPosition, sounding?: Hole[], picked?: string
}
type PlacedHead = Anchor & { element: SVGTextElement, hole: string, y: number }
type Row = { heads: PlacedHead[], anchors: Anchor[], width: number }

const BEATS_PER_BAR = 4
/** The line stands in the middle of a notehead. */
const HALF_HEAD = 6.5
/** Room between a barline and the first note when a bar starts with a rest. */
const BAR_LEAD = 14
/** Row edge to the centre of the slider's thumb at either end. */
const THUMB_INSET = 17
const PICK_REACH = { x: 13, y: 9 }

/** Reads where the notes were drawn, so the line, the handle and the ink all follow the music rather than the bar's width. */
export function useRollPlayhead(
  props: Readonly<PlayheadProps>, systems: Ref<ScoreSystem[]>, rowAt: (index: number) => HTMLElement | undefined, sheet: Ref<HTMLElement | undefined>,
) {
  const line = shallowRef<{ row: number, x: number, width: number }>()
  const redrawn = ref(0)
  const holes = computed(() => props.holes ?? [])
  const rows = new WeakMap<Element, Row>()
  let inked: SVGTextElement[] = []
  let observer: MutationObserver | undefined

  onMounted(() => {
    if (!props.exact || !sheet.value) return
    observer = new MutationObserver(() => { redrawn.value++ })
    observer.observe(sheet.value, { subtree: true, attributes: true, attributeFilter: ['data-layout-ready'] })
  })
  onBeforeUnmount(() => observer?.disconnect())
  watch([() => props.playbackPosition, systems, holes, () => props.picked, () => props.sounding, redrawn], update, { flush: 'post' })

  function update(): void {
    if (!props.exact) return
    const index = systems.value.findIndex(system => holds(system, props.playbackPosition.measureIndex))
    const row = readRow(index)
    line.value = row && { row: index, x: beatToX(row.anchors, positionBeat(props.playbackPosition)), width: row.width }
    ink(row)
  }

  function ink(row: Row | undefined): void {
    const shown = props.picked ? holes.value.filter(hole => hole.id === props.picked) : props.sounding ?? []
    const lit = new Map(shown.map(hole => [hole.id, hole.staff]))
    const next = lit.size ? row?.heads.filter(head => lit.has(head.hole)) ?? [] : []
    for (const element of inked) if (!next.some(head => head.element === element)) element.removeAttribute('data-hand')
    for (const { element, hole } of next) element.dataset.hand = lit.get(hole)
    inked = next.map(head => head.element)
  }

  /** Every drawing is a new SVG, so a row is measured once for each. */
  function readRow(index: number): Row | undefined {
    const svg = rowAt(index)?.querySelector<SVGSVGElement>('.score-system svg')
    const system = systems.value[index]
    if (!svg || !system) return
    const known = rows.get(svg)
    if (known) return known
    const bars = readBars(svg, system)
    if (!bars) return
    const heads = readRowHeads(svg, system)
    const row = { heads, anchors: readAnchors(heads, bars), width: Number(svg.getAttribute('width')) }
    rows.set(svg, row)
    return row
  }

  function readRowHeads(svg: SVGSVGElement, system: ScoreSystem): PlacedHead[] {
    const heads = system.measures.flatMap((_, i) => readHeads(props.version, holes.value, system.startMeasureIndex + i))
    const drawn = [...svg.querySelectorAll<SVGTextElement>('.vf-notehead > text:first-child')].filter(text => isNotehead(text.textContent ?? ''))
    if (drawn.length !== heads.length) return []
    return drawn.map((element, i) => ({
      element, hole: heads[i]!.hole, beat: heads[i]!.at, x: Number(element.getAttribute('x')) + HALF_HEAD, y: Number(element.getAttribute('y')),
    }))
  }

  function moveTarget(index: number, value: number): ScoreSeekTarget | undefined {
    const row = readRow(index)
    return row && toTarget(xToBeat(row.anchors, handleX(value, row.width)))
  }
  function handleX(value: number, width: number): number {
    return THUMB_INSET + value * (width - 2 * THUMB_INSET)
  }
  function toTarget(beat: number): ScoreSeekTarget {
    const last = props.version.measures.length - 1
    const measureIndex = Math.min(last, Math.floor(beat / BEATS_PER_BAR))
    return { measureIndex, measureProgress: Math.min(1, beat / BEATS_PER_BAR - measureIndex) }
  }

  /** Where the thumb stands: at the line on its own row, and at an end on the others. */
  function handleAt(index: number): number {
    const at = line.value
    if (!at || at.row !== index) return at && index < at.row ? 1 : 0
    return Math.min(1, Math.max(0, (at.x - THUMB_INSET) / (at.width - 2 * THUMB_INSET)))
  }

  function headAt(index: number, point: { clientX: number, clientY: number }): Hole | undefined {
    const row = readRow(index)
    const at = pointIn(index, row, point)
    if (!row || !at) return
    const near = row.heads.filter(head => Math.abs(head.x - at.x) <= PICK_REACH.x && Math.abs(head.y - at.y) <= PICK_REACH.y)
      .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0]
    return near && holes.value.find(hole => hole.id === near.hole)
  }

  function barAt(point: { clientX: number, clientY: number }): number | undefined {
    const index = systems.value.findIndex((_, i) => {
      const box = rowAt(i)?.getBoundingClientRect()
      return box && point.clientY >= box.top && point.clientY <= box.bottom
    })
    const row = readRow(index)
    const at = pointIn(index, row, point)
    return row && at ? toTarget(xToBeat(row.anchors, at.x)).measureIndex : undefined
  }

  /** Reading mode scales the page, so points are brought back to the size it was drawn at. */
  function pointIn(index: number, row: Row | undefined, { clientX, clientY }: { clientX: number, clientY: number }): { x: number, y: number } | undefined {
    const box = rowAt(index)?.querySelector('.score-system svg')?.getBoundingClientRect()
    if (!row || !box?.width) return
    const scale = box.width / row.width
    return { x: (clientX - box.left) / scale, y: (clientY - box.top) / scale }
  }

  return { line, handleAt, moveTarget, headAt, barAt }
}

function holds(system: ScoreSystem, bar: number): boolean {
  return bar >= system.startMeasureIndex && bar < system.startMeasureIndex + system.measures.length
}

/** Undefined where nothing is laid out, such as in a test page. */
function readBars(svg: SVGSVGElement, system: ScoreSystem): BarBox[] | undefined {
  const staves = [...svg.querySelectorAll('.vf-stave')]
  const signs = [...svg.querySelectorAll('.vf-clef, .vf-keysignature, .vf-timesignature')].map(measure)
  const signsEnd = Math.max(...signs.map(box => box ? box.x + box.width : 0))
  const bars: BarBox[] = []
  for (const index of system.measures.keys()) {
    // Each bar draws its treble staff and then its bass staff.
    const box = measure(staves[index * 2])
    if (!box) return
    const left = Math.max(box.x + BAR_LEAD, index === 0 ? signsEnd + BAR_LEAD / 2 : 0)
    bars.push({ start: (system.startMeasureIndex + index) * BEATS_PER_BAR, left, right: box.x + box.width })
  }
  return bars
}

function measure(element: Element | undefined): DOMRect | undefined {
  return (element as SVGGraphicsElement | undefined)?.getBBox?.()
}
