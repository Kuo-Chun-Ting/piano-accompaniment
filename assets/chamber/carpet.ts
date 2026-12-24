import * as T from 'three'

// A woven field with a running vine, corner palmettes and a worn centre.
export function carpet(rug:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>):void {
  const cloth=document.createElement('canvas')
  cloth.width=1536
  cloth.height=1920
  const c=cloth.getContext('2d')!
  const ink='#232634', wool='#9c7972', dye='#70312e', ochre='#af8253'
  function rosette(x:number,y:number,r:number,fill:string,n=8){
    c.save()
    c.translate(x,y)
    c.fillStyle=fill
    for(let i=0;i<n;i++){
      c.beginPath()
      c.moveTo(0,0)
      c.quadraticCurveTo(-r*.32,-r*.62,0,-r)
      c.quadraticCurveTo(r*.32,-r*.62,0,0)
      c.fill()
      c.rotate(2*Math.PI/n)
    }
    c.fillStyle=ochre
    c.beginPath()
    c.arc(0,0,r*.19,0,Math.PI*2)
    c.fill()
    c.restore()
  }
  for(const [edge,color] of [[0,ink],[11,ochre],[16,dye],[43,ochre],[48,ink],[144,ochre],[148,dye],[173,ochre],[178,ink],[189,dye]] as const){
    c.fillStyle=color
    c.fillRect(edge,edge,1536-2*edge,1920-2*edge)
  }
  for(const [x,y,angle,length] of [[0,0,0,1536],[1536,0,1,1920],[1536,1920,2,1536],[0,1920,3,1920]] as const){
    c.save()
    c.translate(x,y)
    c.rotate(angle*Math.PI/2)
    for(let i=30;i<length-26;i+=32){
      rosette(i,29,11,wool,4)
      if(i>148&&i<length-148)rosette(i,160,9,wool,6)
    }
    for(let i=96;i<length-100;i+=96){
      c.strokeStyle=ochre
      c.lineWidth=3
      c.beginPath()
      c.moveTo(i,96)
      c.bezierCurveTo(i+28,44,i+68,148,i+96,96)
      c.stroke()
      rosette(i,96,42,dye)
      rosette(i,96,27,wool)
      rosette(i+50,96,13,ochre,4)
    }
    c.restore()
  }
  for(let j=-7;j<=7;j++)for(let i=-5;i<=5;i++){
    const x=768+i*96,y=960+j*96
    c.save()
    c.translate(x,y)
    if((i+j)%2===0){
      c.rotate(Math.PI/4)
      c.strokeStyle='#a5573c'
      c.lineWidth=4
      c.strokeRect(-49,-49,98,98)
      rosette(0,0,43,ink)
      rosette(0,0,20,ochre)
    }else rosette(0,0,20,wool,6)
    c.restore()
  }
  for(const x of [280,1256])for(const y of [282,1638]){
    rosette(x,y,127,ink,12)
    rosette(x,y,76,ochre)
    rosette(x,y,54,dye)
  }
  for(const [r,fill] of [[510,ochre],[493,ink],[360,wool],[340,dye],[225,ochre],[207,ink],[137,dye]] as const){
    c.fillStyle=fill
    c.beginPath()
    for(let k=0;k<64;k++){
      const a=k*Math.PI/32, d=r*(k%2?.8:1)
      c.lineTo(768+d*Math.cos(a)*.84,960+d*Math.sin(a))
    }
    c.fill()
  }
  rosette(768,960,125,wool,12)
  const pixels=c.getImageData(0,0,1536,1920)
  for(let j=0;j<1920;j++){
    const weft=.84+Math.sin(j*2.6)*.085+Math.random()*.12
    for(let i=0;i<1536;i++){
      const k=(j*1536+i)*4
      const factor=weft*(.74+.45*Math.random()+.06*(i%2))
      for(let n=k;n<k+3;n++)pixels.data[n]=pixels.data[n]!*factor+6
    }
  }
  c.putImageData(pixels,0,0)
  // The rug is mirrored with the room. Caster shadows belong to floorLighting.
  const shadow=c.createRadialGradient(768,960,0,768,960,618)
  shadow.addColorStop(0,'#0b0304f0')
  shadow.addColorStop(.5,'#100809ad')
  shadow.addColorStop(1,'#10080900')
  c.fillStyle=shadow
  c.fillRect(0,0,1536,1920)
  const map=new T.CanvasTexture(cloth)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  map.flipY=false
  rug.material.map=map
  rug.receiveShadow=true
}
