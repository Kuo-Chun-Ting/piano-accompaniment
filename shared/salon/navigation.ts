export type Point={x:number; z:number}
const obstacles=[
  [-1.22,1.22,-1.56,1.38], // pianist, extended wings and tail
  [1.11,2.21,-2.16,-.99],
  [2.64,3.36,-2.79,-2.04],
] as const
const clip=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x))
const bounds=({x,z}:Point):Point=>({x:clip(x,-4.04,4.04),z:clip(z,-2.76,3.28)})
export function clearPath(from:Point,to:Point):boolean{
  return obstacles.every(([left,right,back,front])=>{
    let lo=0,hi=1
    for(const [start,delta,a,b] of [[from.x,to.x-from.x,left,right],[from.z,to.z-from.z,back,front]] as const){
      if(!delta){if(start<a||start>b)return true;continue}
      const u=(a-start)/delta,v=(b-start)/delta
      lo=Math.max(lo,Math.min(u,v))
      hi=Math.min(hi,Math.max(u,v))
    }
    return hi<lo
  })
}
export function walk(from:Point,dx:number,dz:number):Point{
  const out={...from}
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.07))
  for(let i=0;i<steps;i++){
    const to=bounds({x:out.x+dx/steps,z:out.z+dz/steps})
    if(clearPath(out,{...out,x:to.x}))out.x=to.x
    if(clearPath(out,{...out,z:to.z}))out.z=to.z
  }
  return out
}
export function route(start:Point,destination:Point):Point[]{
  const end=bounds(destination)
  const corners=obstacles.flatMap(([l,r,b,f])=>[l-.045,r+.045].flatMap(x=>[b-.045,f+.045].map(z=>({x,z}))))
  const nodes=[start,end,...corners.filter(p=>p.z>=-2.76&&clearPath(p,p))]
  const distance=nodes.map(()=>Infinity),via:number[]=[]
  distance[0]=0
  const remaining=new Set(nodes.keys())
  while(remaining.size){
    const i=[...remaining].sort((a,b)=>distance[a]!-distance[b]!)[0]!
    if(i===1||!Number.isFinite(distance[i]))break
    remaining.delete(i)
    const a=nodes[i]!
    for(const j of remaining){
      const b=nodes[j]!
      const d=distance[i]!+Math.hypot(a.x-b.x,a.z-b.z)
      if(d<distance[j]!&&clearPath(a,b)){distance[j]=d;via[j]=i}
    }
  }
  const path:Point[]=[]
  for(let i=1;via[i]!==undefined;i=via[i]!)path.unshift(nodes[i]!)
  return path
}
export function orbitDistance(yaw:number,distance:number,height=1):number{
  const c=Math.cos(yaw),x=Math.sin(yaw)
  const wall=Math.min(distance,4.02/Math.abs(x),(c>0?3.28:2.72)/Math.abs(c))
  // Ease out of the close view once the camera clears the chair back.
  const away=clip((Math.acos(clip(.79*x-.613*c,-1,1))-.49)/.24,0,1)
  const above=clip((height-1.38)/.35,0,1)
  const t=Math.max(above,away)
  return Math.min(wall,1.46+4*t*t*(3-2*t))
}
