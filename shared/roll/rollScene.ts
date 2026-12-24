import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import fibres from '../../assets/roll/model/paper.webp'
import relief from '../../assets/roll/model/paper-relief.webp'
import { HOLE_GAP, keyLeft } from './keyboard'
import { loadRods } from './rods'
import { FLANGE_REACH, holeRect, holeWidth, placeRoll, type KeySpan, type Rect, type RollPlace, type RollSpace } from './rollGeometry'
import type { Hole } from './rollNotes'
import { glowShader, holeShader, paperShader, shadowShader } from './rollShaders'

/** The canvas fills the page, so every coordinate in and out is a page coordinate. */
export type RollScene = {
  resize: (width: number, height: number, space: RollSpace) => void
  /** Slides the paper sideways together with the keyboard. Says whether it had to move. */
  setKeys: (keys: KeySpan) => boolean
  setDay: (day: boolean) => void
  /** How brightly the holes shine, from 0 to 1. */
  setLight: (light: number) => void
  setHoles: (holes: Hole[]) => void
  /** Holes drawn elsewhere while they turn into notes. */
  hide: (ids: Set<string>) => void
  render: (beat: number) => void
  holeRect: (hole: Hole, beat: number) => Rect | null
  dispose: () => void
}

const TILE = 300
/** Radius of the flange in the model. */
const FLANGE_RADIUS = 1.81
const GLOW_PAD = 1.7

/** `redraw` is called when a picture or a model has arrived. */
export function createRollScene(canvas: HTMLCanvasElement, redraw: () => void): RollScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -500, 500)
  const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.05)
  scene.environment = environment.texture
  const sun = new THREE.DirectionalLight('#fff0dc')
  sun.position.set(0.7, 1, 1.1)
  scene.add(sun)

  const uniforms = {
    uBeat: { value: 0 }, uUnit: { value: 1 }, uScroll: { value: 0 }, uLine: { value: 0 }, uSpool: { value: 1 }, uRadius: { value: 1 },
    uKeys: { value: new THREE.Vector2(0, 1) }, uPaperSpan: { value: new THREE.Vector2(0, 1) },
    uDay: { value: 0 }, uLight: { value: 1 }, uBars: { value: 0 }, uTile: { value: TILE },
    uFibres: { value: loadTile(fibres, redraw) }, uRelief: { value: loadTile(relief, redraw) },
  }
  const paper = sheet(paperShader, 1)
  const shadow = sheet(shadowShader, 0)
  scene.add(shadow, paper)
  const flanges = [-1, 1].map(side => {
    const holder = new THREE.Group()
    holder.rotation.y = side < 0 ? Math.PI : 0
    scene.add(holder)
    return { side, holder }
  })
  void loadRods().then(copy => {
    for (const { holder } of flanges) holder.add(drawLast(copy('Flange')))
    redraw()
  }).catch(() => undefined)

  let holes: Hole[] = []
  let punched = new THREE.Group()
  let hidden: THREE.InstancedBufferAttribute | undefined
  let height = 1
  let place: RollPlace = placeRoll({ ceiling: 0, line: 100, keys: { left: 0, width: 100 } })

  function sheet(shader: { vertexShader: string, fragmentShader: string }, order: number): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...shader, uniforms, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false }))
    mesh.frustumCulled = false
    mesh.renderOrder = order
    return mesh
  }

  function resize(width: number, nextHeight: number, space: RollSpace): void {
    height = nextHeight
    renderer.setSize(width, height, false)
    camera.right = width
    camera.top = height
    camera.updateProjectionMatrix()
    lay(placeRoll(space))
  }
  function setKeys(keys: KeySpan): boolean {
    if (keys.left === place.keys.left && keys.width === place.keys.width) return false
    lay(placeRoll({ ...place, keys }))
    return true
  }
  function lay(next: RollPlace): void {
    place = next
    const { keys, line, spool } = place
    uniforms.uKeys.value.set(keys.left, keys.width)
    uniforms.uPaperSpan.value.set(place.paper.x, place.paper.width)
    uniforms.uLine.value = height - line
    uniforms.uSpool.value = height - spool.y
    uniforms.uRadius.value = spool.radius
    uniforms.uUnit.value = place.beatPixels
    // The paper goes on a little behind the bar, whose upper edge is rounded.
    stretch(paper, { ...place.paper, height: place.paper.height + 6 })
    stretch(shadow, { x: place.paper.x - 70, y: place.paper.y, width: place.paper.width + 140, height: place.paper.height })
    const scale = spool.radius * FLANGE_REACH / FLANGE_RADIUS
    for (const { side, holder } of flanges) {
      holder.scale.setScalar(scale)
      holder.position.set(side < 0 ? place.paper.x - 1 : place.paper.x + place.paper.width + 1, height - spool.y, 0)
    }
  }
  function stretch(mesh: THREE.Mesh, rect: Rect): void {
    mesh.scale.set(rect.width, rect.height, 1)
    mesh.position.set(rect.x + rect.width / 2, height - rect.y - rect.height / 2, 0)
  }

  function setHoles(next: Hole[]): void {
    holes = next
    // A blank sheet has no bars yet.
    uniforms.uBars.value = next.length ? 1 : 0
    disposeTree(punched)
    scene.remove(punched)
    ;({ group: punched, hidden } = punch(holes, uniforms))
    scene.add(punched)
  }

  function render(beat: number): void {
    const travelled = beat * place.beatPixels
    uniforms.uBeat.value = beat
    // Far into a song the full distance is too long for the precision of a phone's graphics chip.
    uniforms.uScroll.value = travelled % (TILE * 2)
    for (const { side, holder } of flanges) holder.children[0]?.rotation.set(side * travelled / place.spool.radius, 0, 0)
    renderer.render(scene, camera)
  }

  function setDay(day: boolean): void {
    uniforms.uDay.value = day ? 1 : 0
    scene.environmentIntensity = day ? 0.95 : 0.3
    sun.intensity = day ? 2.2 : 0.5
  }
  function setLight(light: number): void {
    uniforms.uLight.value = light
  }
  function hide(ids: Set<string>): void {
    if (!hidden) return
    holes.forEach((hole, index) => hidden!.setX(index, ids.has(hole.id) ? 1 : 0))
    hidden.needsUpdate = true
  }
  function dispose(): void {
    disposeTree(scene)
    uniforms.uFibres.value.dispose()
    uniforms.uRelief.value.dispose()
    environment.dispose()
    renderer.dispose()
  }

  setDay(false)
  return { resize, setKeys, setDay, setLight, setHoles, hide, render, dispose, holeRect: (hole, beat) => holeRect(hole, beat, place) }
}

/** Solid things are drawn before see-through ones, which would put the shadow of the paper over the metal. */
function drawLast(part: THREE.Object3D): THREE.Object3D {
  part.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    object.renderOrder = 5
    object.material.transparent = true
  })
  return part
}

/** Raw values, because the shaders write the colours of the page. */
function loadTile(url: string, loaded: () => void): THREE.Texture {
  const texture = new THREE.TextureLoader().load(url, loaded)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function punch(holes: Hole[], uniforms: Record<string, THREE.IUniform>) {
  const group = new THREE.Group()
  const spans = new Float32Array(holes.flatMap(hole => [keyLeft(hole.midi) + 0.5, hole.start, hole.end, holeWidth(hole.midi) / 2]))
  const hands = new Float32Array(holes.map(hole => hole.staff === 'bass' ? 1 : 0))
  const hidden = new THREE.InstancedBufferAttribute(new Float32Array(holes.length), 1)
  const layer = (shader: { vertexShader: string, fragmentShader: string }, padding: number, order: number): void => {
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    geometry.setAttribute('aSpan', new THREE.InstancedBufferAttribute(spans, 4))
    geometry.setAttribute('aHand', new THREE.InstancedBufferAttribute(hands, 1))
    geometry.setAttribute('aHidden', hidden)
    geometry.instanceCount = holes.length
    const material = new THREE.ShaderMaterial({
      ...shader, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
      uniforms: { ...uniforms, uPad: { value: padding }, uGap: { value: HOLE_GAP } },
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = order
    group.add(mesh)
  }
  layer(glowShader, GLOW_PAD, 2)
  layer(holeShader, 0.1, 3)
  return { group, hidden }
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    object.geometry.dispose()
    for (const material of [object.material].flat() as THREE.Material[]) material.dispose()
  })
}
