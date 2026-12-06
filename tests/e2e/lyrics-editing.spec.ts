import { expect, test } from '@playwright/test'
import { buildAudioScoreFixture } from '../fixtures/audioScore'
import type { ScoreLyricCue } from '../../shared/arrangement/types'

test('test_lyrics_when_edited_then_retries_save_and_reopens_the_same_score', async ({ page }) => {
  const result = buildAudioScoreFixture()
  result.version.measures[0]!.lyrics = [{startBeat: 1, text: '我想陪你'}]
  let revision = 0
  let failFirstSave = true
  await page.route('**/api/audio-scores/lyric-test', route => route.fulfill({ json: {
    id: 'lyric-test', status: 'succeeded', title: result.title, result, lyricsRevision: revision,
  } }))
  await page.route('**/api/audio-scores/lyric-test/lyrics', route => {
    if (failFirstSave) {
      failFirstSave = false
      return route.fulfill({status: 503, json: {message: 'Could not save lyrics. Try again.'}})
    }
    const body = route.request().postDataJSON() as {lyrics: ScoreLyricCue[][], revision: number}
    expect(body.revision).toBe(0)
    for (const [i, measure] of result.version.measures.entries()) measure.lyrics = body.lyrics[i]!
    return route.fulfill({json: {revision: ++revision}})
  })

  await page.goto('/?score=lyric-test')
  await page.getByRole('button', {name: 'Edit lyrics', exact: true}).click()
  const count = page.getByRole('button', {name: 'Bar 1, beat 1.5', exact: true})
  await count.click()
  const field = page.getByRole('textbox', {name: 'Lyrics for bar 1, beat 1.5', exact: true})
  await field.fill('走過')
  // Clicking Save directly must include the text that still has keyboard focus.
  await page.getByRole('button', {name: 'Save lyrics'}).click()
  await expect(page.getByRole('alert')).toContainText('Could not save')
  await expect(field).toHaveText('走過')
  await page.getByRole('button', {name: 'Save lyrics'}).click()
  await expect(count).toHaveCount(0)
  const sung = page.locator('.vf-lyric-cue[data-measure-index="0"][data-beat="1.5"]')
  await expect(sung).toContainText('走過')
  await page.reload()
  await expect(sung).toContainText('走過')
  await page.getByRole('button', {name: 'Edit lyrics', exact: true}).click()
  await count.click()
  await field.fill('暫時')
  const cancel = page.getByRole('button', {name: 'Cancel', exact: true})
  page.once('dialog', dialog => dialog.dismiss())
  await cancel.click()
  await expect(field).toHaveText('暫時')
  page.once('dialog', dialog => dialog.accept())
  await cancel.click()
  await expect(sung).toContainText('走過')
  expect(revision).toBe(1)
})

test('long lyrics reflow after leaving the field and undo restores the original row', async ({ page }) => {
  const result = buildAudioScoreFixture()
  await page.route('**/api/audio-scores/reflow', route => route.fulfill({json: {
    id: 'reflow', status: 'succeeded', title: result.title, result,
  }}))
  await page.goto('/?score=reflow')
  await page.getByRole('button', {name:'Edit lyrics',exact:true}).click()
  const beat = page.getByRole('button', {name:'Bar 2, beat 4.5',exact:true})
  await beat.click()
  const field = page.getByRole('textbox', {name:'Lyrics for bar 2, beat 4.5'})
  const row = page.locator('.system-row').filter({has:beat})
  const marks = row.locator('.lyric-count')
  const initial = await marks.count()
  await field.fill('We could leave the lights on tonight')
  await expect(marks).toHaveCount(initial)
  await field.press('Enter')
  await expect(marks).toHaveCount(8)
  await page.getByRole('button', {name:'Undo lyric edit'}).click()
  await expect(marks).toHaveCount(initial)
})

test('dragging beats across a score line links three syllables and reopens them for unlinking', async ({page}) => {
  const result = buildAudioScoreFixture()
  result.version.measures[3]!.lyrics = [{startBeat: 4.5, text: 'I for'}]
  result.version.measures[4]!.lyrics = [{startBeat: 1, text: 'ev'}, {startBeat: 1.5, text: 'er sing'}]
  let revision = 0
  await page.route('**/api/audio-scores/linked-test', route => route.fulfill({json: {
    id: 'linked-test', status: 'succeeded', title: result.title, result, lyricsRevision: revision,
  }}))
  await page.route('**/api/audio-scores/linked-test/lyrics', route => {
    const {lyrics} = route.request().postDataJSON() as {lyrics: ScoreLyricCue[][]}
    for (const [i, measure] of result.version.measures.entries()) measure.lyrics = lyrics[i]!
    return route.fulfill({json: {revision: ++revision}})
  })
  const edit = page.getByRole('button', {name:'Edit lyrics',exact:true})
  const dragBeats = async () => {
    const first = page.getByRole('button', {name:'Bar 4, beat 4.5',exact:true})
    const last = page.getByRole('button', {name:'Bar 5, beat 1.5',exact:true})
    await first.scrollIntoViewIfNeeded()
    const a = (await first.boundingBox())!
    await page.mouse.move(a.x+a.width/2, a.y+a.height/2)
    await page.mouse.down()
    await last.scrollIntoViewIfNeeded()
    const b = (await last.boundingBox())!
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:10})
    await page.mouse.up()
  }
  await page.goto('/?score=linked-test')
  await edit.click()
  await dragBeats()
  const join = page.getByRole('button',{name:'Link syllables',exact:true})
  const unlink = page.getByRole('button',{name:'Unlink syllables',exact:true})
  await expect(unlink).toBeDisabled()
  await join.click()
  await page.getByRole('button',{name:'Save lyrics'}).click()
  await expect(edit).toBeVisible()
  expect(result.version.measures[4]!.lyrics.map(cue => cue.wordLink)).toEqual(['', ''])
  await page.reload()
  await edit.click()
  await dragBeats()
  await unlink.click()
  await page.getByRole('button',{name:'Save lyrics'}).click()
  await expect(edit).toBeVisible()
  expect(result.version.measures[4]!.lyrics.map(cue => cue.wordLink)).toEqual([undefined, undefined])
})

test('undoing a move across a score line restores the selected syllable and leaves no changes to discard', async ({page}) => {
  const result = buildAudioScoreFixture()
  result.version.measures[3]!.lyrics = [{startBeat: 4.5, text:'我想'}]
  await page.route('**/api/audio-scores/move-focus', route => route.fulfill({json:{
    id:'move-focus', status:'succeeded', title:result.title, result,
  }}))
  await page.goto('/?score=move-focus')
  const edit = page.getByRole('button',{name:'Edit lyrics',exact:true})
  await edit.click()
  const source = page.getByRole('textbox',{name:'Lyrics for bar 4, beat 4.5',exact:true})
  await source.click()
  await source.press('End')
  await source.press('Shift+ArrowLeft')
  const target = page.getByRole('textbox',{name:'Lyrics for bar 5, beat 1',exact:true})
  await page.getByRole('button',{name:'Move half a beat later'}).click()
  await expect(target).toBeFocused()
  await page.getByRole('button',{name:'Undo lyric edit'}).click()
  await expect(source).toBeFocused()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('想')
  await page.getByRole('button',{name:'Redo lyric edit'}).click()
  await expect(target).toBeFocused()
  await page.getByRole('button',{name:'Undo lyric edit'}).click()
  const dialogs: string[] = []
  page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss() })
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  await expect(edit).toBeVisible()
  expect(dialogs).toEqual([])
})

test('reflowing an earlier bar keeps a previous syllable move from reclaiming focus', async ({page}) => {
  const result = buildAudioScoreFixture()
  result.version.measures[5]!.lyrics = [{startBeat: 1, text: 'sometimes'}]
  await page.route('**/api/audio-scores/reflow-focus', route => route.fulfill({json: {
    id: 'reflow-focus', status: 'succeeded', title: result.title, result,
  }}))
  await page.goto('/?score=reflow-focus')
  await page.getByRole('button', {name: 'Edit lyrics', exact: true}).click()
  const source = page.getByRole('textbox', {name: 'Lyrics for bar 6, beat 1', exact: true})
  await source.click()
  await source.press('End')
  for (let i = 0; i < 'times'.length; i++) await source.press('Shift+ArrowLeft')
  await page.getByRole('button', {name: 'Move half a beat later'}).click()
  const moved = page.getByRole('textbox', {name: 'Lyrics for bar 6, beat 1.5', exact: true})
  await expect(moved).toBeFocused()
  await page.getByRole('button', {name: 'Bar 1, beat 4.5', exact: true}).click()
  const earlier = page.getByRole('textbox', {name: 'Lyrics for bar 1, beat 4.5', exact: true})
  await earlier.fill('We could leave the lights on tonight')
  await earlier.press('Enter')
  const firstRow = page.locator('.system-row').first()
  await expect(firstRow.locator('.lyric-count')).toHaveCount(8)
  await expect(moved).not.toBeFocused()
})

test('clicking an empty beat in another row keeps the chosen field after a long lyric reflows', async ({page}) => {
  const result = buildAudioScoreFixture()
  await page.route('**/api/audio-scores/reflow-click', route => route.fulfill({json: {
    id: 'reflow-click', status: 'succeeded', title: result.title, result,
  }}))
  await page.goto('/?score=reflow-click')
  await page.getByRole('button', {name: 'Edit lyrics', exact: true}).click()
  await page.getByRole('button', {name: 'Bar 1, beat 4.5', exact: true}).click()
  await page.getByRole('textbox', {name: 'Lyrics for bar 1, beat 4.5', exact: true}).fill('We could leave the lights on tonight')
  await page.getByRole('button', {name: 'Bar 6, beat 1', exact: true}).click()
  const next = page.getByRole('textbox', {name: 'Lyrics for bar 6, beat 1', exact: true})
  await expect(next).toBeFocused()
  await page.keyboard.type('next')
  await expect(next).toHaveText('next')
  const tempo = page.getByRole('spinbutton')
  await tempo.focus()
  await tempo.press('Control+z')
  await expect(page.getByRole('textbox', {name: 'Lyrics for bar 1, beat 4.5', exact: true})).toHaveText('We could leave the lights on tonight')
  await expect(next).toHaveText('next')
})

test('score and lyric actions stay near the selection and in reach at each viewport width', async ({page}, testInfo) => {
  const result = buildAudioScoreFixture()
  result.version.measures[1]!.lyrics = [{startBeat:1,text:'some'}, {startBeat:2,text:'times'}]
  await page.route('**/api/audio-scores/toolbar', route => route.fulfill({json:{
    id:'toolbar', status:'succeeded', title:result.title, result,
  }}))
  await page.goto('/?score=toolbar')
  const toolbar = page.locator('[data-score-controls]')
  await toolbar.getByRole('button', {name:'Edit lyrics'}).click({timeout:3000})
  await expect(page.getByRole('button',{name:'New Upload'})).toBeDisabled()
  await expect(toolbar.getByRole('button',{name:'Score key'})).toHaveCount(0)
  const beat = (n: number) => page.getByRole('button',{name:`Bar 2, beat ${n}`,exact:true})
  await beat(1).focus()
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(toolbar.getByRole('button',{name:'Replay bar 2'})).toBeVisible()
  const first = (await beat(1).boundingBox())!
  const pop = page.getByRole('button',{name:'Link syllables',exact:true})
  const link = (await pop.boundingBox())!
  expect(Math.abs(link.x - (first.x + first.width / 2))).toBeLessThan(12)
  expect(link.y).toBeGreaterThan(first.y+first.height)
  for (const width of [1040,768,390,320]) {
    await page.setViewportSize({width,height:840})
    const save = (await toolbar.getByRole('button',{name:'Save lyrics'}).boundingBox())!
    const play = (await toolbar.getByRole('button',{name:'Play',exact:true}).boundingBox())!
    expect(save.x + save.width).toBeLessThanOrEqual(width)
    if (width <= 390) expect(save.y + save.height).toBeLessThanOrEqual(play.y)
    await page.screenshot({path:testInfo.outputPath(`lyrics-toolbar-${width}.png`)})
  }
  await toolbar.getByRole('button',{name:'Cancel',exact:true}).click()
  await expect(toolbar.getByRole('button',{name:'Export score as PDF'})).toBeVisible()
  await expect(page.getByRole('button',{name:'New Upload'})).toBeEnabled()
})
