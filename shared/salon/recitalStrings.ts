import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, type Group } from 'three'
import { billet, rod, type PianoFinishes } from './recitalParts'

function addStrings(body: Group, m: PianoFinishes): void {
  const wires: number[] = []
  const pins = new InstancedMesh(new CylinderGeometry(.003, .003, .019, 8), m.gold, 2 * 88)
  const transform = new Matrix4()
  for (let i = 0; i < 88; i++) {
    const t = i / 88
    const x = -.62 + 1.26 * t
    const dx = t < .27 ? .283 : -.412 * (1 - t)
    const end = -1.15 + 1.49 * t ** 1.15
    const y = t < .27 ? .91 : .88
    for (const offset of [-.002, .002]) {
      wires.push(x + offset, y, .7, x + dx + offset, y, end)
    }
    pins.setMatrixAt(i, transform.makeTranslation(x, y, .7))
    pins.setMatrixAt(i + 88, transform.makeTranslation(x + dx, y, end))
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(wires, 3))
  body.add(pins, new LineSegments(geometry, new LineBasicMaterial({ color: 0xb3854d })))
}

export function addHarp(body: Group, m: PianoFinishes, castFrame = false): void {
  addStrings(body, m)
  billet(body, m.frame, [1.392, .057, .134], [0, .859, .734])
  billet(body, m.gold, [1.392, .018, .018], [0, .898, .761])
  billet(body, m.felt, [1.295, .011, .024], [0, .883, .617])
  rod(body, m.frame, [-.4, .838, -1.15], [.01, .838, -.7], .035)
  rod(body, m.frame, [-.53, .838, -.822], [.61, .838, .354], .031)
  for (const [x, z] of [[-.559, -1.119], [-.016, -.937], [.179, -.734], [.315, -.258], [.487, .072]] as const) {
    rod(body, m.frame, [x, .81, z], [x, .95, z], .04)
    rod(body, m.gold, [x, .95, z], [x, .952, z], .025)
  }
  if (castFrame) return
  rod(body, m.frame, [-.615, .93, .719], [-.559, .93, -1.119], .026)
  rod(body, m.gold, [-.614, .954, .719], [-.556, .954, -1.1], .006)
  for (const [x, z, end] of [[-.281, -.937, -.016], [.012, -.734, .179], [.299, -.258, .315], [.526, .072, .487]] as const) {
    rod(body, m.frame, [x, .927, .724], [end, .927, z], .024)
    rod(body, m.gold, [x, .949, .724], [end, .949, z], .006)
    rod(body, m.gold, [x, .899, .742], [x, .959, .742], .033)
  }
}
