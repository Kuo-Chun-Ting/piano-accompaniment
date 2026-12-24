/**
 * Draws a part of the page as it is laid out, so that the cloth can carry it while it moves.
 * It knows what the pages on the cloth use: text, fields, icons, sewn frames and small pictures.
 */

type Slices = { top: number, right: number, bottom: number, left: number, fill: boolean }
type Box = { x: number, y: number, width: number, height: number }
/** Chinese and Japanese wrap after any character, other text after a whole word. */
const PIECES = /[、-鿿＀-￯]|[^\s、-鿿＀-￯]+/g

const pictures = new Map<string, HTMLImageElement>()

/** Printing cannot wait for pictures, so they are loaded before the first page. */
export async function loadPictures(urls: string[]): Promise<void> {
  await Promise.all(urls.map(async url => {
    const key = new URL(url, location.href).href
    if (pictures.has(key)) return
    const image = new Image()
    image.src = key
    await image.decode()
    pictures.set(key, image)
  }))
}

/** `sheet` is the outline of the cloth on the page. */
export function printPage(root: HTMLElement, sheet: DOMRect, ratio: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sheet.width * ratio))
  canvas.height = Math.max(1, Math.round(sheet.height * ratio))
  const context = canvas.getContext('2d')
  if (!context) return canvas
  context.scale(ratio, ratio)
  context.translate(-sheet.left, -sheet.top)
  printElement(context, root, true)
  return canvas
}

function printElement(context: CanvasRenderingContext2D, element: Element, root = false): void {
  const style = getComputedStyle(element)
  if (style.display === 'none' || (!root && Number(style.opacity) === 0)) return
  const box = element.getBoundingClientRect()
  context.save()
  if (!root) context.globalAlpha *= Number(style.opacity)
  printGround(context, box, style)
  if (element instanceof SVGSVGElement) printIcon(context, element)
  else if (element instanceof HTMLInputElement) printField(context, element, box, style)
  else for (const child of element.childNodes) {
    if (child instanceof Element) printElement(context, child)
    else if (child instanceof Text) printText(context, child, style)
  }
  context.restore()
}

function printGround(context: CanvasRenderingContext2D, box: Box, style: CSSStyleDeclaration): void {
  if (!box.width || !box.height) return
  if (!/rgba\(.+, 0\)|transparent/.test(style.backgroundColor)) {
    context.fillStyle = style.backgroundColor
    context.beginPath()
    context.roundRect(box.x, box.y, box.width, box.height, parseFloat(style.borderTopLeftRadius) || 0)
    context.fill()
  }
  const ground = pictureOf(style.backgroundImage)
  if (ground) printPicture(context, ground, box, style)
  const frame = pictureOf(style.borderImageSource)
  if (frame) printFrame(context, frame, box, style)
}
function pictureOf(source: string): HTMLImageElement | undefined {
  const url = /^url\("(.+?)"\)/.exec(source)?.[1]
  return url ? pictures.get(url) : undefined
}

function printPicture(context: CanvasRenderingContext2D, image: HTMLImageElement, box: Box, style: CSSStyleDeclaration): void {
  const [wide = 'auto', tall = 'auto'] = style.backgroundSize.split(' ')
  const length = (value: string, whole: number) => value.endsWith('%') ? parseFloat(value) / 100 * whole : parseFloat(value)
  let width = length(wide, box.width)
  let height = length(tall, box.height)
  if (Number.isNaN(width)) width = Number.isNaN(height) ? image.width : height * image.width / image.height
  if (Number.isNaN(height)) height = width * image.height / image.width
  const [left = '0%', top = '0%'] = style.backgroundPosition.split(' ')
  const offset = (value: string, room: number) => value.endsWith('%') ? parseFloat(value) / 100 * room : parseFloat(value)
  const x = box.x + offset(left, box.width - width)
  const y = box.y + offset(top, box.height - height)
  const repeats = style.backgroundRepeat.startsWith('repeat-x') || style.backgroundRepeat === 'repeat no-repeat'
  if (!repeats) return context.drawImage(image, x, y, width, height)
  context.save()
  context.beginPath()
  context.rect(box.x, box.y, box.width, box.height)
  context.clip()
  for (let at = x - Math.ceil((x - box.x) / width) * width; at < box.x + box.width; at += width) context.drawImage(image, at, y, width, height)
  context.restore()
}

/** The same nine parts as a CSS border image with `round repeat` edges. A side shorter than one tile shows its middle. */
function printFrame(context: CanvasRenderingContext2D, image: HTMLImageElement, box: Box, style: CSSStyleDeclaration): void {
  const cut = readSlices(style.borderImageSlice)
  const edge = readSlices(style.borderImageWidth)
  const spread = readSlices(style.borderImageOutset)
  const area = { x: box.x - spread.left, y: box.y - spread.top, width: box.width + spread.left + spread.right, height: box.height + spread.top + spread.bottom }
  const across = [[0, cut.left, 0, edge.left], [cut.left, image.width - cut.left - cut.right, edge.left, area.width - edge.left - edge.right], [image.width - cut.right, cut.right, area.width - edge.right, edge.right]] as const
  const down = [[0, cut.top, 0, edge.top], [cut.top, image.height - cut.top - cut.bottom, edge.top, area.height - edge.top - edge.bottom], [image.height - cut.bottom, cut.bottom, area.height - edge.bottom, edge.bottom]] as const
  const scale = edge.top / cut.top
  down.forEach(([sy, sh, dy, dh], row) => across.forEach(([sx, sw, dx, dw], column) => {
    if (dw <= 0 || dh <= 0 || (row === 1 && column === 1 && !cut.fill)) return
    const short = row === 1 && dh < sh * scale ? sh - dh / scale : 0
    for (const y of row === 1 ? fitTiles(dh, sh * scale) : [{ at: 0, size: dh }]) {
      for (const x of column === 1 ? fitTiles(dw, sw * scale) : [{ at: 0, size: dw }]) {
        context.drawImage(image, sx, sy + short / 2, sw, sh - short, area.x + dx + x.at, area.y + dy + y.at, x.size, y.size)
      }
    }
  }))
}
export function fitTiles(length: number, tile: number): { at: number, size: number }[] {
  const count = Math.max(1, Math.round(length / tile))
  return Array.from({ length: count }, (_, i) => ({ at: i * length / count, size: length / count }))
}
export function readSlices(value: string): Slices {
  const numbers = value.split(' ').map(parseFloat).filter(Number.isFinite)
  const [top = 0, right = top, bottom = top, left = right] = numbers
  return { top, right, bottom, left, fill: value.includes('fill') }
}

function printIcon(context: CanvasRenderingContext2D, svg: SVGSVGElement): void {
  for (const shape of svg.querySelectorAll<SVGGraphicsElement>('path, rect, circle')) {
    const matrix = shape.getScreenCTM()
    const style = getComputedStyle(shape)
    if (!matrix || style.display === 'none') continue
    const outline = new Path2D()
    outline.addPath(readShape(shape), matrix)
    if (style.fill !== 'none') {
      context.fillStyle = style.fill
      context.fill(outline)
    }
    if (style.stroke === 'none') continue
    const fixed = style.vectorEffect === 'non-scaling-stroke'
    context.strokeStyle = style.stroke
    context.lineWidth = parseFloat(style.strokeWidth) * (fixed ? 1 : matrix.a)
    context.lineCap = style.strokeLinecap as CanvasLineCap
    context.lineJoin = style.strokeLinejoin as CanvasLineJoin
    context.stroke(outline)
  }
}
function readShape(shape: SVGGraphicsElement): Path2D {
  const read = (name: string) => Number(shape.getAttribute(name) ?? 0)
  if (shape instanceof SVGPathElement) return new Path2D(shape.getAttribute('d') ?? '')
  const path = new Path2D()
  if (shape instanceof SVGCircleElement) path.arc(read('cx'), read('cy'), read('r'), 0, 2 * Math.PI)
  else path.roundRect(read('x'), read('y'), read('width'), read('height'), read('rx'))
  return path
}

function printField(context: CanvasRenderingContext2D, field: HTMLInputElement, box: Box, style: CSSStyleDeclaration): void {
  const text = field.value || field.placeholder
  if (!text) return
  const left = box.x + parseFloat(style.paddingLeft)
  const room = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  setInk(context, field.value ? style : getComputedStyle(field, '::placeholder'), style)
  const centred = style.textAlign === 'center'
  context.textAlign = centred ? 'center' : 'left'
  context.beginPath()
  context.rect(left, box.y, room, box.height)
  context.clip()
  context.fillText(text, centred ? left + room / 2 : left, baseline(context, box.y, box.height))
}

function printText(context: CanvasRenderingContext2D, node: Text, style: CSSStyleDeclaration): void {
  const words = splitWords(node.data)
  if (!words.length) return
  setInk(context, style, style)
  const range = document.createRange()
  for (const { from, to } of words) {
    range.setStart(node, from)
    range.setEnd(node, to)
    const place = range.getBoundingClientRect()
    if (place.width) context.fillText(node.data.slice(from, to), place.x, baseline(context, place.y, place.height))
  }
}
/** Pieces that may stand on different lines. */
export function splitWords(text: string): { from: number, to: number }[] {
  return [...text.matchAll(PIECES)].map(({ index, 0: word }) => ({ from: index, to: index + word.length }))
}
function setInk(context: CanvasRenderingContext2D, ink: CSSStyleDeclaration, face: CSSStyleDeclaration): void {
  context.fillStyle = ink.color
  context.font = `${face.fontStyle} ${face.fontWeight} ${face.fontSize} ${face.fontFamily}`
  context.textAlign = 'left'
}
function baseline(context: CanvasRenderingContext2D, top: number, height: number): number {
  const { fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } = context.measureText('x')
  return top + (height - above - below) / 2 + above
}
