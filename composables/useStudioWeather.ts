import { useI18n } from 'vue-i18n'
import { localSky, outside, type Forecast, type Place } from '~/shared/salon/climate'

export type City = Place & { name: string }
const cacheKey = 'studio:weather'
const refreshMs = 15 * 60 * 1000

async function json<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) })
  if (!response.ok) throw new Error('weather')
  return response.json()
}

export function useStudioWeather() {
  const {t,locale}=useI18n()
  const city=ref<City>()
  const results=ref<City[]>([])
  const sky=shallowRef(localSky(new Date()))
  const live=ref(false), message=ref(''), updated=ref(0)
  const mode=ref<'auto'|'manual'|'off'>('auto')
  const permission=ref<PermissionState>('prompt')
  const manual=ref(false), asking=ref(false)
  const condition=computed(()=>t('studio.'+(sky.value.snow?'snow':sky.value.rain?'rain':sky.value.fog?'fog':sky.value.cloud>.48?'cloud':'sunny')))
  const time=computed(()=>updated.value?new Date(updated.value).toLocaleTimeString(locale.value,{hour:'2-digit',minute:'2-digit'}):'')
  let weather: Forecast|undefined, nextRequest=0
  let timer:ReturnType<typeof setInterval>
  let request=new AbortController(),lookup=new AbortController()
  let selection=0, permissionStatus: PermissionStatus|undefined
  let disposed=false, locating=false

  function update():void {
    const now=new Date()
    live.value=!!weather&&!!city.value&&Date.now()-updated.value<2*refreshMs
    sky.value=live.value?outside(now,city.value!,weather!):localSky(now,city.value)
    if(city.value&&!document.hidden&&Date.now()>=nextRequest) void refresh(city.value)
  }
  async function refresh(place:City):Promise<void>{
    nextRequest=Date.now()+refreshMs
    const signal=request.signal
    const fields='cloud_cover,weather_code,wind_direction_10m,wind_speed_10m,wind_gusts_10m,precipitation'
    const coords='latitude='+place.latitude.toFixed(1)+'&longitude='+place.longitude.toFixed(1)
    try{
      const result=await json<{current:Forecast}>('https://api.open-meteo.com/v1/forecast?'+coords+'&current='+fields,signal)
      if(signal.aborted||!result.current)return
      weather=result.current
      updated.value=Date.now()
      update()
    }catch{
      if(!signal.aborted){nextRequest=Date.now()+60000;update()}
    }
  }

  function change(next:typeof mode.value,place?:City):void{
    selection++
    request.abort()
    request=new AbortController()
    lookup.abort()
    results.value=[]
    manual.value=asking.value=locating=false
    message.value=''
    mode.value=next
    city.value=place
    weather=undefined
    nextRequest=updated.value=0
    try{
      if(next==='auto')localStorage.removeItem(cacheKey)
      else localStorage.setItem(cacheKey,JSON.stringify({mode:next,city:place}))
    }catch{ /* No storage access */ }
    update()
  }

  async function find(term: string): Promise<void> {
    if (!term.trim()) return
    if(!manual.value)return
    lookup.abort()
    lookup = new AbortController()
    const signal = lookup.signal
    results.value = []
    message.value = t('studio.finding')
    try {
      const params = new URLSearchParams({name: term.trim(), count: '5', language: locale.value.split('-')[0]!})
      const cities = await json<{ results?: (City & { country?: string; admin1?: string; country_code?: string })[] }>(
        'https://geocoding-api.open-meteo.com/v1/search?' + params, signal)
      if (signal.aborted) return
      const regions = new Intl.DisplayNames([locale.value], {type:'region'})
      results.value = (cities.results ?? []).map(({name, latitude, longitude, country_code, country, admin1}) => {
        const region = country_code && /^[A-Z]{2}$/.test(country_code) ? regions.of(country_code) : country
        const province = admin1?.includes(' or ') ? undefined : admin1
        return {name: [...new Set([name, province, region].filter(Boolean))].join(' · '), latitude, longitude}
      })
      message.value = results.value.length ? '' : t('studio.unknown')
    } catch {
      if (!signal.aborted) message.value = t('studio.offline')
    }
  }

  function locate():void {
    asking.value=false
    if(mode.value!=='auto')change('auto')
    if(!navigator.geolocation){message.value=t('studio.unavailable');return}
    if(permission.value==='denied'){message.value=t('studio.denied');return}
    if(locating)return
    const ticket=++selection
    locating=true
    message.value=t('studio.locating')
    navigator.geolocation.getCurrentPosition(async ({coords})=>{
      if(ticket!==selection)return
      const {latitude,longitude,accuracy}=coords
      const name=await import('~/shared/salon/cities').then(m=>m.cityAt(latitude,longitude,accuracy,locale.value)).catch(()=>undefined)
      if(ticket!==selection)return
      change('auto',{name:name??t('studio.location'),latitude:+latitude.toFixed(1),longitude:+longitude.toFixed(1)})
    },error=>{
      if(ticket!==selection)return
      locating=false
      if(error.code===1){
        change('auto')
        if(permissionStatus?.state==='denied')message.value=t('studio.denied')
      }else message.value=t(city.value?'studio.stale':error.code===3?'studio.timeout':'studio.unavailable')
    },{timeout:8000,maximumAge:0})
  }

  function syncPermission():void{
    const previous=permission.value
    permission.value=permissionStatus?.state??'prompt'
    if(mode.value!=='auto')return
    if(permission.value==='granted'){
      if(!city.value&&!locating)locate()
    }else{
      if(previous==='granted'||permission.value==='denied')change('auto')
      if(permission.value==='denied')message.value=t('studio.denied')
    }
  }
  function follow():void {
    if(mode.value!=='auto')change('auto')
    if(permission.value==='prompt')asking.value=true
    else locate()
  }
  function visibility():void{
    if(document.hidden)return
    if(permissionStatus&&permissionStatus.state!==permission.value)syncPermission()
    update()
  }

  onMounted(async ()=>{
    try{
      const saved=JSON.parse(localStorage.getItem(cacheKey)||'{}')
      if(saved.mode==='manual'&&Number.isFinite(saved.city?.latitude)&&Number.isFinite(saved.city.longitude))change('manual',saved.city)
      else change(saved.mode==='off'?'off':'auto')
    }catch{change('auto')}
    timer=setInterval(update,60000)
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('pageshow',visibility)
    try{
      const status=await navigator.permissions.query({name:'geolocation'})
      if(disposed)return
      permissionStatus=status
      status.addEventListener('change',syncPermission)
      syncPermission()
    }catch{ /* Fall back to the explicit user gesture. */ }
  })
  onBeforeUnmount(()=>{
    disposed=true
    selection++
    request.abort()
    lookup.abort()
    permissionStatus?.removeEventListener('change',syncPermission)
    document.removeEventListener('visibilitychange',visibility)
    window.removeEventListener('pageshow',visibility)
    clearInterval(timer)
  })
  return {city, results, sky, message, live, time, condition, change, mode, find, locate, follow, manual, asking}
}
