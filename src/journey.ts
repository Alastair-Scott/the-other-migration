import { bankDistance } from './biomes.ts'

export const names = [
  'The Golden Plains',
  'The Whistling Thorns',
  'The Luminous Marsh',
  'The Inverted Plains',
  'The Heart',
  'First Light',
]
const lengths = [144, 182, 204, 192, 162, 38]
export const passage = (id: number) => id % 2 === 1
export const lengthOf = (id: number) => (passage(id) ? 32 : lengths[id / 2])
export const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function smooth(x: number) {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}

// The feet of the arch and the passage share this opening. The curve has
// zero slope at each end, so either entrance meets its landscape squarely.
export const mouth = 3.08
export const shoulder = 0.39
const pillarCenter = 4.19
const pillarRadius = pillarCenter - (mouth - shoulder)
export function passageWidth(id: number, s: number) {
  const a = Math.PI * clamp(s / lengthOf(id))
  return mouth - Math.sin(a) ** 2 * (id === 7 ? 0.62 : 0.36 + 0.48 * Math.sin(5 * a + id))
}
export function trail(id: number, s: number) {
  if (passage(id)) {
    const t = clamp(s / lengthOf(id))
    const bend = [4.15, -3.6, 3.96, -2.45, 3.28][(id - 1) / 2]
    return Math.sin(Math.PI * t) ** 2 * (bend + 0.84 * Math.sin(t * 2 * Math.PI))
  }
  if (id === 10) return -11 * smooth((s - 18) / 20)
  const t = clamp(s / lengthOf(id))
  return Math.sin(Math.PI * t) ** 2 * (10 * Math.sin(t * 10 + id) + 4 * Math.sin(t * 17))
}
export function ground(id: number, x: number, s: number) {
  if (passage(id) || id === 4) return 0
  const off = Math.abs(x - trail(id, s))
  const fade = smooth(Math.min(Math.abs(s), Math.abs(lengthOf(id) - s)) / 15)
  const shore = bankDistance(id, x, s)
  const landscape =
    id === 10
      ? 0
      : fade *
        (0.32 * Math.sin(s * 0.16) +
          smooth(off / 18) *
            (1.65 * Math.sin(x * 0.18 + s * 0.11) + 1.1 * Math.cos(s * 0.29 - x * 0.07) + 0.6))
  if (shore >= 5) return landscape
  // The player wades a little way into the water, even above deep pools.
  return mix(0.11 - 0.24 * smooth((0.65 - shore) / 1.9), landscape, smooth((shore - 0.8) / 4.2))
}

export interface Position {
  id: number
  x: number
  s: number
  yaw: number
}
export type Direction = -1 | 1
export function gates(id: number) {
  const result: Direction[] = []
  if (id > 0) result.push(-1)
  if (id < 10) result.push(1)
  return result
}
export const gateAt = (id: number, dir: Direction) => (dir === 1 ? lengthOf(id) : 0)

// Render and walk through exactly the same transform. From the far side of a
// freestanding arch the destination turns half a turn around the vertical axis.
export function through(p: Position, dir: Direction, reverse: boolean): Position {
  const sign = reverse ? -1 : 1
  const id = p.id + dir
  return {
    id,
    x: p.x * sign,
    s: gateAt(id, dir === 1 ? -1 : 1) + (p.s - gateAt(p.id, dir)) * sign,
    yaw: p.yaw + (reverse ? Math.PI : 0),
  }
}
export type Obstacle = { x: number; s: number; radius: number }
export function step(p: Position, dx: number, ds: number, obstacles: Obstacle[] = []): Position {
  const { id } = p
  let x = p.x + dx,
    s = p.s + ds
  if (passage(id)) {
    const center = trail(id, s),
      reach = passageWidth(id, s) - shoulder
    x = clamp(x, center - reach, center + reach)
  } else {
    x = clamp(x, -43, 43)
    s = clamp(s, -24, lengthOf(id) + 24)
    for (const o of obstacles) {
      const d = Math.hypot(x - o.x, s - o.s)
      if (d < o.radius && d > 0.0001) {
        x = o.x + ((x - o.x) * o.radius) / d
        s = o.s + ((s - o.s) * o.radius) / d
      }
    }
  }
  for (const dir of gates(id)) {
    const plane = gateAt(id, dir)
    let d = dir * (s - plane)
    const old = dir * (p.s - plane)
    if (!passage(id) && Math.abs(d) < 2.1) {
      // Slide around the elliptical stone feet instead of hitting a square box.
      const side = x < 0 ? -1 : 1
      const u = (Math.abs(x) - pillarCenter) / pillarRadius,
        v = d / 2.1
      const radius = Math.hypot(u, v)
      if (radius < 1) {
        x = side * (pillarCenter + (pillarRadius * u) / (radius || 1))
        s = plane + (dir * 2.1 * v) / (radius || 1)
        d = dir * (s - plane)
        if (Math.abs(x) < pillarCenter && old * d <= 0 && d !== old) x = side * (mouth - shoulder)
      }
    }
    if (
      Math.abs(x) <= mouth - shoulder &&
      ((old <= 0 && d > 0) || (old < 0 && d === 0) || (old > 0 && d <= 0))
    ) {
      const next = through({ ...p, x, s }, dir, old > 0)
      if (Math.abs(d) < 0.0001) next.s += dir * 0.0001
      return next
    }
  }
  return { ...p, x, s }
}

export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
