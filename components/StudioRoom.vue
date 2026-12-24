<script setup lang="ts">
import { isPlayingOrLoading, type PlaybackStatus } from '~/shared/audio/playbackStatus'
import { useI18n } from 'vue-i18n'
import type { ScoreDocumentSummary } from '~/shared/score-library/scoreDocument'
import type { ScoreData } from '~/shared/schemas/scoreData'
import type { Hole } from '~/shared/roll/rollNotes'
import type { ScoreVersion } from '~/shared/arrangement/types'
import type { PerformanceState } from '~/shared/audio/performanceState'
import type { PlaybackPosition } from '~/shared/audio/playbackSchedule'
import { sharpNames, spellPitch } from '~/shared/arrangement/pitch'
import type { Controls, studio } from '~/assets/chamber/studio'
import { metronomeEnabled, warmKeyboard } from '~/shared/salon/performance'
import { useStudioWeather } from '~/composables/useStudioWeather'
import { fingertip } from '~/assets/chamber/cursors'
import '~/assets/chamber/studio.css'

const props=defineProps<{
  visible:boolean; inert?:boolean; id?:string; data?:ScoreData; version?:ScoreVersion; holes?:Hole[]; title?:string
  books:(ScoreDocumentSummary|null)[]; position?:PlaybackPosition; performance?:PerformanceState; durationSeconds?:number
  volume?:number; status?:PlaybackStatus; mode?:'score'|'reference'; bpm?:number; sourceBpm?:number; ribbon?:number; error?:string
}>()
const emit=defineEmits<{
  volume:[number]; play:[]; opening:[Promise<boolean>]; stop:[]; seek:[number]; seekMeasure:[number]; tempo:[number]; source:['score'|'reference']
  preview:[string]; open:['read'|'edit']; select:[string]; arrange:[(string|null)[]]; shelf:[]; add:[]
}>()
const {t,locale}=useI18n()
const {city, results, sky, message, live, time, condition, change, mode, find, locate, follow, manual, asking}=useStudioWeather()
const room=ref<HTMLElement>()
const tip=fingertip()
const search=ref('')
const weatherHeading=ref<HTMLElement>()
const preferences=ref<HTMLElement>()
let returnTo: HTMLElement|undefined
function showSettings(event:MouseEvent,part:'weather'|'all'):void {
  if(settings.value){closeSettings();return}
  returnTo=event.currentTarget as HTMLElement
  settings.value=true
  nextTick(()=>{
    const panel=preferences.value
    if(!panel||!settings.value)return
    panel.scrollTop=0
    const target=part==='weather'?weatherHeading.value:panel
    target?.focus({preventScroll:true})
    if(part==='weather')weatherHeading.value?.scrollIntoView({block:'start'})
  })
}
function closeSettings():void {
  settings.value=false
  const button=returnTo
  returnTo=undefined
  nextTick(()=>button?.focus({preventScroll:true}))
}
const surface=ref<HTMLCanvasElement>()
const settings=ref(false), failed=ref(false), loaded=ref(false), entering=ref(false)
const bookName=ref('')
let clearBook:ReturnType<typeof setTimeout>|undefined
const hint=ref(''), over=reactive({x:0,y:0})
const playing=computed(()=>props.status==='playing')
const canPause=computed(()=>isPlayingOrLoading(props.status))
const title=computed(()=>props.title || props.data?.title || '')
const tempo=computed(()=>props.bpm??props.sourceBpm??props.data?.tempo??90)
const progress=computed(()=>props.position?.progress??0)
const { draftProgress, shownProgress, seekEvents } = usePlaybackSeek(
  () => progress.value, () => props.status, value => emit('seek', value),
)
const reference=computed(()=>props.mode==='reference')
const available=computed(()=>props.books.filter(b=>b&&b.id!==props.id))
const state=reactive<Controls>({visible:props.visible,lid:false,sky:sky.value,playhead:undefined,
  lights:true,wind:0,drape:.08,lamp:.76,tempo:tempo.value,orbit:false,skip:false,restore:.76,playing:false})
let scene:Awaited<ReturnType<typeof studio>>|undefined
let disposed=false
const pending=shallowRef<(ready:boolean)=>void>()
let beforeDim=0
let transition: ReturnType<typeof setTimeout>|undefined
let audio: AudioContext|undefined

const ambience=ref(false)
let roomGain:GainNode|undefined
function toggleAmbience():void {
  audio??=new AudioContext()
  void audio.resume()
  if(!roomGain){
    const stream=audio.createBufferSource()
    const samples=audio.createBuffer(1, audio.sampleRate*5, audio.sampleRate)
    const channel=samples.getChannelData(0)
    for(let i=0;i<channel.length;i++)channel[i]=Math.random()*2-1
    stream.buffer=samples
    stream.loop=true
    const filter=audio.createBiquadFilter()
    filter.type='lowpass'
    filter.frequency.value=610
    roomGain=audio.createGain()
    roomGain.gain.value=0
    stream.connect(filter).connect(roomGain).connect(audio.destination)
    stream.start()
  }
  ambience.value=!ambience.value
}
watchEffect(()=>{
  const audible=ambience.value&&props.visible&&!props.inert&&!canPause.value
  const level=audible?.014+state.wind*Math.min(.09,sky.value.speed/205)+sky.value.rain*.05:0
  if(roomGain&&audio)roomGain.gain.setTargetAtTime(level,audio.currentTime,audible?.24:.012)
})
function metronome():void {
  metronomeEnabled.value=!metronomeEnabled.value
}
function finishOpening(ready=true):void {
  pending.value?.(ready)
  pending.value=undefined
}
function move(event:KeyboardEvent):boolean { return scene?.key(event) ?? false }
defineExpose({ settings, orbit: computed(() => state.orbit), play, move })
function play(restart=false):void {
  if(restart)finishOpening(false)
  if(pending.value){state.skip=true;finishOpening();return}
  if(canPause.value||!scene||!props.id||surface.value?.dataset.lid==='open'){
    emit('play')
    return
  }
  const opening=new Promise<boolean>(resolve=>{pending.value=resolve})
  emit('opening',opening)
  state.lid=true
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){
    state.skip=true
    finishOpening()
  }
  scene.redraw()
}
function stop():void {
  finishOpening(false)
  emit('stop')
}
function resetView():void {
  scene?.reset()
  // Allow a title to be typed immediately, just as on the first visit.
  room.value?.focus({preventScroll:true})
}
function toggleCamera(event:MouseEvent):void{
  state.orbit=!state.orbit
  scene?.mode(state.orbit)
  if(event.detail)room.value?.focus({preventScroll:true})
}
function adjust(item:'lamp'|'wind'|'drape',e:Event):void{
  const value=numeric(e)
  if(item==='lamp'&&value===0&&state.lamp)state.restore=beforeDim||state.lamp
  state[item]=value
}
watch(()=>props.id,()=>{draftProgress.value=null;finishOpening(false)})
watch([()=>props.visible,playing],([visible,active])=>{
  if(visible&&active)state.lid=true
})
function open(mode:'read'|'edit'):void {
  if(!props.data||entering.value)return
  if(pending.value){state.skip=true;finishOpening()}
  if(mode==='edit'||failed.value||!scene||matchMedia('(prefers-reduced-motion: reduce)').matches){
    emit('open',mode)
    return
  }
  scene.focus()
  entering.value=true
  transition=setTimeout(()=>{
    if(props.visible&&!props.inert)emit('open',mode)
    scene?.back()
    entering.value=false
  },420)
}
function handle(action:string,value=0):void {
  if(action==='flick'){
    clearTimeout(clearBook)
    bookName.value=props.books[value]?.title??''
    clearBook=setTimeout(()=>{bookName.value=''},1500)
    return
  }
  if(action.startsWith('hover:')){
    const name=action.slice(6)
    hint.value=name.startsWith('book')?props.books[Number(name[4])]?.title??'':''
    return
  }
  if(action==='choose'){
    const book=props.books[value]
    if(book){finishOpening(false);emit('select',book.id)}
  }

  if(action==='note')emit('preview',spellPitch(value,sharpNames))
  if(action==='read')open('read')
  if(action==='Pencil')open('edit')
  if(action==='shelf')emit('shelf')
  if(action==='ribbon')props.ribbon===undefined?open('read'):emit('seekMeasure',props.ribbon)
  if(action==='ready')finishOpening()
  if(action==='close'||action==='lid')finishOpening(false)
  if(action==='lid')state.lid=!state.lid
  if(action==='Pendulum')metronome()
  if(action==='tempo')emit('tempo',value)
  if(action==='wind'||action==='drape')state[action]=value
  if(action==='drag'){hint.value='';bookName.value=''}
}
function onKey(event:KeyboardEvent):void {
  if(!props.visible||props.inert||event.defaultPrevented)return
  if(event.key==='Escape'){
    if(entering.value){clearTimeout(transition);entering.value=false;scene?.back()}
    else if(settings.value)closeSettings()
    else resetView()
    return
  }
  if(settings.value||(event.target as HTMLElement)?.closest?.('button,input,select,textarea,a,[contenteditable]'))return
  if(move(event))event.preventDefault()
}
let printed:{version:ScoreVersion;holes:Hole[];id:string;title:string}|undefined
async function refresh():Promise<void>{
  if(!scene||!props.visible)return
  if(!props.data||!props.id){printed=undefined;scene.clear();return}
  if(!props.holes)return
  const score={...props.data,version:props.version??props.data.version,title:title.value}
  if(printed?.version===score.version&&printed.holes===props.holes&&printed.id===props.id&&printed?.title===score.title)return
  printed={version:score.version,holes:props.holes,id:props.id,title:score.title}
  try {await scene.setMusic(score,props.id,props.holes)} catch(error){printed=undefined;console.error('Score print',error)}
}
function stack():void{
  void scene?.stack(props.books,props.id).then(()=>scene?.redraw()).catch(console.error)
}
watch([()=>props.visible,()=>props.id,()=>props.version,()=>props.holes,()=>props.data,title],refresh)
watch([()=>props.books,()=>props.id],stack,{deep:true})
watchEffect(()=>{
  state.ribbon=props.ribbon
  state.playing=playing.value
  state.playhead=props.performance
  state.tempo=tempo.value
  state.visible=props.visible
  state.sky=sky.value
  if(!props.visible||props.inert){finishOpening(false);settings.value=false;hint.value='';bookName.value='';tip.cancel();scene?.stop()}
})
watch(state,()=>scene?.redraw(),{deep:true})
const saved=()=>({lamp:state.lamp,restore:state.restore,wind:state.wind,drape:state.drape,lights:state.lights,lid:state.lid})
watch(saved,value=>{try{localStorage.setItem('studio:room',JSON.stringify(value))}catch{}})
watch([loaded, warmKeyboard], ([ready, warm]) => {
  if (ready && warm) void warm().catch(() => { /* Fall back to on-demand playback. */ })
})
onMounted(async()=>{
  window.addEventListener('keydown',onKey)
  try {
    const pref=JSON.parse(localStorage.getItem('studio:room')||'{}')
    for(const k of ['lamp','wind','drape'] as const)if(Number.isFinite(pref[k]))state[k]=pref[k]
    for(const k of ['lights','lid'] as const)if(typeof pref[k]==='boolean')state[k]=pref[k]
    state.restore=state.lamp||pref.restore||.76
  }catch{}
  try{
    const {studio}=await import('~/assets/chamber/studio')
    if(disposed)return
    scene=await studio(surface.value!,state,handle)
    if(disposed){scene.dispose();return}
    loaded.value=true
    scene.redraw()
    stack()
    await refresh()
  }catch(error){failed.value=true;console.warn('3D unavailable',error)}
})
onBeforeUnmount(()=>{
  finishOpening(false)
  tip.cancel()
  disposed=true
  window.removeEventListener('keydown',onKey)
  metronomeEnabled.value=false
  clearTimeout(transition)
  clearTimeout(clearBook)
  void audio?.close()
  scene?.dispose()
})
function numeric(event:Event):number{return Number((event.target as HTMLInputElement).value)}
</script>
<template>
  <section ref="room" @pointerdown="tip.press" tabindex="-1" class="piano-room" :inert="inert" :class="{ entering, loaded, failed }" :aria-label="t('studio.room')">
    <canvas ref="surface" class="room-canvas" tabindex="-1" aria-hidden="true"
      @pointermove="e=>{over.x=e.clientX;over.y=e.clientY}" @click="settings=false" />
    <div :class="loaded?'room-access':'room-placeholder'">
      <span v-if="!failed&&!loaded" class="room-spinner" />
      <button v-if="data" @click="open('read')">{{title}}</button>
      <button v-for="book in available" :key="book!.id" @click="emit('select',book!.id)">{{ book!.title }}</button>
    </div>
    <div class="room-wordmark"><i>𝄞</i> Cantabile</div>
    <nav class="room-tools">
      <button data-studio="shelf" :aria-label="t('studio.shelf')" @click="emit('shelf')"><StudioGlyph name="shelf"/></button>
      <button data-studio="add" :aria-label="t('studio.add')" @click="emit('add')"><StudioGlyph name="add"/></button>
      <button v-if="data" data-studio="read" :aria-label="t('studio.read')" @click="open('read')"><StudioGlyph name="score"/></button>
      <button v-if="data" data-studio="edit" :aria-label="t('studio.edit')" @click="open('edit')"><StudioGlyph name="edit"/></button>
      <button v-if="loaded" :aria-label="t('studio.reset')" @click="resetView"><StudioGlyph name="reset"/></button>
      <button :aria-label="t('studio.settings')" :aria-expanded="settings" @click="showSettings($event,'all')"><StudioGlyph :name="settings?'close':'options'"/></button>
    </nav>
    <div v-if="loaded" v-show="!settings" class="room-quick">
      <button data-studio="camera" :aria-label="t(state.orbit?'studio.walk':'studio.orbit')" :aria-pressed="state.orbit" @click="toggleCamera"><StudioGlyph :name="state.orbit?'walk':'orbit'"/></button>
      <button data-studio="lid" :aria-label="t('studio.lid')" :aria-pressed="state.lid" @click="handle('lid')"><StudioGlyph name="lid"/></button>
      <button :class="{'is-live':live}" :aria-label="t(live?'studio.local':'studio.sim')" data-studio="weather" @click="showSettings($event,'weather')"><StudioGlyph name="weather"/></button>
    </div>
    <div v-if="bookName&&!settings" class="room-hint room-book-name">{{bookName}}</div>
    <div v-else-if="hint&&!settings" class="room-hint" :style="{left:over.x+'px',top:over.y+'px'}">{{hint}}</div>
    <div v-if="data" class="room-player">
      <button data-studio="play" class="room-play" :aria-label="t(pending?'studio.skip':canPause?'playback.pause':'playback.play')" @click="play()"><StudioGlyph :name="canPause?'pause':'play'"/></button>
      <button data-studio="stop" type="button" :aria-label="t('playback.stop')"
        :disabled="!pending && (!status || status==='idle') && !progress" @click="stop"><StudioGlyph name="stop"/></button>
      <div class="room-song">
        <button class="room-title" @click="open('read')">{{title}}</button>
        <input :aria-label="t('playback.progress')" type="range" min="0" max="1" step=".001" :value="shownProgress" :style="{'--at':(100*shownProgress)+'%'}"
          v-on="seekEvents"/>
      </div>
      <button v-if="ribbon!==undefined" class="room-ribbon" :aria-label="t('playback.replay',{bar:ribbon+1})" @click="emit('seekMeasure',ribbon)">{{ribbon+1}}</button>
      <button v-if="data.referenceAudio" class="room-source" :aria-label="t('playback.source')" @click="emit('source',reference?'score':'reference')">{{t(reference?'studio.original':'studio.score')}}</button>
    </div>
    <div v-if="error" role="alert" class="room-alert">{{ t('errors.'+error) }}</div>
    <section v-show="settings" ref="preferences" tabindex="-1" class="room-prefs" :aria-label="t('studio.settings')">
      <div class="prefs-top"><LanguageSelect/><AppearanceToggle/></div>
      <template v-if="data">
        <label>{{t('playback.tempo')}} <input type="range" :aria-label="t('playback.tempo')" min="40" max="200" :value="tempo" @input="emit('tempo',numeric($event))"/><button :aria-label="t('playback.sourceTempo',{ bpm:sourceBpm??data.tempo })" @click="emit('tempo',sourceBpm??data.tempo)">↺ {{tempo}}</button></label>
        <label>{{t('studio.metro')}}<input type="checkbox" :checked="metronomeEnabled" @change="metronome"/></label>
        <label>{{t('studio.light')}}<input v-model="state.lights" type="checkbox" data-studio="lights"/></label>
        <label v-if="volume!==undefined">{{t('clip.volume',{level:volume})}}<input type="range" min="0" max="100" step="5" :value="volume" @input="emit('volume',numeric($event))"/></label>
      </template>
      <label v-for="item in (['lamp','wind','drape'] as const)" :key="item">{{t('studio.'+item)}}
        <input type="range" :value="state[item]" @pointerdown="beforeDim=state.lamp" @input="adjust(item,$event)" @change="adjust(item,$event)" min="0" max="1" step=".01"/><output>{{Math.round(100*state[item])}}%</output>
      </label>
      <label>{{t('studio.ambience')}}<input type="checkbox" :checked="ambience" @change="toggleAmbience"/></label>
      <h3 ref="weatherHeading" tabindex="-1">{{ t('studio.weather') }}</h3>
      <p data-weather="status" aria-live="polite">{{live ? t('studio.local') : t('studio.sim')}} · {{condition}}<template v-if="city"> · {{city.name}}</template></p>
      <small v-if="live && time">{{t('studio.cached')}} {{time}}</small>
      <div class="prefs-top weather-actions">
        <button data-weather="auto" :aria-pressed="mode==='auto'" @click="follow">{{ t(mode!=='auto'?'studio.follow':city?'studio.update':'studio.here') }}</button>
        <button data-weather="manual" :aria-expanded="manual" @click="manual=!manual; asking=false">{{t('studio.manual')}}</button>
      </div>
      <section v-if="asking">
        <p>{{t('studio.ask')}}</p>
        <button data-weather="allow" @click="locate">{{t('studio.allow')}}</button>
        <button @click="asking=false">{{t('common.cancel')}}</button>
      </section>
      <template v-if="manual">
        <form @submit.prevent="find(search)">
          <input v-model="search" type="search" :placeholder="t('studio.city')" :aria-label="t('studio.city')" required/>
          <button type="submit">{{t('studio.search')}}</button>
        </form>
        <button class="weather-result" v-for="result in results" :key="result.name+result.latitude" @click="change('manual',result)">{{result.name}}</button>
      </template>
      <p role="status" v-if="message">{{message}}</p>
      <button v-if="mode!=='off'" data-weather="off" @click="change('off')">{{t('studio.forget')}}</button>
      <small>{{t('studio.privacy')}} <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></small>
    </section>
  </section>
</template>
