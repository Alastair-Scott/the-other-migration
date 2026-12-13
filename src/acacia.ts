import * as T from 'three'
import { palettes } from './biomes'
import type { Canopy } from './canopy'
import { ground, random, trail } from './journey'
import { Shape, tau, blend, tint, type Point } from './sculpt'

// Keep the placement stream independent of extra branches and bark detail.
// Each tree consumes one lean sample and seven sets of twenty fork samples.
export function acacia(
  leaves: Canopy,
  shape: Shape,
  base: Point,
  h: number,
  index: number,
  r: () => number,
  flip = false,
) {
  const p = palettes[index],
    thorns = index === 1,
    dir = flip ? -1 : 1
  const near = Math.abs(base[0] - trail(index * 2, -base[2])) < 24
  const lean = (r() - 0.5) * 0.47
  const detail = random(Math.floor(lean * 1e7) ^ Math.floor(h * 8192))
  const trunk = tint(p.bark, 0.9 + detail() * 0.51)
  const at = (x: number, y: number, z: number): Point => [
    base[0] + x * h,
    base[1] + y * h * dir,
    base[2] + z * h,
  ]
  // Wide wind-pruned crowns, lower split trunks and older, open umbrellas.
  const habit = Math.floor(detail() * 3)
  const width = [0.92, 1.03, 1.19][habit]
  const split = [0.47, 0.35, 0.53][habit]
  const wind = (detail() - 0.5) * (habit === 2 ? 0.41 : 0.16)
  const twist = (detail() - 0.5) * 0.16
  const thick = h * (thorns ? 0.096 : 0.052)
  const ankle = at(lean * 0.11, 0.07, twist * 0.36)
  const elbow = at(lean * 0.6, split * 0.67, twist)
  const fork = at(lean, split, twist * 0.22)
  shape.sweep(
    [at(0, -0.12, 0), ankle, at(lean * 0.25, split * 0.4, -twist * 0.28), elbow, fork],
    [thick * 1.65, thick, thick * 0.84, thick * 0.69, thick * 0.64],
    trunk,
    near ? 22 : 10,
    near ? 23 : 12,
    0.118,
  )
  // Close the trunk where the major limbs diverge. A broken spur on older
  // trees interrupts the silhouette below the crown.
  shape.oval(fork, [thick * 0.69, thick * 0.51, thick * 0.67], trunk, near)
  if (near && habit !== 1) {
    const angle = detail() * tau
    const x = Math.sin(angle),
      z = Math.cos(angle)
    const knuckle: Point = [
      elbow[0] + x * thick * 0.76,
      elbow[1] + dir * thick * 0.32,
      elbow[2] + z * thick * 0.76,
    ]
    const snap: Point = [
      knuckle[0] + x * thick * 0.87,
      knuckle[1] + dir * thick * 0.71,
      knuckle[2] + z * thick * 0.87,
    ]
    shape.sweep([elbow, knuckle, snap], [thick * 0.39, thick * 0.23, thick * 0.117], trunk, 8, 5, 0.16)
    shape.oval(snap, [thick * 0.125, thick * 0.106, thick * 0.125], blend(trunk, p.tip, 0.051))
  }
  // Buttresses follow the actual ground and die away into thinner fingers.
  const roots = near ? 7 : 4
  for (let j = 0; j < roots; j++) {
    const a = (tau * (j + detail() * 0.45)) / roots
    const length = 0.19 + detail() * 0.16
    function root(dist: number, turn: number, sink: number): Point {
      const pt = at(dist * Math.sin(turn), 0, dist * Math.cos(turn))
      pt[1] = (flip ? 22 : ground(index * 2, pt[0], -pt[2])) + sink * dir * h
      return pt
    }
    const knee = root(0.064, a, 0.031),
      heel = root(length * 0.53, a + 0.16, 0.002)
    shape.sweep(
      [ankle, knee, heel, root(length, a - 0.35, -0.015)],
      [thick * 0.67, thick * 0.48, thick * 0.26, 0.005],
      trunk,
      near ? 8 : 5,
      near ? 7 : 4,
      0.12,
    )
    if (near) shape.limb(heel, root(length * 0.89, a + 0.52, -0.012), thick * 0.17, 0.003, trunk)
  }
  for (let i = 0; i < 7; i++) {
    const a = (tau * (i + r() * 0.57)) / 7
    const dist = (0.36 + r() * 0.49) * width
    const dx = Math.cos(a) * dist,
      dz = Math.sin(a) * dist
    const drop = habit === 0 ? 0.21 : habit === 1 ? 0.135 : 0.09
    const top = 0.96 + r() * 0.095 - dist * drop - (habit === 1 && i % 3 === 0 ? 0.125 : 0)
    const low = i === 1 || i === 4
    const start = low ? elbow : fork
    const turn = (detail() - 0.5) * 0.46
    const center = at(lean + dx * 0.49 - dz * turn + wind * 0.4, 0.55 + r() * 0.12, dz * 0.49 + dx * turn)
    const twig = at(lean + dx * 0.86 + wind * 0.72, top - 0.124, dz * 0.75)
    const tip = at(lean + dx + wind, top, dz)
    const bough = [
      start,
      at(lean + dx * 0.18 - dz * turn, split + (low ? -0.02 : 0.09) + r() * 0.08, dz * 0.22 + dx * turn),
      center,
      twig,
      tip,
    ]
    const baseRadius = thick * (low ? 0.596 : 0.48)
    shape.sweep(
      bough,
      [baseRadius, baseRadius * 0.82, 0.015 * h, 0.007 * h, 0.002 * h],
      trunk,
      near ? 10 : 6,
      near ? 13 : 8,
      0.099,
    )
    // Make the outer crown a series of linked, flattened islands. Leave
    // negative space between the low forks so the sun can break through.
    for (let j = 0; j < 3; j++) {
      const reach = j === 1 ? 0.6 : 1
      const x = lean + dx * reach + wind + (r() - 0.5) * 0.41
      const z = dz * reach + (r() - 0.5) * 0.43
      const y = top + 0.09 * r() - (j === 1 ? 0.035 : 0.015)
      const end = at(x, y, z)
      const radius = h * (0.153 + 0.175 * r()) * (habit === 1 ? 0.92 : 1)
      const hue = blend(p.leaf, p.tip, r() * 0.043)
      const origin = j === 1 ? center : j === 2 ? twig : tip
      const joint: Point = [
        (origin[0] + end[0]) * 0.5 + dz * h * 0.045,
        (origin[1] + end[1]) * 0.5 - 0.032 * h * dir,
        (origin[2] + end[2]) * 0.5 - dx * h * 0.04,
      ]
      if (near) {
        shape.limb(origin, joint, h * 0.009, h * 0.006, trunk)
        shape.limb(joint, end, h * 0.006, h * 0.002, trunk)
      } else shape.limb(origin, end, h * 0.008, h * 0.002, trunk, 4)
      leaves.crown(end, radius, hue, dir)
      const count = near ? 4 : 2
      for (let k = 0; k < count; k++) {
        const spin = a + j * 2.65 + k * 2.37
        const rx = Math.sin(spin) * radius,
          rz = Math.cos(spin) * radius
        const mid: Point = [end[0] + rx * 0.33, end[1] + radius * 0.057 * dir, end[2] + rz * 0.33]
        const apex: Point = [end[0] + rx * 0.74, end[1] + radius * 0.19 * dir, end[2] + rz * 0.74]
        if (near) {
          shape.limb(end, mid, h * 0.0039, h * 0.0026, trunk, 4)
          shape.limb(mid, apex, h * 0.0026, 0.002, trunk, 3)
          shape.limb(mid, [mid[0] + rz * 0.25, apex[1], mid[2] - rx * 0.25], h * 0.0017, 0.001, trunk, 3)
        } else shape.limb(end, apex, h * 0.003, 0.002, trunk, 3)
      }
    }
    if (thorns) {
      const curve = new T.CatmullRomCurve3(bough.map((point) => new T.Vector3(...point)))
      for (let j = 0; j < 6; j++) {
        const root = curve.getPoint(0.16 + 0.095 * j)
        const length = 0.48 + 0.29 * Math.sin(i * 31 + j * 8) ** 2
        const azimuth = a + (j % 2 ? 1.18 : -1.18)
        const x = length * Math.cos(azimuth),
          z = length * Math.sin(azimuth)
        const bend: Point = [root.x + x * 0.42, root.y - length * 0.49, root.z + z * 0.42]
        shape.limb(root.toArray(), bend, 0.092, 0.046, blend(p.bark, 0xc7b78b, 0.37), 6)
        shape.limb(bend, [root.x + x * 0.52, root.y - length, root.z + z * 0.52], 0.047, 0.002, 0xc7b78b, 5)
      }
    }
  }
}
