import * as T from 'three'
import { sites } from './field'
import { ground, smooth, trail, random } from './journey'
import type { Land } from './land'
import { Shape, blend, glow, tau, tint, type Point } from './sculpt'
import { noiseMap, surface } from './surface'
import { stone } from './relics'
import { quality } from './quality'
import { petalMaterial } from './petal-map'

type Site = (typeof sites)[number]

// A continuous diamond-shaped wing with a travelling wave from its leading
// edge to the long tail. Model space +X is forward, +Z is the right wing.
function ray(clock: T.Uniform<number>, color: number) {
  const skin = new Shape()
  const distantFaces: number[] = []
  const ink = new T.Color(0x080d28),
    pearl = new T.Color(0x94a4be)
  // A continuous belly meets the back at the leading and trailing edges.
  const mantle = (x: number, z: number) => {
    const span = Math.abs(z)
    const u = (0.56 - 0.71 * span ** 1.6 - x) / (1.21 * (1 - span) ** 1.4 + 0.035)
    const bow = Math.sin(Math.PI * u)
    return { lift: 0.053 * bow - 0.049 * u, thickness: bow * (0.012 + 0.142 * (1 - span) ** 5) }
  }
  for (const face of [-1, 1]) {
    for (let i = 0; i <= 64; i++) {
      const z = i / 32 - 1
      const span = Math.abs(z)
      const nose = 0.56 - 0.71 * span ** 1.6
      for (let j = 0; j <= 32; j++) {
        const u = j / 32
        const x = nose - u * (1.21 * (1 - span) ** 1.4 + 0.035)
        const { lift, thickness } = mantle(x, z)
        const rim = Math.max(0, 1 - Math.min(j, 32 - j) / 2)
        const c = blend(ink, color, rim * 0.59 + 0.084 * Math.sin(30 * z + u * 6) ** 8)
        if (face < 0) c.lerp(pearl, 0.68 * Math.sin(Math.PI * u) * (1 - span) ** 3)
        const k = skin.vertex(x, lift + face * thickness, z, c)
        if (i && j) skin.faces.push(k - 34, k - 1, k, k - 34, k, k - 33)
        // The distant mesh uses every other row and column of the same mantle.
        if (i && j && i % 2 === 0 && j % 2 === 0) distantFaces.push(k - 68, k - 2, k, k - 68, k, k - 66)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const curve: Point[] = []
      for (let k = 0; k <= 6; k++) {
        const t = k / 6,
          x = 0.235 - 0.065 * i + 0.032 * Math.sin(t * Math.PI),
          z = side * (0.041 + t * (0.16 - i * 0.009))
        const { lift, thickness } = mantle(x, z)
        curve.push([x, lift - thickness - 0.001, z])
      }
      skin.sweep(curve, [0.001, 0.012, 0.004], 0x141635, 6, 9)
    }
    skin.sweep(
      [
        [0.41, 0.038, side * 0.092],
        [0.39, 0.065, side * 0.15],
        [0.29, 0.093, side * 0.19],
        [0.14, 0.071, side * 0.24],
      ],
      [0.014, 0.052, 0.042, 0.003],
      0x233659,
      9,
      12,
    )
    skin.oval([0.385, 0.081, side * 0.188], [0.03, 0.024, 0.024], 0xffdeb1, true)
    skin.oval([0.39, 0.083, side * 0.205], [0.016, 0.018, 0.012], 0x090e27, true)
    skin.sweep(
      [
        [0.53, 0.006, side * 0.02],
        [0.47, -0.022, side * 0.084],
        [0.41, -0.034, side * 0.128],
        [0.32, 0.005, side * 0.17],
      ],
      [0.015, 0.023, 0.021, 0.004],
      0x394269,
      7,
      9,
    )
  }
  const silhouette = skin.faces.length
  for (const side of [-1, 1]) {
    skin.sweep(
      [
        [0.28, 0, side * 0.14],
        [0.54, 0.03, side * 0.21],
        [0.68, 0.12, side * 0.19],
        [0.74, 0.16, side * 0.12],
      ],
      [0.073, 0.048, 0.027, 0.003],
      color,
    )
    for (let i = 0; i < 4; i++) {
      const u = 0.19 + i * 0.18
      const edge = 0.56 - 0.71 * u ** 1.6 - (1.21 * (1 - u) ** 1.4 + 0.035)
      skin.sweep(
        [
          [edge + 0.015, -0.046, u * side],
          [edge - 0.15, -0.064, (u + 0.033) * side],
          [edge - 0.32 - 0.17 * Math.cos(i * 0.84), -0.12, (u + 0.12) * side],
        ],
        [0.014, 0.008, 0.001],
        color,
        5,
      )
    }
  }
  skin.sweep(
    [
      [-0.39, 0, 0],
      [-0.85, -0.12, 0],
      [-1.39, -0.08, 0],
      [-1.87, 0.03, 0],
    ],
    [0.071, 0.026, 0.011, 0.001],
    color,
  )
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.uniforms.lightTint = { value: new T.Color(color) }
    shader.uniforms.skinMap = { value: noiseMap }
    shader.vertexShader =
      'varying vec3 localPos; uniform float clock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed=position;
      localPos=position;
      float phase=clock*1.65+modelMatrix[3].z*.29;
      float span=abs(position.z);
      transformed.y+=span*span*.44*sin(phase+position.x*2.7-span*1.7);
      transformed.z+=max(0.,-position.x-.34)*.19*sin(phase+position.x*3.);
    `,
      )
    shader.fragmentShader =
      'varying vec3 localPos; uniform vec3 lightTint; uniform float clock; uniform sampler2D skinMap;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 uv=vec2(localPos.x,abs(localPos.z));
      vec4 skin=texture2D(skinMap,uv*vec2(.98,1.77));
      diffuseColor.rgb*=.52+skin.r*.67+skin.b*.4;
      float arc=uv.x+.71*pow(uv.y,1.6);
      float veins=pow(.5+.5*cos((arc+.16*sin(uv.y*4.))*49.),14.);
      float fleck=1.-smoothstep(.04,.19,length(fract(vec2(arc*11.,uv.y*19.))-.5));
      float flash=.5+.5*sin(clock*2.+arc*8.-uv.y*4.);
      diffuseColor.rgb+=lightTint*(veins*.17+fleck*(.28+.94*flash)*(.4+skin.g)+.025);
    `,
      )
  }
  mat.name = 'swimmer'
  mat.userData = { color }
  const mesh = skin.mesh(mat)
  const aura = glow(color, 2, 0.24)
  aura.position.y = -0.15
  mesh.add(aura)
  distantFaces.push(...skin.faces.slice(silhouette))
  return { mesh, distantFaces }
}

// Ease back out of stillness when movement resumes, including after a
// long stop, without tying the speed to frame rate.
export function response(land: Land, seconds: number) {
  let level = 0,
    last = 0
  land.ticks.push((time, _x, _s, still) => {
    const step = Math.max(0, time - last) / 0.86
    level = Math.max(level - step, smooth(still / seconds))
    last = time
  })
  return () => level
}

function swimmers(land: Land, site?: Site) {
  const giant = site?.kind === 'mother'
  const settle = response(land, 2)
  const clock = new T.Uniform(0)
  const { mesh: model, distantFaces } = ray(clock, giant ? 0xff9264 : land.id === 6 ? 0x79fbff : 0x7eeaff)
  // Reuse the mantle's vertex buffers and only decimate its grid at distance.
  const distant = new T.BufferGeometry()
  distant.setAttribute('position', model.geometry.attributes.position)
  distant.setAttribute('color', model.geometry.attributes.color)
  distant.setIndex(distantFaces)
  land.lods.add(distant).add(model.geometry)
  const count = giant ? 1 : site ? 9 : land.id === 6 ? 6 : 10
  for (let i = 0; i < count; i++) {
    const body = model.clone()
    const size = giant ? 6 : site?.kind === 'nursery' ? 0.52 + i * 0.039 : 1.38 + (i % 3) * 0.68
    body.scale.setScalar(size)
    land.scene.add(body)
    const s = site?.s ?? (land.id === 6 ? 28 + Math.floor(i / 3) * 95 + (i % 3) * 5 : 22 + i * 14)
    const x = site?.x ?? trail(land.id, s)
    land.ticks.push((t, px, ps) => {
      clock.value = t
      body.visible = Math.abs(s - ps) < 54
      if (!body.visible) return
      const near = smooth((10 - Math.hypot(px - x, ps - s)) / 5)
      const a = t * (giant ? 0.18 : site ? 0.5 : 0.25) + i * 2.4
      const radius = giant ? 6 - near * 3 : site ? 2.2 + i * 0.27 : 7
      const h = giant
        ? 10 - near * (1.7 + settle() * 2.6)
        : site
          ? 1.7 + Math.sin(i) * 0.52 - near * 0.47
          : 5.6 + 2 * Math.cos(i)
      body.position.set(x + Math.sin(a) * radius, h + 0.45 * Math.sin(a * 2), -s + Math.cos(a) * radius)
      const d = Math.hypot(px - body.position.x, ps + body.position.z)
      body.geometry = d > quality.models + 8 * size ? distant : model.geometry
      body.rotation.set(0.12 * Math.cos(a), a, 0.13 * Math.sin(a * 2), 'YXZ')
    })
  }
}

function moths(land: Land, site: Site) {
  const night = site.kind === 'spiral'
  const wing = new Shape()
  wing.oval([0, 0, 0], [0.011, 0.012, 0.069], 0x342037)
  for (const side of [-1, 1]) {
    wing.limb([0, 0, -0.04], [side * 0.037, 0.022, -0.101], 0.003, 0.001, 0x342037)
    // Scalloped fore and hind wings with a dark margin and pale spots.
    for (const fore of [true, false]) {
      const color = fore ? (night ? 0x83fbff : 0xffa32c) : night ? 0xc792ff : 0xffdc75
      for (let j = 0; j <= 32; j++) {
        const t = j / 32
        const angle = fore ? t * 1.36 - 0.98 : 0.25 + t * 1.19
        const reach = (fore ? 0.19 : 0.119) * Math.sin(Math.PI * t) ** 0.36 * (0.97 + 0.03 * Math.cos(t * 38))
        for (const radius of [0.05, 0.7, 0.86, 1]) {
          const x = Math.cos(angle) * reach * radius
          const z = Math.sin(angle) * reach * radius
          const c = radius === 1 || j % 6 === 0 ? 0x351631 : radius === 0.86 && j % 3 === 1 ? 0xfff6dc : color
          const k = wing.vertex(side * x, x * (fore ? 0.08 : 0.04), z, new T.Color(c))
          if (j && radius > 0.05) wing.faces.push(k - 5, k - 1, k, k - 5, k, k - 4)
        }
      }
    }
  }
  const clock = new T.Uniform(0)
  const material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader =
      'uniform float clock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed=position;
      float beat=.34+.95*sin(clock*17.+float(gl_InstanceID)*2.4);
      transformed.x*=cos(beat);
      transformed.y+=abs(position.x)*sin(beat);
    `,
      )
  }
  material.name = 'moths'
  const count = night ? 126 : 45
  const flock = new T.InstancedMesh(wing.mesh().geometry, material, count)
  const obj = new T.Object3D()
  const y = ground(site.id, site.x, site.s)
  flock.position.set(site.x, y, -site.s)
  flock.frustumCulled = false
  land.scene.add(flock)
  land.ticks.push((t, x, s) => {
    const d = Math.hypot(x - site.x, s - site.s)
    clock.value = t
    flock.visible = d < 46
    if (!flock.visible) return
    const rise = smooth((10 - d) / 6)
    for (let i = 0; i < count; i++) {
      const dir = i % 2 ? 1 : -1
      const a = i * 2.4 + (t * 0.53 + rise * 1.2) * dir
      const r = 1.1 + Math.sin(i) * 0.84 + rise * 1.24
      const wave = 0.5 + 0.5 * Math.sin(t * 0.89 + i * 23)
      const h = night ? 11 + dir * (9 - wave * (4 + rise * 6.5)) - y : 1 + wave * (0.7 + rise * 3.2)
      obj.position.set(Math.sin(a) * r, h, Math.cos(a) * r)
      obj.rotation.set(0.36 * Math.cos(a), a + (dir * Math.PI) / 2, 0.16 * Math.sin(a))
      obj.scale.setScalar(0.6 + 0.33 * wave)
      obj.updateMatrix()
      flock.setMatrixAt(i, obj.matrix)
    }
    flock.instanceMatrix.needsUpdate = true
  })
}

// A ring of ribbed, luminous petals unfurls around a luminous centre.
function blossom(color: number) {
  const petals = new Shape()
  const uv: number[] = []
  const rand = random(color)
  for (let j = 0; j < 17; j++) {
    const a = (tau * j) / 17 + rand() * 0.085
    const length = (j % 2 ? 0.6 : 0.8) + rand() * 0.14
    for (let i = 0; i <= 16; i++) {
      const t = i / 16
      const r = 0.045 + t * length
      const width = 0.18 * Math.sin(Math.PI * t) ** 0.67
      for (let k = -4; k <= 4; k++) {
        const w = k * width * 0.25
        const c = blend(0x171237, color, 0.08 + 0.5 * t * t + (k === 0 ? 0.36 : 0) + 0.047 * Math.abs(k))
        const y =
          t * t * (j % 2 ? 0.67 : 0.45) +
          0.064 * Math.sin(t * Math.PI) +
          Math.abs(w) * 0.55 +
          0.03 * t * Math.sin(k * 0.73 + j)
        const n = petals.vertex(r * Math.cos(a) - w * Math.sin(a), y, r * Math.sin(a) + w * Math.cos(a), c)
        uv.push(0.25 + 0.057 * k, 0.01 + 0.98 * t)
        if (i && k > -4) petals.faces.push(n - 10, n - 1, n, n - 10, n, n - 9)
      }
    }
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4,
      h = 0.17 + rand() * 0.2,
      r = 0.045 + rand() * 0.14
    const tip: Point = [r * Math.cos(a), h, r * Math.sin(a)]
    petals.sweep(
      [[0, 0, 0], [tip[0] * 0.38, h * 0.7, tip[2] * 0.38], tip],
      [0.008, 0.004, 0.003],
      tint(color, 1.25),
      5,
      6,
    )
    petals.oval(tip, [0.013, 0.032, 0.014], 0xffde8e, true, a * 0.21)
  }
  petals.oval([0, 0.037, 0], [0.104, 0.076, 0.107], color, true)
  while (uv.length < (petals.xyz.length * 2) / 3) uv.push(0.5, 0.5)
  const flower = petals.mesh(petalMaterial())
  flower.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const lamp = glow(color, 2.9, 0.75)
  lamp.position.y = 0.35
  flower.add(lamp)
  return flower
}

function flowers(land: Land, site: Site) {
  const choir = site.kind === 'choir'
  const unfold = response(land, site.wait)
  const bloom = blossom(choir ? 0xfb82bd : 0x6dfbff)
  const stems = new Shape()
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4
    const x = site.x + Math.cos(a) * 2.6,
      s = site.s + Math.sin(a) * 2.6
    const y = ground(site.id, x, s) + (choir ? 1.4 + Math.sin(i) * 0.6 : 0.16)
    if (choir)
      for (let l = 0; l < 5; l++) {
        const angle = (tau * l) / 5
        stems.sweep(
          [
            [x - 0.13, y - 0.39, -s],
            [x + 0.11 * Math.cos(angle), y - 0.07, -s + 0.11 * Math.sin(angle)],
            [x + 0.29 * Math.cos(angle), y + 0.048, -s + 0.29 * Math.sin(angle)],
          ],
          [0.024, 0.052, 0.002],
          0x97436a,
          8,
          10,
        )
      }
    const flower = bloom.clone()
    flower.position.set(x, y, -s)
    land.scene.add(flower)
    if (choir)
      stems.sweep(
        [
          [x, y - 2.4, -s],
          [x - 0.24, y - 1.62, -s + 0.14],
          [x - 0.36, y - 0.84, -s],
          [x, y, -s],
        ],
        [0.13, 0.096, 0.052, 0.075],
        0x602553,
        11,
        16,
      )
    land.ticks.push((t, px, ps) => {
      const d = Math.hypot(px - site.x, ps - site.s)
      flower.visible = d < 32
      if (!flower.visible) return
      const open = smooth((8 - d) / 3) * unfold()
      const beat = 0.5 + 0.5 * Math.sin(t * 2.5 - a)
      const size = 0.25 + open * (choir ? 0.37 + 0.49 * beat : 0.74)
      flower.scale.set(size, 1.15 - open * 0.51, size)
      flower.children[0].scale.set(1.9 / size, 1.9, 1)
      flower.rotation.y = a + 0.09 * Math.cos(t)
    })
  }
  if (choir) land.scene.add(stems.mesh(surface('bark')))
}

function cairn(land: Land, site: Site) {
  const y = ground(site.id, site.x, site.s)
  const rand = random(349)
  const float = response(land, 1.8)
  const mat = surface('stone')
  for (let i = 0; i < 14; i++) {
    const shape = new Shape()
    stone(
      shape,
      [0, 0, 0],
      [0.68 + rand() * 0.28, 0.21 + rand() * 0.08, 0.5 + rand() * 0.24],
      blend(0x493966, 0x877a9b, rand()),
      rand,
      24,
      15,
    )
    const rock = shape.mesh(mat)
    const light = glow(0x90e6ff, 1.62, 0.62)
    light.position.y = 0.23
    rock.add(light)
    land.scene.add(rock)
    rock.scale.setScalar(1 - 0.05 * i)
    land.ticks.push((t, x, s) => {
      const d = Math.hypot(x - site.x, s - site.s)
      rock.visible = d < 48
      if (!rock.visible) return
      const power = smooth((9 - d) / 4) * float()
      light.material.opacity = (0.14 + 0.44 * power) * smooth((32 - d) / 12)
      const a = i * 1.46 + t * 0.49
      const radius = 0.15 + power * 2
      rock.position.set(
        site.x + radius * Math.cos(a),
        y + 0.3 + i * (0.36 + power * 0.71) + 0.12 * Math.sin(a),
        -site.s + radius * Math.sin(a),
      )
      rock.rotation.set(power * Math.sin(a), a, power * Math.cos(a))
    })
  }
}

function watchers(land: Land, site: Site) {
  const wood = new Shape(),
    barbs = new Shape()
  const rand = random(775)
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6,
      u = Math.cos(a),
      v = Math.sin(a)
    const x = site.x + u * 3,
      s = site.s + v * 3
    const h = ground(land.id, x, s) + 1.73 + 0.25 * Math.sin(i * 2)
    const at = (w: number, lift: number, f = 0): Point => [x + v * w - u * f, h + lift, -s + u * w + v * f]
    land.obstacles.push({ x, s, radius: 0.6 })
    wood.sweep(
      [at(0, -2.6), at(-0.09, -0.79), at(0.06, -0.32), at(0, 0.03), at(0.01, 0.42), at(-0.14, 1.06)],
      [0.44, 0.19, 0.36, 0.32, 0.18, 0.017],
      0x302338,
      13,
      23,
      0.17,
    )
    for (const side of [-1, 1]) {
      const crown = side * (0.47 + rand() * 0.38)
      wood.sweep(
        [
          at(side * 0.6, -2.52),
          at(side * 0.25, -0.97),
          at(side * 0.28, -0.22),
          at(side * 0.37, 0.22),
          at(crown, 0.76, -0.14),
          at(crown * 0.59, 1.68 + rand(), -0.39),
        ],
        [0.21, 0.14, 0.15, 0.13, 0.084, 0.003],
        0x483333,
        11,
        23,
        0.16,
      )
      for (let j = 0; j < 8; j++) {
        const height = 0.26 + j * 0.14
        const w = side * 0.37 + (crown - side * 0.37) * Math.min(1, j / 4)
        barbs.sweep(
          [
            at(w, height, (-0.24 * j) / 7),
            at(w + side * 0.17, height + 0.06),
            at(w + side * (0.24 + 0.19 * rand()), height + 0.29, 0.16),
          ],
          [0.049, 0.035, 0.002],
          0x9c7954,
          6,
          8,
        )
      }
      for (const lip of [-1, 1]) {
        wood.sweep(
          [
            at(0, 0.02, 0.31),
            at(0.14 * side, 0.095 * lip, 0.32),
            at(0.31 * side, 0.039, 0.21),
            at(0.45 * side, 0.19, 0.095),
          ],
          [0.04, 0.052, 0.052, 0.006],
          0x654531,
          8,
          13,
        )
      }
      const iris = new Shape()
      iris.oval([0, 0, 0], [0.103, 0.058, 0.037], 0xffad3d, true)
      iris.oval([0, 0, 0.034], [0.019, 0.046, 0.012], 0x281321, true)
      iris.oval([0.023, 0.023, 0.038], [0.012, 0.009, 0.007], 0xfff6d3)
      const eye = iris.mesh()
      eye.position.set(...at(0.14 * side, 0.014, 0.32))
      eye.rotation.y = a - Math.PI / 2
      const light = glow(0xffad39, 0.76, 0.67)
      light.position.z = 0.068
      eye.add(light)
      land.scene.add(eye)
      land.ticks.push((t, px, ps, still) => {
        const d = Math.hypot(px - site.x, ps - site.s)
        const blink = 1 - Math.max(0, Math.cos(t * 1.72 + i)) ** 48
        const open = blink * (1 - smooth((still - 1.5 - i * 0.29) / 0.3) * smooth((8 - d) / 3))
        eye.visible = d < 24 && open > 0.01
        eye.scale.y = Math.max(0.001, open)
        light.material.opacity = 0.7 * open * smooth((24 - d) / 12)
        eye.position.set(
          ...at(side * 0.14 + 0.018 * Math.sin(t * 0.8 + i), 0.014 + 0.008 * Math.sin(t * 0.53 + i), 0.32),
        )
      })
    }
  }
  const bark = surface('bark'),
    trunks = wood.mesh(bark),
    thorns = barbs.mesh(bark)
  land.scene.add(trunks, thorns)
  land.ticks.push((_t, x, s) => {
    const distance = Math.hypot(x - site.x, s - site.s)
    trunks.visible = distance < 46
    thorns.visible = distance < quality.models + 4
  })
}

export function* encounters(land: Land) {
  if (land.id === 6 || land.id === 8) swimmers(land)
  if (land.id === 7) {
    // A glimpse across the chasm, timed to the crossing rather than the
    // global clock. A camera looking in from outside never starts the pass.
    const clock = new T.Uniform(0)
    const { mesh: visitor } = ray(clock, 0x9cd6ff)
    visitor.scale.setScalar(4)
    land.scene.add(visitor)
    let arrival: number | undefined
    land.ticks.push((time, _x, s) => {
      if (s > 4 && s < 16) arrival ??= time
      const age = time - (arrival ?? time)
      visitor.visible = arrival !== undefined && age < 6
      clock.value = time
      // Bank over the watcher's horns on the far side of the bridge.
      const x = -25 + age * 10
      const rise = 2.3 * Math.exp(-(((x - 5) / 6) ** 2))
      visitor.position.set(x, 4.9 + 1.2 * Math.cos(age * 1.9) + rise, -18)
      visitor.rotation.z = -0.19 * Math.sin(age * 1.9)
    })
  }
  for (const site of sites) {
    if (site.id !== land.id) continue
    switch (site.kind) {
      case 'eyes':
        watchers(land, site)
        break
      case 'lotus':
      case 'choir':
        flowers(land, site)
        break
      case 'stones':
        cairn(land, site)
        break
      case 'wings':
      case 'spiral':
        moths(land, site)
        break
      case 'nursery':
      case 'mother':
        swimmers(land, site)
        break
    }
    yield
  }
}
