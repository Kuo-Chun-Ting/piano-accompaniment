import { expect, test, vi } from 'vitest'
import { markPage, printPages } from '../../assets/chamber/music'
import type { ScoreData } from '../../shared/schemas/scoreData'

const mock_text = vi.hoisted(() => vi.fn())
vi.mock('../../shared/ui/scorePdfRender', () => ({ renderPdfSystems: async () => [] }))
vi.mock('../../assets/chamber/interior', () => ({
  canvas: () => {
    const ctx = { fillText: mock_text, fillRect() {}, drawImage() {}, createLinearGradient: () => ({ addColorStop() {} }),
      canvas: { getContext: (): unknown => ctx } }
    return ctx
  },
}))

test('test_markPage_when_changing_tempo_and_restoring_then_prints_only_current_bpm', async () => {
  // Arrange
  const page = { material: { map: null } }
  const stub_album = { leaves: [{ page }, { page }] } as unknown as Parameters<typeof markPage>[1]
  const score = await printPages({ title: 'Song', tempo: 67 } as ScoreData, 'example', [])
  // Act
  let last = ''
  for (const bpm of [67, 77, 67]) last = markPage(score, stub_album, 0, undefined, bpm, last)
  // Assert
  const labels = mock_text.mock.calls.map(([label]) => label).filter(text => text.includes('♩'))
  expect(labels).toEqual(['♩ = 67', '♩ = 77', '♩ = 67'])
})
