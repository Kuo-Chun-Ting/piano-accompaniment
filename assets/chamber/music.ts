import * as T from 'three'
import type { ScoreData } from '~/shared/schemas/scoreData'
import { BEAT_EPSILON } from '~/shared/roll/keyboard'
import { isBlack, readHeads, type Hole } from '~/shared/roll/rollNotes'
import { browseBooks, lightSegment } from '~/shared/salon/chamber'
import { renderPdfSystems } from '~/shared/ui/scorePdfRender'
import { rasterizeSvg } from '~/shared/ui/scoreRaster'
import { binding,printCover } from '../folio/print'
import { canvas,transfer } from './interior'
import type { PerformanceState } from '~/shared/audio/performanceState'

interface Dot { hole: string; x: number; y: number; start: number; end: number; page: number; bar: number; bass: boolean }
export type PrintedScore = Awaited<ReturnType<typeof printPages>>

export async function printPages(score:ScoreData,id:string,holes:Hole[]) {
  const lines=await renderPdfSystems(score.version,1200)
  const music=await Promise.all(lines.map(row=>rasterizeSvg(row.svg,row.height,1)))
  const leaves:HTMLCanvasElement[]=[]
  const starts:number[]=[]
  const byId = new Map(holes.map(h => [h.id,h]))
  const dots: Dot[] = []
  let row=0
  do {
    if(lines[row])starts.push(lines[row]!.startMeasureIndex)
    const ctx=canvas(1160,1550)
    const recto=leaves.length%2
    const first=!leaves.length
    ctx.fillStyle='#fff7e1'
    ctx.fillRect(0,0,1160,1550)
    ctx.textAlign='center'
    ctx.fillStyle='#30221b'
    if(first){
      ctx.font='42px Baskerville,serif'
      ctx.letterSpacing='9px'
      ctx.fillText(binding(id).author.toUpperCase(),580,142,950)
      ctx.font='104px Baskerville,"Songti TC",serif'
      ctx.letterSpacing='-3px'
      ctx.fillText(score.title,580,297,1035)
      ctx.letterSpacing='0px'
    }else{
      ctx.font='italic 44px Baskerville,serif'
      ctx.fillText(score.title,580,91,910)
    }
    const top=first?445:145
    const count=first?2:3
    const slot=(1440-top)/count
    ctx.globalCompositeOperation='multiply'
    for(let r=0;r<count && row<music.length;r++){
      const line=music[row++]!
      const h=Math.min(line.height,slot-15)
      const y=top+r*slot+(slot-h)/2
      ctx.drawImage(line,80,y,1000,h)
      const system=lines[row-1]!
      let n=0
      for(let i=0;i<system.measureCount;i++){
        const bar=system.startMeasureIndex+i
        const heads=readHeads(score.version,holes,bar)
        for(const head of heads){
          const hole=byId.get(head.hole), dot=system.heads[n++]
          if(hole&&dot)dots.push({hole:head.hole,x:80+dot.x,y:y+dot.y*h/line.height,page:leaves.length,bar,bass:hole.staff==='bass',
            start:head.at,end:Math.min(bar*4+4,hole.end,heads.find(h=>h.hole===head.hole&&h.at>head.at)?.at??Infinity)})
        }
      }
    }
    ctx.font='italic 38px Georgia,serif'
    ctx.fillText(String(leaves.length+1),580,1490)
    const shadow=ctx.createLinearGradient(recto?0:1160,0,recto?1160:0,0)
    shadow.addColorStop(0,'#35150685')
    shadow.addColorStop(.038,'#61391131')
    shadow.addColorStop(.14,'#6e350804')
    shadow.addColorStop(.86,'#9e743000')
    shadow.addColorStop(1,'#5a380c14')
    ctx.fillStyle=shadow
    ctx.fillRect(0,0,1160,1550)
    leaves.push(ctx.canvas)
  }while(row<music.length || leaves.length%2)
  // Only the two pages on the desk need writable textures.
  const display=[canvas(1160,1550).canvas,canvas(1160,1550).canvas]
  return {leaves,starts,dots,display}
}
type Surface=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
function surface(parent:T.Group,name:string):Surface{
  const object=parent.getObjectByName(name) as Surface
  object.material=object.material.clone()
  object.material.color.setHex(0xffffff)
  object.material.side=T.DoubleSide
  return object
}
function print(page:Surface,art:HTMLCanvasElement):void{
  page.material.map?.dispose()
  page.material.map=transfer(art)
  page.material.map.flipY=false
  page.material.needsUpdate=true
}
export function album(parent:T.Group) {
  const book=parent.getObjectByName('StandBook') as T.Group
  const leaves=[-1,1].map((sign,i)=>{
    const side=book.getObjectByName(i?'next':'back') as T.Group
    const page=surface(side,'Paper'+i)
    const geometry=page.geometry
    const p=geometry.getAttribute('position')
    const rest = p.clone()
    return {side,page,curl(amount:number){
      // Lift only the upper outside corner, never bend an entire line of notes.
      for(let i=0;i<p.count;i++){
        const tip=Math.max(0,(sign*rest.getX(i)-.315)*13)*Math.max(0,(rest.getY(i)-.264)*3.8)
        p.setZ(i,rest.getZ(i)+tip*tip*amount*.031)
        p.setY(i,rest.getY(i)-tip*tip*amount*.011)
      }
      p.needsUpdate=true
      geometry.computeVertexNormals()
    }}
  })
  const ribbon=book.getObjectByName('ribbon')!
  function show(pages:HTMLCanvasElement[],start:number){
    leaves.forEach(({page},i)=>print(page,pages[start+i]!))
  }
  return {book,leaves,ribbon,show}
}
export function library(parent:T.Group) {
  const rack=parent.getObjectByName('BookRack') as T.Group
  const books=[0,1,2].map(i=>{
    const g=rack.getObjectByName('book'+i) as T.Group
    const cloth=(g.children.find(m=>m instanceof T.Mesh && m.material.name==='Buckram'+i) as Surface).material
    const art=surface(g,'Art'+i)
    const marker=surface(rack,'Bookmark'+i)
    marker.visible=false
    g.rotation.order='YXZ'
    return {g,cloth,art,marker}
  })
  let order:number[]=[]
  function arrange(){
    order.forEach((slot,i)=>{
      const g=books[slot]!.g
      g.scale.setScalar(1)
      g.position.set(-.035*i,.013*i,-.052*i)
      g.rotation.set(-.23,i*.05+.24,.11*i-.04)
    })
  }
  function browse(direction:number){
    order=browseBooks(order,direction)
    arrange()
    return order[0]
  }
  let generation=0
  async function load(entries:({id:string,title:string}|null)[],current?:string){
    const stamp=++generation
    order=books.map((_,i)=>i).filter(i=>entries[i]&&entries[i]!.id!==current)
    arrange()
    for(const [i,{g,cloth,art,marker}] of books.entries()){
      const entry=entries[i]
      marker.visible=!entry||entry.id===current
      g.visible=!!entry&&!marker.visible
      if(!entry)continue
      ;(marker.material as T.MeshStandardMaterial).color.set(binding(entry.id).cloth)
      if(!g.visible)continue
      const image=await printCover(entry.id,entry.title)
      if(stamp!==generation)return
      cloth.color.set(binding(entry.id).cloth)
      print(art,image)
    }
  }
  return {rack,books,load,browse,arrange,index:(slot:number)=>order.indexOf(slot),cancel:()=>generation++}
}

export function lightScore(scene:T.Scene,keys:T.Mesh[],holes:Hole[]){
  const spans=holes.map(n=>({...n,duration:n.end-n.start,key:keys[n.midi-21]}))
  const group=new T.Group()
  scene.add(group)
  const trail=canvas(16,256)
  const fade=trail.createLinearGradient(0,256,0,0)
  fade.addColorStop(0,'#fff')
  fade.addColorStop(.17,'#ffffffed')
  fade.addColorStop(.82,'#ffffff5f')
  fade.addColorStop(1,'#ffffff08')
  trail.fillStyle=fade
  trail.fillRect(0,0,16,256)
  const map=transfer(trail.canvas)
  const flash=canvas(128,128)
  const light=flash.createRadialGradient(64,64,0,64,64,64)
  light.addColorStop(0,'white')
  light.addColorStop(.09,'#ffffffdc')
  light.addColorStop(.3,'#ffffff50')
  light.addColorStop(1,'#ffffff00')
  flash.fillStyle=light
  flash.fillRect(0,0,128,128)
  const sprite=transfer(flash.canvas)
  const shine={transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}
  const beams=new T.InstancedMesh(new T.CylinderGeometry(.0019,.0057,1,10),new T.MeshBasicMaterial({...shine,map}),spans.length)
  const blur=new T.InstancedMesh(beams.geometry,new T.MeshBasicMaterial({...shine,map,opacity:.17}),spans.length)
  const tips=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({...shine,map:sprite}),spans.length)
  group.add(beams,blur,tips)
  const styles=getComputedStyle(document.body)
  const treble=new T.Color(styles.getPropertyValue('--sound-treble').trim()||'#c2650a')
  const bass=new T.Color(styles.getPropertyValue('--sound-bass').trim()||'#8c3558')
  const warm=treble.clone().lerp(new T.Color(0xffd691),.55)
  const cool=bass.clone().lerp(new T.Color(0xff9abd),.5)
  const sparks=new T.InstancedMesh(tips.geometry,tips.material,spans.length*5)
  sparks.frustumCulled=false
  group.add(sparks)
  const cursor=new T.Object3D()
  function refresh(state:PerformanceState|undefined,on:boolean,camera:T.Camera,near:number){
    group.visible=on&&state!==undefined
    if(!state)return
    const {beat}=state
    for(const note of state.pressed){
      const key=keys[note.midi-21] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>|undefined
      key?.material.emissive.copy(note.staff==='bass'?bass:treble)
    }
    if(!on)return
    const opacity=(1-near)*T.MathUtils.smoothstep(camera.position.length(),1.65,3.1)
    beams.material.opacity=opacity*.88
    tips.material.opacity=opacity*.87
    blur.material.opacity=opacity*.13
    let i=0,particles=0
    for(const note of spans){
      if(note.start>beat+4)break
      const segment=lightSegment(note,beat)
      if(!segment||!note.key)continue
      const [low,high]=segment
      const raised=isBlack(note.midi)
      cursor.quaternion.identity()
      cursor.position.set(note.key.position.x,(raised?.754:.739)+(low+high)*.1375,raised?1.025:1.091)
      cursor.scale.set(1.18,Math.max(.002,(high-low)*.275-.005),1.18)
      cursor.updateMatrix()
      const color=note.staff==='bass'?cool:warm
      beams.setMatrixAt(i,cursor.matrix)
      beams.setColorAt(i,color)
      cursor.scale.x=cursor.scale.z=2.36
      cursor.updateMatrix()
      blur.setMatrixAt(i,cursor.matrix)
      blur.setColorAt(i,color)
      cursor.position.y=(raised?.754:.739)+low*.275
      cursor.quaternion.copy(camera.quaternion)
      const age=beat-note.start
      const impact=Math.max(0,1-age/.5)
      const hit=low===0?.103+.071*impact:.068
      cursor.scale.setScalar(hit)
      cursor.updateMatrix()
      tips.setMatrixAt(i,cursor.matrix)
      tips.setColorAt(i++,color)
      if(low!==0||impact===0)continue
      const origin=cursor.position.clone()
      for(let j=0;j<5;j++){
        const angle=j*2.4+note.start*3.73
        const range=(1-impact)*(.04+j*.012)
        cursor.position.set(origin.x+Math.cos(angle)*range,origin.y+(1-impact)*(.066+.022*j),origin.z+Math.sin(angle)*range)
        cursor.scale.setScalar(.023*impact)
        cursor.updateMatrix()
        sparks.setMatrixAt(particles,cursor.matrix)
        sparks.setColorAt(particles++,color)
      }
    }
    sparks.count=particles
    sparks.instanceMatrix.needsUpdate=true
    if(sparks.instanceColor)sparks.instanceColor.needsUpdate=true
    for(const mesh of [beams,blur,tips]){
      mesh.frustumCulled=false
      mesh.count=i
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
  }
  return {refresh,group,disposeMaps(){sprite.dispose();map.dispose()}}
}

export function markPage(score: PrintedScore, albumView: ReturnType<typeof album>, start: number,
  playhead: PerformanceState | undefined, bpm: number, last: string): string {
  const at = (playhead?.beat ?? 0) + BEAT_EPSILON
  const active = playhead ? score.dots.filter(d =>
    d.page >= start && d.page < start + 2 && d.bar === playhead.measureIndex &&
    d.start <= at && at < d.end && playhead.sounding.some(note => note.id === d.hole)
  ) : []
  const key = [start, bpm, ...active.map(n => [n.page,n.x,n.y].join('-'))].join(':')
  if(last===key)return last
  albumView.leaves.forEach(({page},i)=>{
    const canvas=score.display[i]
    if(!canvas||!score.leaves[start+i])return
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(score.leaves[start+i]!,0,0)
    if(i===0){
      ctx.font='italic 42px Georgia,serif'
      ctx.fillStyle='#30221b'
      ctx.textAlign='center'
      ctx.fillText('♩ = '+bpm,172,start===0?400:104)
    }
    for(const dot of active){
      if(dot.page!==start+i)continue
      ctx.beginPath()
      ctx.ellipse(dot.x,dot.y,13,11,0,0,Math.PI*2)
      ctx.fillStyle=dot.bass?'#8c35589a':'#c2650a94'
      ctx.fill()
    }
    if(page.material.map){
      page.material.map.image=canvas
      page.material.map.needsUpdate=true
    }
  })
  return key
}
