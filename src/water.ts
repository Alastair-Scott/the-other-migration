import * as T from 'three'
import { bankRadius, inWater, palettes, ponds, type Pond } from './biomes'
import { ground, lengthOf, random, smooth } from './journey'
import type { Land } from './land'
import { Shape, tau, tint, blend, halo } from './sculpt'
import { materials, surface } from './surface'
import { bladeMesh } from './meadow'
import { waves } from './wave-map'
import optics from './water.glsl?raw'

// Deep water, wet gravel, wake light, wind strength and minimum reflectance.
const profiles = [
  [0x302727, 0xbc7e49, 0xffda90, 0.115, 0.22],
  [0x051315, 0x355548, 0xadffdf, 0.024, 0.47],
  [0x051e39, 0x168e92, 0x48ffef, 0.105, 0.31],
  [0x1d1a41, 0x74549e, 0x99ecff, 0.031, 0.62],
  [0x0b0311, 0x742238, 0xff4918, 0.068, 0.27],
  [0x111533, 0x896545, 0xffdc8e, 0.071, 0.29],
]

function marshGeometry() {
  const geo = new T.PlaneGeometry(180, 380, 90, 190)
  geo.rotateX(-Math.PI / 2)
  const { position, uv } = geo.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i)
    const depth = 0.56 + 0.25 * Math.cos(x * 0.31 + z * 0.16) + 0.18 * Math.sin(z * 0.57 - x * 0.14)
    uv.setXY(i, depth, 4)
  }
  return geo
}

export const pondStride = 13

// The pool edge and its sloping wet bank use identical radial samples.
function pondGeometry(land: Land, pond: Pond) {
  const { id, scene } = land
  const mud = new Shape(),
    stones = new Shape(),
    rushes = new Shape(),
    bladeUV: number[] = []
  const rng = random(390 + id),
    n = 160
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const palette = palettes[id / 2]
  const shore = [-0.12, 0, 0.13, 0.34, 0.7, 1.3, 2]
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * tau,
      dx = Math.cos(a),
      ds = Math.sin(a)
    const radius = bankRadius(pond, a)
    for (let j = 0; j < pondStride; j++) {
      const f = 1 - (1 - j / (pondStride - 1)) ** 1.45
      const r = f * radius,
        x = r * dx,
        s = r * ds
      positions.push(x, 0, -s)
      const depth =
        smooth((radius - r) * 0.47) * (0.87 + 0.18 * Math.sin(1.37 * x + s) + 0.14 * Math.cos(s * 1.74))
      uv.push(0.015 + depth, radius - r)
      const k = positions.length / 3 - 1
      const prev = k - pondStride
      if (i && j) indices.push(prev - 1, k, k - 1, prev - 1, prev, k)
    }
    for (const [j, d] of shore.entries()) {
      const r = radius + d,
        x = pond.x + r * dx,
        s = pond.s + r * ds
      const wet = smooth(d / 0.63)
      const y = ground(id, x, s)
      const h =
        j === 0 ? -0.036 : j === 1 ? 0.014 : j === shore.length - 1 ? y - 0.08 : y + 0.016 + rng() * 0.045
      const color = tint(
        blend(palette.soil, palette.grass, wet * 0.47),
        (0.29 + wet * 0.56) * (0.8 + 0.36 * rng()),
      )
      const k = mud.vertex(x, h, -s, color)
      const prev = k - shore.length
      if (i && j) mud.faces.push(prev - 1, k - 1, k, prev - 1, k, prev)
    }
    const patch = Math.sin(5 * a + Math.sin(8 * a)) + 0.5 * Math.cos(13 * a)
    for (let j = 0; j < (patch > 0.18 ? 4 : 1); j++) {
      const r = radius - 0.27 + rng() * 1.04,
        x = pond.x + dx * r,
        s = pond.s + ds * r
      const size = 0.021 + 0.32 * rng() ** 4
      const color = blend(0x39323a, palette.soil, rng() * 0.8)
      stones.oval(
        [x, ground(id, x, s) + size * 0.09, -s],
        [size, size * 0.54, size * 0.73],
        color,
        size > 0.15,
        rng() * 0.55,
      )
    }
    if (patch < 0.32) continue
    const r = radius - 0.27 + rng() * 0.63
    const x = pond.x + r * dx,
      z = -pond.s - r * ds
    for (let j = 0; j < 13; j++) {
      const angle = rng() * tau,
        lean = 0.09 + rng() * 0.26
      const h = 0.22 + 0.59 * rng(),
        bx = x + rng() * 0.17,
        bz = z + rng() * 0.17
      const tx = bx + lean * Math.cos(angle),
        tz = bz + lean * Math.sin(angle)
      const color = blend(palette.bark, palette.tip, 0.23 + rng() * 0.32)
      while (bladeUV.length < (rushes.xyz.length / 3) * 2) bladeUV.push(0.87, 0.5)
      for (let row = 0; row <= 5; row++) {
        const t = row / 5
        const w = 0.019 * (1 - 0.98 * t * t)
        const x = bx + (tx - bx) * t * t,
          z = bz + (tz - bz) * t * t
        const y = -0.06 + (h + 0.06) * t + 0.059 * Math.sin(t * Math.PI)
        const wx = w * Math.sin(angle + t),
          wz = w * Math.cos(angle + t)
        const k = rushes.vertex(x + wx, y, z - wz, tint(color, 0.23 + 0.85 * t))
        rushes.vertex(x - wx, y, z + wz, tint(color, 0.15 + 0.62 * t))
        bladeUV.push(0.771, 0.04 + t * 0.91, 0.98, 0.04 + t * 0.91)
        if (row) rushes.faces.push(k - 2, k - 1, k, k, k - 1, k + 1)
      }
      if (j === 0) {
        rushes.limb([x, -0.07, z], [x + 0.06, h + 0.21, z], 0.009, 0.006, color)
        rushes.limb(
          [x + 0.06, h + 0.2, z],
          [x + 0.07, h + 0.34, z],
          0.023,
          0.016,
          id >= 6 && id <= 8 ? palette.tip : 0x623718,
        )
      }
    }
  }
  const banks = new T.Group()
  banks.add(mud.mesh(surface('soil')), stones.mesh(surface('stone')), bladeMesh(rushes, bladeUV))
  scene.add(banks)
  land.ticks.push((_t, x, s) => {
    banks.visible = Math.hypot(pond.x - x, pond.s - s) < 60
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  return geo
}

function spray(land: Land, pond: Pond) {
  const count = 110
  const drops = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', drops)
  const dust = new T.Points(
    geo,
    new T.PointsMaterial({
      map: halo,
      size: 0.24,
      color: 0xb8faff,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  dust.frustumCulled = false
  land.scene.add(dust)
  land.ticks.push((t, x, s) => {
    dust.visible = Math.hypot(pond.x - x, pond.s - s) < 40
    if (!dust.visible) return
    for (let i = 0; i < count; i++) {
      const v = (i * 0.618 + t * (0.074 + 0.023 * Math.cos(i))) % 1
      const a = i * 2.4 + v * 3.3,
        r = (0.7 + 0.47 * Math.sin(i * 7)) * (1 + v)
      drops.setXYZ(i, 14 + r * Math.cos(a), 0.024 + 21.96 * v ** 1.46, -120 + r * Math.sin(a))
    }
    drops.needsUpdate = true
  })
}

export function water(land: Land, memories: T.Texture[]) {
  const { id, scene, ticks } = land,
    pond = ponds[id]
  if (!pond && id !== 4) return
  const [dark, bed, light, wind, reflectance] = profiles[id / 2]
  const wakes = Array.from({ length: 6 }, () => new T.Vector3(0, 0, -100))
  const mirror = new T.Uniform<T.Texture | null>(null)
  const lakeData = new T.Vector4(id, wind, 0, reflectance)
  const uniforms = {
    mirror,
    wakes: { value: wakes },
    lakeData: { value: lakeData },
    waves: { value: waves },
    scan: { value: materials.soil.albedo },
    deep: { value: new T.Color(dark) },
    shallow: { value: new T.Color(bed) },
    gleam: { value: new T.Color(light) },
    past: new T.Uniform<T.Texture | null>(null),
    next: new T.Uniform<T.Texture | null>(null),
    fade: { value: 0 },
    reveal: { value: 0 },
    pulse: { value: 0 },
    clock: { value: 0 },
    haze: { value: new T.Color(palettes[id / 2].fog) },
    zenith: { value: new T.Color(palettes[id / 2].top) },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
    varying vec3 world; varying vec4 screen; varying vec2 waterUV;
    void main(){
      waterUV=uv;
      world=(modelMatrix*vec4(position,1.)).xyz;
      screen=projectionMatrix*viewMatrix*vec4(world,1.);
      gl_Position=screen;
    }`,
    fragmentShader: `
    varying vec3 world; varying vec4 screen; varying vec2 waterUV;
    uniform sampler2D waves,scan,mirror,past,next;
    uniform vec3 wakes[6],deep,shallow,gleam,haze,zenith;
    uniform float clock,pulse,fade,reveal;
    uniform vec4 lakeData;
    #define linked mirror
    #define past_view past
    #define next_view next
    void main(){
      vec3 eyePosition=cameraPosition;
      vec2 projected=screen.xy/screen.w*vec2(.5,-.5)+.5;
      vec2 memory_mix=vec2(fade,reveal);
      float transfer=1.;
      vec3 c;
      ${optics}
      float distanceToEye=length(world-eyePosition);
      // Alpha marks the mirror for the WebGL lighting pass. Reflected
      // objects must not inherit a second sharp ground shadow.
      gl_FragColor=vec4(mix(c,haze,1.-exp(-.0008*distanceToEye*distanceToEye)),0.);
      #include <colorspace_fragment>
    }`,
  })
  material.name = 'water'
  const mesh = new T.Mesh(pond ? pondGeometry(land, pond) : marshGeometry(), material)
  mesh.position.set(pond?.x ?? 0, 0.015, -(pond?.s ?? 100))
  scene.add(mesh)
  if (id === 6 && pond) spray(land, pond)
  const daylight = new T.Color(palettes[5].top)
  let foot = 0,
    hoof = 3,
    rain = 0
  function disturb(x: number, s: number, t: number) {
    if (t - wakes[hoof].z < 0.26 || !inWater(id, x, s)) return
    hoof = hoof === 5 ? 3 : hoof + 1
    wakes[hoof].set(x, -s, t)
  }
  land.water = { mesh, mirror, lakeData, disturb }
  ticks.push((t, x, s, still, end) => {
    if (
      still < 0.1 &&
      t - wakes[foot].z > 0.37 &&
      (pond || (s >= 0 && s <= lengthOf(id))) &&
      inWater(id, x, s)
    ) {
      foot = (foot + 1) % 3
      wakes[foot].set(x, -s, t)
    }
    if (pond && t > rain) {
      rain = t + 2.9 + Math.sin(t * 0.45)
      const a = t * 1.31,
        radius = id === 6 ? 0.78 : pond.radius * 0.66
      disturb((id === 6 ? 14 : pond.x) + radius * Math.cos(a), pond.s + radius * Math.sin(a), t)
    }
    if (id === 10) {
      const f = t / 4
      uniforms.past.value = memories[Math.floor(f) % 5]
      uniforms.next.value = memories[(Math.floor(f) + 1) % 5]
      uniforms.fade.value = smooth(((f % 1) - 0.7) / 0.3)
      uniforms.reveal.value = smooth((end - 17) / 7)
      uniforms.zenith.value.set(0x07051c).lerp(daylight, smooth((end - 15) / 10))
    }
    if (scene.fog) uniforms.haze.value.copy(scene.fog.color)
    uniforms.clock.value = t
    uniforms.pulse.value = id === 4 ? 0.86 : id === 8 ? 0.51 : id === 2 ? smooth((still - 1.4) / 1.7) : 0.17
  })
}
