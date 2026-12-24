import { roomCamera } from './camera'
import { contactHand, handPose, pullReturn, pullTravel } from './cursors'
import { weightHeight, tempoAfterDrag, lidPose, openingSeconds, dimmer, roomIllumination } from '~/shared/salon/performance'
import { leafIndex } from '~/shared/folio/paging'
import { bookGesture, roomTarget, startsTurn, withinReach, windowPart, twoFingerGesture } from '~/shared/salon/chamber'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import model from './furniture.glb?url'
import { grandPiano } from '~/shared/salon/recitalModel'
import { lightRecital } from '~/shared/salon/recitalStage'
import { moveAction, releaseScene } from '~/shared/salon/recital'
import type { PerformanceState } from '~/shared/audio/performanceState'
import { interior, canvas, transfer } from './interior'
import type { Hole } from '~/shared/roll/rollNotes'
import { album, library, lightScore, markPage, printPages, type PrintedScore } from './music'
import { breeze,type Sky } from '~/shared/salon/climate'
import type { ScoreData } from '~/shared/schemas/scoreData'

export type Controls={
  visible:boolean; lid:boolean; sky:Sky; lights:boolean; ribbon?:number; playing:boolean; playhead?:PerformanceState
  wind:number; lamp:number; drape:number; tempo:number; orbit:boolean; skip:boolean; restore:number
}
export type Gesture=(action:string,amount?:number)=>void
const mix=T.MathUtils.lerp
const limit=(x:number)=>T.MathUtils.clamp(x,0,1)
const hinge=(x:number)=>T.MathUtils.smootherstep(x,0,1)

export async function studio(el:HTMLCanvasElement,state:Controls,action:Gesture){
  const assets=(await new GLTFLoader().loadAsync(model)).scene
  const renderer=new T.WebGLRenderer({canvas:el,antialias:true,alpha:false})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.02
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  const scene=new T.Scene()
  const cam=new T.PerspectiveCamera(45,1,.025,70)
  const {key,textures}=lightRecital(scene,true)
  if(matchMedia('(pointer: coarse)').matches)key.shadow.mapSize.set(768,768)
  const surroundings=interior(scene,assets.getObjectByName("Interior") as T.Group,assets.getObjectByName("Lamp")!)
  const find=(name:string)=>assets.getObjectByName(name)!
  const desk=find('MusicDesk') as T.Group
  const piano=grandPiano(find('Cabinet') as T.Group)
  const lid=piano.body.getObjectByName('Lid')!
  const prop=piano.body.getObjectByName('Prop')!
  const lamp=find('Lamp'),shade=find('Opal') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
  const pendulum=find('Pendulum'),weight=find('Weight'),pull=find('Pull')
  const knob=find('Knob'), left=find('WingLeft'),right=find('WingRight'),pencil=find('Pencil')
  const dial=find('MetreScale') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
  dial.material=dial.material.clone()
  const scale=canvas(256,1024)
  scale.fillStyle='#f3e6c7';scale.fillRect(0,0,256,1024)
  scale.font='bold 46px Georgia';scale.textAlign='right';scale.fillStyle='#231b18'
  for(let bpm=40;bpm<=200;bpm+=4){
    const y=(.197-(.008+weightHeight(bpm)))/.176*1024
    scale.fillRect(bpm%20===0?104:142,y,99,4)
    if(bpm%20===0)scale.fillText(String(bpm),99,y+14)
  }
  dial.material.color.setHex(0xffffff)
  dial.material.map=transfer(scale.canvas)
  dial.material.map.flipY=false
  const reading=album(desk)
  const stack=library(desk)
  const nameplate=canvas(1024,128)
  nameplate.fillStyle='#c29962'
  nameplate.font='italic 90px Baskerville, Georgia, serif'
  nameplate.textAlign='center'
  nameplate.letterSpacing='9px'
  nameplate.fillText('Cantabile',512,95)
  const logo=new T.Mesh(new T.PlaneGeometry(.337,.042),new T.MeshBasicMaterial({map:transfer(nameplate.canvas),transparent:true,depthWrite:false}))
  logo.position.set(0,.882,.95)
  logo.rotation.x=-.17
  piano.body.add(logo)
  piano.keys.forEach((key,i)=>key.name='key'+(i+21))
  scene.add(piano.body,assets)
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const surfaces=new Set<T.Texture>()
  piano.body.traverse(o=>{ if(o instanceof T.Mesh&&o!==piano.mirror)o.castShadow=true })
  desk.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=true})
  shade.material.emissive.set(0xff942e)
  shade.material.color.set(0x8b5432)
  const rim=new T.SpotLight(0xffead5,7,5,.76,.78)
  rim.position.set(-1.75,2.75,1.71)
  rim.target.position.set(-.28,.77,.84)
  scene.add(rim,rim.target)
  const fill=new T.DirectionalLight(0xfff2dc,1.34)
  fill.position.set(-.7,2,3)
  scene.add(fill)
  const sunbeam=new T.PointLight(0xffdeaa,.26,1.8)
  sunbeam.position.set(-.56,1.62,1.16)
  scene.add(sunbeam)
  scene.fog=new T.FogExp2(0x251c1c,.105)
  const ctx=canvas(256,256)
  const gradient=ctx.createRadialGradient(128,128,0,128,128,128)
  gradient.addColorStop(0,'#ffffff')
  gradient.addColorStop(.3,'#ffffff85')
  gradient.addColorStop(1,'#ffffff00')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,256,256)
  const soft=transfer(ctx.canvas)
  surfaces.add(soft)
  const halo=new T.Sprite(new T.SpriteMaterial({map:soft,color:0xffb35c,depthTest:true,depthWrite:false,blending:T.AdditiveBlending,transparent:true}))
  halo.scale.set(.778,.542,1)
  halo.position.set(0,.414,.07)
  halo.raycast=()=>{}
  lamp.add(halo)
  const occlusion=new T.MeshBasicMaterial({map:soft,color:0x120401,transparent:true,opacity:.91,depthWrite:false})
  for(const [x,z,w,d] of [[-.586,.75,.48,.194],[.535,.773,.35,.207],[.64,.644,.29,.173],[0,.796,1.28,.17]] as const){
    const shadow=new T.Mesh(new T.PlaneGeometry(w,d),occlusion)
    shadow.rotation.x=-Math.PI/2
    shadow.position.set(x,1.0765,z)
    shadow.raycast=()=>{}
    desk.add(shadow)
  }
  const chair=find('Rocker'), throwCloth=find('Shawl'), dampers=piano.body.getObjectByName('Dampers')!
  const pivot=prop.position.clone()
  const axis=new T.Vector3(0,1,0)
  const endPoint=new T.Vector3(), vector=new T.Vector3()
  let rocking=-10, leaf=-1, curl=0
  let printedScore:PrintedScore|undefined
  let lastMark=''
  reading.book.visible=false
  const ctrl=new AbortController()
  const signal=ctrl.signal
  let trail:ReturnType<typeof lightScore>|undefined
  let pages:HTMLCanvasElement[]=[]
  let start=0,flip=-10,direction=1
  let pageStarts:number[]=[]
  let lastSpread=-1
  function turnTo(index:number){
    if(index===start||index<0||index>=pages.length)return
    direction=index>start?1:-1
    start=index
    flip=time()
    reading.show(pages,start)
    lastMark=''
    action('page',start)
    redraw()
  }
  let from=state.lid?1:0,detail=0,goal=0,bandTime=-10,notified=false
  let sky=state.sky, nextWeatherFrame=0
  let wind=state.wind,lampLevel=state.lamp,drape=state.drape,sway=-10
  let shadowView=-1,last=0,frame=0,alive=true,revision=0

  let lastScroll=0
  let strike=0,hold=-1,pullAt=-10,releasedTravel=0,arrival=-10
  let hover='',curtainEdge=1
  const cursorView=new T.Matrix4(), cursorLens=new T.Matrix4()
  let cursorPoint:PointerEvent|undefined
  let horizontalDial:boolean|undefined
  let moved=false
  const sash=find('Sash')
  const pullRest=pull.position.y
  const hand=contactHand(el)
  const handles=new Map([['Pull',pull],['Knob',knob],['Weight',weight]])
  const contact=new T.Vector3(), screen=new T.Vector3()
  let heldPart:T.Object3D|undefined
  let pullPixels=0

  function trackHand():void {
    if(!heldPart || !pointer)return
    heldPart.localToWorld(screen.copy(contact)).project(cam)
    if(screen.z>1 || screen.z< -1)return hand.hide()
    const rotation=heldPart===knob?(state.lamp-pointer.value)*.58:0
    hand.show((1+screen.x)*el.clientWidth/2,(1-screen.y)*el.clientHeight/2,rotation)
  }
  let scalePixels=0, sashPixels=0
  function scaleY(bpm:number):number {
    const mark=new T.Vector3(0,weightHeight(bpm),0)
    return -pendulum.localToWorld(mark).project(cam).y*el.clientHeight/2
  }
  function sashX(angle:number):number {
    const point=new T.Vector3(1.133*Math.cos(angle),0,-1.133*Math.sin(angle)).add(sash.position)
    return sash.parent!.localToWorld(point).project(cam).x*el.clientWidth/2
  }
  let pointer:{touch:boolean;x:number;y:number;target:string;value:number;dx:number;dy:number;id:number}|undefined
  const time=()=>performance.now()/1000
  function redraw(){if(alive&&state.visible&&!frame)frame=requestAnimationFrame(draw)}
  const camera=roomCamera(el,cam,signal,redraw)
  const resize=new ResizeObserver(()=>{
    if(!el.clientWidth||!el.clientHeight)return
    cam.aspect=el.clientWidth/Math.max(1,el.clientHeight)

    const budget=matchMedia('(pointer: coarse)').matches?1350000:2900000
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(budget/(el.clientWidth*el.clientHeight))))
    renderer.setSize(el.clientWidth,el.clientHeight,false)
    redraw()
  })
  resize.observe(el)
  const cast=new T.Raycaster()
  // One world unit is a metre. The default one-metre line tolerance masks
  // the desk, window and books even when no string is under the pointer.
  cast.params.Line.threshold=.001
  cast.layers.enable(1)
  const pt=new T.Vector2()
  const floorPoint=new T.Vector3()
  const surfacesToPick=[desk,piano.body,surroundings.room,chair]
  function visibleAt(point:T.Vector2){
    cast.setFromCamera(point,cam)
    for(const hit of cast.intersectObjects(surfacesToPick,true)){
      const target=roomTarget(hit.object)
      if(target===null)continue
      if(target==='Sash'||target.startsWith('Drape'))return {hit,target}
      if(target==='Lid'){
        const local=lid.worldToLocal(hit.point.clone())
        if(Math.abs(hit.face?.normal.y??1)>.85 && local.z<.445 && local.x<1.46 && local.x>.045)return {hit,target:'orbit'}
      }
      // Distant surfaces still block the ray, but leave the gesture to the camera.
      return {hit,target:withinReach(target,cam.position,hit.point)?target:'orbit'}
    }
  }
  const approachPoint=new T.Vector3()
  let curtainWidth=170
  type SurfaceHit=NonNullable<ReturnType<typeof visibleAt>>
  function windowControl({hit,target}:SurfaceHit){
    const material=(hit.object as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>).material
    if(target==='Sash' && drape>=.99)return 'orbit'
    return windowPart(target,hit.uv?.x??.5,material?.name??'',withinReach(target,cam.position,hit.point))
  }
  // Touch padding only extends a visible control. Recast at the projected
  // contact so a curtain or a foreground object still occludes the latch.
  function touchWindow(direct:SurfaceHit|undefined,bounds:DOMRect){
    const options:{pos:T.Vector2;distance:number;name:string}[]=[]
    function candidate(world:T.Vector3,name:string){
      const projected=world.project(cam)
      if(Math.abs(projected.z)>1)return
      const distance=Math.hypot((projected.x-pt.x)*bounds.width/2,(projected.y-pt.y)*bounds.height/2)
      if(distance<=22)options.push({pos:new T.Vector2(projected.x,projected.y),distance,name})
    }
    if(direct?.target==='Sash'){
      const y=T.MathUtils.clamp(sash.worldToLocal(direct.hit.point.clone()).y,-.241,-.134)
      candidate(sash.localToWorld(new T.Vector3(1.133,y,.126)),'Sash')
    }
    for(const {edge,p,fabric} of surroundings.curtains){
      // The ray can pass through an open window. Measure to the visible
      // hem in screen pixels, even when no surface lies behind the finger.
      // Another fold can hide the closest vertex. Keep the other points
      // within the same touch radius and accept only a visible one.
      const v=new T.Vector3()
      for(const i of edge)candidate(v.fromBufferAttribute(p,i).applyMatrix4(fabric.matrixWorld),fabric.name)
    }
    for(const option of options.sort((a,b)=>a.distance-b.distance)){
      const near=visibleAt(option.pos)
      // The view outside can be behind the hem. Furniture in front still blocks it.
      if(direct?.target==='orbit' && near && near.hit.distance>=direct.hit.distance)continue
      if(near?.target===option.name&&windowControl(near)!=='orbit')return near
    }
    return direct
  }
  function pick(e:PointerEvent){
    const bounds=el.getBoundingClientRect()
    pt.set(2*(e.clientX-bounds.left)/bounds.width-1,1-2*(e.clientY-bounds.top)/bounds.height)
    let direct=visibleAt(pt)
    const touchDown=e.pointerType==='touch'&&e.type==='pointerdown'
    if(touchDown){
      const surface=direct?.target
      const fabricOrGlass=surface==='Sash'||surface?.startsWith('Drape')
      if(!direct || surface==='orbit' || (fabricOrGlass && windowControl(direct)==='orbit')){
        direct=touchWindow(direct,bounds)
      }
    }
    if(!direct)return 'orbit'
    const {hit,target}=direct
    if(e.type==='pointerdown' && e.pointerType==='mouse'){
      heldPart=handles.get(target)
      if(heldPart){
        heldPart.worldToLocal(contact.copy(hit.point))
        if(heldPart===pull){
          const start=screen.copy(hit.point).project(cam).y
          const bottom=screen.copy(hit.point)
          bottom.y-=.032
          pullPixels=(start-bottom.project(cam).y)*el.clientHeight/2
        }
      }
    }
    // Allow a finger to overlap a small foreground control, never to reach through it.
    if(touchDown){
      const dial=hit.object.parent?.name==='Escapement'
      const background=target==='Sash'||target.startsWith('Drape')
      if(target==='orbit'||background){
        const step=new T.Vector2()
        for(const [dx,dy] of [[4,0],[-4,0],[0,4],[0,-4]] as const){
          const near=visibleAt(step.set(pt.x+2*dx/bounds.width,pt.y+2*dy/bounds.height))
          if(!near)continue
          if(dial && (near.target==='Weight'||near.target==='Pendulum'))return near.target
          if(near.hit.distance<hit.distance && (near.target==='Pull'||near.target==='Knob'))return near.target
        }
      }
    }
    // During playback the keys belong to the piece. Dragging across them can still turn the camera.
    if(state.playing&&target.startsWith('key'))return 'orbit'
    if(target==='Sash'||target.startsWith('Drape')){
      const name=windowControl(direct)
      if(name==='approach')approachPoint.copy(hit.point)
      if(name==='curtain'){
        curtainEdge=Number(target.at(-1))%2?-1:1
        const travel=Number(target.at(-1))>1?.56:.9
        const a=hit.point.clone(),b=a.clone()
        b.x+=curtainEdge*travel
        curtainWidth=Math.max(48,Math.abs(b.project(cam).x-a.project(cam).x)*bounds.width/2)
      }
      return name
    }
    if(target.startsWith('Bookmark'))return 'band'
    if(['Floor','Carpet','Fringe'].includes(target)){floorPoint.copy(hit.point);return 'floor'}
    if(target.startsWith('leaf')){const i=Number(target.slice(4))-1;if(leaf!==i)sway=time();leaf=i;return 'tree'}
    return target
  }
  function updateHover(e?:PointerEvent){
    cursorPoint=e
    if(e){
      cursorView.copy(cam.matrixWorld)
      cursorLens.copy(cam.projectionMatrix)
    }
    const name=e?pick(e):''
    if(name!==hover){
      if(name==='tree')sway=time()
      hover=name
      action('hover:'+name)
    }
    hand.hide()
    const orbitTap=state.orbit&&['Lid','Prop','next','back','window'].includes(name)
    const pose=e?.pointerType==='mouse' && (orbitTap?'point':handPose(state.orbit&&name==='curtain'?'orbit':name))
    if(pose)el.dataset.hand=pose
    else delete el.dataset.hand
  }
  const dragPlane=new T.Plane()
  const grab=new T.Vector3()
  let carryScale=1
  function onDesk(e:PointerEvent){
    const bounds=el.getBoundingClientRect()
    pt.set(2*(e.clientX-bounds.left)/bounds.width-1,1-2*(e.clientY-bounds.top)/bounds.height)
    cast.setFromCamera(pt,cam)
    const world=cast.ray.intersectPlane(dragPlane,new T.Vector3())
    return world?stack.books[0]!.g.parent!.worldToLocal(world):new T.Vector3()
  }
  let pinch:{id:number;distance:number;secondX:number;secondY:number;cx:number;cy:number;mode?:'turn'|'zoom'}|undefined
  let pendingKey=0
  function strikePending(){
    if(!pendingKey)return
    clearTimeout(pendingKey)
    pendingKey=0
    if(pointer&&!pinch)playKey(pointer.target)
  }
  function playKey(target:string){
    if(state.playing||!target.startsWith('key'))return
    hold=Number(target.slice(3))
    strike=time()
    action('note',hold)
  }
  el.addEventListener('contextmenu',e=>{if(!e.ctrlKey)e.preventDefault()},{signal})
  el.addEventListener('pointerdown',e=>{
    const force=e.pointerType==='mouse'&&(e.button===2||e.shiftKey)
    if((e.button!==0&&e.button!==2)||(e.pointerType==='mouse'&&e.ctrlKey))return
    if(pointer){
      if(pointer.touch&&e.pointerType==='touch'&&!pinch&&(!moved||pointer.target==='orbit'||pointer.target==='floor')){
        if(pointer.target.startsWith('book')){stack.arrange();action('drag',0)}
        clearTimeout(pendingKey);pendingKey=0
        el.setPointerCapture(e.pointerId)
        const x=pointer.x+pointer.dx,y=pointer.y+pointer.dy
        pinch={id:e.pointerId,secondX:e.clientX,secondY:e.clientY,cx:(x+e.clientX)/2,cy:(y+e.clientY)/2,
          distance:Math.max(1,Math.hypot(e.clientX-x,e.clientY-y))}
      }
      return
    }
    cursorPoint=undefined
    heldPart=undefined
    const target=force?'orbit':pick(e)
    hand.hide()
    if(target.startsWith('book')){
      const i=Number(target.slice(4))
      const g=stack.books[i]!.g
      const center=g.getWorldPosition(new T.Vector3())
      // Move the book towards the eye without changing its apparent size.
      const direction=cam.getWorldDirection(new T.Vector3())
      const depth=direction.dot(center.clone().sub(cam.position))
      carryScale=Math.min(1,.36/Math.max(.01,depth))
      center.lerp(cam.position,1-carryScale)
      dragPlane.setFromNormalAndCoplanarPoint(direction,center)
      grab.copy(onDesk(e)).sub(g.parent!.worldToLocal(center))
      action('drag',0)
    }
    if(target==='Weight')scalePixels=scaleY(200)-scaleY(40)
    if(target==='window')sashPixels=sashX(.62)-sashX(0)
    horizontalDial=undefined
    moved=false
    if(e.pointerType==='mouse')el.dataset.hand=handPose(target,true) ?? ''
    else delete el.dataset.hand
    el.setPointerCapture(e.pointerId)
    pointer={touch:e.pointerType==='touch',x:e.clientX,y:e.clientY,id:e.pointerId,dx:0,dy:0,target,value:target==='window'?state.wind:target==='curtain'?state.drape:target==='Weight'?state.tempo:state.lamp}
    trackHand()
    if(pointer.touch&&target.startsWith('key'))pendingKey=window.setTimeout(strikePending,50)
    else playKey(target)
    redraw()
  },{signal})
  el.addEventListener('pointermove',e=>{
    if(pinch&&pointer){
      if(e.pointerId===pinch.id){
        pinch.secondX=e.clientX
        pinch.secondY=e.clientY
      }else if(e.pointerId===pointer.id){
        pointer.dx=e.clientX-pointer.x
        pointer.dy=e.clientY-pointer.y
      }else return
      const distance=Math.max(1,Math.hypot(pinch.secondX-pointer.x-pointer.dx,pinch.secondY-pointer.y-pointer.dy))
      const cx=(pinch.secondX+pointer.x+pointer.dx)/2,cy=(pinch.secondY+pointer.y+pointer.dy)/2
      const dx=cx-pinch.cx,dy=cy-pinch.cy
      pinch.mode??=twoFingerGesture(dx,dy,distance-pinch.distance)
      if(!pinch.mode)return
      if(pinch.mode==='turn')camera.turn(dx,dy)
      else camera.zoom(Math.log(pinch.distance/distance)*2)
      pinch.distance=distance
      pinch.cx=cx;pinch.cy=cy
      return
    }
    if(!pointer){
      if(e.pointerType!=='touch')updateHover(e)
    }else if(pointer.id===e.pointerId){
      const {target,x,y,dx,dy,value}=pointer
      const u=e.clientX-x,v=e.clientY-y
      pointer.dx=u;pointer.dy=v
      const turn=!moved&&startsTurn(target,state.orbit,u,v)
      if(Math.hypot(u,v)>=7)moved=true
      if(pointer.touch&&!moved)return
      if(turn){
        pointer.target='orbit'
        if(e.pointerType==='mouse')el.dataset.hand='closed'
        goal=0
        camera.turn(u,v)
      }else if(target==='Lid'||target==='Prop'){
        if(v>10)action('close')
        if(Math.abs(v)>10)state.lid=v<0
      }else if(target==='orbit'||target==='floor'){
        goal=0
        camera.turn(u-dx,v-dy)
      }else if(target.startsWith('key')){
        strikePending()
        const next=pick(e)
        if(next!==target&&next.startsWith('key')){pointer.target=next;playKey(next)}
      }else if(target==='Pull'){
        pull.position.y=pullRest-pullTravel(v,heldPart?pullPixels:32)
      }else if(target==='Knob'){
        if(horizontalDial===undefined&&Math.hypot(u,v)>=2)horizontalDial=Math.abs(u)>Math.abs(v)
        const level=dimmer(value,horizontalDial?-u:v,state.restore)
        state.restore=level.restore
        state.lamp=level.level
      }
      else if(target==='window'&&moved)action('wind',limit(value+u/((Math.sign(sashPixels)||-1)*Math.max(48,Math.abs(sashPixels)))))
      else if(target==='curtain'&&moved)action('drape',limit(value+curtainEdge*u/curtainWidth))
      else if(target==='Weight'){
        const bpm=tempoAfterDrag(value,v,scalePixels)
        if(state.tempo!==bpm)action('tempo',bpm)
      }
      else if(target.startsWith('book')){
        const g=stack.books[Number(target.slice(4))]!.g
        const location=onDesk(e).sub(grab)
        g.scale.setScalar(carryScale)
        g.position.copy(location)
        if(e.pointerType==='mouse')el.dataset.hand=cast.intersectObject(reading.book,true).length?'copy':'closed'

      }
    }
    if(pointer||!reduce.matches)redraw()
  },{signal})
  function browse(direction:number,touch=false){
    const index=stack.browse(direction)
    if(index===undefined)return
    if(touch)action('flick',index)
    else {
      hover='book'+index
      action('hover:'+hover)
    }
    redraw()
  }
  function end(e?:PointerEvent){
    if(pinch){
      if(!e||e.pointerId===pinch.id||e.pointerId===pointer?.id){
        pull.position.y=pullRest
        delete el.dataset.hand
        pointer=undefined
        pinch=undefined
      }
      return
    }
    if(!pointer||(e && pointer.id!==e.pointerId))return
    if(e?.type==='pointerup')strikePending()
    clearTimeout(pendingKey);pendingKey=0
    const {target,dx,dy}=pointer
    heldPart=undefined
    pointer=undefined
    if(target==='Pull'){
      releasedTravel=pullRest-pull.position.y
      pullAt=-10
      pull.position.y=pullRest
      pull.updateWorldMatrix(true,true)
      if(e?.type==='pointerup'&&(dy>=7||!moved)){
        pullAt=time()
        if(state.lamp>0){state.restore=state.lamp;state.lamp=0}
        else state.lamp=state.restore
      }
    }
    if(reduce.matches)hold=-1
    const tap=!moved&&Math.hypot(dx,dy)<7
    if(target.startsWith('book')){
      const i=Number(target.slice(4))
      stack.arrange()
      stack.books[i]!.g.parent!.updateWorldMatrix(true,true)
      hover=''
      action('drag',0)
      if(e?.type==='pointerup'){
        onDesk(e)
        const gesture=bookGesture(dx,dy,cast.intersectObject(reading.book,true).length>0)
        if(gesture==='choose')action('choose',i)
        else if(gesture!=='cancel')browse(gesture==='next'?1:-1,e.pointerType==='touch')
      }
    }else if(e?.type==='pointerup'){
      if((target==='back'||target==='next')&&tap)action('read')
      else if(target==='back'||target==='next'){
        const sign=dx<0?1:-1
        const to=start+2*sign
        if(Math.abs(dx)>24)turnTo(to)
      }else if(tap){
        if(target==='approach'){
          camera.approachWindow(approachPoint)
          state.orbit=false
        }
        if(target==='floor')camera.visit(floorPoint)
        if(target==='band')bandTime=time()
        if(target==='window')action('wind',state.wind>.5?0:1)
        if(target==='tree')sway=time()
        if(target==='Lid'||target==='Prop')action('lid')
        if(target==='Rocker')rocking=time()
        if(target==='orbit'&&goal)goal=0
        if(['shelf','Pencil','ribbon','Pendulum'].includes(target))action(target)
      }
    }
    updateHover(e?.type==='pointerup'&&e.pointerType!=='touch'?e:undefined)
    redraw()
  }
  function cancelDrag():void {
    if(pointer && el.hasPointerCapture(pointer.id))el.releasePointerCapture(pointer.id)
    if(pinch && el.hasPointerCapture(pinch.id))el.releasePointerCapture(pinch.id)
    end()
    updateHover()
  }
  window.addEventListener('blur',cancelDrag,{signal})
  el.addEventListener('lostpointercapture',end,{signal})
  el.addEventListener('pointerleave',()=>{
    if(pointer)return
    updateHover()
    redraw()
  },{signal})
  el.addEventListener('pointerup',end,{signal})
  el.addEventListener('pointercancel',end,{signal})
  el.addEventListener('wheel',event=>{
    event.preventDefault()
    if(pointer)return
    if(Math.abs(event.deltaX)>Math.abs(event.deltaY)){
      if(!hover.startsWith('book'))return
      if(Math.abs(event.deltaX)>12&&time()-lastScroll>.43){
        lastScroll=time()
        browse(Math.sign(event.deltaX))
      }
      return
    }
    camera.zoom(event.deltaY*(event.ctrlKey?.014:.0027))
    redraw()
  },{signal,passive:false})
  let previousPlaying=state.playing
  function draw(now:number){
    frame=0
    if(!state.visible || !alive||!el.clientWidth||!el.clientHeight)return
    const t=now/1000
    const dt=Math.min(.18,Math.max(.001,t-last))
    last=t
    let animating=false
    function ease(a:number,b:number,rate=6){
      if(reduce.matches||Math.abs(a-b)<.001)return b
      animating=true
      return mix(a,b,1-Math.exp(-dt*rate))
    }
    const target=Number(state.lid)
    if(state.skip||reduce.matches)from=target
    else from+=Math.sign(target-from)*Math.min(Math.abs(target-from),dt/openingSeconds)
    if(from!==target)animating=true
    else if(state.skip)state.skip=false
    el.dataset.lid=from===1?'open':from===0?'closed':'moving'
    if(from===1&&!notified)action('ready')
    notified=from===1
    detail=ease(detail,goal,6)
    const near=hinge(detail)
    const {stow,lift,prop:brace}=lidPose(from)
    if(camera.draw(dt,near,reduce.matches,stow))animating=true
    surroundings.highlightWindow(withinReach('Sash',cam.position,sash.position))
    const view=from
    left.position.x=-.328*stow
    right.position.x=.325*stow
    left.position.y=right.position.y=-.085*stow
    pencil.position.x=.236-.957*stow
    pencil.position.y=1.111+.026*Math.sin(stow*Math.PI)-.055*stow
    const angle=.62*lift+.014*Math.sin(Math.PI*brace)
    lid.rotation.z=angle
    prop.visible=from>.34
    endPoint.set(-.762+1.24*Math.cos(.62)+.02*Math.sin(.62),1.018+1.24*Math.sin(.62)-.02*Math.cos(.62),.366)
    vector.copy(endPoint).sub(pivot)
    prop.scale.y=vector.length()/.78
    prop.rotation.z=mix(Math.PI/2,Math.atan2(-vector.x,vector.y),brace)
    piano.mirror.visible=lift>.36&&cam.position.x>-.63
    lampLevel=pointer?.target==='Knob'?state.lamp:ease(lampLevel,state.lamp)
    knob.rotation.y=1.25-2.5*lampLevel
    shade.material.emissiveIntensity=lampLevel*.79
    halo.material.opacity=lampLevel*.36
    const previousWind=wind,previousDrape=drape
    wind=pointer?.target==='window'?state.wind:ease(wind,state.wind,3.6)
    drape=pointer?.target==='curtain'?state.drape:ease(drape,state.drape,4)
    if(sky!==state.sky){
      if(t>=nextWeatherFrame||reduce.matches){
        const next={...state.sky}
        let changing=false
        for(const key of ['day','direct','height','east','rain','snow','cloud','speed','gust','direction'] as const){
          const diff=next[key]-sky[key]
          if(!reduce.matches&&Math.abs(diff)>.008){
            next[key]=sky[key]+diff*.24
            changing=true
          }
        }
        sky=changing?next:state.sky
        nextWeatherFrame=t+.085
      }
      animating=true
    }
    const day=sky.day
    const shake=t-sway
    const air=reduce.matches?0:breeze(sky,wind,t)
    const rockingAge=t-rocking
    chair.rotation.x=reduce.matches?0:.115*Math.sin(rockingAge*5)*Math.exp(-rockingAge*1.6)
    throwCloth.rotation.z=air*.044*Math.sin(t*1.4)
    const {ambient,outside}=roomIllumination(day,lampLevel,drape)
    surroundings.update(outside,reduce.matches?0:t,wind,air,drape,lampLevel,reduce.matches?0:.39*Math.sin(shake*11)*Math.exp(-shake*3),sky,leaf)
    scene.fog!.color.setHex(state.sky.fog?0xafaa9e:0x251c1c)
    ;(scene.fog as T.FogExp2).density=state.sky.fog?.061:.02
    sunbeam.intensity=.045+day*.27*(1-drape*.77)
    fill.intensity=ambient*1.26
    rim.intensity=.76+day*3.8+lampLevel*4.8
    key.intensity=1.1+lampLevel*10+day*14*(1-drape*.58)
    key.color.setHex(0xffe4c0)
    lamp.rotation.y=.18
    renderer.toneMappingExposure=.82+day*.25
    scene.environmentIntensity=ambient*.91
    const previousPull=pull.position.y
    if(pointer?.target!=='Pull')pull.position.y=pullRest-(reduce.matches?0:pullReturn(t-pullAt,releasedTravel))
    const {playhead,playing}=state
    const previousAngle=pendulum.rotation.z
    const previousHeight=weight.position.y
    pendulum.rotation.z=playhead&&!reduce.matches ? .387*Math.cos(Math.PI*playhead.beat) : 0
    stack.books.forEach(({marker},i)=>{
      marker.rotation.x=reduce.matches?0:air*.27*Math.sin(t*1.3+i)-.64*Math.sin((t-bandTime)*8)*Math.exp(-3*(t-bandTime))
    })
    weight.position.y=weightHeight(state.tempo)

    reading.ribbon.visible=state.ribbon!==undefined
    reading.ribbon.rotation.z=.055*air*Math.sin(t*2.1)
    if(!reduce.matches){
      const progress=hinge((t-flip)/.44)
      reading.leaves.forEach(({side},i)=>side.rotation.y=i===(direction===1?0:1)?direction*1.54*(1-progress):0)
      const enter=hinge((t-arrival)/.61)
      reading.book.position.x=-.54*(1-enter)
      reading.book.rotation.z=-.19*(1-enter)
      reading.book.scale.setScalar(.46+.54*enter)
      if(!pointer)stack.books.forEach(({g},i)=>g.position.y=ease(g.position.y,.013*stack.index(i)+(hover==='book'+i?.026:0),12))
    }
    if(playing)hold=-1
    const turning=playhead && pageStarts[start+2]===playhead.measureIndex+1
    const nextCurl=reduce.matches?0:ease(curl,(turning?.54:.02)+air*.33,5)
    if(nextCurl!==curl){
      reading.leaves[1]!.curl(nextCurl)
      curl=nextCurl
    }
    if(playhead&&pageStarts.length){
      const page=leafIndex(pageStarts,playhead.measureIndex,2)
      if(page!==lastSpread)turnTo(page)
      lastSpread=page
    }else if(!playhead){
      if(lastSpread>=0)turnTo(0)
      lastSpread=-1
    }
    if(printedScore)lastMark=markPage(printedScore,reading,start,playhead,state.tempo,lastMark)
    const manualKey=!playing&&hold>=0&&(t-strike<.19||pointer?.target.startsWith('key')) ? hold : undefined
    dampers.position.y=ease(dampers.position.y,playhead?.pedal ? .013 : 0,18)
    const moving=moveAction(piano,playhead,reduce.matches,manualKey)
    trail?.refresh(playhead,state.lights&&!reduce.matches,cam,near)
    const changedTargets=shadowView!==view || previousPlaying!==playing || previousDrape!==drape || previousWind!==wind || previousPull!==pull.position.y
    previousPlaying=playing
    if(shadowView!==view){renderer.shadowMap.needsUpdate=true;shadowView=view}
    renderer.render(scene,cam)
    trackHand()
    if(cursorPoint && !pointer && (changedTargets || !cursorView.equals(cam.matrixWorld) || !cursorLens.equals(cam.projectionMatrix) ||
        previousAngle!==pendulum.rotation.z || previousHeight!==weight.position.y)){
      updateHover(cursorPoint)
    }
    if(animating||moving||(!reduce.matches&&t-strike<.24)||(!reduce.matches&&desk.visible&&(wind>.01||rockingAge<4||t-bandTime<2||shake<1.7||t-pullAt<.24||t-flip<.5||t-arrival<.67)))redraw()
  }
  function disposeSet(object:T.Object3D){
    const group=new T.Scene()
    group.add(object)
    releaseScene(group)
  }
  return {
    redraw,
    reset(){camera.reset();state.orbit=false;goal=0;redraw()},
    mode:camera.mode,key:camera.key,stop(){camera.stop();cancelDrag()},
    focus(){goal=1;redraw()},
    back(){goal=0;redraw()},
    clear(){revision++;reading.book.visible=false;printedScore=undefined;pages=[];pageStarts=[];if(trail){trail.disposeMaps();disposeSet(trail.group);trail=undefined}redraw()},
    turn(sign:number){turnTo(start+sign*2)},
    stack:stack.load,
    async setMusic(data:ScoreData,id:string,holes:Hole[]){
      const job=++revision
      printedScore=undefined
      pages=[]
      pageStarts=[]
      lastSpread=-1
      action('pages',0)
      reading.book.visible=false
      if(trail){trail.disposeMaps();disposeSet(trail.group)}
      trail=lightScore(scene,piano.keys,holes)
      const printed=await printPages(data,id,holes)
      if(!alive||job!==revision)return
      start=0
      lastMark=""
      printedScore=printed
      pages=printed.leaves
      pageStarts=printed.starts
      action('page',0)
      action('pages',pages.length)
      reading.book.visible=true
      if(job>1)arrival=time()
      reading.show(pages,start)
      redraw()
    },
    dispose(){
      alive=false
      hand.dispose()
      resize.disconnect()
      ctrl.abort()
      stack.cancel()
      cancelAnimationFrame(frame)
      scene.traverse(node=>{
        if(node instanceof T.Mesh){
          if(node.material.map)surfaces.add(node.material.map)
        }
      })
      surfaces.forEach(tex=>tex.dispose())
      piano.mirror.dispose()
      key.shadow.dispose()
      releaseScene(scene)
      textures.forEach(tex=>tex.dispose())

      renderer.dispose()
    },
  }
}
