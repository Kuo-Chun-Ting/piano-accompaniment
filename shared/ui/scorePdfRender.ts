import { ScoreError } from '../score-library/scoreError'
import { createApp, h } from 'vue'
import bravura from '@vexflow-fonts/bravura/bravura.woff2?inline'
import academico from '@vexflow-fonts/academico/academico.woff2?inline'
import PianoScoreSystem from '../../components/PianoScoreSystem.vue'
import type { ScoreVersion } from '../arrangement/types'
import { splitPdfSystem } from './scorePdfLayout'
import { buildScoreSystems, type ScoreSystem } from './scoreSystems'
import { getSvgInkBounds } from './svgInk'

export const PDF_RENDER_WIDTH = 1000
export type PdfSystemImage = {
  svg: string; height: number; startMeasureIndex: number; measureCount: number
  heads: {x:number; y:number}[]
}

export async function renderPdfSystems(version: ScoreVersion, pageHeight: number): Promise<PdfSystemImage[]> {
  await document.fonts.ready
  const images: PdfSystemImage[] = []
  const pending = buildScoreSystems(version.measures, 3)
  for (const system of pending) {
    images.push(...await renderSystem(system, version, pageHeight))
  }
  return images
}

async function renderSystem(system: ScoreSystem, version: ScoreVersion, pageHeight: number): Promise<PdfSystemImage[]> {
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${PDF_RENDER_WIDTH}px;pointer-events:none`
  host.setAttribute('aria-hidden', 'true')
  document.body.append(host)
  const app = createApp({ render: () => h(PianoScoreSystem, {
    system, keySignature: version.keySignature, pedalIntervals: version.pedalIntervals,
  }) })
  try {
    app.mount(host)
    await waitForLayout(host)
    const svg = host.querySelector('svg')!
    const bounds = svg.getBBox()
    if (bounds.x < 0 || bounds.x + bounds.width > PDF_RENDER_WIDTH + 1) {
      throw new ScoreError('tooWide')
    }
    const ink = getSvgInkBounds(svg) ?? { top: bounds.y, bottom: bounds.y + bounds.height }
    const top = ink.top - 12
    const height = ink.bottom - ink.top + 24
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    // SVG images cannot access the document's loaded web fonts.
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
    style.textContent = Object.entries({ Bravura: bravura, Academico: academico }).map(([name, url]) => {
      return `@font-face{font-family:"${name}";src:url("${url}")}`
    }).join('\n')
    svg.prepend(style)
    const lineTops = height > pageHeight ? getLyricLineTops(svg) : []
    const heads = [...svg.querySelectorAll<SVGTextElement>('.vf-notehead > text:first-child')]
      .filter(text => {
        const code = text.textContent?.codePointAt(0) ?? 0
        return code >= 0xe0a0 && code <= 0xe0ff
      })
      .map(element => {
        // Bravura's line box is much taller than the head. Its ink sits on the baseline.
        return { x: Number(element.getAttribute('x')) + element.getComputedTextLength() / 2,
          y: Number(element.getAttribute('y')) }
      })
    return splitPdfSystem(top, height, pageHeight, lineTops).map(slice => {
      const fragment = height === slice.height ? svg : (svg.cloneNode(true) as SVGSVGElement)
      if (slice.top > top) {
        fragment.querySelectorAll('.vf-score-notation, .vf-pedal-marking').forEach(element => element.remove())
      }
      if (height !== slice.height) {
        for (const line of fragment.querySelectorAll('.vf-score-lyrics text')) {
          const y = Number(line.getAttribute('y'))
          if (y < slice.top || y >= slice.top + slice.height) line.remove()
        }
      }
      fragment.setAttribute('viewBox', `0 ${slice.top} ${PDF_RENDER_WIDTH} ${slice.height}`)
      fragment.setAttribute('width', String(PDF_RENDER_WIDTH))
      fragment.setAttribute('height', String(slice.height))
      return { svg: new XMLSerializer().serializeToString(fragment), height: slice.height, startMeasureIndex: system.startMeasureIndex,
        measureCount: system.measures.length, heads: slice.top === top ? heads.map(p => ({ x: p.x, y: p.y - top })) : [] }
    })
  } finally {
    app.unmount()
    host.remove()
  }
}

function getLyricLineTops(svg: SVGSVGElement): number[] {
  const tops = new Map<number, number>()
  for (const text of svg.querySelectorAll<SVGTextElement>('.vf-score-lyrics text')) {
    const baseline = Number(text.getAttribute('y'))
    tops.set(baseline, Math.min(tops.get(baseline) ?? Infinity, text.getBBox().y))
  }
  return [...tops.values()].sort((a, b) => a - b)
}

function waitForLayout(host: HTMLElement): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (): void => {
      if (!host.querySelector('[data-layout-ready="true"]')) return
      clearTimeout(timer)
      observer.disconnect()
      resolve()
    }
    const observer = new MutationObserver(finish)
    const timer = setTimeout(() => {
      observer.disconnect()
      reject(new ScoreError('layout'))
    }, 15000)
    observer.observe(host, { attributes: true, subtree: true })
    finish()
  })
}
