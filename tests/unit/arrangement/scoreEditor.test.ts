// @vitest-environment happy-dom
import { defineComponent, shallowReactive } from 'vue'
import { mount } from '@vue/test-utils'
import { expect, test, vi } from 'vitest'
import { useScoreEditor } from '../../../composables/useScoreEditor'
import { applyNotation } from '../../../shared/score-library/scoreDocument'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'

function createEditor(version = buildAudioScoreFixture().version) {
  const props = shallowReactive({ version })
  const mock_focus = vi.fn()
  const host = mount(defineComponent({
    setup: () => ({
      editor: useScoreEditor(props, {
        edit: change => { props.version = applyNotation(props.version, change) },
        focus: mock_focus,
        preview: vi.fn(),
      }),
    }),
    render: () => null,
  }))
  return { editor: host.vm.editor, mock_focus, host }
}

test('test_addNote_when_next_attack_limits_duration_then_remembers_last_chosen_duration', () => {
  // Arrange
  const { editor, host } = createEditor()
  editor.addNote('treble', 0, 'D4')
  editor.modify({ duration: 2 })

  // Act
  editor.addNote('treble', 7.75, 'D4')
  const clipped = editor.note
  editor.addNote('treble', 8, 'D4')

  // Assert
  expect(clipped).toMatchObject({ start: 7.75, duration: .25 })
  expect(editor.note).toMatchObject({ start: 8, duration: 2 })
  host.unmount()
})

test('test_modify_when_tied_tail_selected_then_edits_whole_note_and_follows_remaining_segment', () => {
  // Arrange
  const { version } = buildAudioScoreFixture()
  version.measures[0]!.staves[0]!.voices[0]!.events = [
    { startBeat: 4.5, durationBeats: .5, notes: [{ pitch: 'D4', tieToNext: true }] },
  ]
  version.measures[1]!.staves[0]!.voices[0]!.events = [
    { startBeat: 1, durationBeats: 1, notes: [{ pitch: 'D4', tieFromPrevious: true }] },
  ]
  const { editor, mock_focus, host } = createEditor(version)
  const note = editor.findNote({ staff: 'treble', pitch: 'D4', at: 4 })!

  // Act & Assert
  editor.select({ kind: 'note', note, at: 4, group: false })
  expect(mock_focus).toHaveBeenLastCalledWith(1)
  editor.modify({ pitch: 'E4' })
  const tail = { staff: 'treble', pitch: 'E4', at: 4 } as const
  expect(editor.findNote(tail)).toMatchObject({ start: 3.5, duration: 1.5 })
  expect(mock_focus).toHaveBeenLastCalledWith(1)
  editor.modify({ duration: .5 })
  expect(editor.findNote(tail)).toBeUndefined()
  expect(editor.findNote({ ...tail, at: 3.5 })).toMatchObject({ duration: .5 })
  expect(mock_focus).toHaveBeenLastCalledWith(0)
  host.unmount()
})
