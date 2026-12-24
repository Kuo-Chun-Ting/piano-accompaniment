import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { clearPath, walk, route, orbitDistance } from '../../shared/salon/navigation'
import { cityAt } from '../../shared/salon/cities'
import { lidPose, dimmer, clickSchedule, roomIllumination, roomFieldOfView } from '../../shared/salon/performance'

test('test_route_when_piano_blocks_window_then_all_segments_clear_furniture', () => {
  // Arrange
  const start = {x:0,z:3}
  // Act
  const path = route(start, {x:2.1,z:-2.68})
  // Assert
  expect(path.at(-1)).toEqual({x:2.1,z:-2.68})
  expect(path.length).toBeGreaterThan(1)
  path.forEach((pt,i)=>expect(clearPath(path[i-1] ?? start,pt)).toBe(true))
  expect(walk(start,0,-9).z).toBeGreaterThan(1.2)
  expect(walk(start,0,9).z).toBeLessThan(3.5)
})
test('test_orbitDistance_when_viewing_all_angles_then_stays_inside_shelves', () => {
  for(let i=0;i<360;i++){
    const a=i*Math.PI/180
    const r=orbitDistance(a,8)
    expect(r).toBeGreaterThan(1.36)
    expect(r*Math.cos(a)).toBeLessThan(3.49)
    expect(r*Math.cos(a)).toBeGreaterThan(-2.88)
    expect(Math.abs(r*Math.sin(a))).toBeLessThan(4.27)
  }
})
test('test_lidPose_when_performing_then_stow_before_lift_and_rest_prop_last',()=>{
  expect(lidPose(0)).toEqual({stow:0,lift:0,prop:0})
  expect(lidPose(.34)).toEqual({stow:1,lift:0,prop:0})
  expect(lidPose(.68).lift).toBeGreaterThan(.6)
  expect(lidPose(.68).prop).toBeLessThan(1)
  expect(lidPose(1)).toEqual({stow:1,lift:1,prop:1})
})
test('test_dimmer_when_crossing_zero_then_remembers_brightness_at_grab',()=>{
  const half=dimmer(.8,58,.76)
  expect(half.level).toBeCloseTo(.4)
  expect(dimmer(.4,166,.76)).toEqual({level:0,restore:.4})
  expect(dimmer(0,-180,.4).level).toBe(1)
})
test('test_clickSchedule_when_enabled_mid_beat_then_uses_next_musical_beat',()=>{
  expect(clickSchedule(3.25,120,10)).toEqual({beat:4,time:10.375})
  expect(clickSchedule(9,60,12)).toEqual({beat:9,time:12})
})
test('test_cityAt_when_accurate_or_crossing_boundary_then_only_report_confident_city',()=>{
  expect(cityAt(25.033,121.5654,35,'zh-TW')).toBe('台北市')
  expect(cityAt(25.033,121.5654,20000,'en')).toBeUndefined()
  expect(cityAt(48.208,16.373,50,'en')).toBe('Vienna')
  expect(cityAt(0,0,10,'en')).toBeUndefined()
})
test('test_chamber_when_exported_then_all_physical_parts_have_blender_nodes',()=>{
  const glb=readFileSync('assets/chamber/furniture.glb')
  const {nodes}=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString())
  const parts=new Set(nodes.map((n:{name:string})=>n.name))
  expect(parts.has('Pencil')).toBe(false)
  for(const name of ['Lid','Prop','Knob','WingLeft','WingRight','Sash','Carpet','Sustain','StringBed','Spines','Drape0','StandBook','Art0','Paper1','Rocker','Skyline','Pendulum','Crown','Pot','Trees','MetreScale',...Array.from({length:88},(_,i)=>'key'+(i+21))])expect(parts.has(name),name).toBe(true)
})

test('test_orbitDistance_when_level_with_chair_then_camera_stops_before_its_back',()=>{
  // Arrange
  const yaw=3*Math.PI/4
  // Act
  const distance=orbitDistance(yaw,5)
  // Assert
  expect(distance*Math.sin(yaw)).toBeLessThan(1.11)
  expect(distance).toBeGreaterThan(1.36)
})

test('test_roomIllumination_when_night_dimmed_then_ambient_remains_and_window_light_stays_local',()=>{
  // Arrange
  const night=roomIllumination(0,0,0)
  const day=roomIllumination(1,0,0)
  // Act
  const half=roomIllumination(0,.5,0)
  const on=roomIllumination(0,1,0)
  const closed=roomIllumination(1,0,1)
  // Assert
  expect(night.ambient).toBeGreaterThan(0)
  expect(night.ambient).toBeLessThan(half.ambient)
  expect(half.ambient).toBeLessThan(on.ambient)
  expect(on.ambient).toBeLessThan(day.ambient)
  expect(closed.ambient).toBeLessThan(day.ambient)
  expect(night.outside).toEqual(on.outside)
  expect(night.outside).toBeLessThan(day.outside)
})
test('test_roomFieldOfView_when_wings_slide_out_then_portrait_keeps_lamp_in_view',()=>{
  // Arrange
  const aspect=375/549
  // Act
  const open=roomFieldOfView(aspect,1,false)
  // Assert
  expect(Math.tan(open*Math.PI/360)*aspect*2.35).toBeGreaterThan(1.16)
  expect(open).toBeGreaterThan(roomFieldOfView(aspect,0,false))
  expect(roomFieldOfView(1.6,1,false)).toEqual(roomFieldOfView(1.6,0,false))
})

test('test_tempoAfterDrag_when_dragging_both_ways_then_weight_follows_screen_motion',async()=>{
  // Arrange
  const {tempoAfterDrag,weightHeight}=await import('../../shared/salon/performance')
  // Act
  const up=tempoAfterDrag(90,-10,50), down=tempoAfterDrag(90,10,50)
  // Assert
  expect(weightHeight(up)).toBeGreaterThan(weightHeight(90))
  expect(weightHeight(down)).toBeLessThan(weightHeight(90))
  expect(tempoAfterDrag(90,-500,50)).toBe(40)
  expect(tempoAfterDrag(90,500,50)).toBe(200)
  expect(tempoAfterDrag(90,10,-50)).toBe(up)
})

test('test_handPose_when_pointing_then_press_keeps_the_index_finger', async () => {
  // Arrange
  const { handPose } = await import('../../assets/chamber/cursors')
  const taps = ['key65', 'Pendulum', 'shelf', 'Rocker', 'ribbon', 'tree', 'band']
  // Act & Assert
  for (const target of taps) {
    expect(handPose(target)).toBe('point')
    expect(handPose(target, true)).toBe('point')
  }
})

test('test_roomTarget_when_pointer_hits_visible_parts_then_only_controls_activate', async () => {
  // Arrange
  const {roomTarget} = await import('../../shared/salon/chamber')
  const {Group} = await import('three')
  const part = (name: string, parent?: InstanceType<typeof Group>) => {
    const node = new Group()
    node.name = name
    parent?.add(node)
    return node
  }
  const tempo = part('Tempo'), lamp = part('Lamp')
  const rod = part('Pendulum', tempo), weight = part('Weight', rod)
  const controls = [rod, weight, part('Knob',lamp), part('Pull',lamp), part('book1'), part('shelf'), part('Drape0')]
  // Act
  const hits = controls.map(node => roomTarget(part('',node)))
  const shells = [part('Scale',tempo), part('Opal',lamp), lamp, tempo].map(node => roomTarget(node))
  tempo.visible = false
  // Assert
  expect(hits).toEqual(['Pendulum','Weight','Knob','Pull','book1','shelf','Drape0'])
  expect(shells).toEqual(['orbit','orbit','orbit','orbit'])
  expect(roomTarget(part('Pencil'))).toBe('orbit')
  expect(roomTarget(weight)).toBeNull()
})

test('test_handPose_when_dragging_in_the_room_then_open_hand_closes', async () => {
  // Arrange
  const { handPose } = await import('../../assets/chamber/cursors')
  const drags = ['Weight', 'Pull', 'Knob', 'Lid', 'Prop', 'window', 'curtain', 'book0', 'next', 'back']
  // Act & Assert
  for (const target of drags) {
    expect(handPose(target)).toBe('open')
    expect(handPose(target, true)).toBe('closed')
  }
})

test('test_pullTravel_when_dragging_past_either_limit_then_follows_projected_stroke', async () => {
  // Arrange
  const {pullTravel} = await import('../../assets/chamber/cursors')
  // Act & Assert
  expect(pullTravel(-8, 15)).toBe(0)
  expect(pullTravel(8, 16)).toBe(.016)
  expect(pullTravel(45, 15)).toBe(.032)
  expect(pullTravel(0, 0)).toBe(0)
})

test('test_handPose_when_outside_room_actions_then_leaves_system_cursor_alone', async () => {
  // Arrange
  const { handPose } = await import('../../assets/chamber/cursors')
  // Act & Assert
  for (const target of ['', 'copy', 'peg-start', 'peg-end', 'text', 'ew-resize']) {
    expect(handPose(target)).toBeUndefined()
    expect(handPose(target, true)).toBeUndefined()
  }
})

test('test_pressFrame_when_user_taps_or_holds_then_finishes_press_before_release', async () => {
  // Arrange
  const { pressFrame } = await import('../../assets/chamber/cursors')
  // Act
  const tap = [0, 40, 90, 150, 205].map(ms => pressFrame(ms, 10))
  const hold = [100, 450, 610, 715].map(ms => pressFrame(ms, 600))
  // Assert
  expect(tap).toEqual([0, 2, 5, 2, 0])
  expect(hold).toEqual([5, 5, 5, 0])
})

test('test_pullReturn_when_released_then_the_cord_returns_along_its_axis', async () => {
  const { pullReturn } = await import('../../assets/chamber/cursors')
  expect(pullReturn(0, .032)).toBeCloseTo(.032)
  expect(pullReturn(.09, .032)).toBeLessThan(.032)
  expect(pullReturn(.09, 0)).toBeGreaterThan(0)
  expect(pullReturn(.09, 0)).toBeLessThanOrEqual(.004)
  expect(pullReturn(.24, .032)).toBe(0)
  expect(pullReturn(1, 0)).toBe(0)
})

test('test_handPose_when_looking_around_then_only_grabbable_parts_open_the_hand', async () => {
  const { handPose } = await import('../../assets/chamber/cursors')
  for (const target of ['orbit', 'floor']) {
    expect(handPose(target)).toBeUndefined()
    expect(handPose(target, true)).toBe('closed')
  }
  expect(handPose('approach')).toBe('point')
  expect(handPose('curtain')).toBe('open')
})
