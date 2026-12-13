export const palettes = [
  {
    fog: 0xffb983,
    top: 0x473954,
    soil: 0x9d5c3b,
    grass: 0x99562b,
    tip: 0xffce78,
    bark: 0x36201b,
    leaf: 0x3c311c,
    density: 0.026,
  },
  {
    fog: 0x70ad9e,
    top: 0x102532,
    soil: 0x182c31,
    grass: 0x254746,
    tip: 0x87b899,
    bark: 0x101e27,
    leaf: 0x183437,
    density: 0.046,
  },
  {
    fog: 0x367293,
    top: 0x060926,
    soil: 0x071835,
    grass: 0x122553,
    tip: 0x3adbc8,
    bark: 0x0d1530,
    leaf: 0x203860,
    density: 0.029,
  },
  {
    fog: 0x927fd1,
    top: 0x33236d,
    soil: 0x392959,
    grass: 0x392550,
    tip: 0xa387db,
    bark: 0x231d45,
    leaf: 0x352758,
    density: 0.022,
  },
  {
    fog: 0x242043,
    top: 0x03020d,
    soil: 0x140e1b,
    grass: 0x1b102b,
    tip: 0x813045,
    bark: 0x271934,
    leaf: 0x221425,
    density: 0.052,
  },
  {
    fog: 0xffda96,
    top: 0x5e8ca9,
    soil: 0x94562e,
    grass: 0x957635,
    tip: 0xffdf73,
    bark: 0x392023,
    leaf: 0x51411b,
    density: 0.02,
  },
]
export const pool = { x: -11, s: 41, radius: 7.2 }
export type Pond = typeof pool
export const ponds: Partial<Record<number, Pond>> = {
  0: pool,
  2: { x: 6.4, s: 30, radius: 5.4 },
  6: { x: 9.2, s: 120, radius: 7.1 },
  8: { x: -5.6, s: 91, radius: 7.5 },
  10: pool,
}

export function bankRadius(pond: Pond, angle: number) {
  return (
    pond.radius *
    (1 +
      0.09 * Math.sin(3 * angle) +
      0.062 * Math.cos(5 * angle + 0.6) +
      0.038 * Math.sin(9 * angle - 1) +
      0.019 * Math.sin(17 * angle))
  )
}

// Negative inside a pond. The marsh covers the whole valley.
export function bankDistance(id: number, x: number, s: number) {
  const pond = ponds[id]
  if (!pond) return Infinity
  const dx = x - pond.x,
    ds = s - pond.s
  const d = Math.sqrt(dx * dx + ds * ds)
  if (d > pond.radius * 1.22 + 6) return d - pond.radius
  return d - bankRadius(pond, Math.atan2(ds, dx))
}
export function inWater(id: number, x: number, s: number) {
  return id === 4 || bankDistance(id, x, s) < 0
}
