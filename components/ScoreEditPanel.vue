<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ScoreEditor } from '~/composables/useScoreEditor'
import { adjustPedal } from '~/shared/audio-transcription/pedalReview'
import { durations } from '~/shared/score-editing/notes'
import { parseChord } from '~/shared/score-editing/markings'
import { MIN_PLAYBACK_BPM, MAX_PLAYBACK_BPM } from '~/shared/audio/playbackTempo'
import type { ScoreKeySignature } from '~/shared/arrangement/types'
import type { ErrorCode } from '~/shared/ui/language'

const { t } = useI18n()

const props = defineProps<{ editor: ScoreEditor; sheet: HTMLElement; title: string; tempo: number; playing?: boolean }>()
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

function validate(field: keyof typeof errors, code: ErrorCode | ''): boolean {
  errors[field] = code
  props.editor.invalid = !!error.value
  return !code
}

function updateChord(input: HTMLInputElement): void {
  const value = parseChord(input.value)
  if (value === null) {
    validate('chord', 'invalidChord')
    return
  }
  validate('chord', '')
  props.editor.setChord(value)
}

function updateTitle(input: HTMLInputElement): void {
  const title = input.value.trim()
  if (validate('title', title ? '' : 'invalidTitle') && title !== props.title) props.editor.edit({ title })
}

function updateTempo(input: HTMLInputElement): void {
  const tempo = input.valueAsNumber
  const valid = Number.isInteger(tempo) && tempo >= MIN_PLAYBACK_BPM && tempo <= MAX_PLAYBACK_BPM
  if (validate('tempo', valid ? '' : 'invalidTempo') && tempo !== props.tempo) props.editor.edit({ tempo })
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
      :class="{ dragging, constrained }" role="dialog" :aria-label="t('editor.editor')"
      @pointerdown="startDrag" @pointermove="drag" @lostpointercapture="stopDrag" @keydown.enter="submit">
      <header>
        <strong>{{ group ? t('editor.choose') : note ? readable(note.pitch) :
          selection.kind === 'pedal' ? t('editor.pedal') : selection.kind === 'chord' ? t('editor.chord') : t('editor.details') }}</strong>
        <span v-if="selection.kind === 'note' && !group" class="location">{{ t('editor.location', { bar: Math.floor(selection.at / 4) + 1, beat: formatBeat(selection.at) }) }}</span>
        <button type="button" class="pin" :aria-label="t('editor.pin')" :aria-pressed="pinned"
          :title="pinned ? t('editor.unpin') : t('editor.pin')" @click="togglePin">
          <svg viewBox="0 0 24 24" aria-hidden="true" :fill="pinned ? 'currentColor' : 'none'">
            <path d="M8 3h8v2l-1 1v4l3 3v2H6v-2l3-3V6L8 5zM12 15v6" />
          </svg>
        </button>
        <button type="button" class="close" :aria-label="t('editor.close')" @click="editor.dismiss">×</button>
      </header>
      <div ref="fields" class="fields">
        <section v-if="issue" class="suggestion" :aria-label="t('editor.suggestion')">
          <p v-if="issue.kind === 'repeat'">{{ t('editor.repeat') }}</p>
          <p v-else-if="issue.kind === 'pitch'">{{ t('editor.outside', { chord: readable(issue.chord) }) }}</p>
          <p v-else>{{ t('editor.ring', { chord: readable(issue.chord) }) }}</p>
          <div v-for="pitch in editor.candidates" :key="pitch">
            <button :disabled="playing" :aria-label="t('editor.preview', { pitch: readable(pitch) })" @click="editor.preview(pitch)">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2a1 1 0 0 1 1.5-.85l10 6a1 1 0 0 1 0 1.7l-10 6A1 1 0 0 1 3 14Z" /></svg>
            </button>
            <button @click="editor.modify({ pitch })">{{ t('editor.change', { pitch: readable(pitch) }) }}</button>
          </div>
          <div>
            <button v-if="editor.canMerge" @click="editor.merge">{{ t('editor.merge') }}</button>
            <button v-if="issue.kind === 'pedal'" @click="editor.adjust">
              {{ adjustPedal(issue).startBeatOffset > issue.start ? t('editor.delay') : t('editor.lift') }}
            </button>
            <button @click="editor.resolve()">{{ t('editor.keep') }}</button>
            <button @click="editor.skip">{{ t('editor.skip') }}</button>
          </div>
        </section>
        <template v-if="selection.kind === 'note' && note">
          <div v-if="editor.members.length > 1" class="segments members" role="group" :aria-label="t('editor.notes')">
            <button v-for="member in editor.members" :key="member.pitch" :aria-pressed="!group && member.pitch === note.pitch"
              @click="editor.select({ kind: 'note', note: member, at: selection.at, group: false })">{{ readable(member.pitch) }}</button>
          </div>
          <template v-if="!group">
            <div class="row pitch">
              <span>{{ t('editor.pitch') }}</span>
              <div class="segments" role="group" :aria-label="t('editor.pitch')">
                <button :aria-label="t('editor.lower')" @click="editor.shift(-1)">↓</button>
                <button :aria-label="t('editor.raise')" @click="editor.shift(1)">↑</button>
              </div>
              <div class="segments" role="group" :aria-label="t('editor.accidental')">
                <button v-for="(mark, sign) in { b: '♭', '': '♮', '#': '♯' }" :key="sign"
                  :aria-label="mark" :aria-pressed="note.pitch.slice(1, -1) === sign" @click="setAccidental(sign)">{{ mark }}</button>
              </div>
            </div>
            <div class="row lengths" role="group" :aria-label="t('editor.length')">
              <span>{{ t('editor.length') }}</span>
              <div v-for="start in [0, 4]" :key="start" class="segments">
                <button v-for="(duration, i) in durations.slice(start, start + 4)" :key="duration"
                  :aria-label="t('editor.beats', duration)" :title="t('editor.beats', duration)"
                  :aria-pressed="note.duration === duration" :disabled="!editor.allowed({ ...note, duration })"
                  @click="editor.modify({ duration })">
                  {{ lengths[start + i] }}<i v-if="[3, 1.5, 0.75].includes(duration)" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div class="row">
              <span>{{ t('editor.hand') }}</span>
              <div class="segments" role="group" :aria-label="t('editor.hand')">
                <button v-for="staff in (['bass','treble'] as const)" :key="staff" :aria-pressed="note.staff === staff"
                  :aria-label="staff === 'bass' ? t('editor.leftHand') : t('editor.rightHand')" :disabled="!editor.allowed({ ...note, staff })"
                  @click="editor.modify({ staff })">{{ staff === 'bass' ? t('editor.left') : t('editor.right') }}</button>
              </div>
            </div>
            <div class="row">
              <span>{{ t('editor.finger') }}</span>
              <div class="segments" role="group" :aria-label="t('editor.finger')">
                <button v-for="n in [0,1,2,3,4,5]" :key="n" :aria-label="n ? t('editor.fingerNumber', { number: n }) : t('editor.none')"
                  :aria-pressed="(note.finger ?? 0) === n" @click="editor.modify({ finger: n || undefined })">{{ n || '–' }}</button>
              </div>
            </div>
          </template>
        </template>
        <template v-if="selection.kind === 'details'">
          <label>{{ t('editor.title') }}<input v-model="titleText" @change="updateTitle($event.target as HTMLInputElement)" /></label>
          <label>{{ t('editor.signature') }}<select :value="editor.signature" @change="editor.setSignature(($event.target as HTMLSelectElement).value as ScoreKeySignature)">
            <option v-for="key in signatures" :key="key" :value="key">{{ readable(key) }}</option>
          </select></label>
          <label>{{ t('editor.tempo') }}<input v-model="tempoText" type="number" :min="MIN_PLAYBACK_BPM" :max="MAX_PLAYBACK_BPM"
            @change="updateTempo($event.target as HTMLInputElement)" /></label>
        </template>
        <input v-if="selection.kind === 'chord'" ref="chordField" :key="selection.at" v-model="chordText"
          placeholder="Cmaj7" :aria-label="t('editor.chordName')" autocomplete="off" @change="updateChord($event.target as HTMLInputElement)" />
        <p v-if="error" role="alert">{{ t('errors.' + error) }}</p>
      </div>
      <footer>
        <button v-if="!group && selection.kind !== 'details'" class="delete" @click="editor.remove">{{ t('common.delete') }}</button>
        <button class="done" @click="done">{{ t('common.done') }}</button>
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
