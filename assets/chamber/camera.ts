import { roomFieldOfView } from '~/shared/salon/performance'
import * as T from 'three'
import { walk, route, orbitDistance, type Point } from '~/shared/salon/navigation'

export function roomCamera(canvas:HTMLCanvasElement,cam:T.PerspectiveCamera,signal:AbortSignal,redraw:()=>void) {
  const start=()=>({x:.42,z:3.22})
  let pos=start(),yaw=.147,pitch=.243,range=3.35
  let walking=false,orbit=false
  let path:Point[]=[]
  let windowYaw:number|undefined
  const held=new Set<string>()
  const clip=T.MathUtils.clamp
  const codes=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyS','KeyA','KeyD']
  function reset():void {
    windowYaw=undefined
    path=[];held.clear()
    pos=start(); yaw=.147;pitch=.243; range=3.35
    orbit=walking=false
    canvas.dataset.walking='false'
    redraw()
  }
  function activate():void{
    windowYaw=undefined
    path=[]
    canvas.focus({preventScroll:true})
    walking=true
    canvas.dataset.walking=String(!orbit)
  }
  function step(forward:number,right=0):void{
    const s=Math.sin(yaw),c=Math.cos(yaw)
    pos=walk(pos,right*c-forward*s,-forward*c-right*s)
  }
  function zoom(delta:number):void{
    if(orbit)range=clip(range+delta,1.92,5)
    else {activate();step(-clip(delta,-2,2))}
    redraw()
  }
  function mode(on:boolean):void{
    windowYaw=undefined
    path=[];held.clear()
    if(on){
      yaw=Math.atan2(pos.x,pos.z)
      pitch=clip(Math.atan2(.74,Math.hypot(pos.x,pos.z)),.12,.75)
      range=clip(Math.hypot(.74,pos.x,pos.z),1.92,5)
    }else{
      pos={x:cam.position.x,z:cam.position.z}
      if(!route(pos,start()).length)pos=start()
      pitch=.19
      yaw=Math.atan2(pos.x,pos.z)
    }
    walking=orbit=on
    canvas.dataset.walking='false'
    redraw()
  }
  function turn(dx:number,dy:number):void {
    activate()
    yaw+=(orbit?-dx:dx)*.0055
    pitch=clip(pitch+(orbit?1:-1)*dy*.004,orbit?.075:-1.12,orbit?1.37:1.19)
    redraw()
  }
  function visit(target:Point):void{
    if(orbit)return
    activate()
    path=route(pos,target)
    redraw()
  }
  function approachWindow(point:Point):void {
    if(orbit)mode(false)
    const destination={x:1.92,z:-.68}
    visit(destination)
    const angle=Math.atan2(destination.x-point.x,destination.z-point.z)
    windowYaw=yaw+Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw))
  }
  function key(e:KeyboardEvent):boolean {
    if(orbit||!codes.includes(e.code)||e.altKey||e.ctrlKey||e.metaKey||(!walking&&e.code.startsWith('Key')))return false
    activate()
    held.add(e.code)
    redraw()
    return true
  }
  function stop():void{held.clear();path=[];windowYaw=undefined}
  window.addEventListener('keyup',e=>held.delete(e.code),{signal})
  window.addEventListener('blur',stop,{signal})
  document.addEventListener('visibilitychange',stop,{signal})
  canvas.addEventListener('blur',stop,{signal})
  function move(dt:number,reduce:boolean):boolean{
    const pressed=(a:string,b:string)=>Number(held.has(a)||held.has(b))
    const f=pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown'), r=pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft')
    if(f||r){
      const d=Math.min(.12,dt)*1.92/Math.hypot(f,r)
      step(f*d,r*d)
      return true
    }
    const p=path[0]
    if(!p)return false
    const d=Math.hypot(p.x-pos.x,p.z-pos.z)
    if(reduce){pos=path.at(-1)!;path=[]}
    else if(d<dt*2.7){pos=p;path.shift()}
    else {pos.x+=(p.x-pos.x)*dt*2.7/d;pos.z+=(p.z-pos.z)*dt*2.7/d}
    return path.length>0
  }
  function draw(dt:number,near:number,reduce:boolean,stow:number):boolean{
    let moving=move(dt,reduce)
    if(windowYaw!==undefined){
      const t=reduce?1:1-Math.exp(-dt*5)
      yaw+=(windowYaw-yaw)*t
      pitch+=(.065-pitch)*t
      if(Math.abs(windowYaw-yaw)+Math.abs(.065-pitch)<.001)windowYaw=undefined
      else moving=true
    }
    const origin=new T.Vector3(),look=new T.Vector3()
    const s=Math.sin(yaw),c=Math.cos(yaw)
    if(orbit){
      const height=Math.min(3.19,.96+range*Math.sin(pitch))
      const d=orbitDistance(yaw,range*Math.cos(pitch),height)
      origin.set(d*s,height,d*c)
      look.set(0,.96,.12)
    }else{
      origin.set(pos.x,1.66,pos.z)
      look.set(pos.x-s,1.66-Math.tan(pitch),pos.z-c)
    }
    const fov=roomFieldOfView(cam.aspect,stow,orbit)
    cam.fov=T.MathUtils.lerp(fov,Math.max(31,Math.atan(.51/cam.aspect)*360/Math.PI),near)
    cam.position.copy(origin)
    cam.lookAt(look)
    if(near>0){
      // Fade into the score from the sides. A straight flight through the piano would clip.
      const toward=new T.Vector3(0,1.367,.79)
      if(origin.z>1.34&&Math.abs(origin.x)<1.35){
        const rotation=cam.quaternion.clone()
        cam.position.lerp(new T.Vector3(0,1.52,1.96),near)
        cam.lookAt(toward)
        cam.quaternion.slerp(rotation,1-near)
      }
    }
    cam.updateProjectionMatrix()
    return moving
  }
  return {draw,reset,turn,zoom,mode,key,visit,approachWindow,stop}
}
