import { restoreJob } from './restoreJob'
import { expect, test, type Page } from '@playwright/test'
import { buildAudioScoreFixture, buildAudioWavFixture, readPianoFlac } from '../fixtures/audioScore'
import { pitchReviewCase } from '../fixtures/scoreReview'
import { reviewTranscription } from '../../shared/audio-transcription/scoreReview'

function buildEditorScore(): ReturnType<typeof buildAudioScoreFixture> {
  const result = buildAudioScoreFixture()
  result.version.measures[1]!.lyrics = [{ startBeat: 1, text: '我' }]
  result.version.keySignature = 'D'
  for (const bar of result.version.measures) {
    bar.staves[0]!.voices[0]!.events[0]!.notes = [{ pitch: 'D4' }, { pitch: 'F#4' }, { pitch: 'A4' }]
    bar.staves[1]!.voices[0]!.events[0]!.notes = [{ pitch: 'D3' }]
  }
  return result
}

async function openEditor(page: Page, result = buildEditorScore()): Promise<void> {
  const mock_sample = buildAudioWavFixture(1)
  await page.route('https://cdn.jsdelivr.net/**/*.mp3', route => route.fulfill({ contentType: 'audio/wav', body: mock_sample }))
  await page.route('**/piano.flac', route => route.fulfill({ contentType: 'audio/flac', body: readPianoFlac() }))
  await page.route('**/api/audio-scores/edit', route => route.fulfill({ json: { id: 'edit', status: 'succeeded', result, title: result.title } }))
  await restoreJob(page, 'edit')
  await page.getByRole('button', { name: 'Edit score' }).click()
}

async function saveAndReload(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit score', exact: true })).toBeVisible()
  await page.reload()
}

test('test_scoreEditor_when_transposed_then_saves_original_pitch_and_combined_draft', async ({ page }) => {
  // Arrange
  await openEditor(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Score key').click()
  await button('C major').click()
  // Act
  await button('C4, bar 1, beat 1').click()
  await page.keyboard.press('ArrowUp')
  await button('1 beat').click()
  await button('Finger 2').click()
  await page.screenshot({ path: test.info().outputPath('desktop.png') })
  await button('Left hand').click()
  await button('Undo').click()
  await button('Redo').click()
  await page.reload()
  // Assert
  await expect(button('D4, bar 1, beat 1')).toHaveAttribute('data-staff', 'bass')
  await saveAndReload(page)
  await button('Score key').click()
  await page.getByRole('button', { name: /D major/ }).click()
  await button('Edit score').click()
  await button('E4, bar 1, beat 1').click()
  await expect(button('1 beat')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('Finger 2')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Backspace')
  await expect(button('E4, bar 1, beat 1')).toHaveCount(0)
  await page.keyboard.press('Meta+z')
  await expect(button('E4, bar 1, beat 1')).toHaveCount(1)
})

test('test_scoreEditor_when_markings_edited_then_validates_chords_and_restores_score_and_shelf_title', async ({ page }) => {
  // Arrange
  await openEditor(page)
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  // Act & Assert
  await page.getByRole('heading', { name: 'Audio Fixture' }).click()
  await panel.getByLabel('Title').fill('Evening')
  await panel.getByLabel('Key signature').selectOption('F')
  await panel.getByLabel('Tempo marking').fill('92')
  await panel.getByLabel('Tempo marking').press('Enter')
  await page.getByLabel('Add chord in bar 1', { exact: true }).click()
  await panel.getByLabel('Chord name').fill('H5')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel.getByRole('alert')).toBeVisible()
  await panel.getByLabel('Chord name').fill('Bbmaj7/F')
  await panel.getByLabel('Chord name').press('Enter')
  const lastChord = page.getByLabel('Add chord in bar 12', { exact: true })
  await lastChord.scrollIntoViewIfNeeded()
  await lastChord.click({ position: { x: (await lastChord.boundingBox())!.width - 3, y: 15 } })
  await panel.getByLabel('Chord name').fill('F#m7b5/C#')
  await panel.getByLabel('Chord name').press('Enter')
  await page.getByLabel('Add pedal').first().click()
  await saveAndReload(page)
  await expect(page.getByRole('heading', { name: 'Evening' })).toBeVisible()
  await expect(page.locator('.score-marking')).toContainText('92')
  await expect(page.locator('.vf-pedal-marking')).toHaveCount(1)
  await expect(page.locator('.vf-score-notation').first()).toContainText('Bbmaj7/F')
  const end = page.locator('.vf-score-notation').last()
  await expect(end).toContainText('F#m7b5/C#')
  expect(await end.evaluate(group => group.getBoundingClientRect().right <= group.closest('svg')!.getBoundingClientRect().right + 1)).toBe(true)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('menuitem', { name: 'PDF' }).click()
  expect((await download).suggestedFilename()).toBe('Evening - Piano accompaniment.pdf')
  await page.getByRole('button', { name: 'Scores', exact: true }).click()
  await expect(page.getByText('Evening', { exact: true })).toBeVisible()
})

test('test_scoreEditor_when_touching_chord_then_selects_member_and_keeps_note_above_panel', async ({ browser }) => {
  // Arrange
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await openEditor(page)
  // Act
  await page.getByLabel('A4, bar 1, beat 1', { exact: true }).tap()
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  await panel.getByRole('button', { name: 'D4', exact: true }).tap()
  await panel.getByRole('button', { name: 'Raise note' }).tap()
  // Assert
  const selected = page.getByLabel('E4, bar 1, beat 1', { exact: true })
  await expect(panel.getByRole('button', { name: 'Pin panel' })).not.toBeVisible()
  await expect(selected).toBeInViewport()
  await expect.poll(async () => (await selected.boundingBox())!.y).toBeLessThan((await panel.boundingBox())!.y)
  await expect(panel.getByRole('button', { name: 'Finger 5' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: test.info().outputPath('phone.png') })
  await page.close()
})

test('test_scoreEditor_when_dragging_note_and_pedal_then_undo_and_cancel_restore_original', async ({ page }) => {
  // Arrange
  await openEditor(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function drag(name: string, dx: number, dy: number) {
    const target = button(name)
    await target.scrollIntoViewIfNeeded()
    const rect = (await target.boundingBox())!
    const x = rect.x + rect.width / 2
    const y = rect.y + rect.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 6 })
    await page.mouse.up()
  }
  // Act
  await button('Add treble note in bar 1').click()
  await drag('B4, bar 1, beat 3', 0, -10)
  await expect(button('D5, bar 1, beat 3')).toHaveAttribute('aria-pressed', 'true')
  await button('Done').click()
  await button('Add pedal').first().click()
  const segment = button('Pedal 1')
  const width = (await segment.boundingBox())!.width
  await drag('Pedal end', 45, 0)
  // Assert
  await expect.poll(async () => (await segment.boundingBox())!.width).toBeGreaterThan(width)
  await page.keyboard.press('Delete')
  await expect(segment).toHaveCount(0)
  await button('Undo').click()
  await expect(segment).toBeVisible()
  await button('Cancel').click()
  await button('Discard').click()
  await button('Edit score').click()
  await expect(button('D5, bar 1, beat 3')).toHaveCount(0)
  await expect(segment).toHaveCount(0)
})

test('test_scoreEditor_when_title_invalid_then_valid_tempo_cannot_bypass_validation', async ({ page }) => {
  // Arrange
  await openEditor(page)
  await page.getByRole('heading', { name: 'Audio Fixture' }).click()
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  // Act
  await panel.getByLabel('Title').fill(' ')
  await panel.getByLabel('Tempo marking').fill('95')
  await panel.getByLabel('Tempo marking').press('Enter')
  // Assert
  await expect(panel.getByRole('alert')).toContainText('Enter a title')
  await panel.getByLabel('Title').fill('Fixed')
  await panel.getByLabel('Title').press('Enter')
  await expect(page.locator('.score-marking')).toContainText('95')
  await expect(page.getByRole('heading', { name: 'Fixed' })).toBeVisible()
})

test('test_scoreEditor_when_previewing_pitches_then_loads_only_selected_notes_and_reuses_samples', async ({ page }) => {
  // Arrange
  const samples: string[] = []
  page.on('request', request => {
    if (request.url().endsWith('.mp3')) samples.push(request.url().split('/').at(-1)!)
  })
  await openEditor(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  // Act
  await button('D4, bar 1, beat 1').click()
  await button('Raise note').click()
  await button('Lower note').click()
  // Assert
  await expect.poll(() => samples).toContain('E4.mp3')
  expect(samples).toEqual(['D4.mp3', 'E4.mp3'])
  await button('Play').click()
  await expect(button('Pause')).toBeVisible()
  await button('Raise note').click()
  await expect(button('Pause')).toBeVisible()
  expect(samples.filter(name => name === 'D4.mp3')).toHaveLength(1)
  await expect(page.locator('.playback-error')).toHaveCount(0)
})

test('test_scoreEditor_when_editing_multiple_bars_then_hints_appear_once_and_practice_speed_survives_discard', async ({ page }) => {
  // Arrange
  await openEditor(page)
  const rows = page.locator('.system-row')
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  const practice = page.getByLabel('Playback BPM')
  const marking = page.locator('.score-marking')
  // Act & Assert
  await expect(marking).toHaveText('♩ = 120')
  await expect(rows.first().getByLabel('Add chord in bar 2', { exact: true })).toBeVisible()
  for (const row of await rows.all()) {
    await expect(row.getByText('＋ Chord', { exact: true })).toHaveCount(1)
    await expect(row.getByText('Ped.', { exact: true })).toHaveCount(1)
  }
  const firstBar = (await page.getByLabel('Add chord in bar 1', { exact: true }).boundingBox())!
  await page.mouse.click(firstBar.x + firstBar.width + 2, firstBar.y + firstBar.height / 2)
  await panel.getByLabel('Chord name').fill('Bb/D')
  await panel.getByLabel('Chord name').press('Enter')
  await expect(rows.first().getByRole('button', { name: 'Bb/D' })).toBeVisible()
  await page.getByLabel('Edit key signature').click()
  await expect(panel.getByLabel('Key signature')).toHaveValue('D')
  await panel.getByRole('button', { name: 'Done' }).click()
  await practice.fill('80')
  await marking.getByRole('button').click()
  await panel.getByLabel('Tempo marking').fill('110')
  await panel.getByLabel('Tempo marking').press('Enter')
  await expect(marking).toHaveText('♩ = 110')
  await expect(practice).toHaveValue('80')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(marking).toHaveText('♩ = 120')
  await expect(practice).toHaveValue('80')
})

test('test_scoreEditor_when_selecting_note_then_panel_is_adjacent_and_controls_are_grouped', async ({ page }) => {
  // Arrange
  await page.setViewportSize({ width: 1280, height: 820 })
  await openEditor(page)
  const note = page.getByLabel('D4, bar 1, beat 1', { exact: true })
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  // Act
  await note.click()
  // Assert
  await expect(panel).toContainText('Bar 1 · Beat 1')
  const anchor = (await note.boundingBox())!
  const box = (await panel.boundingBox())!
  expect(box.x - anchor.x - anchor.width).toBeCloseTo(16, 0)
  expect(box.y).toBeLessThan(anchor.y)
  expect(box.y + box.height).toBeGreaterThan(anchor.y)
  await expect(panel.getByRole('group', { name: 'Pitch', exact: true }).getByRole('button')).toHaveCount(2)
  await expect(panel.getByRole('group', { name: 'Accidental' }).getByRole('button')).toHaveCount(3)
  const lengths = panel.getByRole('group', { name: 'Length' }).getByRole('button')
  await expect(lengths).toHaveCount(8)
  const tops = await lengths.evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().top))
  expect(tops).toEqual([...Array(4).fill(tops[0]), ...Array(4).fill(tops[4])])
  expect(tops[4]!).toBeGreaterThan(tops[0]!)
  const background = (name: string) => page.getByRole('button', { name, exact: true }).evaluate(el => getComputedStyle(el).backgroundColor)
  const save = await background('Save')
  for (const name of ['Play', 'Done', 'Right hand', '4 beats']) expect(await background(name)).not.toBe(save)
  await page.screenshot({ path: test.info().outputPath('light.png') })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: test.info().outputPath('dark.png') })
})

test('test_scoreEditor_when_new_note_is_shortened_then_next_note_uses_last_chosen_length', async ({ page }) => {
  // Arrange
  await openEditor(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Add treble note in bar 1').click()
  await expect(button('1 beat')).toHaveAttribute('aria-pressed', 'true')
  await button('2 beats').click()
  await button('Done').click()
  // Act
  const zone = button('Add treble note in bar 2')
  await zone.click({ position: { x: (await zone.boundingBox())!.width - 3, y: 50 } })
  await expect(button('0.25 beats')).toHaveAttribute('aria-pressed', 'true')
  await button('Done').click()
  await button('Add treble note in bar 3').click()
  // Assert
  await expect(button('2 beats')).toHaveAttribute('aria-pressed', 'true')
})

test('test_scoreEditor_when_selecting_tied_continuation_then_anchors_and_replays_clicked_bar_while_editing_whole_note', async ({ page }) => {
  // Arrange
  const score = buildEditorScore()
  score.version.measures[0]!.staves[0]!.voices[0]!.events = [
    { startBeat: 1, durationBeats: 3, notes: [] },
    { startBeat: 4, durationBeats: 0.75, notes: [] },
    { startBeat: 4.75, durationBeats: 0.25, notes: [{ pitch: 'D4', tieToNext: true }] },
  ]
  score.version.measures[1]!.staves[0]!.voices[0]!.events[0]!.notes[0]!.tieFromPrevious = true
  await openEditor(page, score)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  const continuation = button('D4, bar 2, beat 1')
  // Act & Assert
  await continuation.click()
  await expect(panel).toContainText('Bar 2 · Beat 1')
  await expect(button('Replay bar 2')).toBeVisible()
  const head = (await continuation.boundingBox())!
  expect((await panel.boundingBox())!.x - head.x - head.width).toBeCloseTo(16, 0)
  await expect(panel.getByRole('group', { name: 'Notes' })).toContainText('A4')
  await panel.getByRole('button', { name: 'A4', exact: true }).click()
  await panel.getByRole('button', { name: 'D4', exact: true }).click()
  await expect(panel).toContainText('Bar 2 · Beat 1')
  await button('Raise note').click()
  await expect(button('E4, bar 1, beat 4.75')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('E4, bar 2, beat 1')).toHaveAttribute('aria-pressed', 'true')
  await button('Replay bar 2').click()
  await expect(page.locator('.elapsed')).toHaveText('00:02')
  await button('Replay bar 2').click()
  await button('0.25 beats').click()
  await expect(button('E4, bar 2, beat 1')).toHaveCount(0)
  await expect(panel).toContainText('Bar 1 · Beat 4¾')
  await expect(button('Replay bar 1')).toBeVisible()
})

test('test_scoreEditor_when_panel_dragged_then_stays_until_another_note_is_selected', async ({ page }) => {
  // Arrange
  await openEditor(page)
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  const stage = page.locator('[data-workspace-scroll]')
  const point = () => panel.evaluate(el => [el.getBoundingClientRect().x, el.getBoundingClientRect().y])
  await page.getByLabel('D4, bar 1, beat 1', { exact: true }).click()
  const box = (await panel.boundingBox())!
  // Act: drag from the side padding, away from the title bar.
  const x = box.x + 6
  const y = box.y + box.height / 2
  await page.mouse.click(x, y)
  await expect(panel).toHaveAttribute('data-side', 'right')
  await page.mouse.down()
  await page.mouse.move(x + 4, y)
  expect(await point()).toEqual([box.x, box.y])
  await expect(panel).toHaveAttribute('data-side', 'right')
  await page.mouse.move(x + 5, y)
  await expect.poll(point).toEqual([box.x + 5, box.y])
  await page.mouse.move(x + 6, y)
  await expect.poll(point).toEqual([box.x + 6, box.y])
  await page.mouse.move(x + 240, y - 24, { steps: 4 })
  await page.mouse.up()
  // Assert
  const moved = [box.x + 240, box.y - 24]
  await expect.poll(point).toEqual(moved)
  await stage.evaluate(el => el.scrollTop += 65)
  await panel.getByRole('button', { name: 'Finger 2' }).click()
  await expect(panel.getByRole('button', { name: 'Finger 2' })).toHaveAttribute('aria-pressed', 'true')
  expect(await point()).toEqual(moved)
  await page.getByLabel('D4, bar 1, beat 1', { exact: true }).click()
  await expect(panel).toHaveText(/D4/)
  expect(await point()).toEqual(moved)
  await page.getByLabel('A4, bar 1, beat 1', { exact: true }).click()
  await expect.poll(point).not.toEqual(moved)
})

test('test_scoreEditor_when_pinned_then_survives_reopen_until_unpin_or_exit', async ({ page }) => {
  // Arrange
  await openEditor(page)
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const pin = button('Pin panel')
  const position = () => panel.evaluate(el => [el.getBoundingClientRect().x, el.getBoundingClientRect().y])
  await button('D4, bar 1, beat 1').click()
  await expect(pin).toBeVisible()
  // Act & Assert
  await pin.click()
  const pinned = await position()
  await button('Done').click()
  await expect(panel).not.toBeVisible()
  await button('D4, bar 4, beat 1').click()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  expect(await position()).toEqual(pinned)
  await button('Finger 3').click()
  await button('Cancel').click()
  await button('Keep Editing').click()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await pin.click()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  expect(await position()).toEqual(pinned)
  await button('A4, bar 4, beat 1').click()
  await expect.poll(position).not.toEqual(pinned)
  await pin.click()
  await button('Cancel').click()
  await button('Discard').click()
  await button('Edit score').click()
  await button('D4, bar 1, beat 1').click()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
})

test('test_scoreEditor_when_dragging_pinned_panel_on_tablet_then_reopen_keeps_position_and_resize_clamps_it', async ({ browser }) => {
  // Arrange
  const page = await browser.newPage({ viewport: { width: 1024, height: 860 }, hasTouch: true })
  await openEditor(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const panel = page.getByRole('dialog', { name: 'Score editor' })
  await button('A4, bar 1, beat 1').tap()
  await button('D4').tap()
  await button('Pin panel').tap()
  const box = (await panel.boundingBox())!
  // Act: native touch events exercise the browser's decision to scroll or keep dragging.
  const session = await page.context().newCDPSession(page)
  const point = (dx: number) => ({ x: box.x + 6 + dx, y: box.y + box.height / 2 })
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] })
  for (const dx of [60, 240]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(dx)] })
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  // Assert
  await expect.poll(async () => (await panel.boundingBox())!.x).toBeCloseTo(box.x + 240, 0)
  await button('Close editor').tap()
  await button('D4, bar 1, beat 1').tap()
  await button('F♯4').tap()
  await expect(button('Pin panel')).toHaveAttribute('aria-pressed', 'true')
  expect((await panel.boundingBox())!.x).toBeCloseTo(box.x + 240, 0)
  await page.setViewportSize({ width: 720, height: 860 })
  await expect.poll(async () => (await panel.boundingBox())!.x + box.width).toBeLessThanOrEqual(710)
  expect((await panel.boundingBox())!.y).toBe(box.y)
  await page.close()
})

test('test_scoreEditor_when_lyric_tools_extend_below_viewport_then_same_line_playback_keeps_scroll', async ({ page }) => {
  // Arrange: the staff and lyric fit, but opening the half-beat controls makes the row taller.
  await page.setViewportSize({ width: 1280, height: 780 })
  await openEditor(page)
  const stage = page.locator('[data-workspace-scroll]')
  const word = page.getByRole('textbox', { name: 'Lyrics for bar 2, beat 1', exact: true })
  const scroll = () => stage.evaluate(el => el.scrollTop)
  const before = await scroll()
  // Act & Assert
  await word.click()
  await expect(word).toBeFocused()
  expect(await scroll()).toBe(before)
  await word.press('Escape')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await word.click()
  await expect(page.locator('.elapsed')).toHaveText('00:03')
  await expect(word).toBeFocused()
  expect(await scroll()).toBe(before)
})

function buildReviewScore(): ReturnType<typeof buildEditorScore> {
  const result = buildEditorScore()
  result.version.measures[0]!.staves[0]!.voices[0]!.events[0]!.notes.push({ pitch: 'G#4' })
  result.version.pedalIntervals = [{ startBeatOffset: 38, endBeatOffset: 41 }]
  result.version.suggestions = [
    { kind: 'pitch', id: 'a', at: 0, pitch: 'G#4', staff: 'treble', chord: 'D', candidates: ['G4'] },
    { kind: 'repeat', id: 'b', at: 4, pitch: 'D4', staff: 'treble' },
    { kind: 'pedal', id: 'c', at: 40, start: 38, end: 41, chord: 'Em' },
  ]
  return result
}

test('test_scoreReview_when_transposed_and_resolved_then_undo_redo_and_save_keep_decisions', async ({ page }) => {
  // Arrange
  await openEditor(page, buildReviewScore())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Score key').click()
  await button('C major').click()
  // Act & Assert
  await button('Next suggestion').click()
  await expect(page.getByRole('dialog')).toContainText('C chord')
  await expect(page.getByRole('group', { name: 'Review suggestions' })).toContainText('1 / 3')
  await page.screenshot({ path: test.info().outputPath('review-pitch.png') })
  await button('Preview F4').click()
  await expect(button('Undo')).toBeDisabled()
  await button('Change to F4').click()
  await expect(button('F4, bar 1, beat 1')).toBeVisible()
  await button('Undo').click()
  await expect(page.locator('.head.suggested')).toHaveCount(2)
  await button('Redo').click()
  await button('Next suggestion').click()
  await button('Skip').click()
  await expect(page.getByRole('dialog')).toContainText('Dm')
  await expect(page.locator('.segment.chosen .suggested')).toBeInViewport()
  await button('Lift pedal').click()
  await expect(button('Next suggestion')).toHaveCount(0)
  await saveAndReload(page)
  await button('Edit score').click()
  await expect(button('Next suggestion')).toHaveCount(0)
  await button('Score key').click()
  await page.getByRole('button', { name: /D major/ }).click()
  await expect(button('G4, bar 1, beat 1')).toBeVisible()
})

test('test_scoreReview_when_touching_marker_then_can_merge_or_keep_and_discard', async ({ browser }) => {
  // Arrange
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await openEditor(page, buildReviewScore())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  // Act & Assert
  await button('D4, bar 2, beat 1').tap()
  await page.getByRole('group', { name: 'Notes' }).getByRole('button', { name: 'D4' }).tap()
  await expect(button('Merge with previous')).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath('review-repeat.png') })
  await button('Merge with previous').tap()
  await expect(page.locator('.head.suggested')).toHaveCount(1)
  await button('Undo').tap()
  await button('Previous suggestion').tap()
  await expect(page.locator('.segment.chosen')).toBeInViewport()
  await button('Keep').tap()
  await button('Cancel').tap()
  await button('Discard').tap()
  await expect(page.locator('.suggested')).toHaveCount(0)
  await button('Edit score').tap()
  await expect(page.locator('.suggested')).toHaveCount(3)
  await page.close()
})

test('test_scoreReview_when_strong_pitch_and_pedal_suggestions_then_applies_only_user_choices', async ({ page }) => {
  // Arrange
  const { version, input, timeline, energy } = pitchReviewCase()
  const reviewed = reviewTranscription(version, input, timeline, energy, [])
  await openEditor(page, { version: reviewed, tempo: input.bpm, title: 'Review' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const pedal = button('Pedal start')
  const suggestion = page.getByRole('region', { name: 'Suggestion' })
  const pedalX = async () => (await pedal.boundingBox())!.x

  // Act & Assert
  await expect(button('F#4, bar 1, beat 2.25')).toBeVisible()
  await expect(pedal).toBeVisible()
  const initialX = await pedalX()
  await button('Next suggestion').click()
  await button('Keep').click()
  await button('Next suggestion').click()
  await button('Preview G4').click()
  await expect(suggestion).toHaveCSS('border-bottom-width', '1px')
  await expect(button('F#4, bar 1, beat 2.25')).toBeVisible()
  await button('Change to G4').click()
  await expect(button('G4, bar 1, beat 2.25')).toBeVisible()
  await button('Next suggestion').click()
  await expect(button('Delay pedal')).toBeVisible()
  await expect(suggestion).toHaveCSS('border-bottom-width', '0px')
  await expect(page.getByRole('dialog').locator('footer')).toHaveCSS('border-top-width', '1px')
  expect(await pedalX()).toBeCloseTo(initialX)
  await button('Delay pedal').click()
  await expect.poll(pedalX).toBeGreaterThan(initialX)
  await button('Undo').click()
  await expect.poll(pedalX).toBeCloseTo(initialX)
  await button('Next suggestion').click()
  await button('Keep').click()
  await saveAndReload(page)
  await button('Edit score').click()
  await expect(button('F#4, bar 1, beat 1')).toBeVisible()
  await expect(button('G4, bar 1, beat 2.25')).toBeVisible()
  await expect(button('Next suggestion')).toHaveCount(0)
  expect(await pedalX()).toBeCloseTo(initialX)
})
