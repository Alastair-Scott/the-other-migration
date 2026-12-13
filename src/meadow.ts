import { quality } from './quality'
import * as T from 'three'
import { ground, lengthOf, trail, random, smooth } from './journey'
import { Shape, tau, blend, tint } from './sculpt'
import type { Land } from './land'
import { palettes, bankDistance, inWater } from './biomes'

// Three seed heads share one cutout atlas with a solid strip of folded,
// fibrous blades. Keep a wide gutter so the stalks survive mipmapping.
function seedHead() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!,
    rand = random(955)
  const cross = ctx.createLinearGradient(768, 0, 1024, 0)
  for (const [at, c] of [
    [0, '#e8d8b9'],
    [0.16, '#9c907e'],
    [0.46, '#eaddc9'],
    [0.5, '#fff9e5'],
    [0.55, '#a19583'],
    [0.92, '#d4c4ad'],
    [1, '#f7e2ba'],
  ] as const)
    cross.addColorStop(at, c)
  ctx.fillStyle = cross
  ctx.fillRect(768, 0, 256, 1024)
  for (let i = 0; i < 720; i++) {
    const x = 774 + rand() * 246,
      y = rand() * 1024
    ctx.fillStyle = rand() > 0.5 ? '#fff6dc4f' : '#5d3a1929'
    ctx.fillRect(x, y, 0.4 + 2 * rand(), 14 + rand() * 410)
  }
  ctx.lineCap = 'round'
  for (let form = 0; form < 3; form++) {
    ctx.save()
    ctx.translate(128 + form * 256, 1024)
    const stroke = (x: number, y: number, xx: number, yy: number, w: number) => {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(0.54 * x + 0.46 * xx, y * 0.63 + yy * 0.37, xx, yy)
      ctx.lineWidth = w
      ctx.stroke()
    }
    ctx.strokeStyle = '#e6cf9c'
    stroke(0, 0, 0, -925, 5)
    const sprays = [55, 26, 74][form]
    for (let j = 0; j < sprays; j++) {
      const t = j / sprays,
        y = -34 - t * 853,
        side = j % 2 ? -1 : 1
      const reach = (form === 0 ? 72 : form === 1 ? 105 : 37) * (0.49 + rand() * 0.51) * (1 - 0.72 * t)
      const rise = (form === 1 ? 193 : 93) * (0.4 + rand() * 0.68)
      ctx.strokeStyle = rand() < 0.45 ? '#cbb497' : '#faebd1'
      stroke(0, y, reach * side, y - rise, 2.4)
      const grains = form === 1 ? 5 : 3
      for (let k = 1; k <= grains; k++) {
        const f = k / grains,
          x = side * reach * f,
          py = y - rise * f
        ctx.fillStyle = 'hsl(' + (34 + rand() * 8) + ' 56% ' + (58 + rand() * 38) + '%)'
        ctx.beginPath()
        ctx.ellipse(x, py, 3 + rand() * 4, 10 + rand() * 14, side * 0.39, 0, tau)
        ctx.fill()
        stroke(x, py, x + side * (9 + rand() * 19), py - 24 - rand() * 87, 1.6)
      }
    }
    ctx.restore()
  }
  const map = new T.CanvasTexture(canvas)
  map.anisotropy = 4
  return map
}
export const grainHead = seedHead()

function tuft(index: number, coarse: boolean, variation = 0) {
  const p = palettes[index],
    r = random(940 + index + variation * 39)
  const shape = new Shape(),
    uv: number[] = []
  const reed = index === 2
  const stems = coarse ? 0 : 1 + Number(variation === 4)
  const grain = (variation + index) % 3
  for (let i = 0; i < (coarse ? 8 : 19); i++) {
    const a = i * 2.4 + r() * 0.7,
      dx = Math.sin(a),
      dz = Math.cos(a)
    const seed = i < stems
    const height = seed ? 0.82 + r() * 0.44 : 0.41 + r() * 0.73
    const lean = seed ? 0.11 + r() * 0.24 : reed ? 0.14 + r() * 0.22 : 0.17 + r() * 0.48
    const curl = seed || reed ? 0 : r() ** 2 * 0.39
    const width = seed ? 0.0065 : coarse ? 0.048 : reed ? 0.021 + r() * 0.017 : 0.009 + r() * 0.012
    const root = tint(p.grass, 0.065 + 0.13 * r())
    const tip = blend(p.grass, p.tip, seed ? 0.76 : 0.19 + 0.72 * r())
    const steps = coarse ? 1 : seed ? 3 : 5
    const spread = 0.04 + 0.14 * r(),
      twist = (r() - 0.5) * 2.8
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        radius = spread + lean * t * t
      const w = width * (1 - t ** 1.5 * (seed ? 0.49 : 0.986))
      const col = root.clone().lerp(tip, t ** 1.43 * (1 - curl * 0.6))
      const x = dx * radius,
        z = dz * radius,
        y = t * height - curl * t ** 3
      const wx = w * Math.cos(a + twist * t),
        wz = w * Math.sin(a + twist * t)
      const k = shape.vertex(x + wx, y, z - wz, col)
      shape.vertex(x - wx, y, z + wz, tint(col, 0.54 + 0.49 * r()))
      uv.push(0.771, 0.04 + t * 0.91, 0.98, 0.04 + t * 0.91)
      if (j) shape.faces.push(k - 2, k - 1, k, k - 1, k + 1, k)
    }
    if (!seed) continue
    const plume = (grain === 1 ? 0.26 : 0.18) + r() * 0.135
    const bend = lean * 0.61
    for (let n = 0; n < 2; n++) {
      const wx = Math.cos(a + (n * Math.PI) / 2) * plume * 0.151,
        wz = Math.sin(a + (n * Math.PI) / 2) * plume * 0.151
      for (const t of [0, 0.5, 1]) {
        const radius = spread + lean + t * bend * (0.61 + 0.39 * t)
        const y = height - 0.007 + t * plume
        const k = shape.vertex(dx * radius - wx, y, dz * radius + wz, tip)
        shape.vertex(dx * radius + wx, y, dz * radius - wz, tip)
        uv.push(grain * 0.25 + 0.007, t, grain * 0.25 + 0.243, t)
        if (t) shape.faces.push(k - 2, k - 1, k, k - 1, k + 1, k)
      }
    }
  }
  const geo = shape.mesh().geometry
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return geo
}

export function* meadow({ id, scene, ticks, lods }: Land) {
  const r = random(818 + id),
    wet = id === 4,
    length = lengthOf(id)
  const wind = { value: 0 }
  const grass = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    map: grainHead,
    alphaTest: 0.29,
  })
  grass.name = 'grass'
  grass.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind
    shader.vertexShader =
      'uniform float wind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed=position;
      vec3 foot=instanceMatrix[3].xyz;
      float gust=sin(foot.z*.44+wind*1.21+foot.x*.65);
      float wave=.11*gust+.048*sin(wind*2.31+foot.z*2.+position.x*5.);
      vec2 away=foot.xz-cameraPosition.xz;
      float part=1.-smoothstep(.12,.93,length(away));
      vec2 push=away*part*1.22+vec2(.12+wave,.06*gust);
      float bend=position.y*position.y;
      float cluster=.5+.5*sin(.72*foot.x+sin(.34*foot.z)*2.+.22*foot.z);
      float glint=pow(max(.0,dot(normalize(foot-cameraPosition),vec3(.18,.21,-.96))),5.);
      vColor.rgb*=(.48+.46*cluster+.29*position.y+.21*wave)*(1.+glint*position.y*.64);
      transformed.xz+=vec2(dot(instanceMatrix[0].xz,push),dot(instanceMatrix[2].xz,push))*bend;
      transformed.y-=bend*(dot(push,push)*.39+.18*part);
    `,
      )
  }
  ticks.push((t) => {
    wind.value = t
  })
  const variants = Array.from({ length: 5 }, (_, i) => tuft(id / 2, false, i)),
    far = tuft(id / 2, true),
    obj = new T.Object3D()
  for (const geo of [...variants, far]) lods.add(geo)
  const tile = 10
  for (let z = -30; z < length + 30; z += tile) {
    for (let left = -50; left < 50; left += tile) {
      const count = id === 8 ? 35 : wet ? 142 : 415
      const detail =
        variants[Math.abs((left * 13 + z * 17) / tile + Math.round(Math.cos(left + z) * 7)) % variants.length]
      const group = new T.InstancedMesh(detail, grass, count)
      let n = 0
      for (let j = 0; j < count; j++) {
        const x = left + r() * tile,
          s = z + r() * tile,
          edge = smooth((Math.abs(x - trail(id, s)) - 0.82) / 1.08)
        if (r() > edge * 0.985 + 0.006 || bankDistance(id, x, s) < 0.45) continue
        if (wet && Math.cos(x * 0.4) + Math.sin(s * 0.5) < 0.75) continue
        const size =
          (0.54 + 0.55 * r()) *
          (0.46 + 0.59 * edge) *
          (1 + 0.17 * Math.sin(0.81 * x + 0.4 * s) + 0.09 * Math.sin(s * 2)) *
          (id === 2 ? 1.25 : 1)
        obj.position.set(x, ground(id, x, s) - 0.075, -s)
        obj.rotation.y = r() * tau
        obj.scale.set(0.7 + r() * 0.48, size, 0.68 + r() * 0.45)
        obj.updateMatrix()
        group.setMatrixAt(n, obj.matrix)
        const shade = 0.52 + 0.58 * r() + 0.25 * Math.sin(x * 1.12 + s * 0.42)
        group.setColorAt(n, new T.Color(shade, shade * (0.72 + 0.44 * r()), shade * 0.84))
        n++
      }
      group.count = n
      if (!n) continue
      group.computeBoundingSphere()
      scene.add(group)
      ticks.push((_t, x, s) => {
        const d = Math.hypot(x - left - 5, s - z - 5)
        group.count = Math.ceil(n * quality.vegetation)
        group.visible = d < (id === 2 ? 51 : 76) * (0.5 + 0.5 * quality.vegetation)
        group.geometry = d < quality.grass ? detail : far
      })
    }
    yield
  }
}

// Dry litter and shoreline rushes use the solid, fibrous strip of the
// meadow atlas. Give rigid stems and stones a neutral centre sample.
export function bladeMesh(shape: Shape, uv: number[]) {
  while (uv.length < (shape.xyz.length / 3) * 2) uv.push(0.87, 0.5)
  const mat = new T.MeshBasicMaterial({ vertexColors: true, map: grainHead, side: T.DoubleSide })
  mat.name = 'blade'
  const mesh = shape.mesh(mat)
  mesh.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return mesh
}

export function litter({ id, scene }: Land) {
  if (id === 4) return
  const rand = random(136 + id),
    debris = new Shape(),
    leaves = new Shape(),
    uv: number[] = [],
    p = palettes[id / 2]
  for (let i = 0; i < 2300; i++) {
    const s = rand() * lengthOf(id),
      x = trail(id, s) + (rand() - 0.5) * 4
    if (inWater(id, x, s)) continue
    const y = ground(id, x, s) + 0.014
    const a = rand() * tau,
      d = 0.026 + rand() * 0.12
    const dx = d * Math.cos(a),
      dz = d * Math.sin(a)
    const c = blend(p.bark, p.tip, rand() ** 3 * (id === 0 || id === 10 ? 0.62 : 0.19))
    if (i % 6 === 0) debris.oval([x, y, -s], [d * 0.59, d * 0.32, d * 0.44], blend(p.bark, p.soil, rand()))
    else {
      for (let j = 0; j <= 4; j++) {
        const t = j / 4,
          arc = Math.sin(t * Math.PI)
        for (const u of [-1, 0, 1]) {
          const w = arc * (0.29 * u + 0.08 * Math.sin(a)) + 0.008 * u
          const px = x + dx * (2 * t - 1) - dz * w,
            pz = -s + dz * (2 * t - 1) + dx * w
          const h = ground(id, px, -pz) + 0.009 + d * (0.075 * arc + 0.096 * u * u * arc + 0.14 * t ** 3)
          const k = leaves.vertex(px, h, pz, tint(c, u === 0 ? 1.26 : 0.68 + 0.14 * u))
          uv.push(0.875 + 0.104 * u, 0.04 + 0.92 * t)
          if (j && u > -1) leaves.faces.push(k - 4, k, k - 1, k - 4, k - 3, k)
        }
      }
    }
  }
  for (let i = 0; i < lengthOf(id) * 1.6; i++) {
    const s = i * 0.62
    if (Math.sin(s * 0.31) > 0.26 || inWater(id, trail(id, s), s)) continue
    const x = trail(id, s) + Math.sin(s * 0.59) * 0.49 + (i % 2 ? 0.13 : -0.13)
    for (const side of [-1, 1])
      debris.oval([x + 0.028 * side, ground(id, x, s) + 0.009, -s], [0.025, 0.006, 0.052], tint(p.soil, 0.39))
  }
  scene.add(debris.mesh(), bladeMesh(leaves, uv))
}
