import { wrapScoreText } from './scorePdfLayout'
import { PDF_RENDER_WIDTH } from './scorePdfRender'

export function renderHeading(title: string, tempo: number, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')!
  context.font = '40px "Iowan Old Style", "Noto Serif TC", serif'
  const lines = wrapScoreText(title, PDF_RENDER_WIDTH - 32, text => context.measureText(text).width)
  const height = Math.max(1, lines.length) * 50 + 45
  canvas.width = PDF_RENDER_WIDTH * scale
  canvas.height = height * scale
  context.scale(scale, scale)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, PDF_RENDER_WIDTH, height)
  context.fillStyle = '#111'
  context.font = '40px "Iowan Old Style", "Noto Serif TC", serif'
  context.textAlign = 'center'
  lines.forEach((line, index) => context.fillText(line, PDF_RENDER_WIDTH / 2, 40 + index * 50))
  context.font = '20px serif'
  context.textAlign = 'left'
  context.fillText(`♩ = ${tempo}`, 16, height - 8)
  return canvas
}

export async function rasterizeSvg(svg: string, height: number, scale: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = PDF_RENDER_WIDTH * scale
    canvas.height = Math.ceil(height * scale)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}
