import { LineSegments, Mesh, type Scene, type BufferGeometry, type Material } from 'three'
import type { Piano } from './recitalModel'
import type { PerformanceState } from '../audio/performanceState'


export function releaseScene(scene: Scene): void {
  const materials = new Set<Material>()
  const geometries = new Set<BufferGeometry>()
  scene.traverse(node => {
    if (!(node instanceof Mesh || node instanceof LineSegments)) return
    geometries.add(node.geometry)
    materials.add(node.material)
    if ('isInstancedMesh' in node) node.dispose()
  })
  materials.forEach(material => material.dispose())
  geometries.forEach(geometry => geometry.dispose())
}

export function moveAction(
  piano: Pick<Piano, 'keys' | 'faces' | 'pedal'>,
  state: Pick<PerformanceState, 'pressed' | 'pedal'> | undefined,
  instant: boolean,
  manualKey?: number,
): boolean {
  const keys = new Set(state?.pressed.map(note => note.midi))
  if (manualKey !== undefined) keys.add(manualKey)
  let moving = false
  piano.keys.forEach((key, index) => {
    const midi = index + 21
    const target = keys.has(midi) ? .07 : 0
    const delta = target - key.rotation.x
    const settled = instant || Math.abs(delta) < .001
    key.rotation.x += settled ? delta : delta * .48
    key.material.emissiveIntensity = 1.4 * key.rotation.x / .07
    key.material.color.copy(piano.faces[index]!).multiplyScalar(1 - key.rotation.x / .07)
    if (!settled) moving = true
  })
  const delta = (state?.pedal ? .21 : 0) - piano.pedal.rotation.x
  const settled = instant || Math.abs(delta) < .002
  piano.pedal.rotation.x += settled ? delta : delta * .39
  return moving || !settled
}
