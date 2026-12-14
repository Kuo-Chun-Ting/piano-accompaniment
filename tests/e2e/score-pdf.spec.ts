import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { buildAudioScoreFixture, readPianoFlac } from '../fixtures/audioScore'
import { buildScoreSystems } from '../../shared/ui/scoreSystems'

test('test_scorePdf_when_downloaded_then_exports_all_measures_without_changing_screen_layout', async ({ page }, testInfo) => {
  // Arrange
  const result = buildAudioScoreFixture()
  result.title = '安靜 / PDF test'
  const longLyric = '很長的中文歌詞與 English lyrics that must stay inside the printed measure without clipping at the right margin for'
  const continuation = '副歌'.repeat(450)
  result.version.measures.at(-1)!.lyrics = [{ startBeat: 4.5, text: continuation }]
  const firstMeasure = result.version.measures[0]!
  firstMeasure.lyrics = [{ startBeat: 2, text: longLyric }, { startBeat: 2.5, text: 'ever after', wordLink: '' }]
  result.version.measures[1]!.lyrics = [{ startBeat: 1, text: 'ward', wordLink: '' }]
  firstMeasure.staves[0]!.voices[0]!.events = [
    { startBeat: 1, durationBeats: 1, notes: [{ pitch: 'C4' }] },
    { startBeat: 2, durationBeats: 3, notes: [{ pitch: 'D4' }] },
  ]
  await page.addInitScript(() => {
    sessionStorage.setItem('audio-score-job', 'pdf')
    const original = URL.createObjectURL.bind(URL)
    const exports: Promise<string>[] = []
    Object.assign(window, { exportedSystems: exports })
    URL.createObjectURL = blob => {
      if (blob instanceof Blob && blob.type.startsWith('image/svg+xml')) exports.push(blob.text())
      return original(blob)
    }
  })
  await page.route('**/api/audio-scores/pdf', route => route.fulfill({ json: {
    id: 'pdf', title: result.title, status: 'succeeded', stage: 'build-score', result,
  } }))
  await page.route('**/piano.flac', route => route.fulfill({ contentType: 'audio/flac', body: readPianoFlac() }))
  await page.goto('/')
  await expect(page.locator('.score-system[data-layout-ready=true]')).toHaveCount(buildScoreSystems(result.version.measures).length)
  const key = page.getByRole('button', { name: 'Score key' })
  await page.setViewportSize({ width: 320, height: 700 })
  await key.click()
  const menu = page.getByRole('group', { name: 'Transpose score' })
  const bounds = (await menu.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
  await key.press('Escape')
  await expect(menu).toBeHidden()
  await page.setViewportSize({ width: 1280, height: 720 })
  await key.focus()
  await key.press('Enter')
  await page.getByRole('button', { name: 'G major', exact: true }).press('Enter')
  await expect(key).toContainText('G major')
  await expect(key).toBeFocused()
  // Bravura's sharp glyph appears in the new one-sharp key signature.
  await expect(page.locator('.score-system svg').first()).toContainText('')
  const screen = await page.locator('.score-sheet').boundingBox()
  // The shelf preview is drawn from the same SVGs; collect only what the export draws.
  await expect.poll(() => page.evaluate(() => new Promise<boolean>(resolve => {
    const opening = indexedDB.open('piano-accompaniment')
    opening.onsuccess = () => {
      const request = opening.result.transaction('documents').objectStore('documents').get('pdf')
      request.onsuccess = () => resolve(Boolean(request.result?.thumbnail))
    }
  }))).toBe(true)
  await page.evaluate(() => { (window as unknown as { exportedSystems: Promise<string>[] }).exportedSystems.length = 0 })
  // Act
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('menuitem', { name: 'PDF' }).click()
  const download = await downloading
  const output = testInfo.outputPath('score.pdf')
  await download.saveAs(output)
  // Assert
  expect(download.suggestedFilename()).toBe('安靜 _ PDF test - Piano accompaniment.pdf')
  const bytes = await readFile(output)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  expect(bytes.length).toBeGreaterThan(10000)
  const systems = await page.evaluate(() => Promise.all((window as unknown as { exportedSystems: Promise<string>[] }).exportedSystems))
  expect(systems.length).toBeGreaterThan(buildScoreSystems(result.version.measures, 3).length)
  for (const svg of systems) {
    expect(svg).toContain('data:font/woff2')
    if (svg.includes('vf-score-notation')) expect(svg).toContain('')
  }
  const printedContinuation = await page.evaluate(images => images.map(image => {
    const svg = new DOMParser().parseFromString(image, 'image/svg+xml')
    return svg.querySelector('.vf-lyric-cue[data-measure-index="11"]')?.textContent ?? ''
  }).join(''), systems)
  expect(printedContinuation).toBe(continuation)
  const layouts = await page.evaluate(firstPrintedSystem => {
    const holder = document.createElement('div')
    holder.innerHTML = firstPrintedSystem
    document.body.append(holder)
    try {
      return [document.querySelector('.score-sheet svg')!, holder.querySelector('svg')!].map(svg => {
        const cues = [...svg.querySelectorAll('.vf-lyric-cue')]
        const first = [...cues[0]!.querySelectorAll<SVGTextElement>('text')]
        const second = cues[1]!.querySelector<SVGTextElement>('text')!.getBBox()
        const hyphens = [...svg.querySelectorAll<SVGTextElement>('.vf-lyric-hyphen text')]
        const lastLine = first.at(-1)!.getBBox()
        const inner = hyphens[0]!.getBBox()
        const outgoing = hyphens[1]!.getBBox()
        const notes = svg.querySelectorAll('.vf-stavenote')
        const attack = Number(notes[1]!.querySelector('.vf-notehead text')!.getAttribute('x'))
        return {
          lines: first.map(line => line.textContent),
          anchorErrors: first.map(line => Math.abs(Number(line.getAttribute('x')) - attack)),
          clearance: Math.min(...first.map(line => {
            const bounds = line.getBBox()
            return second.x - (bounds.x + bounds.width)
          })),
          nextLyric: cues[1]!.textContent,
          hyphens: hyphens.map(mark => mark.textContent),
          leftGap: inner.x - lastLine.x - lastLine.width,
          rightGap: second.x - inner.x - inner.width,
          outgoingGap: outgoing.x - second.x - second.width,
        }
      })
    } finally {
      holder.remove()
    }
  }, systems[0]!)
  for (const layout of layouts) {
    expect(layout.lines.length).toBeGreaterThan(1)
    expect(layout.lines.join('').replace(/\s/g, '')).toBe(longLyric.replace(/\s/g, ''))
    expect(Math.max(...layout.anchorErrors)).toBeLessThan(2)
    expect(layout.clearance).toBeGreaterThanOrEqual(0)
    expect(layout.nextLyric).toBe('ever after')
    expect(layout.hyphens).toEqual(['-', '-'])
    expect(layout.leftGap).toBeGreaterThan(0)
    expect(layout.rightGap).toBeGreaterThan(0)
    expect(Math.abs(layout.leftGap - layout.rightGap)).toBeLessThan(2)
    expect(layout.outgoingGap).toBeGreaterThan(0)
    expect(layout.outgoingGap).toBeLessThanOrEqual(5)
  }
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled()
  expect(await page.locator('.score-sheet').boundingBox()).toEqual(screen)
  expect(await page.locator('[style*="-20000px"]').count()).toBe(0)
})
