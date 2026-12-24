import areas from './boundaries.json'

// Even-odd across islands and holes. Reject fixes whose accuracy circle
// reaches the boundary, including a margin for the simplified coastlines.
export function cityAt(lat:number, lon:number, accuracy:number, locale:string):string|undefined {
  const horizontal = Math.cos(lat*Math.PI/180)*111320
  for (const {label,en,bounds,rings} of areas) {
    if (lon<bounds[0]! || lon>bounds[1]! || lat<bounds[2]! || lat>bounds[3]!) continue
    let inside=false, clearance=Infinity
    for (const ring of rings) {
      let x=(ring[0]![0]!-lon)*horizontal, y=(ring[0]![1]!-lat)*110574
      for (const p of ring.slice(1)) {
        const u=(p[0]!-lon)*horizontal, v=(p[1]!-lat)*110574
        const dx=u-x, dy=v-y
        if ((v>0)!==(y>0) && x-y*dx/dy>0) inside=!inside
        const t=Math.min(1,Math.max(0,-(x*dx+y*dy)/(dx*dx+dy*dy||1)))
        clearance=Math.min(clearance, Math.hypot(x+dx*t,y+dy*t))
        x=u; y=v
      }
    }
    if (inside && clearance>accuracy+60) return locale.startsWith('zh')?label:en
  }
}
