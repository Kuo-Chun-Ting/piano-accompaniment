import { ScoreError } from '../score-library/scoreError'
import { jsPDF } from 'jspdf'
import type { ScoreVersion } from '../arrangement/types'
import { paginateScoreSystems } from './scorePdfLayout'
import { PDF_RENDER_WIDTH, renderPdfSystems } from './scorePdfRender'
import { rasterizeSvg, renderHeading } from './scoreRaster'

type ExportScoreAsPdfInput = { scoreTitle: string; tempo: number; version: ScoreVersion }
const MARGIN = 40
const RASTER_SCALE = 3

export async function exportScoreAsPdf(input: ExportScoreAsPdfInput): Promise<void> {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  pdf.setProperties({ title: input.scoreTitle, creator: 'Piano Accompaniment Studio' })
  const width = pdf.internal.pageSize.getWidth() - MARGIN * 2
  const height = pdf.internal.pageSize.getHeight() - MARGIN * 2 - 20
  const scale = width / PDF_RENDER_WIDTH
  const systems = await renderPdfSystems(input.version, height / scale)
  if (!systems.length) throw new ScoreError('noMeasures')
  const heading = renderHeading(input.scoreTitle, input.tempo, RASTER_SCALE)
  const heights = systems.map(system => system.height * scale)
  const headingHeight = heading.height / RASTER_SCALE * scale
  const pages = paginateScoreSystems(heights, height, headingHeight + 18, 22)
  for (const [pageIndex, placements] of pages.entries()) {
    if (pageIndex) pdf.addPage()
    else pdf.addImage(heading, 'PNG', MARGIN, MARGIN, width, headingHeight)
    for (const placement of placements) {
      const system = systems[placement.index]!
      const canvas = await rasterizeSvg(system.svg, system.height, RASTER_SCALE)
      pdf.addImage(canvas, 'PNG', MARGIN, MARGIN + placement.y, width, heights[placement.index]!)
      canvas.width = canvas.height = 0
    }
    pdf.setFontSize(9)
    pdf.setTextColor(100)
    pdf.text(`${pageIndex + 1} / ${pages.length}`, pdf.internal.pageSize.getWidth() / 2,
      pdf.internal.pageSize.getHeight() - 24, { align: 'center' })
  }
  pdf.save(`${input.scoreTitle.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')} - Piano accompaniment.pdf`)
}
