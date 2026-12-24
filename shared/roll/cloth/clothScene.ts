import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import bends from '../../../assets/roll/model/cloth.bin?url'
import header from '../../../assets/roll/model/cloth.json'
import linen from '../../../assets/roll/model/linen.webp'
import relief from '../../../assets/roll/model/linen-relief.webp'
import hem from '../../../assets/roll/model/side-hem.webp'
import { loadRods } from '../rods'
import { layBends, readCloth, travelAt, type Cloth, type ClothPart } from './clothMotion'
import { createSheet, shapeSheet, type SheetEnd, type SheetSize } from './clothSheet'
import { clothShader } from './clothShaders'

/** Where the sheet hangs on the canvas, in page pixels. */
export type ClothFrame = SheetSize & { left: number, top: number }
export type ClothPose = {
  shown: number
  paid: number
  /** Which part of the simulation bends the sheet, and how far into it. */
  bend?: { part: Exclude<ClothPart, 'rest'>, seconds: number }
  /** Distance between the two printed pages. */
  seam: number
  /** Hides the print once the page itself is in front. */
  printed: boolean
  /** The rollers come down from above, from 1 to 0. */
  arriving: number
}
export type ClothScene = {
  resize: (width: number, height: number, frame: ClothFrame) => void
  print: (side: 'first' | 'second', page: HTMLCanvasElement) => void
  /** Counts cloth that has gone round the roller for good, so the weave stays where it was when the pages are numbered again. */
  wind: (by: number) => void
  light: (dark: number, beam: number) => void
  /** Share of a move that is done after this time. */
  travel: (part: 'fall' | 'rise', seconds: number) => number
  render: (pose: ClothPose) => void
  dispose: () => void
}

/** One tile of linen covers this many pixels. Keep in step with tools/roll/trim.py. */
export const LINEN_TILE = 132
const HEM_WIDTH = 30
const COLUMNS = 97
const HANG_ROWS = 73
const FIELD = 24
const ARRIVE_FROM = 96
/** Core of the upper roller, and the length of the bare wood beside the cloth. */
const CORE_LENGTH = 12
const BARE_WOOD = 14

export async function createClothScene(canvas: HTMLCanvasElement): Promise<ClothScene> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const [cloth, part, textures] = await Promise.all([loadCloth(), loadRods(), Promise.all([linen, relief, hem].map(loadTile))])
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FIELD, 1, 10, 8000)
  const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.05)
  scene.environment = environment.texture
  const lamp = new THREE.DirectionalLight('#ffe9cc', 2)
  lamp.position.set(0.5, 0.75, 0.8)
  scene.add(lamp)

  const sheet = createSheet(COLUMNS, HANG_ROWS)
  const rest = new Float32Array(HANG_ROWS * COLUMNS * 3)
  const moving = new Float32Array(rest.length)
  layBends(cloth, 'rest', 0, sheet.across, sheet.down, rest)
  // The rod in the hem draws the last folds straight.
  for (let i = 0; i < rest.length; i++) rest[i]! *= Math.min(1, (1 - sheet.down[Math.floor(i / (COLUMNS * 3))]!) * 9)

  const pages = { first: createPage(), second: createPage() }
  const uniforms = {
    uLinen: { value: textures[0] }, uRelief: { value: textures[1] }, uHem: { value: textures[2] },
    uFirst: { value: pages.first }, uSecond: { value: pages.second }, uPage: { value: new THREE.Vector2(1, 1) },
    uTile: { value: LINEN_TILE }, uHemWidth: { value: HEM_WIDTH }, uWoven: { value: 0 }, uSeam: { value: 0 }, uPrint: { value: 0 }, uBeam: { value: 0 }, uDark: { value: 0 },
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(sheet.positions, 3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('aCloth', new THREE.BufferAttribute(sheet.cloth, 2).setUsage(THREE.DynamicDrawUsage))
  geometry.setIndex(sheet.triangles)
  const linenMesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...clothShader, uniforms, side: THREE.DoubleSide }))
  linenMesh.frustumCulled = false

  const hanging = new THREE.Group()
  const upper = buildRoller(part, true)
  const lower = buildRoller(part, false)
  hanging.add(linenMesh, upper.group, lower.group)
  scene.add(hanging)

  let frame: ClothFrame = { left: 0, top: 0, width: 100, height: 100, roller: 10, lower: 10, bolt: true }
  let wound = 0

  function resize(width: number, height: number, next: ClothFrame): void {
    frame = next
    renderer.setSize(width, height, false)
    // At this distance one unit in the plane of the sheet is one pixel of the page.
    camera.aspect = width / height
    camera.position.set(width / 2, -height / 2, height / 2 / Math.tan(THREE.MathUtils.degToRad(FIELD / 2)))
    camera.updateProjectionMatrix()
    hanging.position.set(frame.left + frame.width / 2, -frame.top, 0)
    uniforms.uPage.value.set(frame.width, frame.height)
    upper.fit(frame.width, frame.roller)
    lower.fit(frame.width, frame.lower)
  }

  function render(pose: ClothPose): void {
    const { shown, paid, bend, seam, printed, arriving } = pose
    bendSheet(shown, paid, bend)
    const end = shapeSheet(sheet, frame, { shown, paid, bends: moving })
    geometry.attributes.position!.needsUpdate = geometry.attributes.aCloth!.needsUpdate = true
    geometry.computeVertexNormals()
    uniforms.uSeam.value = seam
    uniforms.uWoven.value = wound
    uniforms.uPrint.value = printed ? 1 : 0
    hanging.position.y = -frame.top + arriving * ARRIVE_FROM
    upper.pose({ x: 0, y: 0, z: -frame.roller, slope: 0, lean: 0 }, -(paid + wound) / frame.roller)
    lower.pose({ ...end, z: end.z - frame.lower }, frame.bolt ? -(paid + shown + wound) / frame.lower : 0)
    renderer.render(scene, camera)
  }
  function bendSheet(shown: number, paid: number, bend: ClothPose['bend']): void {
    if (!bend) return moving.set(rest)
    // Falling, the simulated sheet moves with the cloth. Winding on, it stays in the window the cloth runs through.
    const down = bend.part === 'fall' ? sheet.down.map(share => (paid + share * shown) / frame.height) : sheet.down
    layBends(cloth, bend.part, bend.seconds, sheet.across, down, moving)
    const calm = bend.part === 'fall' ? shown / frame.height : 1
    for (let i = 0; i < moving.length; i++) moving[i]! += rest[i]! * calm
  }

  function print(side: 'first' | 'second', page: HTMLCanvasElement): void {
    pages[side].image = page
    pages[side].dispose()
    pages[side].needsUpdate = true
  }
  function wind(by: number): void {
    wound += by
  }
  function light(dark: number, beam: number): void {
    uniforms.uDark.value = dark
    uniforms.uBeam.value = beam
    scene.environmentIntensity = 0.5 - 0.3 * dark
    lamp.intensity = 1.3 - 0.75 * dark
  }
  function dispose(): void {
    scene.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      object.material.dispose()
    })
    for (const texture of [...textures, pages.first, pages.second, environment]) texture.dispose()
    renderer.dispose()
  }

  light(0, 0)
  return { resize, print, wind, light, render, dispose, travel: (part, seconds) => travelAt(cloth, part, seconds) }
}

async function loadCloth(): Promise<Cloth> {
  const response = await fetch(bends)
  if (!response.ok) throw new Error('cloth')
  return readCloth(header, await response.arrayBuffer())
}

/** Raw values, because the shader writes the colours of the page. */
async function loadTile(url: string): Promise<THREE.Texture> {
  const texture = await new THREE.TextureLoader().loadAsync(url)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}
function createPage(): THREE.Texture {
  const texture = new THREE.CanvasTexture(Object.assign(document.createElement('canvas'), { width: 2, height: 2 }))
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  return texture
}

/** A walnut core with turned ends. The upper one hangs in two brass arms. */
function buildRoller(part: Awaited<ReturnType<typeof loadRods>>, held: boolean) {
  const group = new THREE.Group()
  const turning = new THREE.Group()
  const core = part('Core')
  turning.add(core)
  const ends = [-1, 1].map(side => {
    const holder = new THREE.Group()
    holder.rotation.y = side < 0 ? Math.PI : 0
    const finial = part('Finial')
    holder.add(finial)
    turning.add(holder)
    return { side, holder }
  })
  const arms = held ? [-1, 1].map(side => {
    const arm = part('Bracket')
    group.add(arm)
    return { side, arm }
  }) : []
  group.add(turning)

  function fit(width: number, clothRadius: number): void {
    // The cloth lies around the wood, so the wood is a little thinner.
    const unit = clothRadius / 1.35
    const reach = width / 2 + BARE_WOOD
    core.scale.set(2 * reach / CORE_LENGTH, unit, unit)
    core.position.x = -reach
    for (const { side, holder } of ends) {
      holder.scale.setScalar(unit)
      holder.position.x = side * reach
    }
    for (const { side, arm } of arms) {
      arm.scale.set(side * unit, unit, unit)
      arm.position.x = side * (reach + unit * 0.2)
    }
  }
  function pose({ x, y, z, slope, lean }: SheetEnd, turned: number): void {
    const length = -2 * core.position.x || 1
    group.position.set(x, y, z)
    group.rotation.set(0, -Math.atan2(lean, length), Math.atan2(slope, length))
    turning.rotation.x = turned
  }
  return { group, fit, pose }
}
