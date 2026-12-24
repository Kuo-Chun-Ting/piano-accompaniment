import { expect, test } from 'vitest'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { moveAction } from '../../shared/salon/recital'

function instrument() {
  const keys = [new Mesh(undefined, new MeshStandardMaterial()), new Mesh(undefined, new MeshStandardMaterial())]
  return { keys, faces: keys.map(key => key.material.color.clone()), pedal: new Group() }
}

const chord = [21, 22].map(midi => ({ id: String(midi), midi, staff: 'bass' as const, start: 0, end: 1 }))

test('test_moveAction_when_one_pitch_repeats_then_only_that_key_lifts_and_strikes_again', () => {
  // Arrange
  const piano = instrument()
  const depths = () => piano.keys.map(key => key.rotation.x)
  const attack = { pressed: chord, pedal: true }
  moveAction(piano, attack, true)
  const down = depths()

  // Act
  const moving = moveAction(piano, { pressed: chord.slice(1), pedal: true }, false)
  const lifted = depths()
  for (let frame = 0; frame < 12; frame++) moveAction(piano, attack, false)

  // Assert
  expect(moving).toBe(true)
  expect(lifted[0]).toBeLessThan(down[0]!)
  expect(lifted[1]).toBe(down[1])
  expect(depths()).toEqual(down)
})

test('test_moveAction_when_playing_manually_then_preserves_shared_keys_and_resets_on_stop', () => {
  // Arrange
  const piano = instrument()
  const paused = { pressed: chord.slice(1), pedal: true }

  // Act
  moveAction(piano, paused, true, 21)

  // Assert
  expect(piano.keys.every(key => key.rotation.x > 0)).toBe(true)
  expect(paused.pressed).toEqual(chord.slice(1))
  expect(piano.pedal.rotation.x).toBeGreaterThan(0)
  moveAction(piano, undefined, true)
  expect(piano.keys.every(key => key.rotation.x === 0)).toBe(true)
  expect(piano.pedal.rotation.x).toBe(0)
})
