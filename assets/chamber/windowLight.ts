import type { Sky } from '~/shared/salon/climate'
import * as T from 'three'

function texture(w:number,h:number) {
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const ctx=canvas.getContext('2d')!
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return {ctx,map}
}

// Distant skyline occupies a second plane behind the hinged sash.
export function skyline(frame:T.Group) {
  const {ctx,map}=texture(1200,900)
  const view=new T.Mesh(new T.PlaneGeometry(140,64),new T.MeshBasicMaterial({map,toneMapped:false}))
  view.name='window'
  view.position.set(2,2.4,-26)
  frame.add(view)
  let last: Sky | undefined
  return (skyState: Sky)=>{
    if(skyState===last)return
    last=skyState
    const {day, rain, snow, fog, cloud, east}=skyState
    let seed=1729
    const random=()=>((seed=seed*16807%2147483647)/2147483647)
    const sunset=(1-Math.abs(day*2-1))*(1-cloud)
    const color=(night:number,dawn:number,noon:number)=>new T.Color(night).lerp(new T.Color(noon),day).lerp(new T.Color(dawn),sunset).getStyle()
    const sky=ctx.createLinearGradient(0,110,0,604)
    sky.addColorStop(0,color(0x101c34,0x696886,0x93b9cc))
    sky.addColorStop(.56,color(0x294464,0xee9671,0xf1e2c2))
    sky.addColorStop(1,color(0x566984,0xffd288,0xfff1c4))
    ctx.fillStyle=sky
    ctx.fillRect(0,0,1200,900)
    ctx.fillStyle='rgba(255,248,227,'+(1-day)*.87+')'
    for(let i=0;i<180;i++){
      ctx.beginPath()
      ctx.arc(1200*random(),430*random(),.45+1.28*random(),0,Math.PI*2)
      ctx.fill()
    }
    const x=596+east*185, y=321+sunset*115
    const glow=ctx.createRadialGradient(x,y,11,x,y,105)
    glow.addColorStop(0,'#fff1cd94')
    glow.addColorStop(1,'#ffe8bb00')
    ctx.fillStyle=glow
    ctx.fillRect(x-105,y-105,210,210)
    ctx.fillStyle='#fff5d8'
    ctx.beginPath();ctx.arc(x,y,15+sunset*8,0,2*Math.PI);ctx.fill()
    for(let k=0;k<3;k++){
      ctx.fillStyle=color([0x485970,0x36455c,0x233348][k]!,0x7e5855,0x75878a)
      ctx.beginPath();ctx.moveTo(0,900)
      for(let i=0;i<=1200;i+=3)ctx.lineTo(i,464+k*39+32*Math.sin(i*.016+k*3)+11*Math.sin(i*.037+2*k)+random()*7)
      ctx.lineTo(1200,900);ctx.fill()
    }
    for(let k=0;k<3;k++)for(let i=-20;i<1200;){
      // Distant city beyond the three-dimensional rooftops.
      const w=44+random()*87,h=525+random()*58+k*90
      ctx.fillStyle=color(0x162437,0x513533,0x7f7669)
      ctx.fillRect(i,h,w,390)
      ctx.fillStyle=color(0x101b2a,0x433134,0x6c5145)
      ctx.beginPath();ctx.moveTo(i-3,h);ctx.lineTo(i+9,h-23);ctx.lineTo(i+w-8,h-23);ctx.lineTo(i+w+3,h);ctx.fill()
      ctx.fillRect(i+11,h-35,7,19)
      for(let j=8;j<w-7;j+=15)for(let l=10;l<95;l+=22){
        ctx.fillStyle=random()<.4*(1-day)?'#ffd69b':'#0f182886'
        ctx.fillRect(i+j,h+l,6,11)
      }
      i+=w
    }
    ctx.fillStyle='rgba(146,148,153,'+Math.min(.87,(fog?.6:0)+cloud*(.1+.3*day))+')'
    ctx.fillRect(0,0,1200,900)
    ctx.fillStyle='rgba(255,255,255,.68)'
    for(let i=0;i<1800*(rain+snow);i++){
      const radius=random()*2.4+.5
      ctx.beginPath()
      ctx.ellipse(random()*1200,random()*900,radius*.5,snow?radius*.6:radius*2,-.21,0,Math.PI*2)
      ctx.fill()
    }
    map.needsUpdate=true
  }
}

export function floorLighting(room:T.Group) {
  const {ctx,map}=texture(1024,1024)
  // Blur the shape of the projected mullions, rather than adding a bright screen overlay.
  ctx.filter='blur(9px)'
  ctx.transform(1,0,-.28,1,144,0)
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
    const tint=ctx.createLinearGradient(0,0,0,1024)
    tint.addColorStop(0,'#ffffffce')
    tint.addColorStop(1,'#ffffff00')
    ctx.fillStyle=tint
    ctx.fillRect(160+i*183,40+j*306,164,285)
  }
  const patch=new T.Mesh(new T.PlaneGeometry(3,4),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  patch.position.set(-1.48,.003,-1.29)
  patch.rotation.x=-Math.PI/2
  patch.raycast=()=>{}
  room.add(patch)
  const shadow=texture(128,128)
  const dark=shadow.ctx.createRadialGradient(64,64,0,64,64,64)
  dark.addColorStop(0,'#0a0403fa')
  dark.addColorStop(.33,'#0b0505bd')
  dark.addColorStop(1,'#10090800')
  shadow.ctx.fillStyle=dark
  shadow.ctx.fillRect(0,0,128,128)
  const mat=new T.MeshBasicMaterial({map:shadow.map,transparent:true,depthWrite:false})
  for(const [x,z,w,h] of [[-1.64,-1.58,1.55,1.15],[-2.92,-2.41,.81,.83],[.668,1.007,.32,.23],[-.668,1.007,.32,.23],[.305,-1.113,.34,.24],[2.48,-3.05,6,1.47],[-2.27,3.53,6,1.48],[0,-3.38,10,1.08],[-4.27,.12,1.2,9],[4.27,.12,1.2,9]] as const){
    const spot=new T.Mesh(new T.PlaneGeometry(w,h),mat)
    spot.position.set(-x,.005,z)
    spot.rotation.x=-Math.PI/2
    spot.renderOrder=2
    spot.raycast=()=>{}
    room.add(spot)
  }
  const moon=new T.Color(0x9fb3ce), sun=new T.Color(0xffdc99)
  return (sky: Sky,drape:number)=>{
    const {day,east,height,direct}=sky
    patch.position.x=1.8+east*1.4
    patch.scale.y=.46+1.08*(1-Math.max(0,height))
    patch.position.z=-3.28+patch.scale.y*1.84
    patch.rotation.z=-east*.47
    patch.material.color.copy(moon).lerp(sun,day)
    patch.material.opacity=(.043*(1-day)+.82*direct)*(1-drape)
  }
}
