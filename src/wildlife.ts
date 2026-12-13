import { quality } from './quality'
import * as T from 'three'
import { type Land } from './land'
import { ground, trail, lengthOf, random, smooth, clamp, passage, mix } from './journey'
import { Shape, tau, glow, halo, blend, type Point } from './sculpt'
import { relics } from './relics'
import { finale } from './finale'

import { animal, watcherAura } from './animal'
import { crossing } from './gait'
import { sites } from './field'

// Only the neck and head surface. Keep the pivot between the eyes, so
// turning to follow the player doesn't sweep the muzzle across the path.
function chasmWatcher({ scene, ticks, id }: Land) {
  const { mesh, clock, gesture, blink } = animal('giraffe', false, watcherAura)
  const { position, part, uv } = mesh.geometry.attributes
  const indices = mesh.geometry.index!.array
  const head: number[] = []
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2]
    if (Math.min(position.getY(a), position.getY(b), position.getY(c)) > 3.2) head.push(a, b, c)
  }
  mesh.geometry.setIndex(head)

  // The scanned eyes have their own UV islands. Keep the glow and
  // blink on those surfaces, clear of the surrounding lashes and skin.
  const eyes = [new T.Vector3(1.896, 4.806, 0.108), new T.Vector3(1.77, 4.8, -0.288)]
  const vertex = new T.Vector3()
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i)
    if (uv.getY(i) < 0.2 && eyes.some((eye) => eye.distanceToSquared(vertex) < 0.09 ** 2)) part.setX(i, 7)
    else if (part.getX(i) === 7) part.setX(i, 5)
  }
  const pivot = new T.Group()
  mesh.position.copy(eyes[0]).lerp(eyes[1], 0.5).negate()
  pivot.scale.setScalar(4.8)
  pivot.add(mesh)
  const lights = eyes.map((eye) => {
    const light = glow(0x91fffc, 0.21)
    light.position.copy(eye)
    mesh.add(light)
    return light
  })
  scene.add(pivot)
  const middle = lengthOf(id) / 2
  ticks.push((t, x, s) => {
    // Distance along the bridge drives the reveal in both directions.
    // A virtual camera looking through either arch stays outside it.
    const rise = smooth((middle - Math.abs(s - middle) - 0.42) / 10)
    pivot.visible = rise > 0
    if (!pivot.visible) return
    clock.value = t
    const breath = Math.sin(t * 1.12)
    const height = mix(-6.6, 2.96, rise) + 0.095 * breath
    const side = 4.65 + 1.7 * (1 - rise)
    pivot.position.set(side, height, -middle)
    const turn = Math.PI - 0.74 * Math.atan2(s - middle, side - x) + 0.046 * Math.sin(t * 0.49)
    // The muzzle already points slightly to the animal's left.
    pivot.rotation.set(
      0.025 * Math.sin(t * 0.63),
      turn - 0.36,
      0.035 + 0.022 * breath + 0.25 * (1 - rise),
      'YXZ',
    )
    gesture.y = 0.08 * Math.sin(t * 1.4) + 0.3 * Math.max(0, Math.cos(t * 1.73)) ** 18
    blink.value = smooth((Math.cos(t * 1.18) - 0.987) / 0.013)
    for (const light of lights) light.material.opacity = (1 - blink.value) * smooth((height + 0.6) / 2) * 0.68
  })
}

export function* wildlife(land: Land) {
  const { id, scene, ticks } = land
  const r = random(67 + id),
    length = lengthOf(id)
  if (passage(id)) {
    if (id === 7) chasmWatcher(land)
    if (id === 3 || id === 5) {
      const { mesh, clock, motion } = animal('gazelle')
      mesh.scale.setScalar(id === 3 ? 0.42 : 0.79)
      scene.add(mesh)
      ticks.push((t, _x, s) => {
        clock.value = t
        const d = id === 3 ? s + 2.6 : 26
        const travel = id === 3 ? s : clamp((s - 6) / 5) * 9
        motion.set(
          travel / mesh.scale.x,
          id === 3 || (s > 6 && s < 11) ? 1 : 0,
          0.07 * Math.sin(t * 2),
          0.18 * Math.sin(t * 1.7),
        )
        mesh.position.set(trail(id, d) + (id === 3 ? 1.3 : clamp((s - 6) / 5) * 9 - 4.5), 0, -d)
        mesh.rotation.y = id === 3 ? Math.PI / 2 : 0
        mesh.visible = d < 31 && s > 0
      })
    }
    return
  }
  const species = id === 2 ? 'giraffe' : id === 4 ? 'gazelle' : 'gnu'
  const herdModel = animal(species, id !== 2 && id !== 10, id >= 4 && id <= 8 ? id / 2 - 1 : 0)
  const {
    mesh: { geometry: near },
    clock,
    distant,
  } = herdModel
  land.lods.add(near).add(distant)
  const shade = new T.Mesh(
    new T.PlaneGeometry(4.1, 2.28),
    new T.MeshBasicMaterial({
      map: halo,
      color: 0x100711,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  )
  shade.rotation.x = -Math.PI / 2
  const count = [23, 12, 20, 64, 30, 36][id / 2]
  const family = sites.find((site) => site.id === id && (site.kind === 'calf' || site.kind === 'twins'))
  const herd = Array.from({ length: count }, (_, i) => {
    const actor = i === 0 ? herdModel : herdModel.individual(0.74 + 0.48 * (0.5 + 0.5 * Math.sin(i * 37)))
    const body = actor.mesh
    body.rotation.order = 'YXZ'
    const sky = id === 6 && i < 60
    const size = sky ? 1.7 + r() * 0.6 : id === 2 ? 1.2 + r() * 0.72 : 0.85 + r() * 0.39
    body.scale.set(size, sky ? -size : size, size)
    const s = sky ? 18 + Math.floor(i / 10) * 30 + r() * 13 - 6.5 : 8 + r() * (length - 12)
    const direction = i % 2 ? -1 : 1
    const x = trail(id, s) + direction * (4 + r() * 15)
    const offset = sky ? (i % 10) * 7.6 + r() * 3.8 : r() * 48
    if (id === 4 || id === 8) {
      const light = glow(id === 4 ? 0x54edfa : 0xff763f, 2.8, 0.27)
      light.position.y = 1.4
      body.add(light)
    }
    scene.add(body)
    const shadow = sky ? undefined : shade.clone()
    if (shadow) scene.add(shadow)
    const speed = (0.82 + 0.21 * Math.sin(i * 71.2)) * (id === 4 ? 1.37 : 1)
    const walking = 8 + ((i * 19) % 9),
      rest = 3 + ((i * 11) % 5),
      shift = (i * 13.93) % (walking + rest)
    const origin = crossing(7, speed, walking, rest, shift).distance
    return { body, sky, x, s, offset, direction, shadow, size, actor, speed, walking, rest, shift, origin }
  })
  ticks.push((t, x, s) => {
    clock.value = t
    for (const a of herd) {
      const { body, sky, direction, offset } = a
      let travel = 0,
        pace = 0,
        graze = 0
      let xx = a.x,
        ss = a.s
      if (sky) {
        travel = t * 1.24
        pace = 1
        xx = (((offset + t * 1.24) % 76) - 38) * (Math.floor(ss / 30) % 2 ? 1 : -1)
        ss += Math.sin(t * 0.31 + offset) * 0.8
        body.rotation.y = (Math.floor(a.s / 30) % 2 ? 0 : Math.PI) + Math.cos(t * 0.31 + offset) * 0.16
      } else if (id === 2) {
        body.rotation.y = direction < 0 ? 0.35 : Math.PI + 0.35
      } else if (id === 8) {
        travel = t * 1.34
        pace = 1
        ss = (a.s + travel) % length
        xx = trail(id, ss) + direction * (2 + offset * 0.21)
        body.rotation.y = Math.atan2(1, trail(id, ss + 0.5) - trail(id, ss - 0.5))
      } else if (id === 10) {
        const angle = (offset * tau) / 48
        xx = Math.sin(angle) * (9 + a.s * 0.4)
        ss = 29 + Math.cos(angle) * (9 + a.s * 0.4)
        if (Math.hypot(xx + 11, ss - 41) < 8.1 || Math.abs(xx - trail(10, ss)) < 2.9) xx = Math.abs(xx) + 6
        body.rotation.y = Math.atan2(29 - ss, -xx)
      } else {
        const state = crossing(t, a.speed, a.walking, a.rest, a.shift)
        travel = state.distance - a.origin + 5.88
        pace = state.pace
        graze = state.graze
        xx = (((offset + travel) % 48) - 24) * direction + trail(id, ss)
        body.rotation.y = direction < 0 ? Math.PI : 0
      }
      if (family && Math.abs(ss - family.s) < 5) {
        const side = ss < family.s ? -1 : 1
        const close = smooth((9 - Math.abs(xx - family.x)) / 6)
        ss = mix(ss, family.s + 5 * side, close)
      }
      const dist = Math.hypot(xx - x, ss - s)
      const phase = t + offset
      const yaw = body.rotation.y
      const groundY = sky ? 21.95 : ground(id, xx, ss)
      const dx = Math.cos(yaw),
        ds = Math.sin(yaw)
      const stride = travel / a.size + offset
      const pulse = stride * tau
      const attentive = sky ? 0 : smooth((8 - dist) / 4)
      if (id === 10) graze = 0.42 + 0.42 * Math.sin(0.51 * phase)
      const grazing = graze * (1 - attentive)
      const turn = clamp(((x - xx) * ds - (s - ss) * dx) / Math.max(dist, 0.5), -1, 1)
      const watch = 0.16 * Math.sin(phase * 0.86) + 0.07 * Math.sin(phase * 2.28)
      const nod = 0.04 * Math.sin(phase * 1.45) + pace * 0.033 * Math.sin(pulse * 2)
      const pitch =
        id === 2
          ? -0.17 + 0.19 * Math.cos(phase * 0.37)
          : nod + 0.17 * attentive - grazing * (id === 4 ? 1.07 : 0.96)
      a.actor.motion.set(stride % 1, pace, pitch, mix(watch, 0.64 * turn, attentive))
      const flick = Math.max(0, Math.sin(phase * 1.61)) ** 22
      const tail =
        0.13 * Math.sin(phase * 1.3) + 0.41 * Math.sin(phase * 6.4) * Math.max(0, Math.sin(0.94 * phase)) ** 8
      a.actor.gesture.set(
        tail,
        flick * Math.sin(phase * 24) * 0.73,
        Math.sin(phase * 1.67),
        -0.026 * pace * Math.cos(pulse * 2),
      )
      a.actor.blink.value = smooth((Math.cos(phase * 1.39) - 0.989) / 0.011)
      body.geometry = dist > quality.models ? distant : near
      body.visible = dist < 68
      if (a.shadow) {
        a.shadow.visible = dist < 30
        if (a.shadow.visible) {
          a.shadow.position.set(xx, ground(id, xx, ss) + 0.05, -ss)
          a.shadow.rotation.set(
            -Math.PI / 2 + (ground(id, xx, ss + 0.4) - ground(id, xx, ss - 0.4)) / 0.8,
            0,
            body.rotation.y,
          )
        }
      }
      if (!body.visible) continue
      const bound =
        id === 4
          ? 0.43 * pace * Math.max(0, Math.sin(pulse)) ** 2 * smooth((Math.sin(phase * 0.83) - 0.14) / 0.61)
          : 0
      if (!sky && dist < 18 && pace > 0.25 && bound < 0.06 && Math.cos(pulse) > 0.87)
        land.water?.disturb(xx + dx * 0.48, ss + ds * 0.48, t)
      body.position.set(xx, groundY + bound, -ss)
      const slope = sky
        ? 0
        : (ground(id, xx + dx * 0.68, ss + ds * 0.68) - ground(id, xx - dx * 0.68, ss - ds * 0.68)) / 1.36
      body.rotation.z = Math.atan(slope) + 0.015 * pace * Math.sin(pulse * 2) + bound * Math.cos(pulse) * 0.46
      body.rotation.x = 0.021 * pace * Math.cos(pulse)
    }
  })
  if (id === 10) finale(land)
  else yield* secrets(land)
}

function* secrets(land: Land) {
  const { id, scene, ticks } = land
  relics(land)
  yield
  const r = random(239)
  if (id === 2) {
    const { mesh, clock, motion, gesture, blink } = animal('calf', false)
    const light = glow(0xffbe73, 4, 0.67)
    mesh.position.set(14, ground(id, 14, 120), -120)
    light.position.set(14, mesh.position.y + 0.68, -120)
    mesh.scale.setScalar(0.57)
    scene.add(mesh, light)
    ticks.push((t) => {
      clock.value = t
      motion.set(0, 0, -0.042 + 0.058 * Math.sin(t * 1.13), -0.22 + 0.23 * Math.cos(t * 0.6))
      gesture.set(0.08 * Math.cos(t), 0.56 * Math.max(0, Math.cos(t * 1.75)) ** 14, Math.sin(t * 1.8), 0)
      blink.value = smooth((Math.cos(t * 1.22) - 0.986) / 0.014)
      light.material.opacity = 0.63 + 0.2 * Math.sin(t * 1.8)
    })
  }
  if (id === 4) {
    // A few surfacing lights mark the quiet pool before the shoal appears.
    for (let i = 0; i < 18; i++) {
      const a = (tau * i) / 18
      const light = glow(0x86ffdd, 1.22)
      scene.add(light)
      ticks.push((t) => {
        const wave = t * 0.18 + a
        light.position.set(
          -10 + Math.cos(wave) * 5,
          0.16 + 0.15 * Math.sin(t + a * 3),
          -84 + Math.sin(wave) * 5,
        )
        light.material.opacity = 0.51 + 0.34 * Math.cos(t * 1.2 + i)
      })
    }
    const swimmers = new T.BufferGeometry(),
      points = new Float32Array(160 * 3)
    swimmers.setAttribute('position', new T.BufferAttribute(points, 3))
    const shoal = new T.Points(
      swimmers,
      new T.PointsMaterial({
        color: 0x93ffe8,
        size: 0.34,
        map: halo,
        blending: T.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    )
    shoal.frustumCulled = false
    scene.add(shoal)
    ticks.push((t, x, s, still) => {
      const power = smooth((still - 0.4) / 3) * (1 - smooth((Math.hypot(x + 10, s - 84) - 5) / 3))
      shoal.visible = power > 0
      if (!shoal.visible) return
      for (let i = 0; i < 160; i++) {
        const a = i * 127.1 + t * (0.18 + i * 0.0008)
        const d = 1.2 + (i % 19) * 0.125 + (1 - power) * 8
        points[i * 3] = x + Math.sin(a) * d
        points[i * 3 + 1] = 0.1 + Math.abs(Math.sin(a * 15 + t)) * 0.24
        points[i * 3 + 2] = -s + Math.cos(a) * d
      }
      swimmers.attributes.position.needsUpdate = true
    })
    const drift = new T.Uniform(0)
    const tendrils = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
    tendrils.name = 'tendrils'
    tendrils.onBeforeCompile = (shader) => {
      shader.uniforms.drift = drift
      shader.vertexShader =
        'uniform float drift;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        vec3 transformed=position;
        float depth=max(0.,-position.y);
        float current=drift*1.71+modelMatrix[3].z*.49-depth*2.8;
        transformed.x+=depth*(.15*sin(current+position.z)+.095);
        transformed.z+=depth*.13*cos(current*.84+position.x);
      `,
        )
    }
    ticks.push((t) => {
      drift.value = t
    })
    const farBell = new T.SphereGeometry(1, 24, 10, 0, tau, 0, 1.65)
    land.lods.add(farBell)
    for (let i = 0; i < 19; i++) {
      yield
      const jelly = new T.Group()
      const cap = new T.Mesh(
        new T.SphereGeometry(1, 80, 25, 0, tau, 0, 1.65),
        new T.MeshBasicMaterial({
          color: i % 2 ? 0x95ffff : 0xdf9bff,
          transparent: true,
          depthWrite: false,
          opacity: 0.45,
          side: T.DoubleSide,
        }),
      )
      cap.material.name = 'bell'
      const dome = cap.geometry
      land.lods.add(dome)
      const vertices = dome.attributes.position
      const lobes = 8 + 2 * (i % 3)
      for (let j = 0; j < vertices.count; j++) {
        const x = vertices.getX(j),
          y = vertices.getY(j),
          z = vertices.getZ(j)
        const wave = Math.cos(lobes * Math.atan2(x, z))
        const skirt = (1 - y) ** 3
        const r = 1 + 0.044 * wave * skirt + 0.063 * Math.sin(4 * y)
        vertices.setXYZ(j, x * r, y + 0.056 * wave * skirt, z * r)
      }
      dome.computeVertexNormals()
      const strands = new Shape()
      for (let j = 0; j < 10; j++) {
        const a = (tau * j) / 10,
          vertices: Point[] = []
        for (let k = 0; k < 8; k++)
          vertices.push([
            0.72 * Math.sin(a) + Math.sin(k) * 0.12,
            -k * (0.24 + r() * 0.09),
            0.72 * Math.cos(a),
          ])
        strands.sweep(vertices, [0.021, 0.015, 0.01, 0.002], 0x7fc4ff, 5, 21)
      }
      cap.material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 bell;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n bell=position;')
        shader.fragmentShader =
          'varying vec3 bell;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
          #include <color_fragment>
          float seam=pow(abs(cos(atan(bell.x,bell.z)*8.)),24.);
          float rim=1.-smoothstep(0.,.07,abs(bell.y));
          float fleck=pow(abs(sin(89.*bell.x)*sin(58.*bell.z)),12.);
          diffuseColor.rgb+=vec3(.32,.57,.56)*(rim+seam*.45+fleck);
          diffuseColor.a=.22+.41*rim+.18*seam+.21*fleck;
        `,
          )
      }
      const anatomy = new Shape()
      for (let j = 0; j < lobes; j++) {
        const a = (tau * j) / lobes
        const at = (r: number, h: number, turn = 0): Point => [
          Math.sin(a + turn) * r,
          h,
          Math.cos(a + turn) * r,
        ]
        const hue = blend(cap.material.color, 0xffccd4, j % 2 ? 0.35 : 0.08)
        // Inner canals converge at the stomach below the transparent bell.
        anatomy.sweep(
          [at(0.04, 0.36), at(0.36, 0.32), at(0.73, 0.18), at(1, -0.016)],
          [0.037, 0.022, 0.009, 0.019],
          hue,
          6,
          13,
        )
        const lobe: Point[] = []
        for (let k = 0; k <= 12; k++) {
          const t = k / 12
          lobe.push(
            at(
              0.078 + 0.27 * Math.sin(t * Math.PI),
              0.19 + 0.076 * Math.cos(t * tau),
              0.38 * Math.cos(t * Math.PI),
            ),
          )
        }
        anatomy.sweep(lobe, [0.013, 0.051, 0.014], hue, 7, 15)
        if (j % 2) continue
        const length = 1.18 + 0.48 * Math.cos(j + i * 0.82)
        for (let k = 0; k <= 28; k++) {
          const t = k / 28
          const angle = t * 4.7 + 0.29 * Math.sin(t * 12 + i)
          for (const edge of [-1, 0, 1]) {
            const w = edge * (0.088 + 0.032 * Math.sin(t * 43)) * (1 - t ** 3)
            const pos = at(
              0.16 + 0.18 * t + w,
              -t * length + 0.048 * Math.cos(t * 32) * edge,
              angle + w * 3.7,
            )
            const n = anatomy.vertex(...pos, blend(0x555aa3, hue, edge ? 0.83 : 0.25))
            if (k && edge > -1) anatomy.faces.push(n - 4, n - 3, n, n - 4, n, n - 1)
          }
        }
      }
      const frills = anatomy.mesh(tendrils)
      const light = glow(0x75cfff, 5, 0.56)
      jelly.add(cap, light, strands.mesh(tendrils), frills)
      const x = i < 5 ? 14 + r() * 6 - 3 : r() * 32 - 16,
        s = i < 5 ? 143 + r() * 7 - 3 : r() * 184 + 10,
        h = 4 + r() * 6
      jelly.position.set(x, h, -s)
      scene.add(jelly)
      ticks.push((t, px, ps) => {
        const distance = Math.hypot(x - px, s - ps)
        jelly.visible = distance < 60
        if (!jelly.visible) return
        frills.visible = distance < quality.models + 6
        cap.geometry = frills.visible ? dome : farBell
        jelly.position.y = h + Math.sin(t * 0.7 + i) * 0.67
        jelly.position.x = x + Math.sin(t * 0.21 + i) * 2
        const pulse = Math.sin(t * (1.18 + 0.34 * Math.cos(i * 13)) + i + 0.35 * Math.sin(t * 0.71 + i))
        light.material.opacity = (0.49 + 0.13 * pulse) * smooth((60 - distance) / 20)
        cap.scale.y = (0.61 + 0.21 * Math.sin(i * 2.4) ** 2) * (1 - 0.14 * pulse)
        frills.rotation.y = 0.13 * Math.sin(t * 0.92 + i)
        jelly.rotation.x = 0.09 * Math.sin(t * 0.46 + i)
        jelly.scale.set(1 + 0.09 * pulse, 0.97 - 0.11 * pulse, 1 + 0.09 * pulse)
        jelly.rotation.z = 0.16 * Math.sin(t * 0.71 + i)
      })
    }
  }
}
