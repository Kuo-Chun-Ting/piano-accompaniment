import { expect, test } from '../fixtures/site'
import { buildAudioScoreFixture, buildAudioWavFixture } from '../fixtures/audioScore'
import { restoreJob } from './restoreJob'

test('test_scoreEditor_when_touching_chord_then_saves_only_the_selected_note', async ({ newPage }) => {
  // Arrange
  const page = await newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const result = buildAudioScoreFixture()
  result.version.keySignature = 'D'
  result.version.measures[0]!.staves[0]!.voices[0]!.events[0]!.notes = ['D4', 'F#4', 'A4'].map(pitch => ({ pitch }))
  const sample = buildAudioWavFixture(1)
  await page.route('https://cdn.jsdelivr.net/**/*.mp3', route => route.fulfill({ contentType: 'audio/wav', body: sample }))
  await restoreJob(page, result)
  const button = (name: string) => page.getByRole('button', { name, exact: true })

  // Act
  const play = page.locator('.score-playback .play')
  const stop = page.locator('.score-playback .stop')
  await expect(play).toHaveCSS('width', '44px')
  const neutralColor = await stop.evaluate(el => getComputedStyle(el).backgroundColor)
  await expect(play).not.toHaveCSS('background-color', neutralColor)
  await button('Edit score').tap()
  await expect(play).toHaveCSS('background-color', neutralColor)
  await expect(play).toHaveCSS('width', '44px')
  await button('A4, bar 1, beat 1').tap()
  await button('D4').tap()
  await button('Raise note').tap()
  await button('Save').tap()
  await expect(button('Edit score')).toBeVisible()
  await page.reload()

  // Assert
  await button('Edit score').tap()
  const chord = page.locator('.head[data-staff=treble][aria-label$=", bar 1, beat 1"]')
  await expect(chord).toHaveCount(3)
  for (const pitch of ['E4', 'F#4', 'A4']) await expect(button(pitch + ', bar 1, beat 1')).toBeVisible()
  await page.close()
})
