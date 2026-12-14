<script setup lang="ts">
import type { ScoreEditor } from '~/composables/useScoreEditor'
import { adjustPedal } from '~/shared/audio-transcription/pedalReview'
import { durations } from '~/shared/score-editing/notes'
import { parseChord } from '~/shared/score-editing/markings'
import { MIN_PLAYBACK_BPM, MAX_PLAYBACK_BPM } from '~/shared/audio/playbackTempo'
import type { ScoreKeySignature } from '~/shared/arrangement/types'

const props = defineProps<{ editor: ScoreEditor; sheet: HTMLElement; title: string; tempo?: number; playing?: boolean }>()
const panel = ref<HTMLElement>()
const fields = ref<HTMLElement>()
const issue = computed(() => props.editor.suggestion)
const { pinned, togglePin, style, side, constrained, dragging, startDrag, drag, stopDrag } =
  useScorePanel(panel, props.sheet, props.editor)
const note = computed(() => props.editor.note)
const selection = computed(() => props.editor.selection)
const group = computed(() => selection.value?.kind === 'note' && selection.value.group)
const signatures: ScoreKeySignature[] = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
const lengths = ['𝅝', '𝅗𝅥', '𝅗𝅥', '♩', '♩', '♪', '♪', '𝅘𝅥𝅯']
const titleText = ref(props.title)
const tempoText = ref(props.tempo)
const chordText = ref(props.editor.chord)
const errors = reactive({ title: '', tempo: '', chord: '' })
const error = computed(() => errors.title || errors.tempo || errors.chord)
const chordField = ref<HTMLInputElement>()
const readable = (value: string): string => value.replace('#', '♯').replace('b', '♭')

function formatBeat(at: number): string {
  const beat = at % 4 + 1
  const fraction = ['', '¼', '½', '¾'][(beat % 1) * 4]
  return fraction === undefined ? String(beat) : Math.floor(beat) + fraction
}

function validate(field: keyof typeof errors, message: string): boolean {
  errors[field] = message
  props.editor.invalid = !!error.value
  return !message
}

function updateChord(input: HTMLInputElement): void {
  const value = parseChord(input.value)
  if (value === null) {
    validate('chord', 'Enter a chord like C, F#m7 or Bb/D.')
    return
  }
  validate('chord', '')
  props.editor.setChord(value)
}

function updateTitle(input: HTMLInputElement): void {
  const title = input.value.trim()
  if (validate('title', title ? '' : 'Enter a title.') && title !== props.title) props.editor.edit({ title })
}

function updateTempo(input: HTMLInputElement): void {
  const tempo = input.valueAsNumber
  const valid = Number.isInteger(tempo) && tempo >= MIN_PLAYBACK_BPM && tempo <= MAX_PLAYBACK_BPM
  if (validate('tempo', valid ? '' : 'Enter 40–200 BPM.') && tempo !== props.tempo) props.editor.edit({ tempo })
}

function setAccidental(sign: string): void {
  const pitch = note.value!.pitch
  props.editor.modify({ pitch: pitch[0]! + sign + pitch.slice(-1) })
}

function submit(event: KeyboardEvent): void {
  if (event.isComposing || !(event.target instanceof HTMLInputElement)) return
  event.target.blur()
  done()
}
function done(): void {
  if (!props.editor.invalid) props.editor.dismiss()
}
watch(selection, () => {
  if (fields.value) fields.value.scrollTop = 0
  titleText.value = props.title
  tempoText.value = props.tempo
  chordText.value = props.editor.chord
  errors.title = errors.tempo = errors.chord = ''
  chordField.value?.focus({ preventScroll: true })
}, { flush: 'post' })
</script>

<template>
  <Teleport to="body">
    <section v-if="selection" ref="panel" class="editor glass" :style="style" :data-side="side"
      :class="{ dragging, constrained }" role="dialog" aria-label="Score editor"
      @pointerdown="startDrag" @pointermove="drag" @lostpointercapture="stopDrag" @keydown.enter="submit">
      <header>
        <strong>{{ group ? 'Choose a note' : note ? readable(note.pitch) :
          selection.kind === 'pedal' ? 'Sustain pedal' : selection.kind === 'chord' ? 'Chord' : 'Score details' }}</strong>
        <span v-if="selection.kind === 'note' && !group" class="location">Bar {{ Math.floor(selection.at / 4) + 1 }} · Beat {{ formatBeat(selection.at) }}</span>
        <button type="button" class="pin" aria-label="Pin panel" :aria-pressed="pinned"
          :title="pinned ? 'Unpin panel' : 'Pin panel'" @click="togglePin">
          <svg viewBox="0 0 24 24" aria-hidden="true" :fill="pinned ? 'currentColor' : 'none'">
            <path d="M8 3h8v2l-1 1v4l3 3v2H6v-2l3-3V6L8 5zM12 15v6" />
          </svg>
        </button>
        <button type="button" class="close" aria-label="Close editor" @click="editor.dismiss">×</button>
      </header>
      <div ref="fields" class="fields">
        <section v-if="issue" class="suggestion" aria-label="Suggestion">
          <p v-if="issue.kind === 'repeat'">This may be one sustained note.</p>
          <p v-else-if="issue.kind === 'pitch'">Outside the {{ readable(issue.chord) }} chord and the key.</p>
          <p v-else>Earlier notes ring into {{ readable(issue.chord) }}.</p>
          <div v-for="pitch in editor.candidates" :key="pitch">
            <button :disabled="playing" :aria-label="'Preview ' + readable(pitch)" @click="editor.preview(pitch)">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2a1 1 0 0 1 1.5-.85l10 6a1 1 0 0 1 0 1.7l-10 6A1 1 0 0 1 3 14Z" /></svg>
            </button>
            <button @click="editor.modify({ pitch })">Change to {{ readable(pitch) }}</button>
          </div>
          <div>
            <button v-if="editor.canMerge" @click="editor.merge">Merge with previous</button>
            <button v-if="issue.kind === 'pedal'" @click="editor.adjust">
              {{ adjustPedal(issue).startBeatOffset > issue.start ? 'Delay pedal' : 'Lift pedal' }}
            </button>
            <button @click="editor.resolve()">Keep</button>
            <button @click="editor.skip">Skip</button>
          </div>
        </section>
        <template v-if="selection.kind === 'note' && note">
          <div v-if="editor.members.length > 1" class="segments members" role="group" aria-label="Notes">
            <button v-for="member in editor.members" :key="member.pitch" :aria-pressed="!group && member.pitch === note.pitch"
              @click="editor.select({ kind: 'note', note: member, at: selection.at, group: false })">{{ readable(member.pitch) }}</button>
          </div>
          <template v-if="!group">
            <div class="row pitch">
              <span>Pitch</span>
              <div class="segments" role="group" aria-label="Pitch">
                <button aria-label="Lower note" @click="editor.shift(-1)">↓</button>
                <button aria-label="Raise note" @click="editor.shift(1)">↑</button>
              </div>
              <div class="segments" role="group" aria-label="Accidental">
                <button v-for="(mark, sign) in { b: '♭', '': '♮', '#': '♯' }" :key="sign"
                  :aria-label="mark" :aria-pressed="note.pitch.slice(1, -1) === sign" @click="setAccidental(sign)">{{ mark }}</button>
              </div>
            </div>
            <div class="row lengths" role="group" aria-label="Length">
              <span>Length</span>
              <div v-for="start in [0, 4]" :key="start" class="segments">
                <button v-for="(duration, i) in durations.slice(start, start + 4)" :key="duration"
                  :aria-label="`${duration} ${duration === 1 ? 'beat' : 'beats'}`" :title="`${duration} beats`"
                  :aria-pressed="note.duration === duration" :disabled="!editor.allowed({ ...note, duration })"
                  @click="editor.modify({ duration })">
                  {{ lengths[start + i] }}<i v-if="[3, 1.5, 0.75].includes(duration)" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div class="row">
              <span>Hand</span>
              <div class="segments" role="group" aria-label="Hand">
                <button v-for="staff in (['bass','treble'] as const)" :key="staff" :aria-pressed="note.staff === staff"
                  :aria-label="staff === 'bass' ? 'Left hand' : 'Right hand'" :disabled="!editor.allowed({ ...note, staff })"
                  @click="editor.modify({ staff })">{{ staff === 'bass' ? 'Left' : 'Right' }}</button>
              </div>
            </div>
            <div class="row">
              <span>Finger</span>
              <div class="segments" role="group" aria-label="Finger">
                <button v-for="n in [0,1,2,3,4,5]" :key="n" :aria-label="n ? 'Finger ' + n : 'No finger'"
                  :aria-pressed="(note.finger ?? 0) === n" @click="editor.modify({ finger: n || undefined })">{{ n || '–' }}</button>
              </div>
            </div>
          </template>
        </template>
        <template v-if="selection.kind === 'details'">
          <label>Title<input v-model="titleText" @change="updateTitle($event.target as HTMLInputElement)" /></label>
          <label>Key signature<select :value="editor.signature" @change="editor.setSignature(($event.target as HTMLSelectElement).value as ScoreKeySignature)">
            <option v-for="key in signatures" :key="key" :value="key">{{ readable(key) }}</option>
          </select></label>
          <label>Tempo marking<input v-model="tempoText" type="number" :min="MIN_PLAYBACK_BPM" :max="MAX_PLAYBACK_BPM"
            @change="updateTempo($event.target as HTMLInputElement)" /></label>
        </template>
        <input v-if="selection.kind === 'chord'" ref="chordField" :key="selection.at" v-model="chordText"
          placeholder="Cmaj7" aria-label="Chord name" autocomplete="off" @change="updateChord($event.target as HTMLInputElement)" />
        <p v-if="error" role="alert">{{ error }}</p>
      </div>
      <footer>
        <button v-if="!group && selection.kind !== 'details'" class="delete" @click="editor.remove">Delete</button>
        <button class="done" @click="done">Done</button>
      </footer>
    </section>
  </Teleport>
</template>

<style scoped>
.editor {
  position: fixed;
  z-index: 100;
  width: min(310px, calc(50vw - 40px));
  max-height: calc(100dvh - var(--panel-top) - 10px);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: var(--menu-bg);
  color: var(--label);
  border-radius: 19px;
  font: 14px var(--font);
  user-select: none;
  -webkit-user-select: none;
}
.editor[data-side]::before {
  content: '';
  position: absolute;
  top: calc(var(--arrow-y) - 9px);
  width: 10px;
  height: 18px;
  background: var(--menu-bg);
  pointer-events: none;
}
.editor[data-side=right]::before { right: calc(100% - 1px); clip-path: polygon(0 50%, 100% 0, 100% 100%); }
.editor[data-side=left]::before { left: calc(100% - 1px); clip-path: polygon(100% 50%, 0 0, 0 100%); }
header, footer, label, .segments { display: flex; align-items: center; }
header, footer { flex: none; gap: 6px; padding: 10px 12px; }
header { padding-left: 16px; }
header strong { font-size: 16px; font-weight: 600; }
header .location, .row span { font-size: 12px; color: var(--label-2); }
header .location { font-variant-numeric: tabular-nums; }
.fields { display: grid; gap: 10px; padding: 3px 14px 14px; overflow: auto; overscroll-behavior: contain; }
.suggestion { display: grid; gap: 6px; }
.suggestion:not(:last-child) { padding-bottom: 10px; border-bottom: 1px solid var(--separator); }
.suggestion p { color: var(--label); line-height: 1.4; }
.suggestion div { display: flex; gap: 5px; flex-wrap: wrap; }
.suggestion button { flex: 1 0 auto; }
.suggestion button[aria-label] { flex: 0 0 40px; }
.suggestion svg { width: 13px; height: 13px; fill: currentColor; vertical-align: middle; }
label { justify-content: space-between; gap: 4px; }
button, input, select {
  box-sizing: border-box; min-height: 32px; color: inherit; border: 0; border-radius: 9px;
  font: inherit; padding: 0 8px; background: var(--fill);
}
button, select { cursor: pointer; }
input, select { min-width: 0; width: 100%; user-select: text; -webkit-user-select: text; }
label input, label select { width: 56%; }
button { font-weight: 500; }
header button { border-radius: 50%; width: 32px; padding: 0; color: var(--label-2); display: grid; place-items: center; }
.pin { margin-left: auto; background: transparent; }
.pin svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; }
.pin[aria-pressed=true] { color: var(--label); background: var(--fill); }
.close { font-size: 20px; }
.row { display: grid; grid-template-columns: 49px 1fr; gap: 5px; align-items: center; }
.pitch { grid-template-columns: 49px 2fr 3fr; }
.pitch button { font-size: 20px; }
.segments { padding: 2px; border-radius: 10px; background: var(--fill); }
.segments button { flex: 1; padding: 0 2px; min-width: 0; background: transparent; border-radius: 8px; }
.members { flex-wrap: wrap; }
.members button { min-width: 40px; }
@media (hover: hover) {
  button:hover:not(:disabled) { background: var(--fill-2); }
}
.segments button[aria-pressed=true] {
  background: light-dark(#fff, #636366);
  box-shadow: 0 1px 3px #0002, 0 0 0 1px var(--glass-rim);
  font-weight: 600;
}
button:disabled { opacity: .34; cursor: default; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; z-index: 1; }
.lengths span { grid-row: span 2; align-self: start; padding-top: 10px; }
.lengths button {
  display: flex; align-items: center; justify-content: center;
  height: 36px; font: 19px/1 'Bravura', 'Apple Symbols', serif;
}
.lengths i { width: 4px; height: 4px; margin: 5px 0 0 4px; border-radius: 50%; background: currentColor; }
footer { border-top: 1px solid var(--separator); }
.delete, p { color: var(--danger); }
p { margin: 0; font-size: 13px; }
.delete { background: transparent; }
.done { margin-left: auto; padding: 0 16px; border-radius: 18px; font-weight: 550; }
@media (min-width: 621px) {
  .editor { cursor: grab; touch-action: none; }
  .editor:not(.constrained) .fields { touch-action: none; }
  .editor.dragging { cursor: grabbing; }
}
@media (max-width: 620px) {
  .editor { inset: auto 6px 6px !important; width: auto; max-height: 50dvh; }
  .editor::before, .pin { display: none; }
  .close { margin-left: auto; }
  header, footer { padding-block: 7px; }
  footer { padding-bottom: max(7px, env(safe-area-inset-bottom)); }
  .fields { gap: 6px; padding-block: 2px 8px; }
  .lengths { row-gap: 6px; }
  button, input, select { min-height: 40px; font-size: 16px; }
  header button { width: 40px; }
}
@media (prefers-contrast: more) {
  .segments button[aria-pressed=true] { box-shadow: inset 0 0 0 2px currentColor; }
}
</style>
