// Run with Node and sharp installed to regenerate the two missing tangent maps.
const sharp = require('sharp')
const path = require('node:path')
const folder = path.resolve(__dirname, '../public/wildlife')
const size = 1024
let seed = 3157
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
const grid = Float32Array.from({ length: size * size }, random)
function index(x, y) {
  return (x & 1023) + ((y & 1023) << 10)
}
function noise(x, y) {
  const a = Math.floor(x),
    b = Math.floor(y),
    u = x - a,
    v = y - b
  const mix = (p, q, t) => p + (q - p) * t * t * (3 - 2 * t)
  return mix(
    mix(grid[index(a, b)], grid[index(a + 1, b)], u),
    mix(grid[index(a, b + 1)], grid[index(a + 1, b + 1)], u),
    v,
  )
}
function crease(x, y) {
  // Distance to the nearest boundary of an irregular skin cell.
  let first = 10,
    second = 10
  for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
      const d = (i + grid[index(i, j)] - x) ** 2 + (j + grid[index(j, i + 71)] - y) ** 2
      if (d < first) {
        second = first
        first = d
      } else if (d < second) second = d
    }
  }
  return Math.exp(-11 * (Math.sqrt(second) - Math.sqrt(first)))
}
async function bake(kind) {
  const elephant = kind === 'elephant'
  const base = sharp(path.join(folder, kind + '.jpg'))
    .resize(size, size, { fit: 'fill' })
    .greyscale()
  const pigment = await base.clone().raw().toBuffer()
  const broad = await base.blur(2).raw().toBuffer()
  const h = new Float32Array(size * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = index(x, y)
      // Limit pigment relief so coat markings don't turn into ridges.
      const relief = Math.tanh((pigment[i] - broad[i]) / 19)
      const u = x + 9 * noise(x / 27, y / 29) + 1.1 * noise(x / 3, y / 3)
      const v = y + 12 * noise(x / 38, y / 44) + 1.3 * noise(x / 5, y / 4)
      h[i] = elephant
        ? 0.34 * relief -
          0.49 * crease(u / 13, v / 10) -
          0.21 * crease(u / 5, v / 4) +
          0.12 * grid[i] +
          0.48 * noise(u / 22, v / 3.6)
        : 0.055 * relief + 0.22 * noise(x * 0.88 + noise(x / 32, y / 18) * 3, y * 0.18) + 0.092 * grid[i]
    }
  const pixels = Buffer.alloc(size * size * 3)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = index(x, y) * 3
      const dx = h[index(x - 1, y)] - h[index(x + 1, y)],
        dy = h[index(x, y + 1)] - h[index(x, y - 1)]
      const k = 127 / Math.hypot(1, dx, dy)
      pixels[i] = 128 + k * dx
      pixels[i + 1] = 128 + k * dy
      pixels[i + 2] = 128 + k
    }
  await sharp(pixels, { raw: { width: size, height: size, channels: 3 } })
    .jpeg({ quality: 93, chromaSubsampling: '4:4:4' })
    .toFile(path.join(folder, kind + '-normal.jpg'))
}
bake('elephant').then(() => bake('giraffe'))
