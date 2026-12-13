import * as T from 'three'
import type { Land } from './land'
import { ground, random, mix, smooth } from './journey'
import { Shape, blend, tint, glow, tau, type Point, type Paint } from './sculpt'
import { surface } from './surface'
import { caster } from './light'
import { quality } from './quality'

// Irregular cross-sections with chipped shoulders, mineral strata and a weathered cap.
export function stone(
  shape: Shape,
  [x, y, z]: Point,
  [w, h, d]: Point,
  color: Paint,
  rand: () => number,
  sides = 12,
  rows = 7,
) {
  const tilt = (rand() - 0.5) * 0.45,
    seam = rand() * 0.95 - 0.45,
    phase = rand() * tau
  const radial = Array.from({ length: sides }, () => 0.78 + 0.31 * rand())
  for (let row = 0; row <= rows; row++) {
    const t = (2 * row) / rows - 1
    const r = Math.pow(Math.max(0, 1 - t ** 4), 0.39)
    for (let j = 0; j < sides; j++) {
      const a = (tau * j) / sides
      const strata = Math.sin(a * 3 + phase + t * 5)
      const radius = r * radial[j] * (0.93 + rand() * 0.12 + 0.05 * strata)
      const u = Math.cos(a) * radius,
        v = Math.sin(a) * radius
      const lift = t + r * (0.09 * strata + 0.09 * (rand() - 0.5)) + 0.1 * u
      const vein = Math.abs(t - seam + 0.12 * u) < 1 / rows
      const pigment = vein ? blend(color, 0xe5b583, 0.28) : color
      const c = tint(pigment, 0.68 + 0.27 * t + 0.19 * u - 0.13 * v + rand() * 0.22)
      const k = shape.vertex(x + w * (u + t * tilt), y + h * lift, z + d * v, c)
      const next = j === sides - 1 ? k - j : k + 1
      if (row) shape.faces.push(k - sides, next - sides, k, k, next - sides, next)
    }
  }
}

function circle(land: Land) {
  const rand = random(455),
    slabs = new Shape(),
    etching = new Shape(),
    moss = new Shape()
  for (let i = 0; i < 9; i++) {
    const a = (i * tau) / 10,
      u = Math.sin(a),
      v = Math.cos(a)
    const x = 15 + u * 4,
      s = 98 + v * 4,
      y = ground(0, x, s)
    const height = 1.96 + rand() * 1.1
    const slope = 0.32 * Math.cos(i * 2.38)
    const at = (side: number, h: number, depth: number): Point => [
      x + v * side - u * depth,
      y + h,
      -s + u * side + v * depth,
    ]
    land.obstacles.push({ x, s, radius: 0.89 })
    // A flattened inward face keeps the incisions fixed to each standing stone.
    const first = slabs.xyz.length / 3
    const width = 0.54 + rand() * 0.19
    const contour = [
      [-1, 0.44],
      [-0.74, 1],
      [0.72, 1],
      [1, 0.34],
      [0.81, -0.71],
      [0.29, -1],
      [-0.78, -0.84],
      [-1, -0.24],
    ]
    for (let j = 0; j <= 14; j++) {
      const t = j / 14,
        top = smooth((t - 0.77) / 0.23)
      for (const [n, [sx, sz]] of contour.entries()) {
        const front = n === 1 || n === 2
        const px = width * sx * (1 - top * 0.54) + 0.055 * Math.sin(n * 4 + t * 12)
        const p = at(
          px,
          -0.4 + t * (height + 0.4) + top * (slope * sx + 0.1 * rand()),
          0.43 * sz * (1 - 0.47 * top) + (front ? 0 : rand() * 0.1),
        )
        const k = slabs.vertex(
          ...p,
          tint(top > 0.65 || t < 0.23 ? 0x79734b : 0x876149, 0.48 + rand() * 0.39 + 0.27 * sz + 0.21 * t),
        )
        const b = n === 7 ? k - 7 : k + 1
        if (j) slabs.faces.push(k - 8, b - 8, k, k, b - 8, b)
      }
    }
    for (const h of [-0.4, height - 0.17]) {
      const end = h > 0
      const start = end ? first + 14 * contour.length : first
      const k = slabs.vertex(...at(0, h, 0), tint(0x948550, 1))
      for (let j = 0; j < 8; j++) slabs.faces.push(start + j, start + ((j + 1) % 8), k)
    }
    const mark = (a: number, b: number, c: number, d: number, r = 0.021) => {
      etching.limb(at(a, b, 0.433), at(c, d, 0.433), r, r, 0x392623, 7)
      etching.limb(at(a, b, 0.45), at(c, d, 0.45), r * 0.4, r * 0.4, 0xffc361, 6)
    }
    const mid = height * 0.52
    for (const sign of [-1, 1]) {
      mark(0, mid + 0.33, 0.21 * sign, mid)
      mark(0.21 * sign, mid, 0, mid - 0.33)
      for (let j = 0; j <= i % 3; j++) mark(0, mid - 0.45 - j * 0.1, 0.12 * sign, mid - 0.34 - j * 0.1, 0.014)
    }
    etching.oval(at(0, mid, 0.45), [0.056, 0.092, 0.056], 0xffd37a, true)
    for (let j = 0; j < 140; j++) {
      const side = i % 2 ? -1 : 1
      const dx = side * (0.34 - rand() ** 2 * 0.37)
      const h = height * (0.53 + 0.16 * rand()) + dx * 0.32 * side
      const size = 0.008 + 0.026 * rand() ** 2
      moss.oval(at(dx, h, 0.43), [size * 1.6, size, 0.009], tint(0x8c884d, 0.52 + rand() * 0.58))
    }
  }
  const masonry = slabs.mesh(surface('stone')),
    detail = moss.mesh(),
    marks = etching.mesh()
  caster(masonry)
  land.scene.add(masonry, detail, marks)
  land.ticks.push((_t, x, s) => {
    const d = Math.hypot(x - 15, s - 98)
    masonry.visible = d < 64
    marks.visible = d < 36
    detail.visible = d < quality.models + 5
  })
}

function ivory(land: Land) {
  const arch = new Shape(),
    flutes = new Shape(),
    pearl = new Shape()
  const base = ground(6, -14, 82)
  for (const side of [-1, 1]) {
    const at = (t: number, r = 0, a = 0): Point => {
      const bend = t * Math.PI * 0.5
      return [
        -14 + side * (2.06 + r * Math.cos(a)) * Math.cos(bend),
        base - 0.38 + (4.95 + r * Math.cos(a)) * Math.sin(bend),
        -82 + 0.24 * Math.sin(t * tau) + r * Math.sin(a),
      ]
    }
    const radius = (t: number) => 0.55 * (1 - t) ** 0.72 + 0.052
    const ts = Array.from({ length: 25 }, (_, i) => i / 24)
    arch.sweep(
      ts.map((t) => at(t)),
      ts.map(radius),
      0xffdeb0,
      18,
      48,
      0.062,
    )
    land.obstacles.push({ x: -14 + side * 2.06, s: 82, radius: 0.86 })
    for (let i = 0; i < 8; i++) {
      const pts = ts.map((t) => at(t, radius(t) * 1.02, t * 7 + (i * tau) / 8))
      const strand = i % 4 === 0 ? pearl : flutes
      strand.sweep(
        pts,
        ts.map((t) => radius(t) * (i % 4 === 0 ? 0.06 : 0.16)),
        i % 4 === 0 ? 0x8cffff : 0xffecc9,
        7,
        38,
        0.026,
      )
    }
    for (let j = 0; j < 13; j++) {
      const t = 0.13 + j * 0.057,
        r = radius(t),
        a = j % 2 ? 0.86 : -0.86
      const h = 0.55 + 0.42 * Math.sin(t * 9) ** 2
      arch.sweep(
        [
          at(t, r * 0.65, a),
          at(t + 0.024, r + 0.24, a),
          at(t + 0.08, r + h, a * 0.78),
          at(t + 0.134, r + h * 0.81, a * 0.48),
        ],
        [r * 0.35, r * 0.31, r * 0.15, 0.004],
        0xe9c49f,
        9,
        12,
      )
      for (let k = 0; k < 2; k++) {
        const curve = Array.from({ length: 19 }, (_, n) =>
          at(t + k * 0.009, radius(t + k * 0.009) * 1.06, (n * tau) / 18),
        )
        flutes.sweep(curve, [0.023, 0.018], k ? 0x99745f : 0xffefc9, 5, 20)
      }
    }
  }
  const bone = arch.mesh(surface('stone')),
    detail = flutes.mesh(),
    inlay = pearl.mesh()
  caster(bone)
  land.scene.add(bone, detail, inlay)
  land.ticks.push((_t, x, s) => {
    const d = Math.hypot(x + 14, s - 82)
    bone.visible = d < 60
    detail.visible = d < quality.models + 4
    inlay.visible = d < 38
  })
}

function heart(land: Land) {
  const roots = new Shape(),
    core = new Shape(),
    veins = new Shape()
  const rand = random(905)
  const x = -11,
    s = 91,
    y = ground(8, x, s) + 1.38
  const radial = (a: number, r: number, h: number): Point => [Math.cos(a) * r, h, Math.sin(a) * r]
  for (let j = 0; j < 10; j++) {
    const a = (j * tau) / 10,
      len = 1.5 + rand() * 1.45
    roots.sweep(
      [
        radial(a, len, -y - 0.47),
        radial(a + 0.22, 0.85, -y + 0.21),
        radial(a, 0.28, -0.87),
        radial(a + 0.43, 0.61, -0.23),
        radial(a + 0.72, 0.56, 0.48),
        radial(a + 0.99, 0.24, 0.99),
        radial(a + 1.5, 0.72, 1.51 + rand() * 0.65),
      ],
      [0.024, 0.19, 0.17, 0.085, 0.087, 0.042, 0.003],
      tint(0x612c42, 0.54 + rand() * 0.74),
      10,
      32,
      0.14,
    )
    const line: Point[] = []
    for (let k = 0; k <= 16; k++) {
      const t = k / 16,
        r = 0.5 * Math.sin(t * Math.PI) ** 0.69 * (0.76 + 0.45 * t)
      const angle = a + t * 0.82
      line.push(radial(angle, r + 0.012, 1.51 * t - 0.75))
      if (k > 2 && k < 14 && k % 3 === 0)
        veins.sweep(
          [
            line[k],
            radial(angle + 0.18, r + 0.018, 1.51 * t - 0.69),
            radial(angle + 0.38, r * 0.96, 1.51 * t - 0.6),
          ],
          [0.015, 0.009, 0.002],
          0xff6753,
          5,
          6,
        )
    }
    veins.sweep(line, [0.005, 0.023, 0.008], 0xffb15b, 7, 21)
  }
  for (let j = 0; j <= 32; j++) {
    const t = j / 32
    for (let k = 0; k < 80; k++) {
      const a = (k * tau) / 80
      const lobe = Math.cos((a - t * 0.82) * 10)
      const r = 0.5 * Math.sin(t * Math.PI) ** 0.69 * (0.76 + 0.45 * t) * (1 - 0.045 * lobe)
      const i = core.vertex(
        ...radial(a, r, t * 1.51 - 0.75),
        blend(0x8d1148, 0xff5126, 0.43 + 0.22 * lobe + 0.24 * Math.sin(t * 12 + a * 3)),
      )
      const n = k === 79 ? i - 79 : i + 1
      if (j) core.faces.push(i - 80, n - 80, i, i, n - 80, n)
    }
  }
  const shell = core.mesh(
    new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.69,
      depthWrite: false,
    }),
  )
  const glowMat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const vessels = veins.mesh(glowMat),
    wood = roots.mesh(surface('bark'))
  const pulse = glow(0xff4f26, 4)
  const group = new T.Group()
  group.position.set(x, y, -s)
  group.add(shell, vessels, pulse, wood)
  land.scene.add(group)
  land.obstacles.push({ x, s, radius: 1 })
  land.ticks.push((time, px, ps) => {
    const d = Math.hypot(px - x, ps - s)
    group.visible = d < 44
    if (!group.visible) return
    const beat = Math.max(0, Math.sin(time * 4.2)) ** 4
    shell.scale.set(1 + 0.12 * beat, 1 - 0.08 * beat, 1 + 0.12 * beat)
    vessels.scale.copy(shell.scale)
    vessels.visible = d < quality.models + 6
    glowMat.color.setScalar(0.66 + 1.6 * beat)
    pulse.scale.setScalar(mix(2.5, 5, beat))
    pulse.material.opacity = (0.68 + 0.31 * beat) * smooth((44 - d) / 19)
  })
}

export function relics(land: Land) {
  if (land.id === 0) circle(land)
  if (land.id === 6) ivory(land)
  if (land.id === 8) heart(land)
}
