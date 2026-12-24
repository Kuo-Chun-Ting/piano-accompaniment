import * as T from 'three'
import { curtainHem } from '~/shared/salon/chamber'
import { carpet } from './carpet'
import { floorLighting, skyline } from './windowLight'
import type { Sky } from '~/shared/salon/climate'
export function canvas(w:number,h:number) {
  const el=document.createElement('canvas')
  el.width=w; el.height=h
  return el.getContext('2d')!
}
export function transfer(el:HTMLCanvasElement) {
  const map=new T.CanvasTexture(el)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}


type Surface=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>

export function interior(scene:T.Scene,room:T.Group,lamp:T.Object3D) {
  const find=(name:string)=>room.getObjectByName(name)!
  const sash=find('Sash')
  const latch=sash.children.filter((o):o is Surface=>o instanceof T.Mesh && ['Brushed','Patina'].includes(o.material.name))
  for(const part of latch){
    part.material=part.material.clone()
    part.material.emissive.setHex(0xffd89d)
  }
  const pane=find('Pane') as Surface
  const glass=canvas(640,768)
  let seed=171
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  for(let i=0;i<1400;i++){
    const size=random()**4*2.6+.28
    const x=random()*640,y=random()*768
    glass.fillStyle='#fff9e0aa'
    glass.beginPath();glass.ellipse(x,y,size,size*1.9,.08,0,2*Math.PI);glass.fill()
    if(i%21===0)glass.fillRect(x,y,1,random()*67)
  }
  const drops=transfer(glass.canvas)
  pane.material.transparent=true
  pane.material.depthWrite=false
  pane.material.side=T.DoubleSide
  pane.material.metalness=.35
  pane.material.color.setHex(0xffebcf)
  const rain=new T.Mesh(pane.geometry,new T.MeshBasicMaterial({map:drops,transparent:true,depthWrite:false,side:T.DoubleSide}))
  rain.position.z=.002
  pane.add(rain)
  const leaves=Array.from({length:48},(_,i)=>find('leaf'+(i+1)))
  const curtains=[0,1,2,3].map(i=>{
    const gauze=i>1, sign=i%2?1:-1
    const fabric=find('Drape'+i) as Surface
    if(gauze){
      fabric.material.transparent=true
      fabric.material.opacity=.28
      fabric.material.depthWrite=false
    }
    const geo=fabric.geometry
    const p=geo.getAttribute('position')
    // Tint only the woven hem, preserving the folds and shading of the fabric.
    const uv=geo.getAttribute('uv')
    const colors=new T.BufferAttribute(new Float32Array(p.count*3).fill(1),3)
    geo.setAttribute('color',colors)
    fabric.material.vertexColors=true
    const edge:number[]=[]
    for(let k=0;k<p.count;k++)if(curtainHem(i,uv.getX(k)))edge.push(k)
    fabric.frustumCulled=false
    return {sign,gauze,geo,p,rest:p.clone(),colors,edge,fabric}
  })
  const shine:T.MeshStandardMaterial[]=[]
  const carpetMesh=find('Carpet') as Surface
  carpet(carpetMesh)
  const rug=carpetMesh.geometry.getAttribute('position')
  const restRug=rug.clone()
  room.traverse(part=>{
    if(!(part instanceof T.Mesh))return
    part.receiveShadow=true
    if(part.material.name==='LitWindow'&&!shine.includes(part.material))shine.push(part.material)
  })
  // Rooftops share wood and paint with the room in the GLB, but receive no indoor light.
  const exterior=new Map<T.MeshStandardMaterial,T.Color>()
  for(const name of ['Skyline','Trees'])find(name).traverse(part=>{
    if(!(part instanceof T.Mesh)||part.material.name==='LitWindow')return
    part.material=part.material.clone()
    exterior.set(part.material,part.material.color.clone())
  })
  const twilight=new T.Color(0x759dda)
  const paintSky=skyline(room)
  const spill=floorLighting(room)
  const white=new T.Color(0xffffff)
  const warm=new T.Color(0xffd6a2)
  const sun=new T.DirectionalLight(0xffd2a0,1)
  sun.position.set(-3,3,-2)
  scene.add(sun)
  const glow=new T.PointLight(0xffa047,1.5,2.6)
  glow.position.set(-.075,.346,.05)
  lamp.add(glow)
  const windowLight=new T.PointLight(0xffdbad,4,4.5)
  windowLight.position.set(1.7,1.69,-2.22)
  scene.add(windowLight)
  const moon=new T.DirectionalLight(0xb2c9ff,1)
  moon.position.set(-3,3,-3)
  scene.add(moon)
  const pool=new T.SpotLight(0xffd292,9,7,.49,1)
  pool.position.set(-2.35,3.35,-1.13)
  pool.target.position.set(-2.35,1.5,-3.45)
  scene.add(pool,pool.target)
  let previousDrape=-1
  let previousWind=-1
  function update(outside:number,time:number,opening:number,wind:number,drape:number,lamp:number,sway:number,sky:Sky,leaf:number){
    const day=sky.day
    for(const [material,color] of exterior){
      material.color.copy(twilight).lerp(white,day).multiply(color).multiplyScalar(outside)
    }
    glow.intensity=lamp*2.36
    moon.intensity=(1-day)*.61*(1-drape*.83)
    pool.intensity=.44+lamp*6+day*2
    sun.position.set(2+sky.east*4,Math.max(.05,sky.height)*5,-3.4)
    sun.intensity=sky.direct*2.25*(1-drape*.9)
    windowLight.color.setHex(0xa1bbeb).lerp(warm,day)
    windowLight.intensity=(day*8+1.4)*(1-drape*.67)
    paintSky(sky)
    spill(sky,drape)

    sash.rotation.y=.62*opening
    rain.material.opacity=sky.rain
    pane.material.opacity=.055+.04*(1-day)+.063*sky.rain
    for(const m of shine){m.emissive.setHex(0xffc987);m.emissiveIntensity=(1-day)*1.93}
    leaves.forEach((blade,i)=>{
      blade.rotation.x=wind*.14*Math.sin(time*1.5+i*.45)+(i===leaf?sway:0)
    })
    if(!wind&&previousWind===0&&previousDrape===drape)return
    previousWind=wind
    previousDrape=drape
    for(let i=0;i<rug.count;i++){
      const corner=Math.max(0,restRug.getX(i)-1.28)*Math.max(0,-restRug.getZ(i)-1.59)
      rug.setY(i,.002+corner*wind*(.55+.22*Math.sin(time*1.3)))
    }
    rug.needsUpdate=true
    for(const {sign,geo,gauze,p,rest} of curtains){
      for(let i=0;i<p.count;i++){
        const y=1-(rest.getY(i)-.08)/3.066
        const u=-sign*rest.getX(i)/(gauze?.81:.47)
        const lift=(gauze?1:.17)*wind*y*y
        const wave=Math.sin(time*1.7+u*3.81-y*3.6)
        p.setX(i,rest.getX(i)-sign*(u*(gauze?.56:.90)*drape+lift*.103*wave))
        p.setY(i,rest.getY(i)+lift*(.167+.054*wave))
        p.setZ(i,rest.getZ(i)+lift*(.59+.158*wave))
      }
      p.needsUpdate=true
      geo.computeVertexNormals()
      geo.computeBoundingBox()
      geo.computeBoundingSphere()
    }
  }
  let highlighted:boolean|undefined
  function highlightWindow(near:boolean){
    if(near===highlighted)return
    highlighted=near
    for(const part of latch)part.material.emissiveIntensity=near?.24:0
    for(const {colors,edge} of curtains){
      for(const k of edge)colors.setXYZ(k,near?1.38:1,near?1.29:1,near?1.2:1)
      colors.needsUpdate=true
    }
  }
  return {update,glow,room,highlightWindow,curtains}
}
