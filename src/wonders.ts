import * as T from 'three'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import { animal } from './animal'
import { elephant } from './elephant'
import { response } from './encounters'
import { sites } from './field'
import { random, smooth, ground, mix } from './journey'
import type { Land } from './land'
import { caster } from './light'
import { quality } from './quality'
import { Shape, glow, halo, blend, tau, tint, release } from './sculpt'

// Three r187 exposes this method but the matching declarations omit it.
declare module 'three/addons/math/MeshSurfaceSampler.js' {
  interface MeshSurfaceSampler {
    setRandomGenerator(random: () => number): this
  }
}

type Site = (typeof sites)[number]

function sparks(land: Land, count: number, color: number, size: number) {
  const geo = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', positions)
  const points = new T.Points(
    geo,
    new T.PointsMaterial({
      map: halo,
      color,
      size,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  points.frustumCulled = false
  land.scene.add(points)
  return { points, positions }
}

function family(land: Land, site: Site) {
  const twins = site.kind === 'twins'
  const wake = response(land, site.wait)
  const adult = elephant(false, twins)
  const other = twins ? { ...adult, model: adult.model.clone() } : elephant(true)
  const lower = new T.Group()
  lower.position.set(site.x + 1, ground(site.id, site.x + 1, site.s + 1), -site.s - 1)
  lower.rotation.y = -2.55
  lower.add(adult.model)
  const second = new T.Group()
  if (twins) {
    second.position.set(lower.position.x, 22 - lower.position.y, lower.position.z)
    second.rotation.y = lower.rotation.y
    second.scale.y = -1
  } else {
    second.position.set(site.x - 0.43, ground(site.id, site.x - 0.43, site.s - 0.91), -site.s + 0.91)
    second.rotation.y = -2.37
    second.scale.setScalar(0.46)
  }
  second.add(other.model)
  land.scene.add(lower, second)
  for (const root of twins ? [lower] : [lower, second]) {
    const { x, z } = root.position
    const radius = root === lower ? 1.38 : 0.72
    land.obstacles.push(
      { x, s: -z, radius },
      {
        x: x + radius * Math.cos(root.rotation.y),
        s: -z + radius * Math.sin(root.rotation.y),
        radius: radius * 0.85,
      },
    )
    caster(...root.children)
    const shade = new T.Mesh(
      new T.PlaneGeometry(6.7, 4.8),
      new T.MeshBasicMaterial({
        color: 0x0b0611,
        map: halo,
        depthWrite: false,
        transparent: true,
        opacity: 0.91,
      }),
    )
    shade.rotation.x = -Math.PI / 2
    shade.position.y = 0.056
    root.add(shade)
  }
  const thread = twins ? sparks(land, 440, 0x9dffff, 0.24) : null
  const tip = new T.Vector3()
  land.ticks.push((t, x, s) => {
    const d = Math.hypot(x - site.x, s - site.s)
    lower.visible = second.visible = d < 52
    if (thread) thread.points.visible = d < 13
    if (!lower.visible) return
    const lift = wake() * smooth((10 - d) / 5)
    adult.pose(t, twins ? lift : 0.12 * lift)
    if (!thread) {
      other.pose(t + 1.2, lift)
      return
    }
    // Mirror the exact pose, including the animated trunk tip.
    for (const [i, part] of other.model.children.entries())
      part.rotation.copy(adult.model.children[i].rotation)
    other.model.scale.copy(adult.model.scale)
    if (!thread.points.visible) return
    adult.trunk.localToWorld(tip.set(-0.15, -1.76, 0))
    const { positions, points } = thread
    points.material.opacity = 0.15 + 0.82 * lift
    for (let i = 0; i < positions.count; i++) {
      const u = (i / positions.count + t * 0.113) % 1
      const y = Math.min(u, 1 - u) * 2
      const a = u * tau * 3 + t + (i % 2) * Math.PI
      const radius = 0.055 + Math.sin(Math.PI * y * 0.5) * (0.55 + 0.23 * Math.sin(i * 16))
      const h = mix(tip.y, 11, y * (0.06 + 0.94 * lift))
      positions.setXYZ(i, tip.x + radius * Math.cos(a), u < 0.5 ? h : 22 - h, tip.z + radius * Math.sin(a))
    }
    positions.needsUpdate = true
  })
}

// Distribute sparks by surface area, independent of the mesh tessellation.
function memory(land: Land, site: Site) {
  const young = site.kind === 'ancestry'
  const rand = random(987 + site.id)
  const count = quality.models < 17 ? 1400 : 3200
  const { points, positions } = sparks(land, count, young ? 0xffc167 : 0xffdf93, young ? 0.112 : 0.178)
  const model = young ? elephant(true).model : animal('giraffe', false).mesh
  model.scale.setScalar(young ? 0.56 : 0.85)
  model.rotation.y = -0.59
  model.updateMatrixWorld()
  const sampler = new MeshSurfaceSampler(model).setRandomGenerator(rand).build()
  const v = new T.Vector3()
  const target = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    sampler.sample(v)
    v.applyMatrix4(model.matrixWorld).toArray(target, i * 3)
  }
  release(model)
  const wake = response(land, site.wait)
  points.position.set(site.x, ground(site.id, site.x, site.s) + 0.14, -site.s)
  const aura = glow(young ? 0xff9835 : 0xffc355, young ? 4 : 6, 0.32)
  aura.position.copy(points.position)
  aura.position.y += young ? 1 : 2.4
  land.scene.add(aura)
  land.ticks.push((t, x, s) => {
    const d = Math.hypot(x - site.x, s - site.s)
    points.visible = aura.visible = d < 32
    if (!points.visible) return
    const k = wake() * smooth((9 - d) / 4)
    aura.material.opacity = (0.06 + 0.31 * k) * smooth((32 - d) / 14)
    points.material.opacity = 0.26 + 0.65 * k
    const drift = 0.16 * Math.sin(t * 1.02)
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + t * 0.38
      const r = (0.2 + (i % 61) * 0.048) * (1 - k)
      positions.setXYZ(
        i,
        target[i * 3] * k + r * Math.cos(a),
        mix(1.9 + Math.sin(i * 37 + t * 0.71) * 1.56, target[i * 3 + 1] + drift, k),
        target[i * 3 + 2] * k + r * Math.sin(a),
      )
    }
    positions.needsUpdate = true
  })
}

function planet(land: Land, site: Site) {
  const geometry = new T.SphereGeometry(1, 96, 96)
  const pos = geometry.attributes.position
  const colors = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const lat = y + 0.019 * Math.sin(x * 8 + 3 * y) + 0.014 * Math.cos(z * 11 - y * 6)
    const band = 0.45 + 0.22 * Math.sin(18 * lat) + 0.14 * Math.cos(113 * lat) + 0.09 * Math.sin(204 * lat)
    const daylight = smooth(0.23 - 0.85 * x + 0.49 * y + 0.18 * z)
    const c = blend(0x654895, 0xacfef8, band).multiplyScalar(0.1 + daylight * 0.87)
    c.add(tint(0x72f5ff, (1 - Math.abs(z)) ** 4 * 0.6))
    colors.setXYZ(i, c.r, c.g, c.b)
  }
  geometry.setAttribute('color', colors)
  const material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false })
  material.name = 'celestial'
  const moon = new T.Mesh(geometry, material)
  const rings = new Shape()
  for (let i = 0; i < 44; i++) {
    if (i === 14 || i === 29 || i === 30 || (i > 36 && i % 3)) continue
    const r = 1.21 + i * 0.022
    const hue = blend(0x76dce1, 0xffcead, 0.45 + 0.43 * Math.cos(i * 0.33))
    for (let j = 0; j <= 120; j++) {
      const a = (tau * j) / 120
      const c = tint(
        hue,
        (0.36 + 0.25 * Math.cos(7 * i) + 0.17 * Math.sin(i * 0.4)) * (0.72 - 0.27 * Math.cos(a)),
      )
      for (const radius of [r, r + 0.021]) {
        const k = rings.vertex(radius * Math.cos(a), 0, radius * Math.sin(a), c)
        if (j && radius > r) rings.faces.push(k - 3, k - 1, k, k - 3, k, k - 2)
      }
    }
  }
  const ring = rings.mesh(material)
  moon.add(ring)
  moon.rotation.set(0.67, 0.02, 0.38)
  const reflected = moon.clone()
  reflected.material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  if (reflected.children[0] instanceof T.Mesh) reflected.children[0].material = reflected.material
  const aura = glow(0x64eaff, 4, 0.6)
  land.scene.add(moon, reflected, aura)
  const rise = response(land, site.wait)
  moon.scale.setScalar(12)
  land.ticks.push((t, x, s) => {
    moon.position.set(x - 17, 27, -s - 70)
    const d = Math.hypot(x - site.x, s - site.s)
    const k = rise() * smooth((10 - d) / 5)
    reflected.visible = aura.visible = d < 35
    reflected.scale.setScalar(0.31 + 0.43 * k)
    reflected.rotation.set(0.49 + 0.25 * Math.sin(t * 0.36), t * 0.25, 0.38)
    reflected.position.set(site.x, 0.3 + k * 1.42 + 0.06 * Math.sin(t * 2), -site.s)
    aura.position.copy(reflected.position)
    aura.material.opacity = (0.19 + 0.47 * k) * smooth((35 - d) / 15)
  })
}

// A coherent flock in one draw. The two wings flex independently of the
// body's banking motion, with deliberately staggered beats.
function flight(land: Land) {
  const shape = new Shape()
  for (const d of [-1, 1]) {
    shape.triangle([0.14, 0, 0], [-0.09, 0.055, 0.18 * d], [-0.12, 0, 0], 0x38202a, false)
    shape.triangle([0.14, 0, 0], [0.035, 0.083, 0.19 * d], [-0.09, 0.055, 0.18 * d], 0x38202a, false)
    shape.triangle(
      [0.035, 0.083, 0.19 * d],
      [-0.17, 0.033, 0.397 * d],
      [-0.09, 0.055, 0.18 * d],
      0x281827,
      false,
    )
  }
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, fog: false })
  mat.name = 'birds'
  const clock = new T.Uniform(0)
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader =
      'uniform float clock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     vec3 transformed=position;
     float i=float(gl_InstanceID), span=abs(position.z);
     float effort=smoothstep(-.63,.3,sin(clock*1.21+i*.53));
     float angle=.11+.88*effort*sin(clock*(9.+1.4*sin(i*12.))+i*2.4-span*2.5);
     transformed.y+=span*sin(angle);
     transformed.z*=cos(angle);`,
      )
  }
  const flock = new T.InstancedMesh(shape.mesh().geometry, mat, 208)
  const bird = new T.Object3D()
  flock.frustumCulled = false
  land.scene.add(flock)
  land.ticks.push((t, _x, s) => {
    clock.value = t
    flock.count = quality.models < 17 ? 88 : 208
    flock.visible = s < 90
    if (!flock.visible) return
    for (let i = 0; i < flock.count; i++) {
      const v = i / flock.count
      const a = t * 0.23 - 1.36 * v
      const wave = a * 5 + v * 2.1
      bird.position.set(
        34 * Math.sin(a) + 3 * Math.sin(i * 13),
        11 + 3 * Math.cos(wave) + 1.25 * Math.sin(i * 47) + 0.9 * Math.sin(t + i),
        -38 + 12 * Math.cos(a) + 4 * Math.cos(i * 31),
      )
      bird.rotation.set(
        0.21 * Math.cos(wave),
        Math.atan2(12 * Math.sin(a), 34 * Math.cos(a)),
        -0.25 * Math.sin(wave),
      )
      bird.scale.setScalar((0.45 + 0.19 * Math.cos(i * 7)) * smooth((90 - s) / 25))
      bird.updateMatrix()
      flock.setMatrixAt(i, bird.matrix)
    }
    flock.instanceMatrix.needsUpdate = true
  })
}

export function* wonders(land: Land) {
  if (land.id === 0) flight(land)
  for (const site of sites) {
    if (land.id !== site.id) continue
    switch (site.kind) {
      case 'calf':
      case 'twins':
        family(land, site)
        break
      case 'satellite':
        planet(land, site)
        break
      case 'embers':
      case 'ancestry':
        memory(land, site)
        break
    }
    yield
  }
}
