import { expect, type Page } from '../fixtures/site'

export async function expectScoreLayout(page: Page): Promise<void> {
  await expect(page.locator('.vf-beam').first()).toBeVisible()
  await expect(page.locator('.vf-stavetie').first()).toBeVisible()

  const notationGeometry = await page.locator('.score-system svg').evaluateAll(svgs => svgs.map((svg) => {
    const height = Number(svg.getAttribute('height'))
    const stems = [...svg.querySelectorAll<SVGGElement>('.vf-stem')]
    const stemBoxes = stems.map(stem => stem.getBBox())

    return {
      verticalOverflow: stemBoxes.filter(box => box.y < 0 || box.y + box.height > height).length,
      oversizedStems: stemBoxes.filter(box => box.height > 120).length,
      maxStemHeight: Math.max(0, ...stemBoxes.map(box => box.height)),
    }
  }))
  expect(notationGeometry).toEqual(notationGeometry.map(system => ({
    ...system,
    verticalOverflow: 0,
    oversizedStems: 0,
  })))

  const barlineClearances = await page.locator('.score-system svg').evaluateAll(svgs => svgs.map((svg) => {
    const barlineXs = [...new Set([...svg.querySelectorAll<SVGGraphicsElement>('.vf-stavebarline')]
      .map(barline => barline.getBBox().x))]
      .sort((left, right) => left - right)
    const internalBarlineXs = barlineXs.slice(1, -1)
    const noteBoxes = [...svg.querySelectorAll<SVGGraphicsElement>('.vf-stavenote')]
      .map(note => note.getBBox())

    return internalBarlineXs.map(barlineX => Math.min(...noteBoxes.map((note) => {
      const noteRight = note.x + note.width
      if (noteRight <= barlineX) {
        return barlineX - noteRight
      }
      if (note.x >= barlineX) {
        return note.x - barlineX
      }
      return -Math.min(barlineX - note.x, noteRight - barlineX)
    })))
  }))
  for (const clearances of barlineClearances) {
    for (const clearance of clearances) {
      expect(clearance).toBeGreaterThanOrEqual(8)
    }
  }

  const contentLayers = await page.locator('.score-system svg').evaluateAll(svgs => svgs.map((svg) => {
    // A text box spans its font's whole line height; measure what the glyphs draw instead.
    const canvas = document.createElement('canvas').getContext('2d')!
    const getInk = (element: SVGGraphicsElement) => {
      const box = element.getBBox()
      if (!(element instanceof SVGTextElement)) return { top: box.y, bottom: box.y + box.height }
      const style = getComputedStyle(element)
      canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      const metrics = canvas.measureText(element.textContent ?? '')
      const baseline = Number(element.getAttribute('y'))
      return { top: baseline - metrics.actualBoundingBoxAscent, bottom: baseline + metrics.actualBoundingBoxDescent }
    }
    const getBox = (selector: string) => {
      const elements = [...svg.querySelectorAll(selector)].flatMap(group => [...group.querySelectorAll<SVGGraphicsElement>('*')])
        .filter(element => !element.childElementCount && element instanceof SVGGraphicsElement)
      if (elements.length === 0) {
        return null
      }
      const boxes = elements.map(getInk)
      const top = Math.min(...boxes.map(box => box.top))
      const bottom = Math.max(...boxes.map(box => box.bottom))
      return { top, bottom }
    }
    const notation = getBox('.vf-score-notation')
    const pedal = getBox('.vf-pedal-marking')
    const lyrics = getBox('.vf-score-lyrics')

    return {
      pedalGap: notation && pedal ? pedal.top - notation.bottom : null,
      lyricGap: lyrics ? lyrics.top - (pedal?.bottom ?? notation?.bottom ?? lyrics.top) : null,
    }
  }))
  expect(contentLayers.some(system => system.pedalGap !== null)).toBe(true)
  expect(contentLayers.some(system => system.lyricGap !== null)).toBe(true)
  for (const system of contentLayers) {
    if (system.pedalGap !== null) {
      expect(system.pedalGap).toBeGreaterThanOrEqual(8)
    }
    if (system.lyricGap !== null) {
      expect(system.lyricGap).toBeGreaterThanOrEqual(8)
    }
  }
}
