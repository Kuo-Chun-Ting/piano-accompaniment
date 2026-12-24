import { ref } from 'vue'

export const metronomeEnabled = ref(false)
export const openingSeconds=1.36
const ease=(n:number):number=>{const p=Math.min(1,Math.max(0,n));return p*p*(3-2*p)}

export function lidPose(progress:number) {
  return {stow:ease(progress/.34),lift:ease((progress-.34)/.44),prop:ease((progress-.72)/.28)}
}
export function weightHeight(bpm:number):number {
  return .175-(bpm-36)*.00078
}
export function tempoAfterDrag(initial:number,dy:number,scalePixels:number):number {
  if(Math.abs(scalePixels)<1)return initial
  return Math.round(Math.max(40,Math.min(200,initial+160*dy/scalePixels)))
}
export function dimmer(initial:number,dy:number,restore:number) {
  const level=Math.min(1,Math.max(0,initial-dy/145))
  return {level,restore:level===0&&initial>0?initial:restore}
}
export function clickSchedule(position:number,bpm:number,now:number) {
  const beat=Math.ceil(position)
  return {beat,time:now+(beat-position)*60/bpm}
}
export const warmKeyboard = ref<(() => Promise<void>) | undefined>()

export function roomIllumination(day:number,lamp:number,drape:number) {
  const daylight=day*(1-.58*drape)
  return {ambient:.14+daylight*.78+lamp*.24, outside:.09+.91*day}
}

// Maintain a sightline to both side trays on a narrow display.
export function roomFieldOfView(aspect:number,stow:number,orbit:boolean) {
  return Math.max(orbit?45:49,Math.atan((.39+.129*stow)/aspect)*360/Math.PI)
}
