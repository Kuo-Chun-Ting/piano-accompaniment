<script setup lang="ts">
import {
  Accidental,
  Beam,
  Dot,
  Formatter,
  FretHandFinger,
  GhostNote,
  Modifier,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTie,
  Voice,
} from 'vexflow'
import type {
  ScoreEvent,
  ScoreKeySignature,
  ScoreLyricCue,
  ScorePedalInterval,
  ScoreStaff,
} from '~/shared/arrangement/types'
import { hasLyricHyphen, normalizeMeasureLyrics, type LyricAnchor, type LyricPosition } from '~/shared/arrangement/lyrics'
import {
  getScoreCueX,
  SCORE_SYSTEM_LAYOUT,
  type ScoreBeatPosition,
} from '~/shared/ui/scoreLayout'
import type { BarLayout, NoteHead } from '~/shared/score-editing/layout'
import { readChords } from '~/shared/score-editing/markings'
import type { ScoreSystem } from '~/shared/ui/scoreSystems'
import { getScoreSystemMeasureWidths } from '~/shared/ui/scoreSystems'
import { getSvgInkBounds } from '~/shared/ui/svgInk'
import { wrapScoreText } from '~/shared/ui/scorePdfLayout'

const props = defineProps<{
  system: ScoreSystem
  keySignature?: ScoreKeySignature
  pedalIntervals?: ScorePedalInterval[]
  activeLyric?: LyricPosition | null
}>()

const slots = defineSlots<{
  lyrics?: (props: { anchors: LyricAnchor[]; bars: BarLayout[] }) => unknown
}>()
const container = ref<HTMLDivElement | null>(null)
const svgHost = ref<HTMLDivElement | null>(null)
const bars = shallowRef<BarLayout[]>([])
const anchors = shallowRef<LyricAnchor[]>([])
let renderedWithEditor = false
let renderedWidth = 0
let resizeObserver: ResizeObserver | null = null
let layoutFrame: number | null = null

type RenderedVoice = {
  id: string
  events: ScoreEvent[]
  notes: Array<StaveNote | undefined>
  voice: Voice
  beams: Beam[]
}

onMounted(async () => {
  // VexFlow registers its notation fonts asynchronously. Both note spacing
  // and SVG bounds must use the loaded glyphs, including in the offline viewer.
  if (document.fonts?.status === 'loading') await document.fonts.ready
  if (!container.value) return
  resizeObserver = new ResizeObserver(() => {
    if (container.value?.clientWidth !== renderedWidth) renderSystem()
  })
  resizeObserver.observe(container.value)
  renderSystem()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  if (layoutFrame !== null) {
    cancelAnimationFrame(layoutFrame)
  }
})
watch([() => props.system, () => props.keySignature, () => props.pedalIntervals], renderSystem, { deep: true, flush: 'post' })
onUpdated(() => {
  if (Boolean(slots.lyrics) !== renderedWithEditor) renderSystem()
})
watch([() => props.activeLyric?.measureIndex, () => props.activeLyric?.beat], highlightActiveLyric)

function highlightActiveLyric(): void {
  const groups = svgHost.value?.querySelectorAll<SVGGElement>('.vf-lyric-cue') ?? []
  for (const group of groups) {
    group.classList.toggle('is-active', Number(group.dataset.measureIndex) === props.activeLyric?.measureIndex
      && Number(group.dataset.beat) === props.activeLyric?.beat)
  }
}

function renderSystem(): void {
  if (!resizeObserver || !container.value || !svgHost.value || props.system.measures.length === 0) {
    return
  }

  svgHost.value.replaceChildren()
  renderedWithEditor = Boolean(slots.lyrics)
  container.value.dataset.layoutReady = 'false'
  if (layoutFrame !== null) {
    cancelAnimationFrame(layoutFrame)
  }
  renderedWidth = container.value.clientWidth
  const width = renderedWidth || 760
  const renderer = new Renderer(svgHost.value, Renderer.Backends.SVG)
  renderer.resize(width, SCORE_SYSTEM_LAYOUT.height)
  const context = renderer.getContext()
  const outerPadding = 16
  const measureWidths = getScoreSystemMeasureWidths(props.system, width - outerPadding * 2)
  let nextMeasureX = outerPadding
  context.openGroup('score-notation')
  const staves = props.system.measures.map((measure, measureIndex) => {
    const x = nextMeasureX
    const measureWidth = measureWidths[measureIndex]!
    nextMeasureX += measureWidth
    const treble = new Stave(x, SCORE_SYSTEM_LAYOUT.trebleStaveY, measureWidth)
    const bass = new Stave(x, SCORE_SYSTEM_LAYOUT.bassStaveY, measureWidth)

    if (measureIndex === 0) {
      treble.addClef('treble').addKeySignature(props.keySignature ?? 'C')
      bass.addClef('bass').addKeySignature(props.keySignature ?? 'C')
      if (props.system.startMeasureIndex === 0) {
        treble.addTimeSignature('4/4')
        bass.addTimeSignature('4/4')
      }
    }

    treble.setContext(context).draw()
    bass.setContext(context).draw()
    const trebleStaff = getScoreStaff(measure.staves, 'treble')
    const bassStaff = getScoreStaff(measure.staves, 'bass')
    const { trebleVoices, bassVoices } = drawGrandStaffVoices(
      context,
      treble,
      bass,
      trebleStaff,
      bassStaff,
      measureWidth,
    )
    const positions = getBeatPositions([...trebleVoices, ...bassVoices], treble)
    if (!renderedWithEditor) drawChordSymbols(context, measure, positions)

    return { treble, bass, trebleVoices, bassVoices, measure, positions }
  })

  drawStaffTies(context, staves.map(stave => stave.trebleVoices))
  drawStaffTies(context, staves.map(stave => stave.bassVoices))

  const first = staves[0]
  const last = staves.at(-1)
  if (first) {
    drawConnector(context, first.treble, first.bass, 'brace')
    drawConnector(context, first.treble, first.bass, 'singleLeft')
  }
  if (last) {
    drawConnector(context, last.treble, last.bass, 'singleRight')
  }
  context.closeGroup()

  if (renderedWithEditor) {
    bars.value = staves.map(({ positions, treble, bass, trebleVoices, bassVoices }, offset) => {
      const index = props.system.startMeasureIndex + offset
      return { index, left: treble.getX(), positions, treble: treble.getYForLine(2), bass: bass.getYForLine(2),
        step: treble.getSpacingBetweenLines() / 2,
        heads: [...noteHeads(trebleVoices, index, 'treble'), ...noteHeads(bassVoices, index, 'bass')] }
    })
  }
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = null
    const notationBottom = getSvgContentBottom(
      '.vf-score-notation',
      SCORE_SYSTEM_LAYOUT.bassStaveY + 80,
    )
    const pedalBottom = !renderedWithEditor && drawPedalMarkings(
      context,
      staves.map(stave => stave.positions),
      notationBottom + 20,
    )
      ? getSvgContentBottom('.vf-pedal-marking', notationBottom)
      : notationBottom
    const markingsBottom = Math.max(notationBottom, pedalBottom)
    if (renderedWithEditor) {
      anchors.value = staves.flatMap(({ positions }, measureOffset) => Array.from({ length: 8 }, (_, index) => {
        const beat = 1 + index / 2
        return { measureIndex: props.system.startMeasureIndex + measureOffset, beat,
          x: getScoreCueX(beat, positions), endX: positions.at(-1)!.x }
      }))
      const editorTop = Math.ceil(markingsBottom + 8)
      renderer.resize(width, editorTop)
    } else {
      const cues = staves.flatMap(({ measure, positions }, index) =>
        normalizeMeasureLyrics(measure.lyrics).map(cue => ({
          cue,
          measureIndex: props.system.startMeasureIndex + index,
          x: getScoreCueX(cue.startBeat, positions),
          barEnd: positions.at(-1)!.x,
        })))
      drawLyrics(context, cues, markingsBottom + 28)
      const contentBottom = getSvgContentBottom('.vf-score-lyrics', markingsBottom)
      renderer.resize(width, Math.max(SCORE_SYSTEM_LAYOUT.height, contentBottom + 20))
      highlightActiveLyric()
    }
    if (container.value) {
      container.value.dataset.layoutReady = 'true'
    }
  })
}

function drawLyrics(
  context: ReturnType<Renderer['getContext']>,
  lyrics: Array<{ cue: ScoreLyricCue; measureIndex: number; x: number; barEnd: number }>,
  baselineY: number,
): void {
  if (!lyrics.length) return
  const lyricRow: SVGGElement = context.openGroup('score-lyrics')
  lyricRow.style.whiteSpace = 'pre'
  context.setFont('Iowan Old Style, "Noto Serif TC", serif', 13, 400)
  const measureText = (text: string) => context.measureText(text).width
  const hyphenWidth = measureText('-')
  lyrics.forEach(({ cue, measureIndex, x, barEnd }, index) => {
    const next = lyrics[index + 1]
    const nextCue = next?.cue ?? props.system.followingLyric
    const linked = nextCue && hasLyricHyphen(nextCue, cue)
    const endX = next?.x ?? barEnd
    const reserve = linked ? Math.min(hyphenWidth + 8, (endX - x) / 2) : 4
    const width = Math.max(1, Math.min(barEnd - x - 4, endX - x - reserve))
    const lines = wrapScoreText(cue.text, width, measureText)
    const group: SVGGElement = context.openGroup('lyric-cue')
    group.dataset.measureIndex = String(measureIndex)
    group.dataset.beat = String(cue.startBeat)
    let lineEnd = x
    lines.forEach((line, lineIndex) => {
      context.fillText(line, x, baselineY + lineIndex * 22)
      lineEnd = x + fitText(group, width, measureText(line))
    })
    context.closeGroup()
    if (linked) {
      const gap = endX - lineEnd
      const width = Math.min(hyphenWidth, gap / 2)
      // Across a system break, keep the outgoing hyphen close to its syllable.
      const padding = next ? (gap - width) / 2 : Math.min(4, (gap - width) / 2)
      const hyphen: SVGGElement = context.openGroup('lyric-hyphen')
      context.fillText('-', lineEnd + padding, baselineY + (lines.length - 1) * 22)
      fitText(hyphen, width, hyphenWidth)
      context.closeGroup()
    }
  })
  context.closeGroup()
}

function fitText(group: SVGGElement, maxWidth: number, measuredWidth: number): number {
  const element = group.lastElementChild as SVGTextElement
  const width = element.getComputedTextLength?.() ?? measuredWidth
  if (width <= maxWidth) return width
  element.setAttribute('textLength', String(maxWidth))
  element.setAttribute('lengthAdjust', 'spacingAndGlyphs')
  return maxWidth
}

function getBeatPositions(voices: RenderedVoice[], stave: Stave): ScoreBeatPosition[] {
  const byBeat = new Map<number, number>()
  for (const { notes, events } of voices) {
    notes.forEach((note, index) => {
      if (!note) return
      const beat = events[index]!.startBeat
      const x = note.getNoteHeadBeginX()
      if (!byBeat.has(beat)) byBeat.set(beat, x)
    })
  }
  if (!byBeat.has(1)) byBeat.set(1, stave.getNoteStartX())
  byBeat.set(5, stave.getX() + stave.getWidth())
  return Array.from(byBeat, ([beat, x]) => ({ beat, x })).sort((a, b) => a.beat - b.beat)
}

function noteHeads(voices: RenderedVoice[], bar: number, staff: ScoreStaff['id']): NoteHead[] {
  return voices.flatMap(voice => voice.events.flatMap((event, i) => {
    const note = voice.notes[i]
    if (!note) return []
    return event.notes.map(({ pitch }, index) => {
      const head = note.noteHeads[index]!
      return { staff, at: bar * 4 + event.startBeat - 1, pitch,
        x: head.getAbsoluteX() + head.getWidth() / 2, y: note.getYs()[index]! }
    })
  }))
}

function drawChordSymbols(
  context: ReturnType<Renderer['getContext']>,
  measure: ScoreSystem['measures'][number],
  positions: ScoreBeatPosition[],
): void {
  const chords = readChords(measure)
  if (!chords.length) return
  context.setFont('Iowan Old Style, "Times New Roman", serif', 13, 500)
  // Allow a late chord to extend left of its beat instead of clipping at the page edge.
  let right = positions.at(-1)!.x - 3
  for (const chord of [...chords].reverse()) {
    const beatX = getScoreCueX(chord.startBeat, positions)
    const width = context.measureText(chord.symbol).width
    const x = Math.max(positions[0]!.x, Math.min(beatX, right - width))
    const group: SVGGElement = context.openGroup('chord-symbol')
    context.fillText(chord.symbol, x, SCORE_SYSTEM_LAYOUT.chordBaselineY)
    fitText(group, Math.max(1, right - x), width)
    context.closeGroup()
    right = x - 4
  }
}

function drawConnector(
  context: ReturnType<Renderer['getContext']>,
  treble: Stave,
  bass: Stave,
  type: 'brace' | 'singleLeft' | 'singleRight',
): void {
  new StaveConnector(treble, bass).setType(type).setContext(context).draw()
}

function drawGrandStaffVoices(
  context: ReturnType<Renderer['getContext']>,
  treble: Stave,
  bass: Stave,
  trebleStaff: ScoreStaff,
  bassStaff: ScoreStaff,
  staveWidth: number,
): { trebleVoices: RenderedVoice[], bassVoices: RenderedVoice[] } {
  const trebleVoices = buildRenderedVoices(trebleStaff)
  const bassVoices = buildRenderedVoices(bassStaff)
  Accidental.applyAccidentals(trebleVoices.map(voice => voice.voice), props.keySignature ?? 'C')
  Accidental.applyAccidentals(bassVoices.map(voice => voice.voice), props.keySignature ?? 'C')
  const voices = [...trebleVoices, ...bassVoices].map(rendered => rendered.voice)
  const formatter = new Formatter()
    .joinVoices(trebleVoices.map(voice => voice.voice))
    .joinVoices(bassVoices.map(voice => voice.voice))
  const noteStartX = Math.max(treble.getNoteStartX(), bass.getNoteStartX())
  treble.setNoteStartX(noteStartX)
  bass.setNoteStartX(noteStartX)
  const noteEndX = treble.getX() + staveWidth - 16
  const formattingWidth = Math.max(noteEndX - noteStartX, 1)
  formatter.format(voices, formattingWidth)

  trebleVoices.forEach(voice => drawRenderedVoice(context, treble, voice))
  bassVoices.forEach(voice => drawRenderedVoice(context, bass, voice))
  return { trebleVoices, bassVoices }
}

function getScoreStaff(staves: ScoreStaff[], clef: ScoreStaff['clef']): ScoreStaff {
  const staff = staves.find(candidate => candidate.clef === clef)
  if (!staff) {
    throw new Error(`Score measure is missing the ${clef} staff`)
  }
  return staff
}

function buildRenderedVoices(staff: ScoreStaff): RenderedVoice[] {
  return staff.voices.map((voice, index) =>
    buildRenderedVoice(voice.id, voice.events, staff.clef, staff.voices.length, index))
}

function buildRenderedVoice(
  id: string,
  events: ScoreEvent[],
  clef: ScoreStaff['clef'],
  voiceCount: number,
  voiceIndex: number,
): RenderedVoice {
  const tickables = events.map(event => event.isSpacer
    ? new GhostNote({ duration: toVexDuration(event.durationBeats) })
    : buildStaveNote(event, clef, voiceCount, voiceIndex))
  const notes = tickables.map(tickable => tickable instanceof StaveNote ? tickable : undefined)
  const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables(tickables)
  const beams = Beam.generateBeams(tickables)
  return { id, events, notes, voice, beams }
}

function drawRenderedVoice(
  context: ReturnType<Renderer['getContext']>,
  stave: Stave,
  renderedVoice: RenderedVoice,
): void {
  renderedVoice.voice.draw(context, stave)
  renderedVoice.beams.forEach(beam => beam.setContext(context).draw())
}

function drawStaffTies(
  context: ReturnType<Renderer['getContext']>,
  measures: RenderedVoice[][],
): void {
  const renderedEvents = measures.flatMap((voices, measureIndex) =>
    voices.flatMap(voice => voice.events.map((event, eventIndex) => ({
      event,
      note: voice.notes[eventIndex]!,
      startBeatOffset: measureIndex * 4 + event.startBeat - 1,
      endBeatOffset: measureIndex * 4 + event.startBeat - 1 + event.durationBeats,
    }))))

  for (const current of renderedEvents) {
    if (!current.note) {
      continue
    }
    current.event.notes.forEach((scoreNote, noteIndex) => {
      if (scoreNote.tieFromPrevious) {
        const previous = renderedEvents.find(candidate =>
          candidate.endBeatOffset === current.startBeatOffset
          && candidate.event.notes.some(note => note.pitch === scoreNote.pitch && note.tieToNext))
        if (!previous?.note) {
          drawTie(context, undefined, current.note, [noteIndex], [noteIndex])
        }
      }

      if (!scoreNote.tieToNext) {
        return
      }
      const next = renderedEvents.find(candidate =>
        candidate.startBeatOffset === current.endBeatOffset
        && candidate.event.notes.some(note => note.pitch === scoreNote.pitch && note.tieFromPrevious))
      if (!next?.note) {
        drawTie(context, current.note, undefined, [noteIndex], [noteIndex])
        return
      }
      const nextIndex = next.event.notes.findIndex(note => note.pitch === scoreNote.pitch)
      drawTie(context, current.note, next.note, [noteIndex], [nextIndex])
    })
  }
}

function drawTie(
  context: ReturnType<Renderer['getContext']>,
  firstNote: StaveNote | undefined,
  lastNote: StaveNote | undefined,
  firstIndexes: number[],
  lastIndexes: number[],
): void {
  new StaveTie({
    firstNote,
    lastNote,
    firstIndexes,
    lastIndexes,
  }).setContext(context).draw()
}

function drawPedalMarkings(
  context: ReturnType<Renderer['getContext']>,
  beatPositions: ScoreBeatPosition[][],
  baselineY: number,
): boolean {
  const systemStartBeat = props.system.startMeasureIndex * 4
  const systemEndBeat = systemStartBeat + props.system.measures.length * 4
  let rendered = false

  for (const interval of props.pedalIntervals ?? []) {
    if (interval.endBeatOffset <= systemStartBeat || interval.startBeatOffset >= systemEndBeat) {
      continue
    }

    const visibleStartBeat = Math.max(interval.startBeatOffset, systemStartBeat)
    const visibleEndBeat = Math.min(interval.endBeatOffset, systemEndBeat)
    const isClippedAtSystemBoundary = visibleStartBeat !== interval.startBeatOffset
      || visibleEndBeat !== interval.endBeatOffset
    if (isClippedAtSystemBoundary && visibleEndBeat - visibleStartBeat < 0.5) {
      continue
    }

    const startX = getPedalX(visibleStartBeat, beatPositions)
    const endX = getPedalX(visibleEndBeat, beatPositions, true)
    context.openGroup('pedal-marking')
    context.setLineWidth(1.25)
    context.beginPath()
    context.moveTo(startX, baselineY - 8)
    context.lineTo(startX, baselineY)
    context.lineTo(endX, baselineY)
    context.lineTo(endX, baselineY - 8)
    context.stroke()
    context.closeGroup()
    rendered = true
  }

  return rendered
}

function getSvgContentBottom(selector: string, fallback: number): number {
  const elements = container.value?.querySelectorAll(selector) ?? []
  let bottom = fallback

  for (const element of elements) {
    bottom = Math.max(bottom, getSvgInkBounds(element)?.bottom ?? fallback)
  }

  return bottom
}

function getPedalX(absoluteBeatOffset: number, measures: ScoreBeatPosition[][], isEnd = false): number {
  const offset = absoluteBeatOffset - props.system.startMeasureIndex * 4
  const measureIndex = isEnd ? Math.max(0, Math.ceil(offset / 4) - 1) : Math.floor(offset / 4)
  return getScoreCueX(1 + offset - measureIndex * 4, measures[measureIndex]!)
}

function buildStaveNote(
  event: ScoreEvent,
  clef: ScoreStaff['clef'],
  voiceCount: number,
  voiceIndex: number,
): StaveNote {
  const isRest = event.notes.length === 0
  const keys = isRest ? [clef === 'treble' ? 'b/4' : 'd/3'] : event.notes.map(note => toVexPitch(note.pitch))
  const duration = toVexDuration(event.durationBeats)
  const note = new StaveNote({
    clef,
    keys,
    duration: `${duration}${isRest ? 'r' : ''}`,
  })
  if (duration.endsWith('d')) {
    Dot.buildAndAttach([note], isRest ? undefined : { all: true })
  }
  if (voiceCount > 1) {
    note.setStemDirection(voiceIndex % 2 === 0 ? 1 : -1)
  }

  if (!isRest) {
    keys.forEach((_, index) => {
      const finger = event.notes[index]?.finger
      if (finger) {
        note.addModifier(
          new FretHandFinger(String(finger)).setPosition(
            clef === 'treble' ? Modifier.Position.ABOVE : Modifier.Position.BELOW,
          ),
          index,
        )
      }
    })
  }

  return note
}

function toVexPitch(pitch: string): string {
  const match = pitch.match(/^([A-G])([#b]?)(\d)$/)
  if (!match) {
    throw new Error(`Unsupported score pitch: ${pitch}`)
  }
  return `${match[1].toLowerCase()}${match[2]}/${match[3]}`
}

function toVexDuration(durationBeats: number): string {
  const duration = {
    4: 'w',
    3: 'hd',
    2: 'h',
    1.5: 'qd',
    1: 'q',
    0.75: '8d',
    0.5: '8',
    0.25: '16',
  }[durationBeats]
  if (!duration) {
    throw new Error(`Unsupported score duration: ${durationBeats}`)
  }
  return duration
}
</script>

<template>
  <div
    ref="container"
    class="score-system"
    :style="{ minHeight: `${SCORE_SYSTEM_LAYOUT.height}px` }"
    aria-label="Piano grand staff"
  >
    <div ref="svgHost" />
    <slot v-if="slots.lyrics" name="lyrics" :anchors="anchors" :bars="bars" />
  </div>
</template>

<style scoped>
.score-system { position: relative; }
.score-system :deep(.vf-lyric-cue.is-active text) { fill: #1766a5; }
.score-system :deep(svg) { display: block; }
</style>
