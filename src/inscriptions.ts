import * as T from 'three'
import { tau } from './sculpt'

// The forward and reverse faces share one carving. Red cuts into the
// rock, green carries light in the cut, blue is the halo on the stone.
const carvings = new Map<number, T.CanvasTexture>()
export const inscriptionMaps = carvings.values.bind(carvings)
export function inscriptions(stage: number) {
  const cached = carvings.get(stage)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, 512, 1024)
  ctx.translate(256, 0)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const glyphs = new Path2D(),
    filigree = new Path2D()
  function stroke(path: Path2D, ...points: [number, number][]) {
    path.moveTo(...points[0])
    for (const p of points.slice(1)) path.lineTo(...p)
  }
  function ring(path: Path2D, x: number, y: number, r: number) {
    path.moveTo(x + r, y)
    path.arc(x, y, r, 0, tau)
  }
  for (let i = 0; i < 6; i++) {
    const y = 134 + i * 134
    const form = (i + stage) % 4
    const size = 24 + stage * 3
    if (form === 0 || form === 3) ring(glyphs, 0, y, size)
    else stroke(glyphs, [0, y - 40], [size, y], [0, y + 40], [-size, y], [0, y - 40])
    if (form === 2 || form === 3) stroke(glyphs, [0, y - 49], [0, y + 49])
    else ring(glyphs, 0, y, 5)
    if (i < 5) stroke(filigree, [0, y + 51], [0, y + 83])
    for (const s of [-1, 1]) {
      if (form === 0 || form === 2) stroke(glyphs, [0, y - 16], [s * 22, y], [0, y + 16])
      if (stage >= 1) stroke(filigree, [s * 42, y + 33], [s * 61, y], [s * 42, y - 33])
      if (stage >= 2) {
        ring(filigree, s * 82, y, 5)
        stroke(filigree, [s * 65, y - 22], [s * 96, y - 55], [s * 96, y - 79], [s * 65, y - 112])
      }
      if (stage >= 3) {
        stroke(glyphs, [s * 108, y - 34], [s * 108, y + 34], [s * 71, y + 67], [s * 45, y + 67])
        for (let j = -1; j <= 1; j++) ring(filigree, s * (132 - 9 * Math.abs(j)), y + j * 18, 3)
      }
      if (stage >= 4) {
        stroke(filigree, [s * 161, y - 67], [s * 147, y], [s * 161, y + 67])
        stroke(filigree, [s * 154, y - 17], [s * 185, y], [s * 154, y + 17])
      }
    }
  }
  for (const s of [-1, 1]) {
    const edge = stage < 2 ? 95 : stage < 3 ? 130 : 185
    stroke(filigree, [s * edge, 910], [s * edge, 176], [0, 32])
    if (stage >= 2) stroke(glyphs, [s * 201, 924], [s * 201, 132], [0, 12])
  }
  ctx.globalCompositeOperation = 'lighter'
  for (const [path, weight] of [
    [glyphs, 8],
    [filigree, 3.5],
  ] as const) {
    ctx.strokeStyle = '#ff0000'
    ctx.lineWidth = weight + 7
    ctx.stroke(path)
    ctx.strokeStyle = '#00ff00'
    ctx.shadowColor = '#0000ff'
    ctx.shadowBlur = 17
    ctx.lineWidth = weight
    ctx.stroke(path)
    ctx.shadowBlur = 0
  }
  const texture = new T.CanvasTexture(canvas)
  texture.anisotropy = 4
  carvings.set(stage, texture)
  return texture
}
