import { acacia } from './acacia'
import { listeningTrees } from './listening-trees'
import { petalMap } from './petal-map'
import petalShader from './petal.glsl?raw'
import { bloomGeometry, thornGeometry } from './blooms'
import { Canopy } from './canopy'
import { surface } from './surface'
import { caster } from './light'
import { sites } from './field'
import * as T from 'three'
import type { Land } from './land'
import { palettes, bankDistance } from './biomes'
import { Shape, blend, glow, tau, halo, type Point } from './sculpt'
import { ground, trail, lengthOf, random, clamp, smooth } from './journey'

export function* grove(land: Land) {
  const { id, scene, obstacles, ticks } = land
  const index = id / 2,
    p = palettes[index],
    r = random(927 + id),
    length = lengthOf(id)
  let trees = new Shape(),
    leaves = new Canopy()
  const wind = new T.Uniform(0)
  ticks.push((time) => {
    wind.value = time
  })
  const bark = surface('bark')
  const vines = new Shape(),
    lanterns: number[] = []
  const tendrils = random(732)
  function tree(x: number, s: number, height: number, flip = false) {
    const y = ground(id, x, s)
    acacia(leaves, trees, [x, flip ? 22 : y, -s], height, index, r, flip)
    if (!flip) obstacles.push({ x, s, radius: height * (id === 2 ? 0.1 : 0.062) + 0.2 })
  }
  if (id === 0) {
    tree(-6.5, 12, 8.7)
    tree(9, 29, 7)
    tree(-12, 53, 9)
  }
  const clearings = sites.filter((site) => site.id === id)
  const reserved = (x: number, s: number) =>
    clearings.some((site) => Math.hypot(site.x - x, site.s - s) < 5.7)
  // The Heart has bare roots. Only submit strips that have geometry.
  function addStrip(center?: number) {
    if (!trees.faces.length) return
    const strip = trees.mesh(bark)
    const batch = id === 8 ? [strip] : [strip, leaves.mesh(wind)]
    caster(...batch)
    scene.add(...batch)
    if (center !== undefined)
      ticks.push((_t, _x, s) => {
        const visible = Math.abs(center - s) < (id === 2 ? 71 : 129)
        for (const mesh of batch) mesh.visible = visible
      })
  }
  const count = id === 2 ? 164 : 75
  for (let i = 0; i < count; i++) {
    if (i % 2 === 1) yield
    if (i % 9 === 8) {
      addStrip((i / count) * (length + 90) - 45)
      trees = new Shape()
      leaves = new Canopy()
      yield
    }
    const s = ((i + r()) / count) * (length + 90) - 45,
      x = trail(id, s) + (r() < 0.5 ? -1 : 1) * (5 + r() * 52)
    if (reserved(x, s)) continue
    if (Math.min(Math.abs(s), Math.abs(s - length)) < 7 && Math.abs(x) < 9) continue
    if (bankDistance(id, x, s) < 1.65) continue
    if (id === 10 && Math.abs(s - 27) < 17 && Math.abs(x) < 22) continue
    const height = 4 + r() * (id === 2 ? 12 : 7)
    if (id === 8) {
      const side = Math.sign(x)
      const crown: Point = [x - side * 18, 17, -s + 4]
      const spine: Point[] = [
        [x, -2, -s],
        [x - side * 3, 7, -s - 3],
        [x - side * 6, 13, -s],
        [x - side * 12, 16, -s + 3],
        crown,
      ]
      trees.sweep(spine, [2.65, 2.06, 1.54, 0.94, 0.48], p.bark, 15, 26, 0.15)
      // Break up the vault with tapering roots that curl back into the mist.
      for (const dir of [-1, 1]) {
        const reach = 2.4 + Math.sin(s * 0.37 + dir)
        trees.sweep(
          [
            crown,
            [crown[0] - side * reach, 17.6, crown[2] + dir * 1.5],
            [crown[0] - side * (reach + 1.6), 16.9 + dir, crown[2] + dir * 3],
            [crown[0] - side * (reach + 1.2), 14.4 + dir, crown[2] + dir * 3.6],
            [crown[0] - side * reach, 13 + dir, crown[2] + dir * 2.8],
          ],
          [0.48, 0.29, 0.16, 0.062, 0.003],
          p.bark,
          8,
          18,
          0.12,
        )
      }
      const ridge = new T.CatmullRomCurve3(spine.map((point) => new T.Vector3(...point)))
      // Split the high roots into trailing filaments. Their mostly dark
      // stems leave a moving fringe of points against the sky.
      for (let j = 0; j < 12; j++) {
        const u = tendrils()
        const { x: tx, y: h, z: tz } = ridge.getPoint(0.5 + 0.5 * u)
        const fall = 2 + tendrils() * 9
        const tip: Point = [tx + Math.sin(j) * 2, h - fall, tz + Math.cos(j) * 1.5]
        vines.sweep(
          [[tx, h, tz], [tx + 0.55, h - fall * 0.35, tz + 0.12], tip],
          [0.087, 0.042, 0.005],
          0x503461,
          5,
          8,
        )
        for (let k = 0; k < 6; k++) {
          const y = tip[1] + k * 0.15
          const point: Point = [tip[0] + 0.09 * Math.sin(k), y, tip[2] + 0.06 * Math.cos(k)]
          vines.oval(point, [0.044, 0.086, 0.046], blend(0x73e6ff, 0xaf67ff, k / 5))
          if (k === 0) lanterns.push(...point)
        }
      }
      obstacles.push({ x, s, radius: 2.4 })
    } else if (id !== 4 || i % 2 === 0) tree(x, s, height, id === 6 && i % 2 === 0)
  }
  if (lanterns.length) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(lanterns, 3))
    const beads = new T.Points(
      geo,
      new T.PointsMaterial({
        map: halo,
        size: 2.5,
        color: 0x8482ff,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    scene.add(vines.mesh(), beads)
    ticks.push((t) => (beads.material.opacity = 0.55 + 0.21 * Math.sin(t * 0.71)))
  }
  addStrip()
  const rocks = new Shape()
  for (let i = 0; i < 720; i++) {
    if (i % 100 === 0) yield
    const s = r() * (length + 86) - 43,
      x = (r() - 0.5) * 110,
      d = Math.abs(x - trail(id, s))
    if (reserved(x, s) || d < 1 || bankDistance(id, x, s) < 0.7) continue
    const size = d < 6 ? 0.05 + r() * 0.16 : r() ** 4 * 1.8 + 0.05
    rocks.oval(
      [x, ground(id, x, s) - 0.06, -s],
      [size, size * 0.83, size * 0.83],
      blend(p.bark, p.soil, r() * 0.75),
      size > 0.29,
      Math.sin(i) * 0.31,
    )
    if (size > 0.57) obstacles.push({ x, s, radius: size * 0.89 })
  }
  const scatter = rocks.mesh(surface('stone'))
  caster(scatter)
  scene.add(scatter)
  if (id === 6) {
    const ceiling = new Shape()
    for (let s = -90; s <= length + 90; s += 2) {
      for (let x = -116; x <= 116; x += 2) {
        const grass = blend(
          0x201b39,
          0x674990,
          0.48 + 0.27 * Math.sin(0.22 * x + 0.35 * s) + 0.2 * Math.cos(s * 0.7),
        )
        const i = ceiling.vertex(x, 22, -s, grass)
        if (x > -116 && s > -90) ceiling.faces.push(i - 118, i - 117, i, i - 118, i, i - 1)
      }
    }
    const roof = ceiling.mesh(surface('soil'))
    scene.add(roof)
    // Hanging grasses outline the ceiling where the upper herd passes.
    const fringe = new Shape()
    for (let i = 0; i < 27000; i++) {
      if (i % 4000 === 0) yield
      const x = (r() - 0.5) * 90,
        s = r() * (length + 40) - 20
      const h = 0.18 + r() * 0.63,
        c = blend(0x201534, 0x604890, r())
      fringe.triangle([x - 0.076, 22, -s], [x + 0.076, 22, -s], [x + 0.18, 22 - h, -s - 0.13], c, false)
    }
    yield
    scene.add(fringe.mesh())
    yield
    const falls = new Shape()
    for (let i = 0; i < 370; i++) {
      const x = (i % 2 ? 1 : -1) * (14 + r() * 1.6)
      const z = -42 - Math.floor(i / 95) * 39 + r() * 1.1
      const y = r() * 32 - 3
      falls.limb([x, y, z], [x, y + 0.2 + r() * 2, z], 0.012, 0.035, 0xdbcfff, 3)
    }
    const rain = falls.mesh()
    const mist = new T.Points(
      rain.geometry,
      new T.PointsMaterial({
        color: 0xd6bbff,
        map: halo,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        size: 0.45,
        opacity: 0.16,
      }),
    )
    scene.add(rain, mist)
    ticks.push((t) => {
      rain.position.y = (t * 1.6) % 3
      mist.position.y = (t * 2.4) % 3
    })
  }
  if (id === 2) yield* listeningTrees(land, bark, wind)
  if (id === 2 || id === 4 || id === 8) yield* botany(land)
}

function* botany({ id, scene, ticks, obstacles }: Land) {
  const r = random(id + 72),
    points: number[] = []
  const thorn = id === 2
  const color = id === 4 ? 0x68fff3 : thorn ? 0xffb447 : 0xff5f52
  const shapes = thorn ? [thornGeometry(r)] : [0, 1, 2].map((i) => bloomGeometry(id, i))
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })
  mat.name = 'bloom'
  const wind = new T.Uniform(0)
  ticks.push((t) => {
    wind.value = t
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.clock = wind
    shader.uniforms.tissueMap = { value: petalMap }
    const channels = 'varying vec2 flowerUV; varying float growth; varying vec3 flowerView;\n'
    shader.fragmentShader =
      channels +
      'uniform sampler2D tissueMap;\n' +
      petalShader +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        diffuseColor.rgb=lightPetal(diffuseColor.rgb,texture2D(tissueMap,flowerUV).rgb,growth,flowerView);`,
      )

    shader.vertexShader =
      channels +
      'uniform float clock;\n' +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `
        vec3 transformed=position;
        vec3 origin=instanceMatrix[3].xyz;
        float h=max(position.y,0.);
        float reach=length(position.xz-vec2(.26,0.))*smoothstep(.67,1.,h);
        float near=1.-smoothstep(.8,5.5,distance(origin.xz,cameraPosition.xz));
        float open=.5+.5*sin(clock*1.3+origin.z*.62+origin.x*.47);
        float wind=sin(origin.x*.65+origin.z*.44+clock*1.21);
        flowerUV=uv; growth=open+.5*near;
        transformed.y+=reach*(.36-.23*open-.45*near);
        transformed.x+=wind*.052*h*h;
        vColor.rgb*=.65+(.24+.42*open+.68*near)*smoothstep(.7,1.14,h);
    `,
        )
        .replace('#include <project_vertex>', '#include <project_vertex>\n flowerView=mvPosition.xyz;')
  }
  // Each strip shares a single flower mesh. Transform the lights by the
  // same matrices as the plants so a rotated flower still has a bright tip.
  const obj = new T.Object3D()
  const bulb = new T.Vector3()
  const stems = thorn ? 1 : 2
  const strip = 14
  for (let first = 0; first < 185; first += strip) {
    const geometry = shapes[(first / strip) % shapes.length]
    const group = new T.InstancedMesh(geometry, mat, stems * strip)
    let count = 0
    for (let i = first; i < Math.min(185, first + strip); i++) {
      const at = ((i + r()) / 185) * lengthOf(id)
      if (at < 3 || at > lengthOf(id) - 3) continue
      const px = trail(id, at) + (r() < 0.5 ? -1 : 1) * (1.85 + r() ** 2 * 22)
      obj.position.set(px, ground(id, px, at), -at)
      for (let k = 0; k < stems; k++) {
        const width = 0.61 + 0.62 * r()
        if (!thorn) {
          const side = Math.sign(px - trail(id, at))
          obj.position.x = px + k * side * (0.55 + r() * 0.5)
          obj.position.z = -at + k * (r() - 0.5) * 2
          obj.position.y = ground(id, obj.position.x, -obj.position.z)
        }
        if (bankDistance(id, obj.position.x, -obj.position.z) < -0.35) continue
        obj.scale.set(width, thorn ? 0.73 + 0.56 * r() : 0.42 + 1.1 * r(), width)
        obj.rotation.y = tau * r()
        if (thorn && obstacles.some((o) => Math.hypot(o.x - px, o.s - at) < o.radius)) continue
        obj.updateMatrix()
        group.setMatrixAt(count++, obj.matrix)
        bulb.set(0.26, thorn ? 1.035 : 1.17, 0).applyMatrix4(obj.matrix)
        points.push(bulb.x, bulb.y, bulb.z)
      }
    }
    group.count = count
    if (!count) continue
    group.computeBoundingSphere()
    const bounds = group.boundingSphere!
    scene.add(group)
    ticks.push((_time, _x, s) => (group.visible = Math.abs(s + bounds.center.z) < 40 + bounds.radius))
    yield
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const lights = new T.Points(
    geo,
    new T.PointsMaterial({
      map: halo,
      size: 1.9,
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.54,
    }),
  )
  scene.add(lights)

  ticks.push((t) => {
    lights.material.opacity = 0.54 + 0.14 * Math.sin(t * 1.32)
  })
}

// The distant silhouette shares the same pivot and glow as the fine barbs.
function seedDown() {
  const fluff = new Shape()
  fluff.sweep(
    [
      [0.004, -0.092, 0],
      [0, -0.069, 0],
      [0, -0.03, 0],
      [0, 0, 0],
    ],
    [0.001, 0.011, 0.004, 0.003],
    0xffaf37,
    10,
    12,
  )
  for (let j = 0; j < 22; j++) {
    const a = (tau * j) / 22
    const u = Math.sin(a),
      v = Math.cos(a)
    const h = 0.061 + 0.018 * Math.cos(5 * a)
    const at = (t: number, w = 0): Point => [
      u * t * 0.079 + v * w,
      h * t * (1.43 - 0.43 * t),
      v * t * 0.079 - u * w,
    ]
    for (let k = 0; k < 6; k++) {
      const f = k / 6
      fluff.limb(at(f), at(f + 1 / 6), 0.0013 - 0.001 * f, 0.0011 - 0.001 * f, 0xffefbc, 3)
      for (const side of [-1, 1]) {
        const width = side * 0.008 * Math.sin(f * Math.PI)
        if (k) fluff.triangle(at(f - 0.12), at(f + 0.17, width), at(f + 0.05), 0xffda9e, false)
      }
    }
  }
  return fluff.mesh(
    new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  )
}
export function guidingSeeds({ id, scene, ticks, lods }: Land) {
  const rand = random(id + 76),
    length = lengthOf(id),
    count = Math.ceil(length / 2.7)
  const shape = new Shape()
  for (let j = 0; j < 16; j++) {
    const a = (tau * j) / 16
    shape.limb(
      [0, 0, 0],
      [Math.cos(a) * 0.074, 0.041 + rand() * 0.03, Math.sin(a) * 0.074],
      0.003,
      0.0004,
      0xffeabe,
      3,
    )
  }
  shape.limb([0, -0.087, 0], [0, 0, 0], 0.009, 0.003, 0xffb650)
  const seed = shape.mesh(),
    close = seedDown()
  lods.add(seed.geometry).add(close.geometry)
  const seeds = Array.from({ length: count }, (_, i) => {
    const item = close.clone(),
      light = glow(0xffc466, 0.68, 0.9)
    item.add(light)
    scene.add(item)
    return { item, light, start: (i * length) / count, offset: rand() * 5 }
  })
  const guides = Array.from({ length: 4 }, () => {
    const obj = close.clone()
    obj.add(glow(0xffc16c, 0.71))
    scene.add(obj)
    return obj
  })
  ticks.push((time, x, s, still, end) => {
    const seek = Math.min(length - 2, Math.max(1, s + 4))
    const dx = trail(id, seek) - x,
      ds = seek - s,
      distance = Math.hypot(dx, ds)
    for (const [i, guide] of guides.entries()) {
      guide.visible = distance > 8 && still > 1.4 && id !== 10
      if (!guide.visible) continue
      const f = (i + (((still - 1.4) * 0.43) % 1)) * 0.22
      const gx = x + dx * f,
        gs = s + ds * f
      guide.position.set(gx, ground(id, gx, gs) + 1 + 0.2 * Math.sin(time + i), -gs)
      guide.scale.setScalar(smooth((still - 1.4) * 0.85) * smooth(f * 8) * smooth((0.88 - f) * 9))
    }

    for (const { item, light, start, offset } of seeds) {
      const at = (start + time * 0.56) % length
      const d = Math.hypot(trail(id, at) - x, at - s)
      item.visible = d < 24 && d > 0.39 && (id !== 10 || at < 17 || end > 16)
      if (!item.visible) continue
      item.geometry = d < 5 ? close.geometry : seed.geometry
      item.rotation.y = offset + time * 0.43
      const f = offset + time * 0.95
      item.position.set(
        trail(id, at) + Math.sin(f) * 0.49,
        ground(id, trail(id, at), at) + 0.78 + 0.16 * Math.cos(f) + 0.25 * smooth(still / 3),
        -at,
      )
      item.rotation.z = Math.sin(f) * 0.54
      const power =
        (id === 10 && at >= 17 ? smooth((end - 16) / 4) : 1) *
        clamp((24 - d) / 9) *
        clamp(d - 0.39) *
        clamp(Math.min(at, length - at) / 1.2)
      item.scale.setScalar(power * (0.74 + d * 0.024))
      light.material.opacity = (0.72 + Math.sin(f) * 0.15) * power
    }
  })
}
