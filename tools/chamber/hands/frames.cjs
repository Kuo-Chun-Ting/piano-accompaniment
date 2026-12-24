const fs=require("fs"),{chromium}=require("playwright")
const names=['point','open','closed','press1','press2','press3','press4','press5']
;(async()=>{
 const b=await chromium.launch({channel:'chrome'})
 try{
 const p=await b.newPage({viewport:{width:1050,height:774}})
 await p.setContent('<html></html>')
 const res=await p.evaluate(async ({images,bands})=>{
 const list=await Promise.all(images.map(async src=>{let im=new Image;im.src=src;await im.decode();return im}))
 const canvas=w=>{let c=document.createElement('canvas');c.width=c.height=w;return c}
 function shrink(im,w){
 const c=canvas(w),g=c.getContext('2d');g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high'
 g.drawImage(im,0,0,w,w);return c
 }
 function mini(im,w,bars){
 // supersample the outline in the transparent margin for a stable edge on white and dark keys
 const W=280,c=canvas(W),g=c.getContext('2d'),img=shrink(im,W)
 const mask=canvas(W),ctx=mask.getContext('2d')
 ctx.drawImage(img,0,0);ctx.globalCompositeOperation='source-in';ctx.fillStyle='#271b15';ctx.fillRect(0,0,W,W)
 for(let i=0;i<32;i++){const a=Math.PI*2*i/32;g.drawImage(mask,8*Math.cos(a),8*Math.sin(a))}
 g.filter='contrast(1.055) brightness(1.04)';g.drawImage(img,0,0)
 g.filter='none'
 g.globalCompositeOperation='source-atop'
 bars.forEach((pts,k)=>{
   const glint=g.createLinearGradient(...pts[0],...pts.at(-1))
   for(const [t,col] of [[0,'#8694a6'],[.23,'#f6fcff'],[.53,'#f6fcff'],[.83,'#c1d0dd'],[1,'#788596']])glint.addColorStop(t,col)
   g.beginPath();for(const pt of pts)g.lineTo(...pt)
   g.lineJoin='round'
   for(const [width,tone] of [[k?17:24,'#3a3031'],[k?9:15,glint]]){g.lineWidth=width;g.strokeStyle=tone;g.stroke()}
 })
 return shrink(c,w).toDataURL()
 }
 return list.map((im,i)=>({large:shrink(im,580).toDataURL(),tiny:mini(im,28,bands[i]),retina:mini(im,56,bands[i]),max:mini(im,84,bands[i])}))
 },{bands:names.map(n=>n==="side"?[]:JSON.parse(fs.readFileSync(n+".json"))),images:names.map(n=>'data:image/png;base64,'+fs.readFileSync(n+'.png').toString('base64'))})
 for(const [i,key] of ['point','open','closed'].entries())for(const [k,v] of [['tiny',28],['retina',56],['max',84]])fs.writeFileSync(key+'-'+v+'.png',Buffer.from(res[i][k].split(',')[1],'base64'))

 fs.writeFileSync('states.json',JSON.stringify(res))
 const frames=[res[0],...res.slice(3)]
 const out=await p.evaluate(async imgs=>{
 const c=document.createElement('canvas');c.width=c.height=84;const g=c.getContext('2d')
 return Promise.all(imgs.map(async src=>{let im=new Image;im.src=src;await im.decode();g.clearRect(0,0,84,84);g.drawImage(im,0,0);const a=g.getImageData(0,0,84,84).data;let cols=[],limit=0
 for(let y=0;y<84;y++)for(let x=0;x<84;x++)if(a[(y*84+x)*4+3]>140){ if(!cols.length||cols[0][1]===y)cols.push([x,y]);limit=y}
 return [cols[Math.floor(cols.length/2)],limit]}))
 },frames.map(x=>x.max))
 console.log(out)
 const line=frames.map(o=>'<img src="'+o.large+'" width="178">').join('')
 const small=frames.map(o=>'<div><img src="'+o.max+'" width="28"></div>').join('')
 await p.setViewportSize({width:1068,height:310})
 await p.setContent('<style>body{margin:0;background:#282322}section{display:flex;text-align:center;justify-content:space-around;align-items:center;height:66px}body>img{vertical-align:top}section:last-of-type{background:#ebdfd0}</style>'+line+'<section>'+small+'</section><section>'+small+'</section>')
 await p.screenshot({path:'press-check.png'})
 }finally{await b.close()}
})()