import {
  CanvasTexture, DirectionalLight, EquirectangularReflectionMapping, HemisphereLight, Mesh,
  MeshLambertMaterial, PlaneGeometry, Scene, SpotLight, SRGBColorSpace, type Texture,
} from 'three'

function texture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const image = document.createElement('canvas')
  image.width = width
  image.height = height
  paint(image.getContext('2d')!)
  const map = new CanvasTexture(image)
  map.colorSpace = SRGBColorSpace
  return map
}

function softboxes(ctx: CanvasRenderingContext2D): void {
  const sky = ctx.createLinearGradient(0, 0, 0, 512)
  sky.addColorStop(0, '#594936')
  sky.addColorStop(.39, '#221913')
  sky.addColorStop(.49, '#090705')
  sky.addColorStop(.52, '#362c28')
  sky.addColorStop(.6, '#140f0d')
  sky.addColorStop(1, '#070504')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 1024, 512)
  for (const [x, y, w, h] of [
    [105, 130, 79, 125], [192, 130, 8, 125], [422, 115, 82, 15], [625, 94, 142, 36],
    [712, 152, 5, 122], [860, 164, 43, 100], [910, 164, 6, 100],
    [67, 275, 32, 77], [109, 275, 4, 77], [334, 211, 29, 161], [375, 208, 6, 164],
    [561, 285, 101, 12], [832, 302, 50, 9], [917, 260, 8, 90], [1002, 211, 6, 143],
  ] as const) {
    const gradient = ctx.createLinearGradient(x, y, x + w, y + h)
    gradient.addColorStop(0, '#ffeecf')
    gradient.addColorStop(1, '#886e5a')
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, w, h)
  }
}

function stageFloor(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#503a23'
  ctx.fillRect(0, 0, 1536, 1536)
  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * 1536
    const y = Math.random() * 1536
    ctx.fillStyle = i % 2 ? '#966c4314' : '#1c130d19'
    ctx.fillRect(x, y, Math.random() * 190 + 55, Math.random() * 1.8)
  }
  for (let y = 0; y < 1536; y += 27) {
    ctx.fillStyle = '#110a0477'
    ctx.fillRect(0, y, 1536, 1)
    ctx.fillRect(Math.floor(500 + Math.random() * 520), y, 1, 27)
    ctx.fillStyle = '#f7cf9c17'
    ctx.fillRect(0, y + 1, 1536, 1)
  }
  // Diffuse contact shadows below each castor and at the center of the soundboard.
  ctx.translate(768, 768)
  ctx.scale(153.6, 153.6)
  for (const [x, z, radius] of [[0, 0, 1.54], [-.668, 1.007, .19], [.668, 1.007, .19], [-.305, -1.113, .19]] as const) {
    const shadow = ctx.createRadialGradient(x, z, 0, x, z, radius)
    shadow.addColorStop(0, '#030201')
    shadow.addColorStop(.42, '#110906bc')
    shadow.addColorStop(1, '#00000000')
    ctx.fillStyle = shadow
    ctx.fillRect(-5, -5, 10, 10)
  }
  const edge = ctx.createRadialGradient(0, 0, 1.35, 0, 0, 3.45)
  edge.addColorStop(0, '#02010100')
  edge.addColorStop(1, '#020101')
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = edge
  ctx.fillRect(-5, -5, 10, 10)
}

function backdrop(ctx: CanvasRenderingContext2D): void {
  const pool = ctx.createRadialGradient(535, 328, 24, 535, 328, 504)
  pool.addColorStop(0, '#392516')
  pool.addColorStop(.51, '#1c1009')
  pool.addColorStop(1, '#0d0806')
  ctx.fillStyle = pool
  ctx.fillRect(0, 0, 1024, 768)
}

export function lightRecital(scene: Scene, furnished = false): { textures: Texture[]; key: SpotLight } {
  const environment = texture(1024, 512, softboxes)
  environment.mapping = EquirectangularReflectionMapping
  scene.environment = environment
  scene.background = texture(1024, 768, backdrop)
  const wood = texture(1536, 1536, stageFloor)
  const floor = new Mesh(new PlaneGeometry(10, 10), new MeshLambertMaterial({
    map: wood, transparent: true, opacity: .95,
  }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const key = new SpotLight(0xffdaa5, 66, 9, .63, .84)
  key.position.set(1.9, 4, -.7)
  key.castShadow = true
  key.shadow.mapSize.set(1536, 1536)
  key.shadow.normalBias = .004
  key.shadow.bias = -.0002
  key.shadow.radius = 4
  if (furnished) {
    scene.add(key)
    wood.dispose()
    floor.geometry.dispose()
    floor.material.dispose()
    return { textures: [environment, scene.background], key }
  }
  const edge = new DirectionalLight(0xffdeae, .87)
  edge.position.set(-1.4, 2.2, -2.4)
  const fill = new DirectionalLight(0xfff3e8, .92)
  fill.position.set(-.92, 1, 1.9)
  scene.add(floor, key, edge, fill, new HemisphereLight(0xffefd7, 0x673716, .41))
  return { textures: [environment, scene.background, wood], key }
}
