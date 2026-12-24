// @vitest-environment nuxt
import { expect, test } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import RollKeyboard from '../../components/RollKeyboard.vue'

const C4 = { midi: 60, staff: 'treble' as const }
const E4 = { midi: 64, staff: 'treble' as const }
const C3 = { midi: 48, staff: 'bass' as const }

async function mountKeyboard(change: Record<string, unknown> = {}): Promise<VueWrapper> {
  const wrapper: VueWrapper = await mountSuspended(RollKeyboard, { props: {
    sounding: [C4, C3], upcoming: [C4, E4], open: true, ahead: true,
    'onUpdate:open': (open: boolean) => wrapper.setProps({ open }), 'onUpdate:ahead': (ahead: boolean) => wrapper.setProps({ ahead }), ...change,
  } })
  return wrapper
}

function readMarks(wrapper: VueWrapper): string[] {
  return wrapper.findAll('[data-state]').map(key => [key.attributes('data-midi'), key.attributes('data-state'), key.attributes('data-hand')].join(' '))
}

test('test_RollKeyboard_when_notes_sound_then_marks_hands_and_the_next_keys', async () => {
  // Act
  const wrapper = await mountKeyboard()

  // Assert
  expect(wrapper.findAll('[data-midi]')).toHaveLength(88)
  expect(readMarks(wrapper)).toEqual(['48 down bass', '60 down treble', '64 next treble'])
  expect(wrapper.get('.middle').text()).toBe('C4')
})

test('test_RollKeyboard_when_next_keys_turned_off_then_shows_only_sounding_keys', async () => {
  // Arrange
  const wrapper = await mountKeyboard()

  // Act
  await wrapper.get('[data-test=ahead]').trigger('click')

  // Assert
  expect(readMarks(wrapper)).toEqual(['48 down bass', '60 down treble'])
})

test('test_RollKeyboard_when_a_note_is_held_then_shows_it_alone', async () => {
  // Act
  const wrapper = await mountKeyboard({ held: E4 })

  // Assert
  expect(readMarks(wrapper)).toEqual(['64 held treble'])
})

test('test_RollKeyboard_when_closed_then_hides_keys_and_can_open_again', async () => {
  // Arrange
  const wrapper = await mountKeyboard()

  // Act
  await wrapper.get('[data-test=keys]').trigger('click')
  const closed = wrapper.find('.keys').exists()
  await wrapper.get('[data-test=keys]').trigger('click')

  // Assert
  expect(closed).toBe(false)
  expect(wrapper.find('.keys').exists()).toBe(true)
})

test('test_RollKeyboard_when_finger_slides_then_presses_each_key_once', async () => {
  // Arrange
  const wrapper = await mountKeyboard()
  const key = (midi: number) => wrapper.get(`[data-midi="${midi}"]`)

  // Act
  await key(60).trigger('pointerdown', { buttons: 1 })
  await key(60).trigger('pointerover', { buttons: 1 })
  await key(62).trigger('pointerover', { buttons: 1 })
  await key(64).trigger('pointerover', { buttons: 0 })

  // Assert
  expect(wrapper.emitted('press')).toEqual([[60], [62]])
})

test('test_RollKeyboard_when_window_given_then_widens_the_keys_and_moves_to_it', async () => {
  // Act
  const wrapper = await mountKeyboard({ view: { start: 13, whites: 26 } })

  // Assert
  const { width, transform } = wrapper.get<HTMLElement>('.track').element.style
  expect(width).toBe('200%')
  expect(transform).toBe('translateX(-25%)')
})
