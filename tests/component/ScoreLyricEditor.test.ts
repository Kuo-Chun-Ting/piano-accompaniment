// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import ScoreLyricEditor from '../../components/ScoreLyricEditor.vue'
import type { ScoreLyricCue } from '../../shared/arrangement/types'

const anchors = Array.from({ length: 8 }, (_, i) => ({ measureIndex: 0, beat: 1 + i / 2, x: 40 + 30 * i, endX: 280 }))
function mountEditor(lyrics: ScoreLyricCue[][]) {
  const wrapper = mount(ScoreLyricEditor, { attachTo: document.body, props: { lyrics, anchors } })
  return wrapper
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})
function selectText(element: HTMLElement, start: number, end: number) {
  const range = document.createRange()
  range.setStart(element.firstChild!, start)
  range.setEnd(element.firstChild!, end)
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
}

test('shows eight named counts and discards an untouched empty beat without a change', async () => {
  const editor = mountEditor([[]])
  expect(editor.findAll('button[aria-label^="Bar "]')).toHaveLength(8)
  await editor.get('[aria-label="Bar 1, beat 1.5"]').trigger('click')
  const input = editor.get<HTMLElement>('[role=textbox]')
  expect(document.activeElement).toBe(input.element)
  input.element.blur()
  await nextTick()
  expect(editor.find('[role=textbox]').exists()).toBe(false)
  expect(editor.emitted('change')).toBeUndefined()
  editor.unmount()
})

test('commits typed lyrics on blur and leaves the Chinese IME in control of Enter', async () => {
  const editor = mountEditor([[]])
  await editor.get('[aria-label="Bar 1, beat 3"]').trigger('click')
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.textContent = '陪你'
  await input.trigger('input')
  await input.trigger('compositionstart')
  await input.trigger('keydown', { key: 'Enter' })
  expect(document.activeElement).toBe(input.element)
  expect(editor.emitted('change')).toBeUndefined()
  await input.trigger('compositionend')
  input.element.blur()
  expect(editor.emitted('change')).toEqual([[[[{ startBeat: 3, text: '陪你' }]]]])
  editor.unmount()
})

test('reports lyrics while they are typed, after the Chinese IME finishes, without committing them', async () => {
  const editor = mountEditor([[]])
  await editor.get('[aria-label="Bar 1, beat 3"]').trigger('click')
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.textContent = '陪'
  await input.trigger('input')
  await input.trigger('compositionstart')
  input.element.textContent = '陪你'
  await input.trigger('input')
  const whileComposing = editor.emitted('typing')?.length
  await input.trigger('compositionend')
  expect(whileComposing).toBe(1)
  expect(editor.emitted('typing')).toEqual([[[[{ startBeat: 3, text: '陪' }]]], [[[{ startBeat: 3, text: '陪你' }]]]])
  expect(editor.emitted('change')).toBeUndefined()
  editor.unmount()
})

test('Esc withdraws the text being typed without a change', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: 'before' }]])
  const input = editor.get<HTMLElement>('[aria-label="Lyrics for bar 1, beat 1"]')
  await input.trigger('focus')
  input.element.textContent = 'after'
  await input.trigger('input')
  await input.trigger('keydown', { key: 'Escape' })
  expect(input.element.textContent).toBe('before')
  expect(editor.emitted('typing')?.at(-1)).toEqual([null])
  expect(editor.emitted('change')).toBeUndefined()
  editor.unmount()
})

test('first selects the full moving suffix visibly, then applies the move as one change', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: '我想陪你' }, { startBeat: 1.5, text: '走' }]])
  const input = editor.get<HTMLElement>('[aria-label="Lyrics for bar 1, beat 1"]')
  input.element.focus()
  selectText(input.element, 1, 2)
  await nextTick()
  const later = editor.get('[aria-label="Move half a beat later"]')
  await later.trigger('click')
  expect(window.getSelection()!.toString()).toBe('想陪你')
  expect(editor.emitted('change')).toBeUndefined()
  await later.trigger('click')
  expect(editor.emitted('change')).toEqual([[[[{ startBeat: 1, text: '我' }, { startBeat: 1.5, text: '想陪你走', joinPrevious: '' }]]]])
  expect(editor.emitted('focusRequest')?.at(-1)).toEqual([{ measureIndex: 0, beat: 1.5, start: 0, end: 3 }])
  editor.unmount()
})

test('focuses a selected phrase arriving from another score system', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: '陪你走過' }]])
  await editor.setProps({ focusRequest: { measureIndex: 0, beat: 1, start: 0, end: 2 } })
  await nextTick()
  expect(document.activeElement).toBe(editor.get('[role=textbox]').element)
  expect(window.getSelection()!.toString()).toBe('陪你')
  editor.unmount()
})

test('deleting all text and focusing Save commits the deletion even after the move controls close', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: '我想' }]])
  const input = editor.get<HTMLElement>('[role=textbox]')
  expect(input.attributes('data-saved-text')).toBe('我想')
  input.element.focus()
  input.element.textContent = ''
  await input.trigger('input')
  const save = document.body.appendChild(document.createElement('button'))
  save.focus()
  expect(editor.emitted('change')).toEqual([[[[]]]])
  editor.unmount()
})

test('keeps the moved selection and controls ready for a second move into an empty beat', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: '我想陪你' }]])
  await editor.setProps({
    onChange: (lyrics: ScoreLyricCue[][]) => { void editor.setProps({ lyrics }) },
  })
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.focus()
  selectText(input.element, 2, 4)
  await nextTick()
  await editor.get('[aria-label="Move half a beat later"]').trigger('click')
  await nextTick()
  expect(window.getSelection()!.toString()).toBe('陪你')
  await editor.get('[aria-label="Move half a beat later"]').trigger('click')
  expect(editor.emitted('change')).toHaveLength(2)
  editor.unmount()
})


test('drags the selected suffix within the row and cancels a drop outside it', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: '我想陪你' }]])
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.focus()
  selectText(input.element, 2, 4)
  vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([new DOMRect(65, 22, 26, 18)] as unknown as DOMRectList)
  vi.spyOn(editor.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 280, 72))
  const move = async (y: number) => {
    await input.trigger('pointerdown', { clientX: 70, clientY: 26, pointerId: 1 })
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, clientY: y, pointerId: 1 }))
    await nextTick()
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: y, pointerId: 1 }))
    await nextTick()
  }
  await move(180)
  expect(editor.emitted('change')).toBeUndefined()
  await move(14)
  expect(editor.emitted('change')).toEqual([[[[{ startBeat: 1, text: '我想' }, { startBeat: 2, text: '陪你', joinPrevious: '' }]]]])
  editor.unmount()
})

test('the next tab stop after a selected lyric is its move control', async () => {
  const editor = mountEditor([[{ startBeat: 1.5, text: 'somewhere' }, { startBeat: 3, text: 'else' }]])
  const input = editor.get<HTMLElement>('[aria-label="Lyrics for bar 1, beat 1.5"]')
  input.element.focus()
  await nextTick()
  const stops = [...editor.element.querySelectorAll('button, [tabindex="0"]')]
  const eligible = stops.filter(element => !element.hasAttribute('disabled'))
  const next = eligible[eligible.indexOf(input.element) + 1]
  expect(next?.getAttribute('aria-label')).toBe('Move half a beat earlier')
  editor.unmount()
})

test('previewing a keyboard move keeps pending typing and selection in the same edit', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: '我想你' }]])
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.focus()
  input.element.textContent = '我想陪你'
  await input.trigger('input')
  selectText(input.element, 1, 2)
  await input.trigger('keyup')
  const later = editor.get<HTMLButtonElement>('[aria-label="Move half a beat later"]')
  later.element.focus()
  await later.trigger('click')
  expect(window.getSelection()!.toString()).toBe('想陪你')
  expect(editor.emitted('change')).toBeUndefined()
  editor.unmount()
})

test('commits layout on Enter or leaving the row, keeping typing and consecutive moves in place', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: 'sometimes' }]])
  await editor.setProps({ onChange: (lyrics: ScoreLyricCue[][]) => { void editor.setProps({ lyrics }) } })
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.focus()
  selectText(input.element, 4, 9)
  await input.trigger('input')
  await editor.get('[aria-label="Move half a beat later"]').trigger('click')
  await nextTick()
  expect(editor.emitted('layoutCommit')).toBeUndefined()
  expect(editor.emitted('moveFocus')).toEqual([[{
    before: { measureIndex: 0, beat: 1, start: 4, end: 9 },
    after: { measureIndex: 0, beat: 1.5, start: 0, end: 5 },
  }]])
  const moved = editor.get<HTMLElement>('[aria-label="Lyrics for bar 1, beat 1.5"]')
  await moved.trigger('keydown', { key: 'Enter' })
  expect(editor.emitted('layoutCommit')).toHaveLength(1)
  input.element.focus()
  input.element.blur()
  expect(editor.emitted('layoutCommit')).toHaveLength(2)
  editor.unmount()
})

test('selects a range by dragging the beat row and applies or removes links only on command', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: 'for' }, { startBeat: 2, text: 'ev' }, { startBeat: 3, text: 'er' }]])
  await editor.setProps({ onChange: (lyrics: ScoreLyricCue[][]) => { void editor.setProps({ lyrics }) } })
  const first = editor.get('[aria-label="Bar 1, beat 1"]')
  const last = editor.get('[aria-label="Bar 1, beat 3"]')
  await first.trigger('pointerdown', { pointerId: 2, button: 0, clientX: 40 })
  await last.trigger('pointermove', { pointerId: 2, clientX: 160 })
  expect(editor.text()).not.toContain('Link')
  await last.trigger('pointerup', { pointerId: 2, clientX: 160 })
  expect(editor.emitted('change')).toBeUndefined()
  expect(editor.findAll('.lyric-word.selected').map(word => word.text())).toEqual(['for', 'ev', 'er'])
  const action = (name: string) => editor.findAll('button').find(button => button.text() === name)!
  expect(action('Unlink').element.disabled).toBe(true)
  await action('Link').trigger('click')
  expect(editor.findAll('.lyric-word.word-hyphen').map(word => word.text())).toEqual(['for', 'ev'])
  expect(action('Link').element.disabled).toBe(true)
  await action('Unlink').trigger('click')
  expect(editor.findAll('.lyric-word.word-hyphen')).toHaveLength(0)
  expect(editor.emitted('change')).toHaveLength(2)
  editor.unmount()
})

test('leaving via a beat or range action commits the pending row layout', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: 'some' }, { startBeat: 2, text: 'times' }]])
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.focus()
  input.element.textContent = 'I some'
  await input.trigger('input')
  const first = editor.get<HTMLButtonElement>('[aria-label="Bar 1, beat 1"]')
  first.element.focus()
  expect(editor.emitted('change')).toHaveLength(1)
  expect(editor.emitted('layoutCommit')).toBeUndefined()
  first.element.blur()
  expect(editor.emitted('layoutCommit')).toHaveLength(1)
  editor.unmount()
})

test('extends a selection backwards across score systems by keyboard and removes a saved link', async () => {
  const secondRow = anchors.map(anchor => ({ ...anchor, measureIndex: 1 }))
  const editor = mount(defineComponent({
    components: { ScoreLyricEditor },
    setup: () => ({
      rows: [anchors, secondRow],
      range: ref(null),
      lyrics: ref([[{ startBeat: 4.5, text: 'some' }], [{ startBeat: 1, text: 'times', wordLink: '' }]]),
    }),
    template: '<div class="score-sheet"><ScoreLyricEditor v-for="(row, i) in rows" :key="i" :anchors="row" :lyrics="lyrics" v-model:beat-range="range" @change="lyrics = $event" /></div>',
  }), { attachTo: document.body })
  const end = editor.get<HTMLButtonElement>('[aria-label="Bar 2, beat 1"]')
  end.element.focus()
  await end.trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Bar 1, beat 4.5')
  expect(editor.findAll('.lyric-word.selected').map(word => word.text())).toEqual(['some', 'times'])
  const remove = editor.findAll('button').find(button => button.text() === 'Unlink')!
  expect(remove.element.disabled).toBe(false)
  await remove.trigger('click')
  expect(editor.find('.lyric-word.word-hyphen').exists()).toBe(false)
  editor.unmount()
})

test('on touch a horizontal swipe leaves the range alone and a stationary hold arms the first beat', async () => {
  vi.useFakeTimers()
  const editor = mountEditor([[{ startBeat: 1, text: 'some' }, { startBeat: 2, text: 'times' }]])
  try {
    const first = editor.get('[aria-label="Bar 1, beat 1"]')
    const last = editor.get('[aria-label="Bar 1, beat 2"]')
    const touch = { pointerId: 2, pointerType: 'touch', button: 0 }
    const down = new PointerEvent('pointerdown', { ...touch, bubbles: true, cancelable: true, clientX: 40 })
    first.element.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(false)
    await last.trigger('pointermove', { ...touch, clientX: 100 })
    await last.trigger('pointercancel', touch)
    vi.advanceTimersByTime(600)
    expect(editor.findAll('[aria-pressed=true]')).toHaveLength(0)
    await first.trigger('pointerdown', touch)
    vi.advanceTimersByTime(600)
    await nextTick()
    expect(first.attributes('aria-pressed')).toBe('true')
    await first.trigger('pointerup', touch)
    await first.trigger('click', { detail: 1 })
    await last.trigger('pointerdown', touch)
    await last.trigger('pointerup', touch)
    await last.trigger('click', { detail: 1 })
    expect(editor.findAll('.lyric-word.selected').map(word => word.text())).toEqual(['some', 'times'])
    expect(editor.emitted('change')).toBeUndefined()
  } finally {
    editor.unmount()
    vi.useRealTimers()
  }
})

test('moving a selection from a field with uncommitted outer spaces preserves the selected syllable', async () => {
  const editor = mountEditor([[{ startBeat: 1, text: 'sometimes' }]])
  const input = editor.get<HTMLElement>('[role=textbox]')
  input.element.focus()
  input.element.textContent = '  sometimes  '
  await input.trigger('input')
  selectText(input.element, 6, 13)
  await editor.get('[aria-label="Move half a beat later"]').trigger('click')
  const changed = editor.emitted('change')?.[0]?.[0] as ScoreLyricCue[][]
  expect(changed[0]?.map(cue => cue.text)).toEqual(['some', 'times'])
  editor.unmount()
})

test('anchors the word tools at the selected beats in the second bar, including backward selections', async () => {
  const secondBar = anchors.map(mark => ({ ...mark, measureIndex: 1, x: mark.x + 280, endX: 560 }))
  const editor = mountEditor([[], [{startBeat: 1, text: 'some'}, {startBeat: 2, text: 'times'}]])
  await editor.setProps({anchors: [...anchors, ...secondBar]})
  for (const range of [{anchor: 8, end: 10}, {anchor: 10, end: 8}]) {
    await editor.setProps({beatRange: range})
    expect(editor.get<HTMLElement>('.lyric-range-actions').element.style.getPropertyValue('--anchor')).toBe('320px')
  }
  editor.unmount()
})
