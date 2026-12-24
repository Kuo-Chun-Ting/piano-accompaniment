import {
  BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry,
  type Material, type Object3D,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export type Point = [number, number, number]

export function mount(target: Object3D, geometry: BufferGeometry, finish: Material, location: Point): Mesh {
  const part = new Mesh(geometry, finish)
  part.position.set(...location)
  target.add(part)
  return part
}

export function billet(target: Object3D, m: Material, size: Point, location: Point, radius = .004): Mesh {
  const shape = radius ? new RoundedBoxGeometry(...size, 2, radius) : new BoxGeometry(...size)
  return mount(target, shape, m, location)
}

export function rod(target: Object3D, m: Material, a: Point, b: Point, radius: number): Mesh {
  const direction = new Vector3(...b).sub(new Vector3(...a))
  const part = mount(target, new CylinderGeometry(radius, radius, direction.length(), 16), m, a)
  part.position.addScaledVector(direction, .5)
  part.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize())
  return part
}

export class PianoFinishes {
  readonly onyx = new MeshStandardMaterial({ color: 0x111011, roughness: .16, metalness: .15, envMapIntensity: 3.89 })
  readonly gold = new MeshStandardMaterial({ color: 0xf4bc6e, roughness: .24, metalness: .81, envMapIntensity: 1.9 })
  readonly frame = new MeshStandardMaterial({ color: 0x965620, roughness: .34, metalness: .6 })
  readonly felt = new MeshStandardMaterial({ color: 0x861b11, roughness: .9 })
  readonly maple = new MeshStandardMaterial({ color: 0x58280a, roughness: .45 })
}

