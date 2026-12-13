import { Float32BufferAttribute, type BufferGeometry } from 'three'
import { random, smooth } from './journey'
import { Shape, blend, tint, tau, type Point } from './sculpt'

// The stem, bud and halo share this pivot in both renderers.
const throat: Point = [0.26, 1.035, 0]
const petal = [-1, -0.88, -0.24, 0, 0.24, 0.88, 1]
const leaf = [-1, -0.19, 0, 0.19, 1]

// Marsh varieties open like a water lily, iris and lotus. The flowers in
// the Heart carry a reflexed star, a lantern and a spiral of trailing petals.
const marshForms = [
  { outer: 8, inner: 5, reach: 0.35, rise: 0.046, width: 0.091, hue: 0x1b79ad, rim: 0x6bfff2 },
  { outer: 6, inner: 4, reach: 0.41, rise: -0.072, width: 0.117, hue: 0x4846b3, rim: 0x84d7ff },
  { outer: 7, inner: 5, reach: 0.26, rise: 0.197, width: 0.081, hue: 0x117f87, rim: 0xadffcc },
]
const heartForms = [
  { outer: 6, inner: 4, reach: 0.31, rise: -0.157, width: 0.062, hue: 0xc32c45, rim: 0xff7839 },
  { outer: 6, inner: 5, reach: 0.172, rise: 0.107, width: 0.087, hue: 0xcf4229, rim: 0xffb941 },
  { outer: 7, inner: 3, reach: 0.262, rise: -0.35, width: 0.05, hue: 0xa42468, rim: 0xff4771 },
]

function radial(base: Point, angle: number, radius: number, height: number, sideways = 0): Point {
  const x = Math.cos(angle)
  const z = Math.sin(angle)
  return [base[0] + x * radius - z * sideways, base[1] + height, base[2] + z * radius + x * sideways]
}

// Ribbed, partly opened seed capsule. Share the flower pivot so seeds and
// leaflets follow the same wind and proximity response as the other plants.
export function thornGeometry(r: () => number) {
  const plant = new Shape(),
    uv: number[] = []
  const crown: Point = [0.34, 1.47 + 0.42 * r(), 0.06]
  const stem = 0x454138
  const seed = 0xffac38
  const start: Point = [0.26, 0.76, 0]
  const ribs = 8
  for (let i = 0; i < ribs; i++) {
    const angle = (tau * i) / ribs
    const curl = r(),
      flare = r()
    for (let j = 0; j <= 10; j++) {
      const t = j / 10
      const bulge = Math.sin(Math.PI * t) ** 0.72
      const a = angle + 0.34 * t
      const radius = 0.026 + 0.156 * bulge + 0.088 * flare * t ** 4
      for (const u of [-1, -0.82, 0, 0.82, 1]) {
        const edge = Math.abs(u)
        const point = radial(
          start,
          a + u * (0.41 - (0.08 + 0.085 * curl) * t),
          radius + 0.014 * bulge * (1 - edge),
          t * (0.49 + 0.065 * curl) + 0.013 * bulge * edge,
        )
        const tissue = blend(0x382036, 0x914127, t * 0.69 + 0.24 * (1 - edge))
        const col = blend(tissue, seed, (edge === 1 ? 0.53 : 0.021) * bulge)
        const k = plant.vertex(...point, col)
        uv.push(0.25 + 0.23 * u, 0.01 + 0.98 * t)
        if (j && u > -1) plant.faces.push(k - 6, k, k - 1, k - 6, k - 5, k)
      }
    }
  }
  // Folded pinnate leaves, joined to the same petioles as the terminal bud.
  const petioles: Point[] = []
  for (let i = 0; i < 4; i++) {
    const a = i * 2.4
    const tip = radial(crown, a, 0.33 + 0.08 * Math.cos(i * 2), 0.14 * Math.sin(i * 4))
    petioles.push(tip)
    for (let j = 1; j <= 6; j++) {
      const f = j / 6
      const root: Point = [
        crown[0] + (tip[0] - crown[0]) * f,
        crown[1] + (tip[1] - crown[1]) * f,
        crown[2] + (tip[2] - crown[2]) * f,
      ]
      for (const side of [-1, 1]) {
        for (let k = 0; k <= 4; k++) {
          const t = k / 4
          const fold = Math.sin(Math.PI * t)
          for (const u of [-1, 0, 1]) {
            const pt = radial(
              root,
              a + side * 1.08,
              t * (0.133 - 0.045 * f),
              0.046 * t + 0.018 * fold - 0.014 * u * u * fold,
              u * (0.001 + 0.022 * fold),
            )
            const v = plant.vertex(...pt, blend(0x102c29, 0x73ab5a, 0.13 + 0.51 * t + 0.18 * fold))
            uv.push(0.75 + 0.23 * u, 0.01 + t * 0.98)
            if (k && u > -1) plant.faces.push(v - 4, v, v - 1, v - 4, v - 3, v)
          }
        }
      }
    }
  }
  for (const end of petioles) plant.limb(crown, end, 0.01, 0.002, stem)
  plant.sweep(
    [[0, -0.12, 0], [0.064, 0.31, 0.014], start, throat, crown],
    [0.055, 0.041, 0.029, 0.024, 0.009],
    stem,
    10,
    18,
    0.09,
  )
  plant.oval(throat, [0.15, 0.19, 0.15], 0xb44811, true)
  for (let i = 0; i < ribs; i++) {
    const a = (tau * (i + 0.5)) / ribs + 0.22
    const h = 0.15 + i * 0.068
    const origin: Point = [0.024 + 0.053 * h + 0.31 * h * h, h, 0.014]
    plant.sweep(
      [origin, radial(origin, a, 0.14, 0.06), radial(origin, a, 0.29, 0.23 + 0.064 * Math.sin(i))],
      [0.024, 0.012, 0.001],
      0x987454,
      7,
      7,
    )
    for (let j = 0; j < 3; j++) {
      const tip = radial(throat, a + 0.08 * j, 0.181 - 0.019 * j * j, -0.04 + j * 0.073)
      plant.oval(
        tip,
        [0.026, 0.044, 0.025],
        tint(seed, 1.43 + 0.36 * Math.sin(i * 3)),
        true,
        0.24 * Math.sin(a),
      )
    }
  }
  return finish(plant, uv)
}

export function bloomGeometry(id: number, variant: number): BufferGeometry {
  const marsh = id === 4
  const r = random(id * 57 + variant)
  const plant = new Shape()
  const uv: number[] = []
  const stem = marsh ? 0x156b66 : 0x70203f
  const shadow = marsh ? 0x0d1c47 : 0x2c0b35
  const pollen = marsh ? 0xc9fff0 : 0xffd87b
  const { outer, inner, reach, rise, width, hue, rim } = (marsh ? marshForms : heartForms)[variant]
  const stemNode: Point = [0.07, 0.23, 0.05]

  function blade(
    base: Point,
    angle: number,
    length: number,
    height: number,
    breadth: number,
    layer: 'leaf' | 'outer' | 'inner',
  ) {
    const basal = layer === 'leaf'
    const sections = basal ? leaf : petal
    const steps = layer === 'outer' ? 12 : 8
    const twist = (r() - 0.5) * 0.52 + (basal ? 0.21 : marsh ? 0.075 : 0.36 + variant * 0.16)
    const tilt = (r() - 0.5) * 0.46
    const phase = tau * r()
    const flip = r() < 0.5 ? -1 : 1
    const pigment = basal ? blend(stem, shadow, r() * 0.42) : blend(hue, rim, r() * 0.12)
    const vein = basal ? blend(stem, rim, 0.11) : blend(rim, pollen, 0.18)
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const arc = Math.sin(t * Math.PI)
      const direction = angle + twist * t * t
      const spread =
        0.0018 + breadth * arc ** (basal ? 0.76 : variant === 1 ? 0.61 : 1.08) * (0.68 + 0.62 * t)
      let radius = length * t
      let y = height * t
      if (basal) {
        radius *= 0.32 + 0.68 * t
        y += arc * (marsh ? 0.17 : 0.27)
      } else if (marsh) {
        radius += length * arc * (variant === 2 ? 0.23 : 0.12)
        y += 0.036 * Math.sin(t * tau) + 0.051 * t ** 4
        if (variant === 1) y += 0.072 * Math.sin(t * 4.72) * t
      } else {
        radius += length * arc * (variant === 1 ? 0.7 : 0.49)
        y += 0.148 * arc + 0.091 * t ** 5
      }

      const tissue = blend(shadow, pigment, 0.13 + 0.86 * smooth(t * 2.2))
      for (const u of sections) {
        const edge = Math.abs(u)
        const rolled = (variant === 1 ? 0.76 : 0.47) * u * u
        const ripple = (variant === 1 ? 0.29 : 0.11) * Math.sin(phase + t * 14 + u * 2.89) * edge ** 3
        const fold = spread * (rolled + u * tilt + ripple + (u === 0 ? 0.095 : 0))
        // A ruffled lip and an asymmetric, slightly off-axis point.
        const lip = spread * edge ** 2 * 0.13 * Math.sin(t * 13 + phase + u)
        const point = radial(base, direction, radius + lip, y + fold, u * spread)
        const color = blend(tissue, vein, u === 0 ? 0.29 : edge === 1 ? 0.62 : 0.013)
        color.multiplyScalar((basal ? 0.68 : 1) * (0.52 + 0.51 * t + u * tilt * 0.46))
        if (!basal) color.lerp(vein, 0.79 * t ** 5)
        const k = plant.vertex(...point, color)
        uv.push((basal ? 0.75 : 0.25) + 0.23 * u * flip, 0.01 + 0.98 * t)
        const prev = k - sections.length
        if (i && u > -1) plant.faces.push(prev - 1, k, k - 1, prev - 1, prev, k)
      }
    }
  }

  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + r() * 0.34
    const base: Point = i < 4 ? [0.025, 0.025, 0.028] : stemNode
    blade(base, a, 0.28 + r() * 0.36, 0.082 + r() * 0.41, marsh ? 0.09 : 0.045, 'leaf')
  }
  for (let i = 0; i < outer; i++) {
    const a = ((i + r() * 0.12) * tau) / outer
    const droop = marsh && variant === 1 && i % 2 === 0 ? 0.104 : 0
    blade(
      throat,
      a,
      reach * (0.9 + 0.19 * r()),
      rise + 0.057 * r() - droop,
      width * (0.85 + 0.24 * r()),
      'outer',
    )
  }
  for (let i = 0; i < inner; i++) {
    const a = ((i + 0.42) * tau) / inner
    blade(throat, a, reach * 0.56, (marsh ? 0.145 : 0.216) + r() * 0.084, width * 0.65, 'inner')
  }

  plant.sweep(
    [[0, -0.12, 0], stemNode, [0.26 + r() * 0.13, 0.66, -0.08], [0.26, 0.94, 0], throat],
    [0.032, 0.022, 0.012, 0.017, 0.05],
    stem,
    8,
    13,
    0.027,
  )

  // Small pointed sepals hold the flower above a swollen receptacle.
  for (let i = 0; i < 5; i++) {
    const a = (tau * i) / 5
    for (let j = 0; j <= 5; j++) {
      const t = j / 5
      const spread = 0.032 * Math.sin(Math.PI * t) + 0.002
      for (const u of [-1, 0, 1]) {
        const p = radial(
          throat,
          a,
          0.012 + 0.13 * t,
          -0.076 + 0.12 * t - 0.054 * t ** 3 - 0.012 * u * u,
          u * spread,
        )
        const k = plant.vertex(...p, blend(stem, hue, t * 0.46))
        if (j && u > -1) plant.faces.push(k - 4, k, k - 1, k - 4, k - 3, k)
      }
    }
  }
  plant.oval([0.26, 1.07, 0], [0.061, 0.075, 0.061], blend(hue, pollen, 0.63), true)
  const stamens = marsh ? 6 : 8
  for (let i = 0; i < stamens; i++) {
    const a = (tau * i) / stamens
    const length = (marsh ? 0.154 : 0.28) + 0.1 * r()
    const tip = radial(throat, a + 0.26, (marsh ? 0.076 : 0.18) + 0.056 * r(), length)
    const bend = radial(throat, a, 0.063, length * (marsh ? 0.61 : 1.09))
    plant.sweep([throat, bend, tip], [0.006, 0.0024, 0.003], rim, 4, 6, 0.013)
    for (const side of [-1, 1]) {
      const lobe = radial(tip, a, 0.002, 0.006, side * 0.0056)
      plant.oval(lobe, [0.006, 0.015, 0.008], tint(pollen, 1.42), false, 0.47 * Math.sin(a) + 0.18 * side)
    }
  }
  return finish(plant, uv)
}

function finish(plant: Shape, uv: number[]) {
  while (uv.length < (plant.xyz.length / 3) * 2) uv.push(0.5, 0.5)
  const geo = plant.mesh().geometry
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  return geo
}
