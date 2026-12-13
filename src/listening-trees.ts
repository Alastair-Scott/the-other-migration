import * as T from 'three'
import { Canopy } from './canopy'
import { groveSite } from './field'
import { ground, random, smooth } from './journey'
import type { Land } from './land'
import { caster } from './light'
import { Shape, blend, glow, halo, tau, tint, type Point } from './sculpt'

// Leave a gap for the trail. Each row of trees answers one note of the call.
const voices: [number, number][][] = [
  [
    [1.45, -4.1],
    [-3.25, -3.32],
  ],
  [
    [-4.7, -0.44],
    [6.15, 0.4],
    [-3.9, 2.54],
  ],
  [
    [-1.45, 4.44],
    [1.44, 3.65],
  ],
]

function resin(gold: Shape, [bx, by, bz]: Point, size: number) {
  // Ribs darken towards the pointed stem, leaving a warm, round core.
  const sides = size > 0.1 ? 24 : 12
  for (let row = 0; row <= 10; row++) {
    const f = row / 10
    const radius = size * Math.sin(f * Math.PI) ** 0.76 * (0.55 + 0.83 * f)
    for (let k = 0; k < sides; k++) {
      const a = (k * tau) / sides
      const rib = Math.cos(6 * a + 2 * f)
      const r = radius * (1 + 0.11 * rib)
      const color = blend(0x9f3d16, 0xffde86, Math.sin(f * Math.PI) ** 2 * (0.74 + 0.25 * rib))
      const i = gold.vertex(bx + Math.cos(a) * r, by + size * (2.42 - 3.8 * f), bz + Math.sin(a) * r, color)
      const next = k === sides - 1 ? i - k : i + 1
      if (row) gold.faces.push(i - sides, next - sides, i, i, next - sides, next)
    }
  }
}

export function* listeningTrees(land: Land, bark: T.Material, wind: T.Uniform<number>) {
  const { scene, obstacles, ticks } = land
  const wood = new Shape()
  const leaves = new Canopy()
  const rand = random(1754)
  const detail = random(412)
  const pollen: number[] = []
  let song = -Infinity
  let listening = true
  land.listen = (x, s, time) => {
    const distance = Math.hypot(x - groveSite.x, s - groveSite.s)
    if (distance > 16) listening = true
    if (!listening || distance >= 10) return false
    listening = false
    song = time
    return true
  }

  for (const [note, trees] of voices.entries()) {
    const gold = new Shape()
    const lights: T.Sprite[] = []
    for (const [dx, ds] of trees) {
      yield
      const x = groveSite.x + dx,
        s = groveSite.s + ds,
        y = ground(2, x, s)
      const angle = Math.atan2(dx, ds) + (rand() - 0.5) * 0.64
      const u = Math.cos(angle),
        v = Math.sin(angle)
      const height = 0.86 + rand() * 0.34,
        width = 0.85 + rand() * 0.32
      const lean = (rand() - 0.5) * 0.38
      const at = (side: number, h: number, depth = 0): Point => [
        x + u * (side * width + lean * h) - v * depth,
        y + height * h,
        -s + v * (side * width + lean * h) + u * depth,
      ]
      const [cx, , cz] = at(0, 1.6)
      obstacles.push({ x: cx, s: -cz, radius: 1.08 })
      const grain = tint(0x423631, 0.8 + rand() * 0.6)
      const fork = at(0, 1.2)
      const top = at(0.14, 3.78, -0.1)
      wood.sweep(
        [at(0, -0.28), at(0.06, 0.27), at(-0.08, 0.84), fork],
        [0.57, 0.4, 0.27, 0.31],
        grain,
        16,
        12,
        0.14,
      )
      for (let j = 0; j < 7; j++) {
        const a = (j * tau) / 7 + rand() * 0.41
        const length = 1 + rand() * 1.1
        const root = (r: number, lift: number, bend = 0): Point => {
          const rx = x + Math.sin(a + bend) * r,
            rs = s + Math.cos(a + bend) * r
          return [rx, ground(2, rx, rs) + lift, -rs]
        }
        wood.sweep(
          [
            at(0, 0.73 + rand() * 0.42),
            root(0.38, 0.38),
            root(length * 0.59, 0.12, 0.2),
            root(length, -0.12, -0.08),
          ],
          [0.14, 0.2, 0.093, 0.018],
          grain,
          8,
          10,
          0.1,
        )
      }

      // The two boughs grow back together around a hollow lined with amber.
      for (const sign of [-1, 1]) {
        const curve = (inset: number) => [
          at(0, 1.04),
          at(sign * (0.37 - inset), 1.54, 0.05),
          at(sign * (0.59 - inset), 2.18, 0.1 * sign),
          at(sign * (0.47 - inset) + 0.12, 2.93, -0.08),
          at(sign * (0.25 - inset * 0.75) + 0.16, 3.36, -0.13),
          top,
        ]
        wood.sweep(curve(0), [0.24, 0.22, 0.18, 0.16, 0.14, 0.15], grain, 13, 24, 0.12)
        gold.sweep(curve(0.18), [0.03, 0.048, 0.025, 0.022, 0.034, 0.01], 0xe46523, 7, 24)
        // Fine, twisting ridges follow the grain on both faces of the fork.
        for (const face of [-1, 1]) {
          const ridge = [
            at(0.14 * sign, 0.32, 0.28 * face),
            at(0.22 * sign, 1.27, 0.18 * face),
            at(0.62 * sign, 2.08, 0.1 * sign + 0.17 * face),
            at(0.45 * sign + 0.12, 2.86, -0.06 + 0.16 * face),
            at(0.31 * sign + 0.16, 3.32, -0.12 + 0.12 * face),
            top,
          ]
          wood.sweep(ridge, [0.09, 0.065, 0.048, 0.036, 0.045, 0.01], tint(grain, 1.5), 7, 19, 0.15)
          for (let i = 0; i < 5; i++) {
            const f = (i + detail()) / 5
            const h = 2.18 + f * 0.75
            const base = at(sign * (0.59 - 0.12 * f) + 0.12 * f, h, 0.1 * sign * (1 - f) - 0.08 * f)
            const depth = face * (0.12 + detail() * 0.15)
            const tip = at(sign * (0.86 + detail() * 0.22), h + 0.1 + detail() * 0.26, depth)
            wood.sweep(
              [base, at(sign * 0.78, h + 0.09, depth * 0.58), tip],
              [0.065, 0.033, 0.002],
              grain,
              5,
              5,
            )
            if (detail() < 0.33) leaves.crown(tip, 0.16 + detail() * 0.18, 0x698951)
          }
        }
        for (let j = 0; j < 3; j++) {
          const reach = (0.92 + rand() * 1.18) * sign
          const h = 4.05 + rand() * 1.46
          const depth = rand() * 2.5 - 1.25
          const tip = at(reach, h, depth)
          const joint = at(reach * 0.54, h - 0.32, depth * 0.63)
          wood.sweep(
            [
              j ? top : at(sign * 0.59, 2.18, 0.1 * sign),
              at(sign * (j ? 0.4 : 0.85), j ? 3.99 : 2.86, depth * 0.39),
              joint,
              tip,
            ],
            [0.14, 0.097, 0.06, 0.015],
            grain,
            8,
            12,
          )
          const twig = at(reach * 0.62, h + 0.16, depth + 0.44)
          wood.sweep([joint, at(reach * 0.59, h, depth + 0.2), twig], [0.054, 0.025, 0.007], grain, 6, 6)
          leaves.crown(tip, 0.74 + rand() * 0.64, 0x36564a)
          leaves.crown(twig, 0.75, 0x48684e)
        }
      }

      // Suspended resin beads pick out individual strands even at grazing angles.
      for (let j = -3; j <= 3; j++) {
        const side = j * 0.079
        const strand = [
          at(0.14 + side * 0.42, 3.72 - Math.abs(side) * 0.6, -0.1),
          at(0.04 + side, 2.72, 0.03),
          at(side, 1.86, 0.05),
          at(side * 0.78, 1.14 + Math.abs(side) * 0.65, 0),
        ]
        gold.sweep(strand, [0.018, 0.006, 0.007, 0.014], 0xffac46, 5, 12)
        const h = 2.32 + rand() * 0.48 - Math.abs(side) * 1.7
        const size = j === 0 ? 0.11 : 0.028 + rand() * 0.031
        const bead = side + (0.04 * (h - 1.86)) / 0.86
        const [bx, by, bz] = at(bead, h, 0.04)
        resin(gold, [bx, by, bz], size)
        for (let i = 0; i < 3; i++)
          pollen.push(bx + detail() - 0.5, by + detail() - 0.65, bz + detail() - 0.5)
      }
      const aura = glow(0xff8b35, 3)
      aura.position.set(...at(0, 2.21, 0.14))
      scene.add(aura)
      lights.push(aura)
    }
    const amber = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
    const strings = gold.mesh(amber)
    scene.add(strings)
    ticks.push((time, x, s) => {
      const d = Math.hypot(x - groveSite.x, s - groveSite.s)
      strings.visible = d < 38
      const age = time - song - note * groveSite.noteSpacing
      const pulse = smooth(age / 0.18) * smooth((1.68 - age) / 1.5)
      const breath = Math.sin(time * 1.5 + note * 1.8)
      amber.color.setScalar(0.74 + 0.12 * breath + 1.85 * pulse)
      const fade = smooth((25 - d) / 12)
      for (const light of lights) {
        light.visible = fade > 0
        light.material.opacity = fade * (0.32 + 0.08 * breath + 0.6 * pulse)
        light.scale.setScalar(2.8 + pulse * 2.3)
      }
    })
  }
  const dust = new T.BufferGeometry()
  dust.setAttribute('position', new T.Float32BufferAttribute(pollen, 3))
  const sparks = new T.Points(
    dust,
    new T.PointsMaterial({
      color: 0xffc25b,
      map: halo,
      size: 0.16,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  scene.add(sparks)
  ticks.push((time) => {
    const age = time - song
    sparks.visible = age < 3.5 && age >= 0
    if (!sparks.visible) return
    sparks.position.set(0.22 * Math.sin(age * 2), age * 0.53, 0.16 * Math.sin(age * 3))
    sparks.material.opacity = smooth(age / 0.65) * smooth((3.5 - age) / 2)
  })
  const trunks = wood.mesh(bark),
    canopy = leaves.mesh(wind)
  caster(trunks, canopy)
  scene.add(trunks, canopy)
  ticks.push((_time, _x, s) => {
    trunks.visible = canopy.visible = Math.abs(s - groveSite.s) < 56
  })
}
