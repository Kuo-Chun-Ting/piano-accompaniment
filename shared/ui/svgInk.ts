export type SvgInkBounds = { top: number; bottom: number }

let measuringContext: CanvasRenderingContext2D | null | undefined

/**
 * Vertical extent of what an SVG subtree draws. getBBox() gives text its font's whole line box,
 * which for the music font is far taller than a note or flag, so text uses the glyph's own ink.
 */
export function getSvgInkBounds(root: Element): SvgInkBounds | null {
  let bounds: SvgInkBounds | null = null
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (element.childElementCount || !(element instanceof SVGGraphicsElement) || typeof element.getBBox !== 'function') continue
    const box = element.getBBox()
    if (!box.width && !box.height) continue
    const ink = element instanceof SVGTextElement ? getTextInk(element, box) : { top: box.y, bottom: box.y + box.height }
    bounds = bounds
      ? { top: Math.min(bounds.top, ink.top), bottom: Math.max(bounds.bottom, ink.bottom) }
      : ink
  }
  return bounds
}

function getTextInk(text: SVGTextElement, box: DOMRect): SvgInkBounds {
  measuringContext ??= document.createElement('canvas').getContext('2d')
  const baseline = Number(text.getAttribute('y'))
  if (!measuringContext || !Number.isFinite(baseline)) return { top: box.y, bottom: box.y + box.height }
  const style = getComputedStyle(text)
  measuringContext.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  const metrics = measuringContext.measureText(text.textContent ?? '')
  return { top: baseline - metrics.actualBoundingBoxAscent, bottom: baseline + metrics.actualBoundingBoxDescent }
}
