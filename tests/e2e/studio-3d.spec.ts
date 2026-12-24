import { expect, test, type Page } from '../fixtures/site'

const COLUMNS = 32
const ROWS = 18

/** A small grey copy of the drawn room. WebGL does not keep its frame, so the picture comes from the screen, without the buttons over it. */
async function readRoom(page: Page): Promise<number[]> {
  const shot = await page.locator('.room-canvas').screenshot({
    style: 'body * { visibility: hidden !important } .room-canvas { visibility: visible !important }',
  })
  return page.evaluate(async ({ source, columns, rows }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + source
    await image.decode()
    const context = Object.assign(document.createElement('canvas'), { width: columns, height: rows }).getContext('2d')!
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, columns, rows)
    const { data } = context.getImageData(0, 0, columns, rows)
    return Array.from({ length: columns * rows }, (_, i) => (data[i * 4]! + data[i * 4 + 1]! + data[i * 4 + 2]!) / 3)
  }, { source: shot.toString('base64'), columns: COLUMNS, rows: ROWS })
}
/** From the darkest to the brightest place. An empty canvas has a single tone. */
function readContrast(room: number[]): number {
  return Math.max(...room) - Math.min(...room)
}
/** The average change of a place, from 0 to 255. */
function compareRooms(before: number[], after: number[]): number {
  return before.reduce((sum, tone, i) => sum + Math.abs(tone - after[i]!), 0) / before.length
}

test('test_studio_when_view_is_dragged_in_3d_then_draws_another_side_of_the_room', async ({ page }) => {
  // Arrange: a fixed hour gives the same daylight, and no piano samples are needed.
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://cdn.jsdelivr.net/**/*.mp3', route => route.abort())
  await page.goto('/studio/')
  await expect(page.locator('.piano-room.loaded')).toBeVisible({ timeout: 15_000 })
  await expect.poll(async () => readContrast(await readRoom(page))).toBeGreaterThan(60)
  const before = await readRoom(page)

  // Act: the right button turns the view wherever it is pressed, even on a part that can be moved.
  const canvas = (await page.locator('.room-canvas').boundingBox())!
  const middle = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 }
  await page.mouse.move(middle.x, middle.y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(middle.x - canvas.width / 10, middle.y, { steps: 5 })
  await page.mouse.up({ button: 'right' })

  // Assert: the music on the stand may still arrive, but it covers too little to change this much.
  await expect.poll(async () => compareRooms(before, await readRoom(page))).toBeGreaterThan(20)
  expect(readContrast(await readRoom(page))).toBeGreaterThan(60)
})
