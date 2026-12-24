import { Group, Mesh, MeshStandardMaterial, Shape, ShapeGeometry, ShaderMaterial, type Color, Matrix4, type BufferGeometry } from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

// The profile is drawn in x, -z. The hinge runs the full straight bass edge.
function profile(offset = 0, front = .884): Shape {
  const rim = new Shape()
  rim.moveTo(-.762 + offset, -front + offset)
  rim.lineTo(.762 - offset, -front + offset)
  rim.lineTo(.762 - offset, -Math.min(.54, front - offset))
  rim.bezierCurveTo(.762 - offset, .23, .28 - offset, .027, .224 - offset, .75)
  rim.bezierCurveTo(.159 - offset, 1.52 - offset, -.762 + offset, 1.44 - offset, -.762 + offset, .96)
  rim.closePath()
  return rim
}


function lidReflection(hinge:Group):Reflector {
  const panel=new Group()
  hinge.add(panel)
  panel.position.x=.762
  // A real reflection of the harp on the underside of the raised lid.
  const underside = new ShapeGeometry(new Shape(profile(.006, .51).getPoints(48).map(p => p.setY(-p.y))))
  const reflection = new Reflector(underside, { color: 0x454545, textureWidth: 1024, textureHeight: 768, multisample: 2 })
  if (reflection.material instanceof ShaderMaterial) {
    reflection.material.fragmentShader = `
      uniform sampler2D tDiffuse;
      varying vec4 vUv;
      void main() {
        vec3 reflected = texture2DProj(tDiffuse, vUv).rgb;
        gl_FragColor = vec4(.16 * reflected / (1. + reflected), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }
  const lastLid = new Matrix4()
  const renderMirror = reflection.onBeforeRender.bind(reflection)
  const lastView = new Matrix4()
  const lastProjection = new Matrix4()
  reflection.onBeforeRender = (...args): void => {
    const camera = args[2]
    if (reflection.matrixWorld.equals(lastLid) && camera.matrixWorld.equals(lastView) && camera.projectionMatrix.equals(lastProjection)) return
    lastLid.copy(reflection.matrixWorld)
    lastView.copy(camera.matrixWorld)
    lastProjection.copy(camera.projectionMatrix)
    renderMirror(...args)
  }
  reflection.position.y = -.005
  reflection.rotation.x = Math.PI / 2
  panel.add(reflection)

  return reflection
}
type Key = Mesh<BufferGeometry, MeshStandardMaterial>
export type Piano = { body: Group; keys: Key[]; faces: Color[]; pedal: Group; mirror: Reflector }

export function grandPiano(body: Group): Piano {
  const keys=Array.from({length:88},(_,i)=>{
    const key=body.getObjectByName('key'+(21+i)) as Key
    key.material=key.material.clone()
    key.material.emissive.setHex(0xff7314)
    key.receiveShadow=true
    return key
  })
  const pedal=body.getObjectByName('Sustain') as Group
  const mirror=lidReflection(body.getObjectByName('Lid') as Group)
  return { body, keys, faces: keys.map(key => key.material.color.clone()), pedal, mirror }
}
