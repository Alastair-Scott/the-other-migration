import { stone as boulder } from './relics'
import { petalMaterial } from './petal-map'
import { inscriptions } from './inscriptions'
import { caster } from './light'
import * as T from 'three'
import type { Land } from './land'
import { palettes } from './biomes'
import {
  type Direction,
  gateAt,
  lengthOf,
  passage,
  random,
  smooth,
  mix,
  trail,
  passageWidth,
  mouth,
} from './journey'
import { surface } from './surface'
import { Shape, blend, tau, glow, type Point } from './sculpt'

export interface Gate {
  dir: Direction
  face: T.Mesh<T.ShapeGeometry, T.ShaderMaterial>
}
const profile = [
  [-0.8, 3.16, 5.7],
  [0.25, 3.13, 5.37],
  [1.6, mouth, 5.07],
  [2.9, 2.76, 4.52],
  [4, 2.32, 3.64],
  [5.05, 1.63, 2.58],
  [5.94, 0.81, 1.19],
  [6.69, 0, 0.035],
]
export function arch(land: Land, dir: Direction): Gate {
  const { id, scene, ticks } = land
  const z = -gateAt(id, dir)
  const rand = random(991 + id * 2 + dir)
  const phase = passage(id) ? (id + dir) / 2 : id / 2
  const p = palettes[phase]
  // The threshold keeps the same inscription from either side.
  const stage = Math.floor(Math.min(id, id + dir) / 2)
  const hue = [0xffb751, 0x89ffcf, 0x58efff, 0xb299ff, 0xff6375][stage]
  const carving: number[] = []
  const rock = new Shape(),
    scree = new Shape()
  const chipShape = random(204 + phase)
  const creepers = new Shape()
  const minerals = new Shape()
  const outline = new T.Shape()
  outline.moveTo(-3.15, -0.65)
  for (const [y, w] of profile) outline.lineTo(-w - 0.1, y)
  for (const [y, w] of [...profile].reverse()) outline.lineTo(w + 0.1, y)
  outline.closePath()
  const portal = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { view: { value: null }, mist: { value: scene.fog?.color ?? new T.Color(p.fog) } },
    vertexShader: `
      varying vec4 screen;
      void main(){
        screen=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position=screen;
      }`,
    fragmentShader: `
      uniform sampler2D view;
      uniform vec3 mist;
      varying vec4 screen;
      void main(){
        vec2 uv=screen.xy/screen.w*.5+.5;
        gl_FragColor=mix(texture2D(view,uv),vec4(mist,1.),smoothstep(34.,74.,screen.w));
        #include <colorspace_fragment>
      }`,
  })
  portal.name = 'portal'
  const face = new T.Mesh(new T.ShapeGeometry(outline), portal)
  face.position.z = z
  scene.add(face)
  for (const sign of [-1, 1]) {
    // Leave the inner seam on the tunnel profile. The outer stone wears
    // into sweeping flutes and smaller, broken ledges around the aperture.
    const sides = 64,
      steps = 8
    const seed = rand() * tau
    for (let row = 0; row <= (profile.length - 1) * steps; row++) {
      const i = Math.min(profile.length - 2, Math.floor(row / steps))
      const t = row / steps - i
      const [y, inner, outer] = profile[i].map((v, k) => mix(v, profile[i + 1][k], t))
      const radius = (outer - inner) / 2
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides
        const arc = 1 + Math.cos(a)
        const ridges = Math.sin(7 * a + 1.34 * y + seed) + 0.64 * Math.cos(13 * a - 0.87 * y)
        const chips = Math.sin(y * 6 + 3 * a + seed) * Math.cos(y * 2 - 6 * a)
        const size = radius * (1 + 0.063 * ridges + 0.072 * chips + 0.04 * (rand() - 0.5))
        const x = inner + arc * size
        const depth = Math.sin(a) * size * 1.55
        const lift = Math.min(1, 2 * radius) * Math.min(1, arc * 3) * (0.085 * chips + 0.026 * ridges)
        const rim = Math.exp(-arc * 12)
        const col = blend(p.bark, p.tip, 0.039 + 0.032 * arc + 0.056 * rim + 0.15 * (y / 7) ** 4)
        col.multiplyScalar(
          0.77 + 0.18 * sign * Math.cos(a) - 0.26 * Math.sin(a) + 0.091 * ridges + 0.059 * chips,
        )
        carving.push(1 - Math.abs((2 * j) / sides - 1), row / ((profile.length - 1) * steps))
        const k = rock.vertex(sign * x, y + lift, z + depth, col)
        const next = j === sides - 1 ? k - j : k + 1
        if (row) rock.faces.push(k - sides, k, next - sides, next - sides, k, next)
      }
      // Flecks of amber emerge through weathered rock close to the lip.
      if (row > 6 && row < steps * 6 && rand() < 0.55) {
        const offset = (rand() - 0.5) * 0.68
        const x = inner + radius * (1 - Math.cos(offset))
        const r = 0.009 + rand() * 0.024
        const center: Point = [sign * x, y, z - Math.sin(offset) * radius * 1.55]
        minerals.oval(
          center,
          [r, r * (1.9 + rand() * 2), r],
          blend(0xffcc6a, p.tip, 0.47),
          true,
          sign * y * 0.1,
        )
      }
    }
    for (let j = 0; j < 10; j++) {
      const r = 0.2 + rand() * 0.58
      boulder(
        scree,
        [sign * (3.45 + rand() * 2), 0.06, z + (rand() - 0.5) * 3],
        [r * 1.2, r, r],
        p.bark,
        chipShape,
      )
    }
    if (phase === 1 || phase === 4) {
      for (let side = -1; side <= 1; side += 2) {
        const vine: Point[] = profile.map(([y, w, o]) => [sign * (w + 0.14), y, z + side * (o - w) * 0.46])
        creepers.sweep(
          vine,
          vine.map((_, i) => 0.26 - i * 0.032),
          p.bark,
          12,
          27,
        )
        for (const [x, y, d] of vine)
          creepers.sweep(
            [
              [x, y, d],
              [x - sign * 0.31, y + 0.24, d + side * 0.17],
              [x - sign * 0.47, y + 0.56, d + side * 0.48],
            ],
            [0.12, 0.054, 0.002],
            0xd1bd85,
            8,
            7,
          )
      }
    }
  }
  const peak = glow(hue, 2.1 + stage * 0.49)
  peak.position.set(0, 6.65, z)
  const light = new T.Color(hue)
  const fog = scene.fog?.color ?? new T.Color(p.fog)
  const stone = rock.mesh(surface('stone', p.tip, p.tip, { mask: inscriptions(stage), light, fog }))
  stone.geometry.setAttribute('uv', new T.Float32BufferAttribute(carving, 2))
  const base = scree.mesh(surface('stone'))
  caster(stone, base)
  scene.add(stone, base, peak, minerals.mesh())
  if (creepers.xyz.length) scene.add(creepers.mesh(surface('bark')))
  ticks.push((time, x, s) => {
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.5 + stage)
    const distance = Math.hypot(x, s + z)
    light.set(hue).multiplyScalar((0.65 + 0.43 * stage) * (0.8 + 0.4 * pulse))
    peak.material.opacity = (0.48 + 0.28 * pulse) * (1 - smooth((distance - 48) / 28))
  })
  return { dir, face }
}

// Ribbed lantern pods taper to the stem and glow between husks.
function pod(shape: Shape, [x, y, z]: Point, r: number, h: number, color: T.Color) {
  for (let row = 0; row <= 7; row++) {
    const t = row / 7
    for (let j = 0; j < 12; j++) {
      const a = (j * tau) / 12 + t * 0.61
      const d = r * Math.sin(t * Math.PI) ** 0.69 * (1.2 - t * 0.46) * (j % 2 ? 0.72 : 1)
      const c = blend(0x593452, color, (j % 2 ? 0.97 : 0.44) * (1 - t ** 4))
      const k = shape.vertex(x + d * Math.cos(a), y + h * (2 * t - 1), z + d * Math.sin(a), c)
      const next = j === 11 ? k - 11 : k + 1
      if (row) shape.faces.push(k - 12, next - 12, k, k, next - 12, next)
    }
  }
}

export function* tunnel({ id, scene, ticks }: Land) {
  const rand = random(id * 63),
    length = lengthOf(id),
    from = palettes[(id - 1) / 2],
    to = palettes[(id + 1) / 2]
  const chasm = id === 7
  scene.background = new T.Color(0x120e20)
  scene.fog = new T.FogExp2(0x181222, chasm ? 0.05 : 0.029)
  const wall = new Shape(),
    ground = new Shape(),
    roots = new Shape(),
    buds = new Shape(),
    rubble = new Shape(),
    fronds = new Shape()
  const leafUV: number[] = []
  const chip = random(542 + id)
  const center = (s: number) => trail(id, s)
  const half = (s: number) => passageWidth(id, s)
  const vault = (s: number, side: number, h: number): Point => {
    const k = Math.min(profile.length - 2, Math.floor(h)),
      u = h - k
    const [y0, x0] = profile[k],
      [y1, x1] = profile[k + 1]
    const f = Math.sin((Math.PI * s) / length) ** 2
    const y = mix(y0, y1, u)
    const rough = f * (0.13 * Math.cos(4 * h + s * 1.5) + 0.075 * Math.sin(s * 3.7 + side * h))
    const w = mix(x0, x1, u) / mouth
    const width = half(s) + (chasm ? f * 16 : 0) + rough
    return [
      center(s) + side * w * width,
      y * (1 + f * (chasm ? 2.6 : 0.17 * Math.sin(s * 0.43 + id))) + rough,
      -s,
    ]
  }
  // Both sides share a ridge, with the outer edge extending below the floor.
  // The end rings use the same profile and coordinates as the portal geometry.
  const steps = 28,
    cols = steps * 2 + 1
  for (let i = 0; i <= 128; i++) {
    const t = i / 128,
      s = t * length,
      f = Math.sin(Math.PI * t) ** 2
    const tone = blend(from.bark, to.bark, t),
      light = blend(from.tip, to.tip, t)
    for (let j = 0; j < cols; j++) {
      const h = (steps - Math.abs(j - steps)) / 4
      const point = vault(s, j < steps ? -1 : 1, h)
      if (chasm) point[1] -= f * Math.max(0, 1 - h / 1.5) * 22
      const dapple = 0.5 + 0.5 * Math.sin(s * 1.67 + Math.cos(h * 1.53) + id)
      const c = blend(
        tone,
        light,
        (0.025 + rand() * 0.032 + 0.085 * dapple ** 3) * (0.52 + 0.48 * Math.sin(h * 0.41)),
      )
      const k = wall.vertex(...point, c),
        l = k - cols
      if (i && j) wall.faces.push(k - 1, k, l, l, l - 1, k - 1)
    }
    for (let j = 0; j <= 16; j++) {
      const side = j / 8 - 1
      const w = half(s) + (chasm ? 0.035 : 0.46)
      const y = -0.05 * f * (rand() + Math.abs(side) * 0.9)
      const c = blend(from.soil, to.soil, t).multiplyScalar(
        (0.75 + 0.21 * rand() - 0.34 * f) * (1 - 0.68 * Math.abs(side)),
      )
      const k = ground.vertex(center(s) + side * w, y, -s, c)
      if (i && j) ground.faces.push(k - 18, k - 17, k - 1, k - 1, k - 17, k)
    }
  }
  for (let i = 0; i < 92; i++) {
    if (i % 10 === 0) yield
    const s0 = 1 + rand() * (length - 2),
      side = i % 2 ? 1 : -1
    const color = blend(from.tip, to.tip, s0 / length)
    const bark = blend(from.bark, to.bark, s0 / length)
    const curve: Point[] = [],
      radii: number[] = []
    const size = 0.07 + 0.17 * rand(),
      twist = rand() * 5
    for (let j = 0; j <= 10; j++) {
      const s = Math.max(0.06, Math.min(length - 0.06, s0 + Math.sin(j * 0.65 + twist) * 0.55 + j * 0.23))
      const point = vault(s, side, 0.4 + j * 0.63)
      point[0] -= side * size * 0.19
      point[1] -= size * 0.42
      curve.push(point)
      radii.push(size * (1.16 - j * 0.08))
      if (j === 4 && i % 5 === 1) {
        const lamp = glow(color, 2.7, 0.68)
        lamp.position.set(point[0] - side * 0.42, point[1], -s)
        scene.add(lamp)
        for (let n = 0; n < 9; n++) {
          const r = 0.016 + rand() * 0.062
          pod(buds, [point[0] - side * 0.28, point[1] + rand() * 0.46, -s + rand() * 0.4], r, r * 1.8, color)
        }
      }
      if (j > 5 && rand() < 0.43) {
        const [x, y, z] = point,
          d = 0.2 + rand() * 1.26
        roots.sweep(
          [point, [x + 0.07, y - d * 0.51, z + 0.19], [x - 0.1, y - d, z + 0.25]],
          [0.035, 0.021, 0.002],
          bark,
          5,
          6,
        )
        if (id === 3 || id === 5) pod(buds, [x - 0.1, y - d, z + 0.25], 0.037, 0.1, color)
        else
          for (let n = 0; n < 5; n++) {
            const dir = n % 2 ? 1 : -1
            const t = n * 0.18
            const base: Point = [x + Math.sin(t * Math.PI) * 0.1 - t * 0.1, y - t * d, z + t * 0.27]
            const length = 0.22 + chip() * 0.18
            for (let j = 0; j <= 6; j++) {
              const f = j / 6
              for (const edge of [-1, 0, 1]) {
                leafUV.push(0.75 + 0.23 * edge, 0.01 + 0.98 * f)
                const span = Math.sin(f * Math.PI)
                const c = blend(
                  bark,
                  color,
                  (0.043 + 0.14 * f + (edge === 0 ? 0.086 : 0)) * (1 - 0.22 * edge),
                )
                const k = fronds.vertex(
                  base[0] + dir * f * length,
                  base[1] - 0.17 * f * f + 0.075 * span + 0.027 * edge * span,
                  base[2] + edge * span * 0.086 + f * 0.075 + span * (edge === 0 ? 0.022 : 0),
                  c,
                )
                if (j && edge > -1) fronds.faces.push(k - 4, k - 1, k, k - 4, k, k - 3)
              }
            }
          }
      }
    }
    if (!chasm || i % 3 === 0) roots.sweep(curve, radii, blend(bark, color, 0.025 + rand() * 0.05), 9, 23)
    const foot = center(s0) + side * (half(s0) - 0.04)
    for (let j = 0; j < 5; j++) {
      const r = 0.043 + rand() * 0.18
      boulder(
        rubble,
        [foot - side * rand() * 0.23, 0.025, -s0 + rand() * 0.42],
        [r * 1.3, r, r * 1.7],
        blend(bark, color, 0.11),
        chip,
        8,
        5,
      )
    }
  }
  scene.add(
    wall.mesh(surface('passage', from.tip, to.tip)),
    roots.mesh(surface('bark')),
    rubble.mesh(surface('stone')),
    ground.mesh(surface('soil')),
    buds.mesh(),
  )
  if (fronds.faces.length) {
    const leaves = fronds.mesh(petalMaterial())
    leaves.geometry.setAttribute('uv', new T.Float32BufferAttribute(leafUV, 2))
    scene.add(leaves)
  }
  if (id === 3 || id === 5 || chasm) {
    const drops = new Shape(),
      heights: number[] = []
    for (let i = 0; i < 225; i++) {
      const s = rand() * length,
        x = center(s) + (rand() - 0.5) * (chasm ? 24 : 4.5),
        y = rand() * 6.6
      const r = 0.009 + rand() * 0.022
      drops.oval([x, y, -s], [r, r * (chasm ? 1 : 2.5), r], chasm ? 0xffce92 : 0x9efbff)
      while (heights.length < drops.xyz.length / 3) heights.push(y)
    }
    const mat = new T.MeshBasicMaterial({ vertexColors: true })
    const offset = { value: 0 }
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.offset = offset
      shader.vertexShader =
        'attribute float centerY; uniform float offset;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          'vec3 transformed=position;transformed.y=position.y-centerY+mod(centerY+offset,6.6)-.08;',
        )
    }
    const rain = drops.mesh(mat)
    rain.geometry.setAttribute('centerY', new T.Float32BufferAttribute(heights, 1))
    scene.add(rain)
    ticks.push((t) => {
      offset.value = t * (id === 3 ? -0.76 : id === 5 ? 0.59 : 0.14)
    })
  }
}
