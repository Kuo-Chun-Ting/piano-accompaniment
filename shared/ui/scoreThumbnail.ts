import type { ScoreVersion } from '../arrangement/types'
import { PDF_RENDER_WIDTH, renderPdfSystems } from './scorePdfRender'
import { rasterizeSvg, renderHeading } from './scoreRaster'

type RenderScoreThumbnailInput = { scoreTitle: string; tempo: number; version: ScoreVersion }

// The top of the PDF's first page without its page margins, so notes stay legible in a small tile.
const MARGIN = 24
const SYSTEM_GAP = 43
const PAGE_WIDTH = PDF_RENDER_WIDTH + MARGIN * 2
const PAGE_HEIGHT = PAGE_WIDTH * 4 / 3
const PREVIEW_MEASURES = 12
const SCALE = .4

export async function renderScoreThumbnail(input: RenderScoreThumbnailInput): Promise<Blob> {
  const version = { ...input.version, measures: input.version.measures.slice(0, PREVIEW_MEASURES) }
  const systems = await renderPdfSystems(version, PAGE_HEIGHT)
  const page = createPage()
  const context = page.getContext('2d')!
  const heading = renderHeading(input.scoreTitle, input.tempo, SCALE)
  context.drawImage(heading, MARGIN * SCALE, MARGIN * SCALE)
  let y = MARGIN + heading.height / SCALE + SYSTEM_GAP / 2
  for (const system of systems) {
    if (y >= PAGE_HEIGHT) break
    context.drawImage(await rasterizeSvg(system.svg, system.height, SCALE), MARGIN * SCALE, y * SCALE)
    y += system.height + SYSTEM_GAP
  }
  return toPng(page)
}

function createPage(): HTMLCanvasElement {
  const page = document.createElement('canvas')
  page.width = Math.round(PAGE_WIDTH * SCALE)
  page.height = Math.round(PAGE_HEIGHT * SCALE)
  const context = page.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, page.width, page.height)
  return page
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create the score preview.')), 'image/png')
  })
}
