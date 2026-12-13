import { materials, panoramas } from './surface'
import type { WebGPU } from './webgpu'
import { Timers, type Sample } from './metrics'
import { quality, options } from './quality'
import { LightPass, sunMap } from './light'
import * as T from 'three'
import { arch, tunnel, type Gate } from './crossing'
import { inscriptionMaps } from './inscriptions'
import { beasts } from './herd-mesh'
import { fieldScans, fieldMaps } from './field-scans'
import { grove, guidingSeeds } from './flora'
import { type Position, gates, gateAt, passage, through, ground, smooth } from './journey'
import { sky, terrain, type Land, motes } from './land'
import { ponds } from './biomes'
import { pondStride } from './water'
import { grainHead } from './meadow'
import { sprig } from './canopy'
import { petalMap } from './petal-map'
import { waves } from './wave-map'
import { release } from './sculpt'
import { wonders } from './wonders'
import { encounters } from './encounters'
import { wildlife } from './wildlife'

interface World extends Land {
  doors: Gate[]
  shadow?: ReturnType<typeof sunMap>
}
function* create(id: number, memories: T.Texture[]): Generator<void, World> {
  const w: World = { id, scene: new T.Scene(), ticks: [], obstacles: [], doors: [], lods: new Set() }
  if (passage(id)) yield* tunnel(w)
  else {
    sky(w)
    yield* terrain(w, memories)
    yield* grove(w)
    yield* fieldScans(w)
  }
  motes(w)
  guidingSeeds(w)
  yield
  yield* wildlife(w)
  yield
  yield* encounters(w)
  yield* wonders(w)
  for (const dir of gates(id)) w.doors.push(arch(w, dir))
  w.scene.updateMatrixWorld(true)
  return w
}

const frustum = new T.Frustum(),
  vp = new T.Matrix4(),
  plane = new T.Plane()
const clip = new T.Vector4(),
  q = new T.Vector4()

// Replace the near plane with the archway itself. In an offscreen view this
// hides everything between the virtual camera and the far side of the opening.
function clipAt(camera: T.PerspectiveCamera, s: number, dir: number) {
  if (dir === 0) plane.setComponents(0, 1, 0, -s)
  else plane.setComponents(0, 0, -dir, -dir * s)
  plane.applyMatrix4(camera.matrixWorldInverse)
  if (Math.abs(plane.constant) < 0.045) return
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant - 0.001)
  const m = camera.projectionMatrix.elements
  q.set(Math.sign(clip.x) / m[0], Math.sign(clip.y) / m[5], -1, (1 + m[10]) / m[14])
  const dot = clip.dot(q)
  if (dot <= 0.001) return
  clip.multiplyScalar(2 / dot)
  m[2] = clip.x
  m[6] = clip.y
  m[10] = clip.z + 1
  m[14] = clip.w
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}

// Only shade the rectangle the player can actually see through the arch.
// If it straddles the camera plane we need the entire target.
const corner = new T.Vector4()
function windowToArch(
  face: Gate['face'],
  rt: T.WebGLRenderTarget,
  viewProjection: T.Matrix4,
  reflection?: T.Matrix4,
) {
  rt.scissorTest = false
  const points = face.geometry.attributes.position
  let left = 1,
    right = -1,
    bottom = 1,
    top = -1
  // The water pass samples this same texture from below the waterline.
  for (const matrix of reflection ? [viewProjection, reflection] : [viewProjection]) {
    for (let i = 0; i < points.count; i++) {
      corner.set(points.getX(i), points.getY(i), face.position.z, 1).applyMatrix4(matrix)
      if (corner.w <= 0.01) return
      const x = corner.x / corner.w,
        y = corner.y / corner.w
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.max(top, y)
      bottom = Math.min(bottom, y)
    }
  }
  const x = Math.min(rt.width, Math.max(0, Math.floor((left + 1) * 0.5 * rt.width) - 2))
  const y = Math.min(rt.height, Math.max(0, Math.floor((bottom + 1) * 0.5 * rt.height) - 2))
  const w = Math.ceil((right + 1) * 0.5 * rt.width) + 2 - x
  const h = Math.ceil((top + 1) * 0.5 * rt.height) + 2 - y
  rt.scissor.set(x, y, Math.max(0, Math.min(rt.width - x, w)), Math.max(0, Math.min(rt.height - y, h)))
  rt.scissorTest = true
}

// Project the rim into the reflected image. Leave room for displaced ripples
// and use the full view when the near plane cuts the pond.
function waterWindow(mesh: T.Mesh, camera: T.PerspectiveCamera, target: T.WebGLRenderTarget) {
  target.scissorTest = false
  const pos = mesh.geometry.getAttribute('position')
  let x0 = 1,
    x1 = 0,
    y0 = 1,
    y1 = 0
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
  for (let i = pondStride - 1; i < pos.count; i += pondStride) {
    corner.set(pos.getX(i), 0, pos.getZ(i), 1).applyMatrix4(vp)
    if (corner.w <= 0.01) return
    const x = 0.5 + (0.5 * corner.x) / corner.w,
      y = 0.5 - (0.5 * corner.y) / corner.w
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const w = target.width,
    h = target.height
  const x = Math.max(0, Math.floor((x0 - 0.055) * w)),
    y = Math.max(0, Math.floor((y0 - 0.09) * h))
  target.scissor.set(
    x,
    y,
    Math.max(1, Math.min(w, Math.ceil((x1 + 0.055) * w)) - x),
    Math.max(1, Math.min(h, Math.ceil((y1 + 0.09) * h)) - y),
  )
  target.scissorTest = true
}

export class Journey {
  private renderer?: T.WebGLRenderer
  private timers?: Timers
  readonly canvas: HTMLCanvasElement
  readonly device: string
  readonly engine: string
  benchmarking = false
  private light = new LightPass()
  private worlds = new Map<number, World>()
  private building = new Map<number, ReturnType<typeof create>>()
  private cameras = Array.from({ length: 3 }, () => new T.PerspectiveCamera(66, 1, 0.012, 300))
  private mirrorCamera = new T.PerspectiveCamera()
  private mirrorProjection = new T.Matrix4()
  private reflection = new T.WebGLRenderTarget(640, 360, { colorSpace: T.SRGBColorSpace })
  private memories = Array.from(
    { length: 5 },
    () => new T.WebGLRenderTarget(512, 320, { colorSpace: T.SRGBColorSpace }),
  )
  private recorded = new Set<number>()
  private targets = Array.from(
    { length: 4 },
    () => new T.WebGLRenderTarget(1, 1, { colorSpace: T.SRGBColorSpace }),
  )
  private usedTargets = new Set<T.WebGLRenderTarget>()
  private updated = new Set<number>()
  private t = 0
  private eye = 1.63
  private roll = 0
  private pitch = 0
  private still = 0
  private end = 0
  private active = -1
  private preload = 0
  constructor(readonly gpu?: WebGPU) {
    if (gpu) {
      this.canvas = gpu.canvas
      this.device = gpu.device
      this.engine = gpu.name
    } else {
      const renderer = (this.renderer = new T.WebGLRenderer({
        antialias: false,
        powerPreference: 'high-performance',
      }))
      renderer.info.autoReset = false
      this.canvas = renderer.domElement
      const gl = renderer.getContext() as WebGL2RenderingContext
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      this.device = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
      this.engine = 'Three.js WebGL 2'
      this.timers = new Timers(gl)
    }
    this.resize()
    this.get(0)
    this.get(1)
  }
  resize(scale = 1) {
    const w = innerWidth,
      h = innerHeight
    const ratio =
      ((Math.min(devicePixelRatio, quality.height / h, (quality.height * 16) / 9 / w) * options.resolution) /
        100) *
      scale
    const width = Math.max(1, Math.floor(w * ratio)),
      height = Math.max(1, Math.floor(h * ratio))
    if (this.renderer) {
      this.renderer.setSize(width, height, false)
      this.light.resize(width, height)
    } else this.gpu!.resize(width, height)
    for (const world of this.worlds.values()) {
      if (world.shadow && world.shadow.map.width !== quality.shadows * 640) {
        world.shadow.map.dispose()
        world.shadow = undefined
      }
    }
    for (const cam of this.cameras) cam.aspect = w / h
    this.reflection.setSize(Math.ceil(width * quality.reflection), Math.ceil(height * quality.reflection))
  }
  // Estimate allocated RGBA8 + depth attachments, their MSAA buffers,
  // and the shared mipmapped assets. This excludes driver overhead.
  private textureBytes() {
    let bytes = 0
    for (const key of ['soil', 'bark', 'stone'] as const) {
      for (const map of [materials[key].albedo, materials[key].relief, materials[key].arm]) {
        const img = map.image as { width: number; height: number }
        bytes += (img.width * img.height * 4 * 4) / 3
      }
    }
    for (const map of [
      waves,
      grainHead,
      sprig,
      petalMap,
      ...inscriptionMaps(),
      ...Object.values(panoramas),
      ...Object.values(fieldMaps),
      ...Object.values(beasts).flatMap((b) => [b.coat, b.normal]),
    ]) {
      if (!map) continue
      const image = map.image as { width: number; height: number }
      bytes += (image.width * image.height * 4 * 4) / 3
    }
    for (const rt of [this.light.target, ...this.targets, this.reflection]) {
      bytes += rt.width * rt.height * 8 * (1 + rt.samples)
    }
    for (const w of this.worlds.values()) if (w.shadow) bytes += w.shadow.map.width * w.shadow.map.height * 8
    return bytes + this.recorded.size * 512 * 320 * 8
  }
  features() {
    if (!this.gpu) return {}
    const samples = quality.samples ? 4 : 0
    return { shadows: null, taps: null, fog: null, samples }
  }
  startTiming() {
    this.timers?.start()
  }
  measure(ms: number, cpu: number): Sample {
    const info = this.renderer?.info
    const stats = info
      ? {
          calls: info.render.calls,
          triangles: info.render.triangles,
          textures: info.memory.textures,
          textureBytes: this.textureBytes(),
        }
      : this.gpu!.stats()
    const sample = { ms, cpu, ...stats }
    this.timers?.finish(sample)
    return sample
  }
  reset() {
    cancelAnimationFrame(this.preload)
    this.active = -1
    for (const w of this.worlds.values()) {
      w.shadow?.map.dispose()
      release(w.scene, w.lods)
    }
    this.worlds.clear()
    this.building.clear()
  }
  private build(id: number, deadline: number) {
    const existing = this.worlds.get(id)
    if (existing) return existing
    const builder =
      this.building.get(id) ??
      create(
        id,
        this.memories.map((m) => m.texture),
      )
    this.building.set(id, builder)
    do {
      const result = builder.next()
      if (result.done) {
        this.worlds.set(id, result.value)
        this.building.delete(id)
        return result.value
      }
    } while (performance.now() < deadline)
  }
  get(id: number) {
    return this.build(id, Infinity)!
  }
  private prepare(id: number) {
    if (this.active === id) return
    this.active = id
    cancelAnimationFrame(this.preload)
    for (const key of this.building.keys()) if (Math.abs(id - key) > 2) this.building.delete(key)
    // Keep the immediate approaches resident in either direction.
    for (const [key, world] of this.worlds)
      if (Math.abs(id - key) > 2) {
        world.shadow?.map.dispose()
        release(world.scene, world.lods)
        this.worlds.delete(key)
      }
    if (this.benchmarking) return
    // Don't generate another landscape or upload its buffers at a threshold.
    // Both ends of a passage were already prepared on the approach.
    const nearby = passage(id) ? [id + 1, id - 1] : [id + 1, id - 1, id + 2, id - 2]
    const queue = nearby.filter((n) => n >= 0 && n <= 10 && !this.worlds.has(n))
    const start = performance.now() + (id === 0 ? 0 : 1600)
    const build = () => {
      const n = queue[0]
      if (n === undefined) return
      if (performance.now() >= start) {
        const w = this.build(n, performance.now() + 2.35)
        if (w) {
          queue.shift()
          if (this.renderer && quality.shadows && !passage(n) && n !== 8 && !w.shadow)
            w.shadow = sunMap(this.renderer, w)
        }
      }
      this.preload = requestAnimationFrame(build)
    }
    this.preload = requestAnimationFrame(build)
  }
  draw(p: Position, pitch: number, bob: number, time: number, still: number, end: number, inversion = 0) {
    this.prepare(p.id)
    this.renderer?.info.reset()
    this.gpu?.begin(time)
    this.t = time
    this.still = still
    this.end = end
    this.pitch = pitch
    this.roll = Math.PI * inversion
    this.eye = (ground(p.id, p.x, p.s) + 1.63 + bob) * (1 - inversion) + 20.37 * inversion
    this.updated.clear()
    this.usedTargets.clear()
    this.view(p, 0, null)
  }
  private view(p: Position, depth: number, target: T.WebGLRenderTarget | null, via?: number) {
    const { id } = p,
      world = this.get(id),
      cam = this.cameras[depth]
    cam.position.set(p.x, this.eye, -p.s)
    cam.rotation.set(this.pitch, p.yaw, this.roll, 'YXZ')
    cam.updateMatrixWorld()
    const nearest = Math.min(...world.doors.map((door) => Math.abs(gateAt(id, door.dir) - p.s)))
    cam.near = Math.max(0.00002, Math.min(0.012, nearest * 0.45))
    cam.updateProjectionMatrix()
    if (via) clipAt(cam, via === 1 ? 0 : gateAt(id, 1), via)
    if (!this.updated.has(id)) {
      for (const fn of world.ticks) fn(this.t, p.x, p.s, this.still, this.end)
      this.updated.add(id)
    }
    let reflectionWeight = 0
    if (world.water) {
      const { mesh, mirror, lakeData } = world.water
      mirror.value = null
      lakeData.z = 0
      const pond = ponds[id]
      const weight = pond ? smooth((37 - Math.hypot(p.x - pond.x, p.s - pond.s)) / 11) : 1
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
      if (
        quality.reflection &&
        !depth &&
        weight > 0 &&
        this.pitch < (cam.fov * Math.PI) / 360 &&
        frustum.intersectsObject(mesh)
      ) {
        const camera = this.mirrorCamera.copy(cam)
        camera.position.y = 2 * mesh.position.y - this.eye
        camera.rotation.set(-this.pitch, p.yaw, -this.roll, 'YXZ')
        camera.updateMatrixWorld()
        clipAt(camera, mesh.position.y, 0)
        this.mirrorProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        reflectionWeight = weight
      }
    }
    for (const { dir, face } of world.doors) {
      const side = (gateAt(id, dir) - p.s) * dir
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
      face.visible =
        depth < 2 &&
        dir !== -(via ?? 0) &&
        Math.abs(side) < (passage(id) ? 90 : 76) &&
        frustum.intersectsObject(face)
      if (!face.visible) continue
      // Only a second arch seen through the first uses a reduced target.
      const fraction = (depth ? 0.5 : 1) * quality.portal
      const width = Math.ceil(this.canvas.width * fraction)
      const height = Math.ceil(this.canvas.height * fraction)
      const free = this.targets.filter((rt) => !this.usedTargets.has(rt))
      const rt =
        free.find((rt) => rt.width === width && rt.height === height) ??
        free.find((rt) => rt.width === 1) ??
        free[0]
      this.usedTargets.add(rt)
      rt.setSize(width, height)
      windowToArch(face, rt, vp, reflectionWeight > 0 ? this.mirrorProjection : undefined)
      // WebGPU measures scissor rectangles from the top of the image.
      if (this.gpu && rt.scissorTest) rt.scissor.y = height - rt.scissor.y - rt.scissor.w
      face.material.uniforms.view.value = rt.texture
      this.view(through(p, dir, side < 0), depth + 1, rt, dir)
    }
    if (world.water && reflectionWeight > 0) {
      const { mesh, mirror, lakeData } = world.water
      const camera = this.mirrorCamera
      mesh.visible = false
      if (this.renderer) {
        this.reflection.scissorTest = false
        if (ponds[id]) waterWindow(mesh, cam, this.reflection)
        this.renderer.setRenderTarget(this.reflection)
        this.renderer.render(world.scene, camera)
      } else this.gpu!.render(world, camera, this.reflection)
      mesh.visible = true
      mirror.value = this.reflection.texture
      lakeData.z = reflectionWeight
    }

    // Keep one view of each landscape for the water at the end, even after
    // its geometry has been released. No camera movement is forced on the player.
    if (!this.benchmarking && !depth && !passage(id) && id < 10 && p.s >= 3 && !this.recorded.has(id)) {
      this.recorded.add(id)
      const memory = new T.PerspectiveCamera(67, 1.6, 0.1, 200)
      memory.position.set(0, 1.72, -4)
      memory.rotation.x = id === 6 ? 0.63 : 0.045
      if (this.renderer) {
        this.renderer.setRenderTarget(this.memories[id / 2])
        this.renderer.render(world.scene, memory)
      } else this.gpu!.render(world, memory, this.memories[id / 2])
    }
    if (!this.renderer) return this.gpu!.render(world, cam, target)
    if (quality.shadows && !depth && !passage(id) && id !== 8 && !world.shadow)
      world.shadow = sunMap(this.renderer, world)
    this.renderer.setRenderTarget(target ?? this.light.target)
    this.renderer.render(world.scene, cam)
    if (!depth) this.light.finish(this.renderer, cam, world, world.shadow, this.end, p.s, this.t)
  }
}
