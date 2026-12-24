// @vitest-environment nuxt
import { expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import StudioRoom from '../../components/StudioRoom.vue'

const { mock_studio } = vi.hoisted(() => ({
  mock_studio: vi.fn().mockRejectedValue(new Error('no WebGL')),
}))
vi.mock('../../assets/chamber/studio', () => ({ studio: mock_studio }))

test('test_StudioRoom_when_webgl_unavailable_then_keeps_library_intake_and_score_controls', async () => {
  // Arrange
  const wrapper = await mountSuspended(StudioRoom, {props: {visible:true, books:[null,null,null],
    data:{title:'Etude',tempo:88,version:{measures:[]}},id:'A'}})
  await flushPromises()
  // Act
  for (const name of ['shelf','add','read','edit','play']) await wrapper.get('[data-studio="'+name+'"]').trigger('click')
  // Assert
  expect(wrapper.emitted('shelf')).toHaveLength(1)
  expect(wrapper.emitted('add')).toHaveLength(1)
  expect(wrapper.emitted('open')).toEqual([['read'], ['edit']])
  expect(wrapper.emitted('play')).toHaveLength(1)
  wrapper.unmount()
})

test('test_StudioRoom_when_opening_settings_then_ambience_is_opt_in_and_window_is_adjustable', async () => {
  // Arrange
  const wrapper = await mountSuspended(StudioRoom, {props:{visible:true, books:[null,null,null]}})
  // Act
  await wrapper.get('.room-tools button:last-child').trigger('click')
  const windowControl = wrapper.get('.room-prefs input[type="range"]')
  await windowControl.setValue('0.37')
  // Assert
  expect(wrapper.get('.room-prefs input[type="checkbox"]').element).toHaveProperty('checked',false)
  expect(wrapper.get('.room-prefs output').text()).toBe('37%')
  wrapper.unmount()
})

test('test_StudioRoom_when_intake_is_open_then_space_does_not_play_the_score', async () => {
  // Arrange
  const wrapper=await mountSuspended(StudioRoom,{props:{visible:true,inert:true,books:[],
    data:{title:'Etude',tempo:88,version:{measures:[]}},id:'A'}})
  await flushPromises()
  // Act
  document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true,cancelable:true}))
  // Assert
  expect(wrapper.emitted('play')).toBeUndefined()
  wrapper.unmount()
})

test('test_StudioRoom_when_switching_from_automatic_to_manual_then_search_is_opt_in', async () => {
  // Arrange
  localStorage.setItem('studio:weather',JSON.stringify({city:{name:'Old',latitude:25,longitude:121}}))
  const wrapper=await mountSuspended(StudioRoom,{props:{visible:true,books:[]}})
  // Act
  await wrapper.get('.room-tools button:last-child').trigger('click')
  // Assert
  expect(wrapper.find('.room-prefs form').exists()).toBe(false)
  expect(localStorage.getItem('studio:weather')).toBeNull()
  await wrapper.get('[data-weather=manual]').trigger('click')
  expect(wrapper.get('.room-prefs form').isVisible()).toBe(true)
  wrapper.unmount()
})

test('test_StudioRoom_when_partially_dimming_then_switching_off_then_dial_recalls_start_of_last_drag', async () => {
  // Arrange
  const wrapper=await mountSuspended(StudioRoom,{props:{visible:true,books:[]}})
  await wrapper.get('.room-tools button:last-child').trigger('click')
  const lamp=wrapper.get('.room-prefs input[type=range]')
  // Act
  await lamp.setValue('0.48')
  await lamp.trigger('pointerdown')
  await lamp.setValue('0.12')
  await lamp.setValue('0')
  // Assert
  expect(wrapper.get('.room-prefs output').text()).toBe('0%')
  expect(JSON.parse(localStorage.getItem('studio:room')!).restore).toBeCloseTo(.48)
  wrapper.unmount()
})

test('test_StudioRoom_when_touching_tempo_without_change_then_adjusts_and_restores_speed_once', async () => {
  // Arrange
  const wrapper = await mountSuspended(StudioRoom, {
    props: { visible: true, books: [], id: 'A', data: { title: 'Rondo', tempo: 88, version: { measures: [] } }, sourceBpm: 88, bpm: 88 },
  })
  await wrapper.get('.room-tools button:last-child').trigger('click')
  const slider = wrapper.get<HTMLInputElement>('.room-prefs input[min="40"]')
  // Act
  slider.element.value = '112'
  await slider.trigger('input')
  await wrapper.setProps({ bpm: 112 })
  // Assert
  expect(wrapper.emitted('tempo')).toEqual([[112]])
  expect(wrapper.get('.room-prefs label button').text()).toContain('112')
  await slider.trigger('change')
  await wrapper.get('.room-prefs label button').trigger('click')
  expect(wrapper.emitted('tempo')).toEqual([[112], [88]])
  wrapper.unmount()
})

test('test_StudioRoom_when_closing_preferences_with_escape_then_restores_the_invoking_control', async () => {
  // Arrange
  const wrapper = await mountSuspended(StudioRoom, { attachTo: document.body,
    props: {visible:true,books:[],id:'A',data:{title:'Rondo',tempo:88,version:{measures:[]}},sourceBpm:88,bpm:65} })
  const trigger = wrapper.get('.room-tools button:last-child')
  // Act
  await trigger.trigger('click')
  await flushPromises()
  const panel = wrapper.get('.room-prefs')
  // Assert
  expect(panel.element.contains(document.activeElement)).toBe(true)
  expect(panel.get('label button').attributes('aria-label')).toContain('88')
  await panel.get('label button').trigger('click')
  expect(wrapper.emitted('tempo')).toEqual([[88]])
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
  await flushPromises()
  expect(document.activeElement===trigger.element).toBe(true)
  expect(panel.isVisible()).toBe(false)
  wrapper.unmount()
})

test('test_StudioRoom_when_resetting_from_the_toolbar_then_returns_keyboard_control_to_the_room', async () => {
  // Arrange
  const reset = vi.fn()
  mock_studio.mockResolvedValueOnce({
    reset, redraw: vi.fn(), clear: vi.fn(), stack: vi.fn().mockResolvedValue(undefined), dispose: vi.fn(),
  })
  const wrapper = await mountSuspended(StudioRoom, {
    props: { visible: true, books: [] }, attachTo: document.body,
  })
  await flushPromises()
  const button = wrapper.get<HTMLButtonElement>('button[aria-label="Reset view"]')
  button.element.focus()
  // Act
  await button.trigger('click')
  // Assert
  expect(reset).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(wrapper.get('.piano-room').element)
  wrapper.unmount()
})

test('test_StudioRoom_when_hovering_objects_then_only_book_titles_appear',async()=>{
  // Arrange
  const wrapper=await mountSuspended(StudioRoom,{props:{visible:true,books:[{id:'a',title:'Rondo',createdAt:'',updatedAt:'',hasDraft:false}]}})
  await flushPromises()
  const action=mock_studio.mock.calls.at(-1)![2]
  // Act & Assert
  for(const item of ['Weight','Pull','Knob','curtain','window','Lid','shelf','ribbon']){
    action('hover:'+item)
    await flushPromises()
    expect(wrapper.find('.room-hint').exists()).toBe(false)
  }
  action('hover:book0')
  await flushPromises()
  expect(wrapper.get('.room-hint').text()).toBe('Rondo')
  wrapper.unmount()
})

test('test_roomCamera_when_dragging_scene_then_look_opposes_drag_and_orbit_keeps_direction', async () => {
  // Arrange
  const {roomCamera} = await import('../../assets/chamber/camera')
  const {PerspectiveCamera,Vector3} = await import('three')
  const events = new AbortController()
  const camera = new PerspectiveCamera()
  const redraw = vi.fn()
  const controls = roomCamera(document.createElement('canvas'),camera,events.signal,redraw)
  const look = () => {
    controls.draw(0,0,true,0)
    return camera.getWorldDirection(new Vector3())
  }
  const before = look()
  // Act
  controls.turn(-30,20)
  expect(redraw).toHaveBeenCalled()
  const turned = look()
  controls.turn(30,-20)
  const restored = look()
  controls.mode(true)
  look()
  const startX = camera.position.x
  controls.turn(-30,0)
  look()
  events.abort()
  // Assert
  expect(turned.x).toBeGreaterThan(before.x)
  expect(turned.y).toBeGreaterThan(before.y)
  expect(restored.distanceTo(before)).toBeCloseTo(0)
  expect(camera.position.x).toBeGreaterThan(startX)
})

test('test_StudioRoom_when_focus_moves_between_buttons_then_only_window_blur_cancels_press', async () => {
  // Arrange
  const wrapper = await mountSuspended(StudioRoom, { attachTo: document.body, props: { visible: true, books: [null,null,null] } })
  const first = wrapper.get('[data-studio=shelf]').element
  const second = wrapper.get<HTMLButtonElement>('[data-studio=add]').element
  try {
    // Act
    second.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0 }))
    const initial = second.style.getPropertyValue('--fingertip')
    first.dispatchEvent(new FocusEvent('blur'))
    const afterFocus = second.style.getPropertyValue('--fingertip')
    window.dispatchEvent(new Event('blur'))
    // Assert
    expect(initial).not.toBe('')
    expect(afterFocus).toBe(initial)
    expect(second.style.getPropertyValue('--fingertip')).toBe('')
  } finally {
    wrapper.unmount()
  }
})


test('test_StudioRoom_when_switching_sources_then_shares_the_light_rain_toggle', async () => {
  // Arrange
  const wrapper = await mountSuspended(StudioRoom, { props: {
    visible: true, books: [], mode: 'score', status: 'playing', id: 'A',
    data: { title: 'Etude', tempo: 88, version: { measures: [] } },
  } })
  await wrapper.get('.room-tools button:last-child').trigger('click')
  const lights = wrapper.get<HTMLInputElement>('.room-prefs [data-studio=lights]')
  await flushPromises()
  const initial = lights.element.checked
  const controls = mock_studio.mock.calls.at(-1)![1]
  // Act
  await wrapper.setProps({ mode: 'reference' })
  await lights.setValue(!initial)
  await wrapper.setProps({ mode: 'score' })
  // Assert
  expect(wrapper.find('.room-player .room-bpm, .room-player button[aria-pressed]').exists()).toBe(false)
  expect(controls.lights).toBe(!initial)
  await lights.setValue(initial)
  await wrapper.setProps({ mode: 'reference' })
  expect(controls.lights).toBe(initial)
  wrapper.unmount()
})

test.each(['reference', 'score'] as const)('test_StudioRoom_when_playing_%s_then_one_playhead_follows_pause_seek_and_stop', async mode => {
  // Arrange
  const position = { measureIndex: 2, measureProgress: .25, elapsedSeconds: 6, totalDurationSeconds: 16, progress: .375, beat: 2, activeEventIds: [] }
  const note = { id:'a', midi:60, staff:'treble' as const, start:9, end:10 }
  const performance = { measureIndex:2, beat:9, sounding:[note], pressed:[note], pedal:true }
  const wrapper = await mountSuspended(StudioRoom, { props: { visible:true, books:[], mode, position, performance, status:'playing' } })
  await flushPromises()
  const controls = mock_studio.mock.calls.at(-1)![1]
  // Act & Assert
  expect(controls.playhead).toEqual(performance)
  await wrapper.setProps({ status:'paused' })
  expect(controls.playhead).toEqual(performance)
  const rest = { measureIndex:3, beat:14, sounding:[], pressed:[], pedal:false }
  await wrapper.setProps({ performance:rest })
  expect(controls.playhead).toEqual(rest)
  await wrapper.setProps({ status:'idle', performance:undefined })
  expect(controls.playhead).toBeUndefined()
  wrapper.unmount()
})

test('test_StudioRoom_when_stopped_during_opening_then_does_not_play_on_ready', async () => {
  // Arrange
  mock_studio.mockResolvedValueOnce({
    redraw: vi.fn(), setMusic: vi.fn(), stack: vi.fn().mockResolvedValue(undefined), dispose: vi.fn(),
  })
  const wrapper = await mountSuspended(StudioRoom, {props:{
    visible:true, books:[], status:'idle', id:'A', data:{title:'Etude',tempo:88,version:{measures:[]}},
  }})
  await flushPromises()
  const ready = mock_studio.mock.calls.at(-1)![2]
  const stop = wrapper.get<HTMLButtonElement>('[data-studio=stop]')
  expect(stop.element.disabled).toBe(true)
  // Act
  await wrapper.get('[data-studio=play]').trigger('click')
  expect(stop.element.disabled).toBe(false)
  const opening = wrapper.emitted('opening')?.[0]?.[0]
  await stop.trigger('click')
  ready('ready')
  await expect(opening).resolves.toBe(false)
  // Assert
  expect(wrapper.emitted('stop')).toHaveLength(1)
  expect(wrapper.emitted('play')).toBeUndefined()
  expect(stop.element.disabled).toBe(true)
  wrapper.unmount()
})

test('test_StudioRoom_when_music_advances_under_a_drag_then_only_release_seeks', async () => {
  // Arrange
  const position = { measureIndex: 0, measureProgress: .25, elapsedSeconds: 1, totalDurationSeconds: 16, progress: .0625, beat: 2, activeEventIds: [] }
  const wrapper = await mountSuspended(StudioRoom, { props: {
    visible: true, books: [], status: 'playing', id: 'A', position,
    data: { title: 'Etude', tempo: 88, version: { measures: [] } },
  } })
  try {
    const bar = wrapper.get<HTMLInputElement>('.room-song input')
    // Act
    bar.element.value = '0.6'
    await bar.trigger('input')
    await wrapper.setProps({ position: { ...position, progress: .125 } })
    // Assert
    expect(bar.element.valueAsNumber).toBe(.6)
    expect(wrapper.emitted('seek')).toBeUndefined()
    await bar.trigger('change')
    expect(wrapper.emitted('seek')).toEqual([[.6]])
    bar.element.value = '0.7'
    await bar.trigger('input')
    await bar.trigger('pointercancel')
    expect(bar.element.valueAsNumber).toBe(.125)
    expect(wrapper.emitted('seek')).toHaveLength(1)
  } finally { wrapper.unmount() }
})

test('test_StudioRoom_when_score_changes_then_uses_the_players_notes_for_the_book_and_lights', async () => {
  // Arrange
  const setMusic = vi.fn()
  mock_studio.mockResolvedValueOnce({
    redraw: vi.fn(), setMusic, stack: vi.fn().mockResolvedValue(undefined), dispose: vi.fn(),
  })
  const wrapper = await mountSuspended(StudioRoom, { props: {
    visible: true, books: [], id: 'A', data: { title: 'Etude', tempo: 88, version: { measures: [] } },
  } })
  const holes = [{ id: 'treble:E4:2', midi: 64, staff: 'treble' as const, start: 2, end: 3 }]
  try {
    await flushPromises()
    // Act
    await wrapper.setProps({ holes })
    await flushPromises()
    // Assert
    expect(setMusic).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Etude' }), 'A', holes)
  } finally { wrapper.unmount() }
})
