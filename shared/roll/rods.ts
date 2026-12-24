import type * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import model from '../../assets/roll/model/rods.glb?url'

/** Turned parts from tools/roll/rods.py. Each points along x from its own origin, and the bare roller has a radius of 1. */
export type RodPart = 'Core' | 'Finial' | 'Flange' | 'Bracket'

/** Every scene keeps its own copy, because geometry and textures belong to one canvas. */
export async function loadRods(): Promise<(part: RodPart) => THREE.Object3D> {
  const { scene } = await new GLTFLoader().loadAsync(model)
  return part => {
    const found = scene.getObjectByName(part)
    if (!found) throw new Error(part)
    return found.clone()
  }
}
