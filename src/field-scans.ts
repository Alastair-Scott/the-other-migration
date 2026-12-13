import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bankDistance } from './biomes'
import { discovery } from './field'
import { ground, lengthOf, random, smooth, trail } from './journey'
import type { Land } from './land'
import { quality } from './quality'
import { fieldPlant } from './plant-wind'

const url = import.meta.env.BASE_URL + 'scans/'
const textures = new T.TextureLoader()
const keys = [
  'boulder',
  'stone',
  'log',
  'bark',
  'grass',
  'flower',
  'shrub',
  'sumac',
  'fern',
  'sorrel',
] as const
type Key = (typeof keys)[number]
// The scans are from different lighting conditions. Bring their shaded
// leaves into the same range before applying the light of each landscape.
const foliage: Partial<Record<Key, number>> = {
  grass: 1.45,
  flower: 1.06,
  shrub: 1.38,
  sumac: 0.93,
  fern: 1.6,
  sorrel: 1.86,
}
export const fieldMaps: Record<string, T.Texture> = {}

// The existing ground cover and rocks still work if an optional download fails.
const [models] = await Promise.all([
  new GLTFLoader().loadAsync(url + 'field.glb').catch(() => null),
  ...keys.map(async (key) => {
    const map = await textures.loadAsync(url + key + '.webp').catch(() => null)
    if (!map) return
    map.colorSpace = T.SRGBColorSpace
    map.flipY = false
    map.anisotropy = 4
    fieldMaps[key] = map
  }),
])

// Bake the broad skylight and the shaded base once per model. The maps
// already carry pore-scale relief and occlusion from the full-resolution scan.
const sources = new Map<string, T.BufferGeometry>()
models?.scene.traverse((node) => {
  if (!(node instanceof T.Mesh)) return
  const geometry: T.BufferGeometry = node.geometry
  const { position, normal } = geometry.attributes
  const key = keys.find((k) => node.name.startsWith(k))
  if (!key) return
  const plant = key in foliage
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
  for (let i = 0; i < position.count; i++) {
    const h = (position.getY(i) - min.y) / (max.y - min.y)
    const sky = plant
      ? 0.61 + h * 0.77 + Math.abs(normal.getY(i)) * 0.16
      : 0.57 + 0.49 * normal.getY(i) + 0.29 * h
    const light = sky * (0.26 + 0.74 * smooth(h / 0.45))
    colors.setXYZ(i, light, light, light)
  }
  geometry.setAttribute('color', colors)
  sources.set(node.name, geometry)
})

interface Placement {
  matrix: T.Matrix4
  tint: T.Color
}

const up = new T.Vector3(0, 1, 0)
// The sandstone and dry grass have quite warm albedo. Give the blue hour
// landscapes proportionally more blue sky fill than the sunlit plains.
const light = [
  [1.48, 1.16, 0.91],
  [0.22, 0.64, 0.84],
  [0.13, 0.43, 1.42],
  [0.58, 0.46, 1.87],
  [0.22, 0.12, 0.51],
  [1.53, 1.34, 1.08],
] as const

export function* fieldScans({ id, scene, obstacles, ticks, lods }: Land) {
  if (!models) return
  const r = random(4315 + id)
  const growth = random(1740 + id)
  const wind = new T.Uniform(0)
  ticks.push((time) => {
    wind.value = time
  })
  const end = lengthOf(id) - 5
  const materials = new Map<Key, T.MeshBasicMaterial>()
  const meshes = new Map<string, T.BufferGeometry>()
  function local(name: string) {
    const stored = meshes.get(name)
    if (stored) return stored
    const geo = sources.get(name)?.clone()
    if (geo) {
      meshes.set(name, geo)
      lods.add(geo)
    }
    return geo
  }
  const sun = new T.Color().fromArray(light[id / 2])
  const dry = id !== 4
  const clear = (x: number, s: number) =>
    bankDistance(id, x, s) > 1.1 &&
    discovery({ id, x, s, yaw: 0 }, 4) < 0 &&
    !obstacles.some((o) => Math.hypot(o.x - x, o.s - s) < o.radius + 1.3)

  // Each section can be culled independently. A tuft or a whole group of
  // identical stones takes one instanced draw and shares the source buffers.
  for (let start = 4; start < end; start += 44) {
    const batches = new Map<string, Placement[]>()
    const stop = Math.min(end, start + 44)
    function place(key: Key, x: number, s: number, scale: number, sink: number, rand = r) {
      if (!fieldMaps[key]) return
      const variants = key === 'grass' ? 3 : key === 'bark' ? 2 : 1
      const name = variants === 1 ? key : key + Math.floor(rand() * variants)
      const group = batches.get(name) ?? []
      batches.set(name, group)
      const slope = new T.Vector3(
        ground(id, x - 0.5, s) - ground(id, x + 0.5, s),
        1,
        ground(id, x, s + 0.5) - ground(id, x, s - 0.5),
      ).normalize()
      const turn = new T.Quaternion().setFromUnitVectors(up, slope)
      turn.multiply(new T.Quaternion().setFromAxisAngle(up, rand() * Math.PI * 2))
      const matrix = new T.Matrix4().compose(
        new T.Vector3(x, ground(id, x, s) - sink * scale, -s),
        turn,
        new T.Vector3(0.9 + rand() * 0.2, 0.8 + rand() * 0.3, 1).multiplyScalar(scale),
      )
      const tint = sun.clone().multiplyScalar(0.81 + 0.4 * rand())
      const gain = foliage[key]
      if (gain) {
        tint.multiplyScalar(gain)
        const ochre = id === 0 || id === 10 ? 0.18 + 0.2 * Math.sin(0.49 * x + 0.28 * s) : 0
        tint.r *= 1 + ochre
        tint.g *= 1 - ochre * 0.43
      }
      group.push({ matrix, tint })
    }
    for (let s = start + 3; s < stop; s += 11 + 9 * r()) {
      const side = r() < 0.5 ? -1 : 1
      const x = trail(id, s) + side * (3.6 + 1.6 * r())
      if (!clear(x, s)) continue
      if (r() < 0.36) {
        place('log', x, s, 0.61 + 0.27 * r(), 0.04)
      } else if (fieldMaps.boulder) {
        const scale = 0.47 + r() * 0.34
        place('boulder', x, s, scale, 0.35)
        obstacles.push({ x, s, radius: scale * 1.2 + 0.18 })
      }
      place('stone', x - side * 1.06, s - 0.24, 0.45 + 0.54 * r(), 0.13)
      place('stone', x - side * 1.36, s + 0.38, 0.22 + 0.3 * r(), 0.09)
    }
    if (dry) {
      for (let s = start + r(); s < stop; s += 1.6 + r() * 2.5) {
        const side = r() < 0.5 ? -1 : 1
        const x = trail(id, s) + side * (1.16 + r() * 0.72)
        if (!clear(x, s)) continue
        place('grass', x, s, 1.4 + r() * 1.1, 0.007)
        place('grass', x + side * 0.24, s - 0.2, 1.1 + r() * 0.8, 0.007)
        if (r() < 0.18) place('flower', x - side * 0.23, s + 0.19, 1.7 + r() * 0.85, 0.008)
      }
    }
    // Independent seed keeps existing rocks and obstacles fixed. Taller
    // woody plants grow behind the flowers, leaving the path open.
    for (let s = start + growth() * 3; s < stop; s += 4.5 + growth() * 6.5) {
      const side = growth() < 0.5 ? -1 : 1
      const x = trail(id, s) + side * (2.3 + growth() * 1.8)
      if (!clear(x, s)) continue
      const shaded = id === 2 || id === 8
      const damp = !dry || bankDistance(id, x, s) < 4 || (shaded && growth() < 0.74)
      if (damp) {
        place('fern', x, s, 1.36 + growth() * 0.81, 0.01, growth)
        place('fern', x - side * 0.4, s + 0.57, 0.8 + growth() * 0.55, 0.01, growth)
      } else {
        const key = growth() < 0.56 ? 'shrub' : 'sumac'
        place(key, x, s, (key === 'shrub' ? 2.22 : 1.5) * (0.83 + growth() * 0.64), 0.026, growth)
        if (growth() < 0.44) place(key, x + side * 0.45, s + 0.58, 1.1 + growth() * 0.65, 0.02, growth)
      }
      if (!dry) continue
      const bloom = shaded ? 'sorrel' : 'flower'
      const count = 2 + Math.floor(growth() * 3)
      for (let i = 0; i < count; i++) {
        const z = s + 0.47 * Math.sin(i * 2.4) + growth() * 0.32
        const edge = trail(id, z) + side * (1.07 + growth() * 0.35)
        if (clear(edge, z))
          place(bloom, edge, z, (shaded ? 4.3 : 1.9) * (0.65 + growth() * 0.67), 0.004, growth)
      }
    }
    if (dry)
      for (let s = start + growth() * 1.2; s < stop; s += 2.7 + growth() * 3.6) {
        const x = trail(id, s) + (growth() < 0.5 ? -1 : 1) * (0.63 + 0.66 * growth())
        if (!clear(x, s)) continue
        place('bark', x, s, 0.49 + growth() * 0.63, 0.002, growth)
      }
    for (const [name, batch] of batches) {
      const key = keys.find((k) => name.startsWith(k))!
      const plant = key in foliage
      let material = materials.get(key)
      if (!material) {
        material = new T.MeshBasicMaterial({
          map: fieldMaps[key],
          vertexColors: true,
          side: plant ? T.DoubleSide : T.FrontSide,
          alphaTest: plant ? 0.32 : 0,
        })
        if (plant) fieldPlant(material, wind)
        else material.name = 'fieldScan'
        materials.set(key, material)
      }
      const near = local(name)!
      const far = local(name + 'Far') ?? near
      const mesh = new T.InstancedMesh(near, material, batch.length)
      batch.forEach(({ matrix, tint }, i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, tint)
      })
      if (!plant) mesh.layers.enable(1)
      mesh.computeBoundingSphere()
      const bounds = mesh.boundingSphere!
      ticks.push((_time, x, s) => {
        const distance = Math.hypot(x - bounds.center.x, s + bounds.center.z) - bounds.radius
        mesh.visible =
          distance < (plant ? quality.grass * 1.6 : key === 'bark' ? quality.grass : 54 + quality.models)
        mesh.geometry = distance < quality.models ? near : far
        if (plant) mesh.count = Math.ceil(batch.length * quality.vegetation)
      })
      scene.add(mesh)
    }
    yield
  }
}
