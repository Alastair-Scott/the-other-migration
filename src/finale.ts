import { Canopy } from './canopy'
import { surface } from './surface'
import { caster } from './light'
import * as T from 'three'
import { type Land } from './land'
import { Shape, tau, halo, glow, type Point } from './sculpt'
import { random, smooth, mix } from './journey'

export function finale({ scene, ticks, obstacles }: Land) {
  const r = random(629)
  const leaves = new Canopy(),
    tree = new Shape(),
    bark = 0x311d2b,
    lights = new Shape()
  const base: Point = [0, 0, -32],
    fork: Point = [-0.4, 9, -32]
  tree.sweep(
    [base, [0.24, 1.73, -32], [1.1, 4.6, -32.4], [0.16, 7, -31.5], fork],
    [3.2, 2.45, 1.8, 1.72, 2],
    bark,
    29,
    32,
    0.15,
  )
  obstacles.push({ x: 0, s: 32, radius: 2.35 })
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16,
      dx = Math.cos(a),
      dz = Math.sin(a)
    tree.sweep(
      [
        [0, 3, -32],
        [dx * 3, 0.37, -32 + dz * 3],
        [dx * 7, -0.18, -32 + dz * 7],
      ],
      [1.23, 0.68, 0.02],
      bark,
      11,
      18,
    )
    const mid: Point = [dx * 7, 10 + r() * 4, -32 + dz * 7]
    tree.sweep([fork, [dx * 3, 10, -32 + dz * 3], mid], [1.38, 1.07, 0.56], bark, 14, 18)
    for (let j = 0; j < 5; j++) {
      const b = a + (r() - 0.5) * 0.47,
        dist = 9 + r() * 20
      const tip: Point = [Math.cos(b) * dist, 18 - dist * 0.12 + r() * 3, -32 + Math.sin(b) * dist]
      const joint: Point = [tip[0] * 0.74, tip[1] - 3, (tip[2] + 32) * 0.74 - 32]
      tree.sweep([mid, joint, tip], [0.63, 0.34, 0.036], bark, 10, 14)
      lights.branch([fork, mid, joint, tip], 0.055, 0.019, 0xffe291)
      leaves.crown(tip, 5 + r() * 3, 0x452845)
    }
  }
  const branches = lights.mesh(
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  const wind = new T.Uniform(0)
  const trunk = tree.mesh(surface('bark')),
    canopy = leaves.mesh(wind)
  caster(trunk, canopy)
  scene.add(trunk, canopy, branches)
  const geo = new T.BufferGeometry(),
    count = 2600,
    stars = new Float32Array(count * 3)
  geo.setAttribute('position', new T.BufferAttribute(stars, 3))
  const seeds = Array.from({ length: count }, () => {
    const a = r() * tau,
      dist = 3 + r() * 24
    return { x: Math.sin(a) * dist, z: Math.cos(a) * dist, y: r() * 2, delay: r() * 7 }
  })
  const galaxy = new T.Points(
    geo,
    new T.PointsMaterial({
      size: 0.58,
      map: halo,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      color: 0xffde93,
      fog: false,
    }),
  )
  galaxy.frustumCulled = false
  const first = glow(0xffdc8a, 1.25)
  scene.add(galaxy, first)
  ticks.push((t, x, s, _still, end) => {
    wind.value = t
    const dawn = smooth((end - 16) / 9),
      bloom = smooth((end - 4) / 7)
    first.visible = end > 23
    first.position.set(x + 0.55 * Math.cos(t * 0.5), 1.55 + 0.33 * Math.sin(t), -s - 2)
    branches.material.opacity = bloom * (1 - dawn)
    galaxy.material.opacity = (1 - dawn * 0.96) * smooth(end / 3)
    galaxy.material.size = 0.59 + 0.53 * smooth((end - 7) / 6)
    for (let i = 0; i < count; i++) {
      const seed = seeds[i],
        rise = smooth((end - seed.delay) / 7),
        spread = smooth((end - 11 - seed.delay * 0.45) / 5)
      const scale = 0.84 + 0.16 * rise + spread * 0.87
      stars[i * 3] = seed.x * scale + Math.sin(i + t * 0.6) * 0.26
      stars[i * 3 + 1] = mix(seed.y, 13 + seed.y, rise) + spread * (22 + seed.y * 7)
      stars[i * 3 + 2] = -32 + seed.z * scale + Math.cos(i + t * 0.65) * 0.34
    }
    geo.attributes.position.needsUpdate = true
  })
}
