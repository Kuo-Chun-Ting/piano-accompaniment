import { chroma, noteValue, pitchToMidi } from '~/shared/arrangement/pitch'
import { signatureAt, transposeChord } from '~/shared/arrangement/transpose'
import type { ScoreKeySignature, ScorePedalInterval, ScoreSuggestion, ScoreVersion } from '~/shared/arrangement/types'
import type { ScoreEdits } from '~/shared/score-library/scoreDocument'
import { canPlace, editNote, headPitchesAt, noteSpans, sameNote, sourcePitch, stepPitch, type NoteSpan } from '~/shared/score-editing/notes'
import { changeChord, changePedal, readChords } from '~/shared/score-editing/markings'
import { availablePitches, matchingNote, mergeRepeat, previousPress, resolveEdits } from '~/shared/score-editing/suggestions'
import { adjustPedal } from '~/shared/audio-transcription/pedalReview'
import type { NoteHead } from '~/shared/score-editing/layout'

type Selection = { kind: 'note'; note: NoteSpan; at: number; group: boolean }
  | { kind: 'chord'; at: number }
  | { kind: 'pedal'; index: number }
  | { kind: 'details' }
type EditorProps = { version: ScoreVersion; baseVersion?: ScoreVersion; offset?: number; editingLyrics?: boolean }
type EditorActions = {
  edit: (edits: ScoreEdits) => void
  preview: (pitch: string) => void
  focus: (bar: number) => void
}

export function useScoreEditor(props: EditorProps, actions: EditorActions) {
  const selection = ref<Selection | null>(null)
  const invalid = ref(false)
  const lastDuration = ref(1)
  const notes = computed(() => noteSpans(props.version))
  const source = computed(() => toRaw(props.baseVersion ?? props.version))
  const length = computed(() => props.version.measures.length * 4)
  const pedals = computed(() => props.version.pedalIntervals ?? [])
  const signature = computed(() => props.version.keySignature ?? 'C')
  const note = computed(() => selection.value?.kind === 'note' ? selection.value.note : null)
  const chord = computed(() => {
    const target = selection.value
    if (target?.kind !== 'chord') return ''
    return readChords(props.version.measures[Math.floor(target.at / 4)]!)
      .find(item => item.startBeat === target.at % 4 + 1)?.symbol ?? ''
  })
  const members = computed(() => {
    const target = selection.value
    if (target?.kind !== 'note') return []
    const { at, note: { staff } } = target
    const { staves } = props.version.measures[Math.floor(at / 4)]!
    return headPitchesAt(staves, staff, at)
      .map(pitch => findNote({ at, staff, pitch }))
      .filter((member): member is NoteSpan => !!member)
  })

  const suggestions = computed(() => props.editingLyrics ? props.version.suggestions ?? [] : [])
  function noteSuggestion(target: Pick<NoteSpan, 'staff' | 'pitch' | 'start'>) {
    return suggestions.value.find(s => s.kind !== 'pedal' && s.staff === target.staff &&
      s.pitch === target.pitch && s.at === target.start)
  }

  function pedalSuggestion(index: number) {
    const interval = pedals.value[index]
    return suggestions.value.find(s => s.kind === 'pedal' &&
      s.start === interval?.startBeatOffset && s.end === interval.endBeatOffset)
  }

  const suggestion = computed(() => {
    const target = selection.value
    if (target?.kind === 'pedal') return pedalSuggestion(target.index)
    if (target?.kind === 'note' && !target.group) return noteSuggestion(target.note)
  })
  const candidates = computed(() => suggestion.value?.kind === 'pitch' && note.value
    ? availablePitches(notes.value, note.value, suggestion.value.candidates) : [])
  const canMerge = computed(() => suggestion.value?.kind === 'repeat' && !!note.value &&
    !!previousPress(notes.value, note.value, suggestion.value.bridgeFrom))

  function openSuggestion(issue: ScoreSuggestion): void {
    if (issue.kind === 'pedal') {
      const index = pedals.value.findIndex(p => p.startBeatOffset === issue.start && p.endBeatOffset === issue.end)
      if (index >= 0) select({ kind: 'pedal', index })
      return
    }
    const target = matchingNote(notes.value, issue)
    if (target) select({ kind: 'note', note: target, at: issue.at, group: false })
  }

  function edit(change: ScoreEdits): void {
    actions.edit(resolveEdits(source.value, change))
  }

  function resolve(change: ScoreEdits = {}): void {
    if (!suggestion.value) return
    edit({ ...change, reviewed: [suggestion.value.id] })
    dismiss()
  }

  function skip(): void {
    const items = suggestions.value
    const index = items.findIndex(s => s.id === suggestion.value?.id)
    if (index < 0) return
    const next = items[index + 1] ?? items[0]
    resolve()
    if (next && items.length > 1) openSuggestion(next)
  }

  function merge(): void {
    const issue = source.value.suggestions?.find(s => s.id === suggestion.value?.id)
    if (issue?.kind !== 'repeat') return
    const original = matchingNote(noteSpans(source.value), issue)
    const change = original && mergeRepeat(source.value, original)
    if (change) resolve(change)
  }

  function adjust(): void {
    const issue = suggestion.value
    if (issue?.kind !== 'pedal') return
    const pedalIntervals = source.value.pedalIntervals?.map(p =>
      p.startBeatOffset === issue.start && p.endBeatOffset === issue.end ? adjustPedal(issue) : p)
    resolve({ pedalIntervals })
  }

  function dismiss(): void {
    selection.value = null
    invalid.value = false
  }

  function select(target: Selection): void {
    if (invalid.value) return
    // Keep the same selection while editing or replaying a note the panel already follows.
    const reselected = target.kind === 'note' && selection.value?.kind === 'note'
      && target.at === selection.value.at && target.group === selection.value.group && sameNote(target.note, selection.value.note)
    if (!reselected) selection.value = target
    if (target.kind === 'details') return
    const beat = target.kind === 'pedal' ? pedalSuggestion(target.index)?.at ?? pedals.value[target.index]?.startBeatOffset : target.at
    if (beat !== undefined) actions.focus(Math.floor(beat / 4))
    if (target.kind === 'note' && !target.group) actions.preview(target.note.pitch)
  }

  function findNote(head: Pick<NoteHead, 'staff' | 'pitch' | 'at'>): NoteSpan | undefined {
    return notes.value.find(n => n.staff === head.staff && n.pitch === head.pitch &&
      n.start <= head.at && head.at < n.start + n.duration)
  }

  function allowed(next: NoteSpan, previous = note.value): boolean {
    const midi = pitchToMidi(next.pitch) - (props.offset ?? 0)
    return midi >= 21 && midi <= 108 && canPlace(notes.value, length.value, previous, next)
  }

  function replaceNote(previous: NoteSpan | null, next: NoteSpan | null): void {
    if (invalid.value || (next && !allowed(next, previous))) return
    const offset = props.offset ?? 0
    const original = previous && noteSpans(source.value).find(n => n.staff === previous.staff &&
      n.start === previous.start && pitchToMidi(n.pitch) === pitchToMidi(previous.pitch) - offset)
    if (!next) {
      edit(editNote(source.value, original ?? null, null))
      return dismiss()
    }
    const pitch = original && previous?.pitch === next.pitch ? original.pitch :
      sourcePitch(next.pitch, offset, source.value.keySignature)
    const edits = editNote(source.value, original ?? null, { ...next, pitch })
    edit(edits)
    if (previous && previous.duration !== next.duration) lastDuration.value = next.duration
    const display = { ...next, pitch: sourcePitch(pitch, -offset, signature.value) }
    if (previous && selection.value?.kind === 'note') {
      const { at } = selection.value
      const bar = edits.bars?.[Math.floor(at / 4)]
      if (at >= next.start + next.duration || !bar || !headPitchesAt(bar.staves, next.staff, at).includes(pitch)) {
        selection.value.at = next.start
      }
      selection.value.note = display
    } else selection.value = { kind: 'note', note: display, at: next.start, group: false }
    actions.focus(Math.floor(selection.value.at / 4))
    if (next.pitch !== previous?.pitch) actions.preview(display.pitch)
  }

  function modify(patch: Partial<NoteSpan>): void {
    if (note.value) replaceNote(note.value, { ...note.value, ...patch })
  }

  function addNote(staff: NoteSpan['staff'], start: number, pitch: string): void {
    const nextAttack = notes.value.find(n => n.staff === staff && n.start > start)?.start ?? length.value
    const duration = Math.min(lastDuration.value, nextAttack - start)
    replaceNote(null, { staff, start, duration, pitch })
  }

  function shift(steps: number): void {
    if (note.value) modify({ pitch: stepPitch(note.value.pitch, steps, signature.value) })
  }

  function setChord(value: string): void {
    const target = selection.value
    if (target?.kind !== 'chord' || value === chord.value) return
    const symbol = transposeChord(value, -(props.offset ?? 0), source.value.keySignature ?? 'C')
    edit(changeChord(source.value, target.at, symbol))
  }

  function setSignature(value: ScoreKeySignature): void {
    const offset = props.offset ?? 0
    const keySignature = offset ? signatureAt(chroma(noteValue(value) - offset)) : value
    edit({ keySignature })
  }

  function pedal(index: number, next: ScorePedalInterval | null): void {
    if (invalid.value) return
    const pedalIntervals = changePedal(toRaw(pedals.value), index, next, length.value)
    if (pedalIntervals === toRaw(pedals.value)) return
    edit({ pedalIntervals })
    if (!next) return dismiss()
    const active = index < 0 ? pedalIntervals.findIndex(p => p.startBeatOffset === next.startBeatOffset) : index
    if (active >= 0) {
      selection.value = { kind: 'pedal', index: active }
      actions.focus(Math.floor(pedalIntervals[active]!.startBeatOffset / 4))
    }
  }

  function remove(): void {
    const target = selection.value
    if (target?.kind === 'note') replaceNote(target.note, null)
    if (target?.kind === 'pedal') pedal(target.index, null)
    if (target?.kind === 'chord') {
      setChord('')
      dismiss()
    }
  }

  function onKey(event: KeyboardEvent): void {
    if (!selection.value || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.code === 'Escape') return dismiss()
    if ((event.target as HTMLElement)?.closest?.('input, select, textarea, [contenteditable], .score-lyric-editor, .score-controls')) return
    const direction = event.code === 'ArrowLeft' ? -1 : 1
    if (event.code === 'Delete' || event.code === 'Backspace') remove()
    else if (!note.value) return
    else if (event.code === 'ArrowUp' || event.code === 'ArrowDown') shift(event.code === 'ArrowUp' ? 1 : -1)
    else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      const current = notes.value.findIndex(n => n.start === note.value!.start && n.pitch === note.value!.pitch && n.staff === note.value!.staff)
      const adjacent = notes.value[current + direction]
      if (adjacent) select({ kind: 'note', note: adjacent, at: adjacent.start, group: false })
    } else return
    event.preventDefault()
  }

  watch([() => props.editingLyrics, () => props.offset], dismiss)
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
  return reactive({ selection, note, signature, members, pedals, chord, invalid, select, dismiss, findNote, addNote,
    allowed, modify, shift, remove, pedal, setChord, setSignature, edit,
    suggestion, noteSuggestion, pedalSuggestion, openSuggestion, candidates, canMerge, preview: actions.preview,
    resolve, skip, merge, adjust })
}

export type ScoreEditor = ReturnType<typeof useScoreEditor>
