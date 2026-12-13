import * as T from 'three/webgpu'
import {
  atan,
  dFdx,
  dFdy,
  varying,
  vec4,
  positionView,
  float,
  normalWorld,
  modelPosition,
  instancedBufferAttribute,
  screenSize,
  positionLocal,
  attribute,
  cameraPosition,
  instanceIndex,
  positionGeometry as p,
  positionWorld,
  screenUV,
  texture,
  uniform,
  vec2,
  vec3,
  vertexColor,
  uv as meshUV,
} from 'three/tsl'
import { develop, surfaceColor } from './surface-webgpu'
import { petalMap } from './petal-map'
import { type ArchFinish, noiseMap, panoramas } from './surface'
import { watcherAura } from './animal'
import { waterColor } from './water-webgpu'
import type { Land } from './land'
import { quality } from './quality'

export async function webgpu() {
  const renderer = new T.WebGPURenderer({
    powerPreference: 'high-performance',
    outputBufferType: T.UnsignedByteType,
  })
  await renderer.init()
  try {
    // Three can silently initialise its own WebGL backend instead. Prefer
    // the game's WebGL renderer with its full lighting pass in that case.
    if (!('isWebGPUBackend' in renderer.backend)) throw Error('Native WebGPU unavailable')
    renderer.info.autoReset = false
    return new WebGPU(renderer)
  } catch (error) {
    await renderer.dispose()
    throw error
  }
}

export class WebGPU {
  readonly name = 'Three.js WebGPU'
  readonly device: string
  readonly isFallbackAdapter: boolean
  private readonly gpuDevice: GPUDevice
  private target = new T.RenderTarget(1, 1, { colorSpace: T.SRGBColorSpace })
  private screen: T.QuadMesh
  readonly canvas: HTMLCanvasElement
  private clock = uniform(0)
  private cache = new WeakMap<T.Material, T.MeshBasicNodeMaterial>()
  private sprites = new WeakMap<
    T.Points,
    { version: number; sprite: T.Sprite; buffer: T.InstancedBufferAttribute; material: T.SpriteNodeMaterial }
  >()
  private points(object: T.Points, source: T.PointsMaterial) {
    const attr = object.geometry.getAttribute('position')
    let entry = this.sprites.get(object)
    if (!entry) {
      const buffer = new T.InstancedBufferAttribute(attr.array, 3)
      const material = new T.SpriteNodeMaterial({
        map: source.map,
        color: source.color,
        blending: source.blending,
        depthWrite: false,
        transparent: true,
        fog: source.fog,
      })
      material.positionNode = instancedBufferAttribute(buffer)
      const sprite = new T.Sprite(material)
      sprite.count = attr.count
      sprite.frustumCulled = false
      source.addEventListener('dispose', () => material.dispose())
      entry = { sprite, buffer, material, version: -1 }
      this.sprites.set(object, entry)
    }
    if (attr instanceof T.BufferAttribute && entry.version !== attr.version) {
      entry.buffer.needsUpdate = true
      entry.version = attr.version
    }
    entry.material.opacity = source.opacity
    entry.material.scaleNode ??= uniform(1).onRenderUpdate(() => source.size * 0.64)
    entry.sprite.position.copy(object.position)
    return entry.sprite
  }
  private camera = new T.PerspectiveCamera()
  constructor(private renderer: T.WebGPURenderer) {
    this.canvas = renderer.domElement as HTMLCanvasElement
    const backend = renderer.backend as { device?: GPUDevice }
    if (!backend.device) throw Error('No WebGPU device')
    this.gpuDevice = backend.device
    const info = this.gpuDevice.adapterInfo
    this.isFallbackAdapter = info?.isFallbackAdapter ?? false
    this.device =
      info?.description || [info?.vendor, info?.architecture].filter(Boolean).join(' ') || 'WebGPU adapter'
    const resolve = new T.MeshBasicNodeMaterial()
    // Resolve in linear light and scatter the brightest emissive pixels.
    const image = texture(this.target.texture, screenUV)
    let radiance: T.Node<'vec3'> = vec3(0)
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4
      const offset = vec2(Math.cos(a), Math.sin(a))
        .mul(3 + i * 2)
        .div(screenSize)
      const tap = texture(this.target.texture, screenUV.add(offset)).rgb
      radiance = radiance.add(tap.mul(tap.r.max(tap.g).max(tap.b).smoothstep(0.52, 0.98)))
    }
    resolve.colorNode = develop(image.rgb.add(radiance.mul(0.038)))
    this.screen = new T.QuadMesh(resolve)
  }
  // Three reports pipeline errors inside its own validation scopes. Listen
  // for those too, then restore the application's normal logging.
  async firstFrame(draw: () => void) {
    let failure: string | undefined
    const report = T.getConsoleFunction()
    this.gpuDevice.pushErrorScope('validation')
    T.setConsoleFunction((level, message, ...args) => {
      if (level === 'error') failure ??= message
      if (report) report(level, message, ...args)
      else console[level](message, ...args)
    })
    try {
      try {
        draw()
      } finally {
        const error = await this.gpuDevice.popErrorScope()
        if (error) failure ??= error.message
      }
      if (failure !== undefined) throw Error(failure)
    } finally {
      T.setConsoleFunction(report)
    }
  }
  async dispose() {
    this.target.dispose()
    if (!Array.isArray(this.screen.material)) this.screen.material.dispose()
    await this.renderer.dispose()
  }
  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false)
    const samples = quality.samples ? 4 : 0
    if (samples !== this.target.samples) {
      this.target.dispose()
      this.target.samples = samples
    }
    this.target.setSize(w, h)
  }
  begin(time: number) {
    this.clock.value = time
    this.renderer.info.reset()
  }
  stats() {
    const { render, memory } = this.renderer.info
    return {
      calls: render.drawCalls,
      triangles: render.triangles,
      textures: memory.textures,
      textureBytes: memory.texturesSize,
    }
  }
  private convert(m: T.Material) {
    const cached = this.cache.get(m)
    if (cached) return cached
    const node = new T.MeshBasicNodeMaterial({
      vertexColors: m.vertexColors,
      side: m.side,
      fog: m instanceof T.MeshBasicMaterial ? m.fog : true,
      depthWrite: m.depthWrite,
      transparent: m.transparent,
      opacity: m.opacity,
    })
    if (
      (m.name === 'leaves' ||
        m.name === 'grass' ||
        m.name === 'blade' ||
        m.name === 'fieldScan' ||
        m.name === 'fieldPlant') &&
      m instanceof T.MeshBasicMaterial
    ) {
      node.map = m.map
      node.alphaTest = m.alphaTest
    }
    const clock = this.clock
    const backlight = (pos: T.Node<'vec3'>) =>
      pos
        .sub(cameraPosition)
        .normalize()
        .dot(vec3(0.18, 0.21, -0.96))
        .max(0)
        .pow(5)
    const foliage = (brightness: T.Node<'float'>) => {
      if (node.map) node.colorNode = texture(node.map, meshUV()).mul(vec4(vec3(varying(brightness)), 1))
    }
    if (m instanceof T.ShaderMaterial) {
      const u = m.uniforms
      if (m.name === 'portal') {
        node.fog = false
        const image = texture(u.view.value as T.Texture, screenUV)
        image.onRenderUpdate(() => u.view.value as T.Texture)
        const mist = uniform(u.mist.value as T.Color)
        node.colorNode = positionView.z.negate().smoothstep(34, 74).mix(image.rgb, mist)
      } else if (m.name === 'sky') {
        node.fog = false
        node.depthWrite = false
        node.positionNode = p.add(cameraPosition)
        const d = p.normalize()
        const sun = uniform(0).onRenderUpdate(() => Number(u.sun.value))
        const horizon = uniform(new T.Color()).onRenderUpdate(() => u.horizon.value as T.Color)
        const top = uniform(new T.Color()).onRenderUpdate(() => u.top.value as T.Color)
        const height = d.y.max(0)
        const distance = d.sub(vec3(0.19, 0.232, -1).normalize()).length()
        const cloud = texture(noiseMap, d.xz.div(height.add(0.14)).mul(0.21)).r
        const light = distance
          .mul(-6)
          .exp()
          .mul(0.68)
          .add(distance.mul(-20).exp().mul(0.55))
          .add(distance.smoothstep(0.023, 0.025).oneMinus().mul(1.75))
          .mul(sun)
        const aurora = height
          .sub(0.49)
          .add(d.x.mul(8).add(clock.mul(0.1)).sin().mul(0.11))
          .abs()
          .mul(-8)
          .exp()
        const uv = d.xz.div(height.add(0.12))
        const stars = uniform(0).onRenderUpdate(() => Number(u.stars.value))
        const q = uv.mul(98)
        const seed = q.floor().dot(vec2(12.31, 7.34)).sin().mul(12653.3).fract()
        const sparkle = seed
          .step(0.985)
          .mul(q.fract().sub(0.5).length().smoothstep(0.02, 0.17).oneMinus())
          .mul(stars)
          .mul(height.smoothstep(0.05, 0.5))
        const curtains = texture(noiseMap, vec2(d.x.mul(1.8).sub(clock.mul(0.012)), height.mul(0.18))).r
        const grad = height.smoothstep(0, 0.94).mix(horizon, top).mul(cloud.mul(0.32).add(0.84))
        const longitude = atan(d.x, d.z.negate()).mul(0.15915494)
        const latitude = height.min(0.99999).asin().mul(0.31831)
        const cloudUV = vec2(
          longitude.add(0.57).add(clock.mul(0.00043).mul(height)),
          latitude.mul(latitude.mul(0.5).add(0.75)).add(0.5),
        )
        const photo = texture(panoramas.daylight, cloudUV).rgb
        const storm = photo
          .dot(vec3(0.54, 0.36, 0.1))
          .smoothstep(0.32, 0.97)
          .mix(top.mul(0.65), horizon.mul(1.22))
        const amber = photo.pow(vec3(2.1, 2.85, 3.5)).mul(vec3(1.23, 0.76, 0.56))
        const bank = sun.smoothstep(0, 0.6).mix(storm, amber)
        const galaxy = texture(panoramas.starlight, vec2(longitude.add(0.68), latitude.add(0.5))).rgb
        const shine = galaxy
          .dot(vec3(0.37, 0.4, 0.23))
          .sub(0.28)
          .max(0)
          .pow(2)
        const cosmos = grad.mul(0.65).add(vec3(0.56, 0.65, 1.2).mul(shine))
        const sky = height
          .smoothstep(0, 0.14)
          .mul(0.89)
          .mix(grad, stars.mix(bank, cosmos))
          .add(vec3(1, 0.55, 0.23).mul(light))
          .add(vec3(0.04, 0.57, 0.48).mul(aurora.mul(curtains.mul(curtains)).mul(Number(u.aurora.value))))
          .add(sparkle)
        if (u.aurora.value === 1) {
          const axis = vec2(d.x, height.sub(0.394).add(d.z.max(0)))
          const r = axis.length()
          const edge = r.sub(0.126).abs()
          const ray = texture(noiseMap, axis.normalize().mul(0.68).add(clock.mul(0.006))).g
          const corona = edge.mul(-36).exp().mul(ray.mul(0.74).add(0.35)).add(edge.mul(-310).exp())
          node.colorNode = r
            .smoothstep(0.12, 0.127)
            .mix(vec3(0.012, 0.004, 0.032), sky)
            .add(vec3(1, 0.38, 0.11).mul(corona))
            .add(vec3(0.4, 0.035, 0.21).mul(edge.mul(-12).exp()).mul(ray))
        } else node.colorNode = sky
      } else {
        node.colorNode = waterColor(m)
      }
    } else if (m.name === 'soil' || m.name === 'bark' || m.name === 'passage' || m.name === 'stone') {
      node.vertexColors = false
      const stone = surfaceColor(m.name, m)
      const arch: ArchFinish | undefined = m.userData.arch
      if (arch) {
        const mask = texture(arch.mask, meshUV())
        const carved = stone
          .mul(mask.r.mul(-0.84).add(1))
          .add(uniform(arch.light).mul(mask.g.add(mask.b.mul(0.7))))
        node.colorNode = positionView.z.negate().smoothstep(12, 76).mix(carved, uniform(arch.fog))
      } else node.colorNode = stone
    } else if (m.name === 'birds') {
      const i = instanceIndex.toFloat(),
        span = p.z.abs()
      const effort = clock.mul(1.21).add(i.mul(0.53)).sin().smoothstep(-0.63, 0.3)
      const angle = clock
        .mul(i.mul(12).sin().mul(1.4).add(9))
        .add(i.mul(2.4))
        .sub(span.mul(2.5))
        .sin()
        .mul(effort)
        .mul(0.88)
        .add(0.11)
      node.positionNode = vec3(p.x, p.y.add(span.mul(angle.sin())), p.z.mul(angle.cos()))
    } else if (m.name === 'animal' && m instanceof T.MeshBasicMaterial && m.map) {
      const joint = attribute('part', 'vec2')
      const motion = uniform(m.userData.motion as T.Vector4)
      const gesture = uniform(m.userData.gesture as T.Vector4)
      const blink = uniform(0).onRenderUpdate(() => Number(m.userData.blink.value))
      const height = Number(m.userData.h)
      const leg = joint.x.abs()
      const cycle = motion.x.add(leg.step(1.5).mul(0.5)).add(joint.x.step(0).mul(0.24)).fract()
      const foot = p.y.sub(0.09).div(height).oneMinus().clamp()
      const up = cycle.sub(0.6).mul(2.5).clamp().mul(Math.PI).sin().mul(motion.y)
      const reach = cycle.negate().add(0.3).add(cycle.smoothstep(0.6, 1)).mul(motion.y)
      const bend = foot.mul(Math.PI).sin()
      const step = p.add(
        vec3(
          foot.mul(reach).add(joint.x.sign().mul(0.17).mul(bend).mul(up)),
          foot.mul(up).mul(0.16).add(gesture.w.mul(foot.oneMinus())),
          0,
        ),
      )
      const tip = p.y.div(height).oneMinus().clamp()
      const tail = p.add(vec3(0, gesture.x.abs().mul(tip).mul(0.41).add(gesture.w), gesture.x.mul(tip)))
      const body = p.add(vec3(0, gesture.w.add(gesture.z.mul(0.01)), p.z.mul(gesture.z).mul(0.027)))
      const weight = joint.y
      const ear = joint.x.equal(6).select(gesture.y.mul(p.z.abs().sub(0.13).max(0)), float(0))
      const eyeDelta = p.y.negate().add(Number(m.userData.eyeLevel))
      const eyelid = joint.x
        .equal(7)
        .select(blink.mul(eyeDelta).mul(eyeDelta.abs().smoothstep(0.017, 0.073).oneMinus()), float(0))
      const neck = joint.x.equal(9).select(vec3(2.29, 2.1, 0), vec3(0.55, height + 0.24, 0))
      const arm = p.sub(neck).add(vec3(0, ear.add(eyelid), 0))
      const dip = motion.z.mul(weight),
        turn = motion.w.mul(weight)
      const dx = arm.x.mul(dip.cos()).sub(arm.y.mul(dip.sin()))
      const head = neck.add(
        vec3(
          dx.mul(turn.cos()).sub(arm.z.mul(turn.sin())),
          arm.x.mul(dip.sin()).add(arm.y.mul(dip.cos())).add(gesture.w).add(gesture.z.mul(0.01)),
          arm.z.mul(turn.cos()).add(dx.mul(turn.sin())),
        ),
      )
      const fan = p.add(vec3(1, 0.11, 0).mul(gesture.y).mul(weight))
      node.positionNode = joint.x
        .equal(10)
        .select(
          fan,
          joint.x
            .greaterThanEqual(4)
            .select(head, joint.x.equal(3).select(tail, leg.greaterThan(0).select(step, body))),
        )
      const aura = Number(m.userData.aura)
      node.vertexColors = false
      const coat = texture(m.map, meshUV()).rgb.mul(vertexColor().rgb).mul(uniform(m.color))
      const fur = meshUV()
        .x.greaterThan(1.5)
        .select(
          meshUV()
            .x.greaterThan(2.5)
            .select(vec3(0.009, 0.005, 0.003), vec3(0.96, 0.78, 0.49)),
          coat,
        )
      const uv = p.xy.add(p.z.abs().mul(vec2(0.37, 0.21)))
      const grain = texture(noiseMap, uv.mul(vec2(1.91, 0.29)))
      const eye = cameraPosition.sub(positionWorld).normalize()
      let normal: T.Node<'vec3'> = normalWorld
      if (m.userData.normal instanceof T.Texture) {
        const a = dFdx(positionWorld),
          b = dFdy(positionWorld)
        const u = dFdx(meshUV()),
          v = dFdy(meshUV())
        const t = b.cross(normalWorld).mul(u.x).add(normalWorld.cross(a).mul(v.x))
        const bit = b.cross(normalWorld).mul(u.y).add(normalWorld.cross(a).mul(v.y))
        const bump = texture(m.userData.normal, meshUV()).xyz.mul(2).sub(1)
        const scale = t.dot(t).max(bit.dot(bit)).max(1e-16).sqrt()
        normal = normalWorld
          .mul(bump.z)
          .add(t.mul(bump.x).add(bit.mul(bump.y)).mul(0.82).div(scale))
          .normalize()
      }
      const n = normal.dot(eye).lessThan(0).select(normal.negate(), normal)
      const light = vec3(0.19, 0.36, -1).normalize()
      const edge = n.dot(eye).abs().clamp().oneMinus().pow(3)
      const hair = texture(noiseMap, uv.mul(vec2(5.1, 0.73)).add(grain.r.mul(0.04))).b
      const rim = vec3(1, 0.55, 0.23)
        .mul(edge)
        .mul(eye.dot(light).negate().max(0).mul(0.27).add(0.02))
        .mul(hair.mul(0.9).add(0.35))
      const striped = fur
        .mul(grain.a.mul(0.32).add(grain.b.mul(0.19)).add(0.63).add(hair.mul(0.24)))
        .mul(n.y.mul(0.39).add(0.65).add(n.dot(light).max(0).mul(0.76)))
        .add(rim)
      node.colorNode = striped
      if (aura === watcherAura) {
        const pulse = clock.mul(1.48).sub(p.y.mul(7)).add(grain.r.mul(3)).sin().mul(0.26).add(0.74)
        const pattern = texture(m.map, meshUV()).r.smoothstep(0.25, 0.75).mul(0.39)
        const tips = p.y.smoothstep(5.04, 5.2)
        const iris = varying(joint.x.equal(7).select(blink.oneMinus(), float(0)))
        node.colorNode = striped
          .mul(vec3(0.075, 0.16, 0.34))
          .add(vec3(0.14, 0.83, 1).mul(pattern.add(tips).mul(pulse).add(iris.mul(1.6))))
          .add(vec3(0.29, 0.23, 0.64).mul(edge))
        node.alphaTest = 0.002
        node.opacityNode = p.y.smoothstep(3.45, 4.27).mul(positionWorld.y.smoothstep(-4.2, 0.55))
      } else if (aura) {
        const y = p.y.sub(height)
        const line = y
          .sub(p.x.mul(3.7).add(0.6).sin().mul(0.15))
          .add(p.x.mul(8).sin().mul(0.068))
          .add(grain.r.mul(0.08))
        const wave = p.x.mul(5).sub(clock.mul(2.1)).cos().mul(0.5).add(0.5).pow(4)
        const dots = vec2(uv.x.mul(9), line.mul(13))
          .fract()
          .sub(0.5)
          .length()
          .smoothstep(0.025, 0.23)
          .oneMinus()
        const mark = line
          .abs()
          .mul(-36)
          .exp()
          .add(dots.mul(line.abs().smoothstep(0.01, 0.33).oneMinus()).mul(wave.add(0.4)))
          .add(line.add(0.08).abs().mul(-90).exp().mul(0.62))
        const crown =
          aura === 1 ? y.smoothstep(0.75, 0.98) : p.z.abs().smoothstep(0.24, 0.5).mul(p.x.smoothstep(1, 1.23))
        const spine = y.smoothstep(0.38, 0.7).mul(dots.mul(0.86).add(0.06))
        const light =
          aura === 1 ? vec3(0.13, 1, 0.78) : aura === 2 ? vec3(0.34, 0.49, 1) : vec3(1, 0.24, 0.055)
        node.colorNode = striped
          .mul(0.42)
          .add(light.mul(wave.add(0.38).mul(mark).add(crown.mul(0.92)).add(spine).add(0.025)))
      }
    } else if (m.name === 'bloom' || m.name === 'cup') {
      const cup = m.name === 'cup'
      const h = p.y.max(0)
      const reach = p.xz.sub(vec2(0.26, 0)).length().mul(h.smoothstep(0.67, 1))
      const proximity = positionLocal.xz.sub(cameraPosition.xz).length().smoothstep(0.8, 5.5).oneMinus()
      const open = clock
        .mul(1.3)
        .add(positionLocal.z.mul(0.62))
        .add(positionLocal.x.mul(0.47))
        .sin()
        .mul(0.5)
        .add(0.5)
      const wind = positionLocal.x.mul(0.65).add(positionLocal.z.mul(0.44)).add(clock.mul(1.21)).sin()
      if (!cup)
        node.positionNode = positionLocal.add(
          vec3(
            wind.mul(0.052).mul(h.pow(2)),
            reach.mul(open.mul(-0.23).add(0.36).sub(proximity.mul(0.45))),
            0,
          ),
        )
      const brightness = cup
        ? float(1)
        : varying(open.mul(0.42).add(0.24).add(proximity.mul(0.68)).mul(h.smoothstep(0.7, 1.14)).add(0.65))
      const growth = cup ? float(0.84) : varying(open.add(proximity.mul(0.5)))
      const tissue = texture(petalMap, meshUV())
      const face = dFdx(positionView).cross(dFdy(positionView))
      const rim = face
        .dot(positionView.normalize())
        .abs()
        .div(face.length().max(1e-12))
        .clamp()
        .oneMinus()
        .pow(3)
      const glow = tissue.g.mul(growth.mul(0.4).add(0.56)).add(tissue.b.mul(1.25))
      node.vertexColors = false
      node.colorNode = vertexColor()
        .rgb.mul(brightness)
        .mul(tissue.r.mul(0.84).add(0.42).add(glow))
        .add(vec3(0.82, 0.96, 1).mul(rim.mul(0.17).add(0.063)).mul(glow))
    } else if (m.name === 'fieldPlant') {
      const gust = positionLocal.x.mul(0.65).add(positionLocal.z.mul(0.44)).add(clock.mul(1.21)).sin()
      const tremor = p.x.mul(7).add(p.z.mul(5)).add(positionLocal.z.mul(2)).add(clock.mul(2.31)).sin()
      const h = p.y.max(0)
      node.positionNode = positionLocal.add(
        vec3(gust.mul(0.086).add(tremor.mul(0.026)), 0, gust.mul(0.032))
          .mul(h)
          .mul(h.min(1)),
      )
      foliage(backlight(positionLocal).mul(0.54).add(0.22).mul(h.smoothstep(0.02, 0.71)).add(0.91))
    } else if (m.name === 'leaves') {
      foliage(backlight(p).mul(meshUV().y).mul(0.39).add(1))
      const flutter = p.x.mul(0.65).add(p.z.mul(0.44)).add(clock.mul(1.21)).sin()
      node.positionNode = p.add(
        vec3(
          flutter.mul(0.077).add(clock.mul(3).add(p.y.mul(5)).sin().mul(0.028)),
          flutter.mul(0.043),
          0,
        ).mul(meshUV().y),
      )
    } else if (m.name === 'grass') {
      const gust = positionLocal.z.mul(0.44).add(positionLocal.x.mul(0.65)).add(clock.mul(1.21)).sin()
      const wave = gust.mul(0.11).add(clock.mul(2.31).add(positionLocal.z.mul(2)).sin().mul(0.048))
      const cluster = positionLocal.x
        .mul(0.72)
        .add(positionLocal.z.mul(0.34).sin().mul(2))
        .add(positionLocal.z.mul(0.22))
        .sin()
        .mul(0.5)
        .add(0.5)
      foliage(
        cluster
          .mul(0.46)
          .add(0.48)
          .add(p.y.mul(0.29))
          .add(wave.mul(0.21))
          .mul(backlight(positionLocal).mul(p.y).mul(0.64).add(1)),
      )
      const away = positionLocal.xz.sub(cameraPosition.xz)
      const part = away.length().smoothstep(0.12, 0.93).oneMinus()
      const push = away.mul(part.mul(1.22)).add(vec2(wave.add(0.12), gust.mul(0.06)))
      node.positionNode = positionLocal.add(
        vec3(push.x, push.dot(push).mul(-0.39).sub(part.mul(0.18)), push.y).mul(p.y.pow(2)),
      )
    } else if (m.name === 'moths') {
      const beat = instanceIndex.toFloat().mul(2.4).add(clock.mul(17)).sin()
      const angle = beat.mul(0.95).add(0.34)
      node.positionNode = positionLocal.add(vec3(0, p.x.abs().mul(angle.sin()), 0))
    } else if (m.name === 'tendrils') {
      const depth = p.y.negate().max(0)
      const current = clock.mul(1.71).add(modelPosition.z.mul(0.49)).sub(depth.mul(2.8))
      node.positionNode = p.add(
        vec3(current.add(p.z).sin().mul(0.15).add(0.095), 0, current.mul(0.84).add(p.x).cos().mul(0.13)).mul(
          depth,
        ),
      )
    } else if (m.name === 'bell' && m instanceof T.MeshBasicMaterial) {
      const seam = atan(p.x, p.z).mul(8).cos().abs().pow(24)
      const rim = p.y.abs().smoothstep(0, 0.07).oneMinus()
      const fleck = p.x.mul(89).sin().mul(p.z.mul(58).sin()).abs().pow(12)
      node.colorNode = vec3(m.color.r, m.color.g, m.color.b).add(
        vec3(0.32, 0.57, 0.56).mul(rim.add(seam.mul(0.45)).add(fleck)),
      )
      node.opacityNode = rim.mul(0.41).add(0.22).add(seam.mul(0.18)).add(fleck.mul(0.21))
    } else if (m.name === 'swimmer') {
      const phase = clock.mul(1.65).add(modelPosition.z.mul(0.29))
      const span = p.z.abs()
      node.positionNode = p.add(
        vec3(
          0,
          span
            .mul(span)
            .mul(0.44)
            .mul(phase.add(p.x.mul(2.7)).sub(span.mul(1.7)).sin()),
          p.x
            .negate()
            .sub(0.34)
            .max(0)
            .mul(0.19)
            .mul(phase.add(p.x.mul(3)).sin()),
        ),
      )
      node.vertexColors = false
      const coords = vec2(p.x, span)
      const skin = texture(noiseMap, coords.mul(vec2(0.98, 1.77)))
      const arc = p.x.add(span.pow(1.6).mul(0.71))
      const veins = arc.add(span.mul(4).sin().mul(0.16)).mul(49).cos().mul(0.5).add(0.5).pow(14)
      const fleck = vec2(arc.mul(11), span.mul(19))
        .fract()
        .sub(0.5)
        .length()
        .smoothstep(0.04, 0.19)
        .oneMinus()
      const flash = clock.mul(2).add(arc.mul(8)).sub(span.mul(4)).sin().mul(0.47).add(0.75)
      const tint = uniform(new T.Color(Number(m.userData.color)))
      node.colorNode = vertexColor()
        .rgb.mul(skin.r.mul(0.67).add(skin.b.mul(0.4)).add(0.52))
        .add(
          tint.mul(
            veins
              .mul(0.17)
              .add(fleck.mul(flash).mul(skin.g.add(0.4)))
              .add(0.025),
          ),
        )
    }
    this.cache.set(m, node)
    m.addEventListener('dispose', () => node.dispose())
    return node
  }
  render(world: Land, source: T.PerspectiveCamera, target: T.WebGLRenderTarget | null) {
    const cam = this.camera.copy(source)
    // The shared oblique clip projection uses [-w,w] depth. WebGPU expects [0,w].
    cam.coordinateSystem = T.WebGPUCoordinateSystem
    const e = cam.projectionMatrix.elements
    for (let i = 2; i < 16; i += 4) e[i] = (e[i] + e[i + 1]) * 0.5
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    const restore: [T.Mesh, T.Material][] = []
    const clouds: [T.Points, T.Sprite][] = []
    world.scene.traverseVisible((obj) => {
      if (obj instanceof T.Points && obj.material instanceof T.PointsMaterial) {
        clouds.push([obj, this.points(obj, obj.material)])
        return
      }
      if (!(obj instanceof T.Mesh) || !(obj.material instanceof T.Material) || !obj.material.name) return
      restore.push([obj, obj.material])
      obj.material = this.convert(obj.material)
    })
    for (const [obj, sprite] of clouds) {
      obj.visible = false
      world.scene.add(sprite)
    }
    try {
      this.renderer.setRenderTarget(target ?? this.target)
      this.renderer.render(world.scene, cam)
      if (!target) {
        this.renderer.setRenderTarget(null)
        this.screen.render(this.renderer)
      }
    } finally {
      for (const [obj, sprite] of clouds) {
        obj.visible = true
        world.scene.remove(sprite)
      }
      for (const [obj, material] of restore) obj.material = material
    }
  }
}
