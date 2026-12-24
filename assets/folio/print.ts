import paper from './prints.jpg'

const editions = [
  { id: 'example-gymnopedie', author: 'Erik Satie', ink: '#182f45', cloth: '#283f58' },
  { id: 'example-unify', author: 'Madam Snowflake', ink: '#58261e', cloth: '#853c35' },
  { id: 'example-greensleeves', author: 'Traditional', ink: '#273e29', cloth: '#40543b' },
]

export function binding(id: string) {
  const known = editions.findIndex(item => item.id === id)
  const panel = known >= 0 ? known : Array.from(id).reduce((a,c) => a + c.charCodeAt(0), 0) % editions.length
  return { ...editions[panel]!, panel, author: known >= 0 ? editions[known]!.author : '' }
}

let prints: Promise<HTMLImageElement> | undefined
export function imageAsset(url: string) {
  const image = new Image()
  image.src = url
  return image.decode().then(() => image)
}

export async function printCover(id: string, title: string) {
  const image = await (prints ??= imageAsset(paper))
  const { panel, author, ink } = binding(id)
  const source = document.createElement('canvas')
  source.width = 800
  source.height = 1120
  const ctx = source.getContext('2d')!
  const width = image.width / 3
  ctx.drawImage(image, panel * width + 3, 0, width - 6, image.height, 0, 0, 800, 1120)
  const shade = ctx.createLinearGradient(0,0,800,0)
  for (const [x, c] of [[0,'#150c065e'],[.009,'#29170815'],[.018,'#fff9e51f'],[.042,'#170b0610'],[.085,'#fff7ee05'],[.988,'#351e0906'],[.997,'#fffdea33'],[1,'#22130960']] as const) shade.addColorStop(x,c)
  ctx.fillStyle = shade
  ctx.fillRect(0,0,800,1120)
  ctx.textAlign = 'center'
  ctx.fillStyle = ink
  ctx.font = '500 28px Baskerville, Georgia, serif'
  ctx.letterSpacing = '7px'
  ctx.fillText((author || 'Pianoforte').toUpperCase(),400,127,710)
  ctx.letterSpacing = '-3px'
  const serif = '"Baskerville","Times New Roman","Songti TC",serif'
  const split = title === 'Gymnopédie No. 1'
  const text = split ? 'Gymnopédie' : title
  let size = 104
  ctx.font = size+'px '+serif
  while (ctx.measureText(text).width > 685 && size > 56) ctx.font = (size-=2)+'px '+serif
  const chars = Array.from(text)
  const lines = ['']
  for (const char of chars) {
    if (ctx.measureText(lines[lines.length-1]+char).width > 685) {
      if (lines.length === 2) { lines[1] += '…'; break }
      lines.push('')
    }
    lines[lines.length-1] += char
  }
  lines.forEach((line,i)=>ctx.fillText(line,400,(lines.length>1 ? 232 : 256) + i*76,700))
  ctx.letterSpacing = '1px'
  if (split) {
    ctx.font = 'italic 52px '+serif
    ctx.fillText('No. 1',400,330)
  } else if (lines.length === 1) {
    ctx.fillRect(348,318,104,1.8)
    ctx.beginPath()
    ctx.moveTo(390,319); ctx.lineTo(400,313); ctx.lineTo(410,319); ctx.lineTo(400,325)
    ctx.fill()
  }
  return source
}
