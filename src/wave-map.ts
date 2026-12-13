import * as T from 'three'
import { random } from './journey'

// Two channels of signed surface slope, a cellular caustic mask and flecks.
// Bake a periodic field once so a wave sample costs one lookup on every backend.
function waveMap() {
  const n = 256,
    r = random(494),
    data = new Uint8ClampedArray(n * n * 4)
  const field = new Float32Array(n * n)
  const sine = Float32Array.from({ length: n }, (_, i) => Math.sin((i * 2 * Math.PI) / n))
  for (let band = 0; band < 32; band++) {
    const freq = 3 + band * 1.35
    const dx = Math.round((r() - 0.5) * freq),
      dy = Math.round((0.4 + r() * 0.6) * freq)
    const phase = Math.floor(r() * n)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) field[y * n + x] += sine[(x * dx + y * dy + phase) & 255] / freq
  }
  const grid = Float32Array.from({ length: 16 * 16 * 2 }, r)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const index = (x + y * n) * 4
      const u = x / 16,
        v = y / 16
      let first = 5,
        second = 5
      for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++)
        for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
          const k = ((j & 15) * 16 + (i & 15)) * 2
          const d = (i + grid[k] - u) ** 2 + (j + grid[k + 1] - v) ** 2
          second = Math.min(second, Math.max(d, first))
          first = Math.min(first, d)
        }
      data[index] = 128 + 435 * (field[y * n + ((x + 1) & 255)] - field[y * n + ((x - 1) & 255)])
      data[index + 1] = 128 + 435 * (field[((y + 1) & 255) * n + x] - field[((y - 1) & 255) * n + x])
      data[index + 2] = 255 * Math.exp(-14 * (second - first))
      data[index + 3] = 255 * r()
    }
  const texture = new T.DataTexture(new Uint8Array(data.buffer), n, n)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
export const waves = waveMap()
