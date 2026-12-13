import * as T from 'three/webgpu'
import { cameraPosition, float, positionWorld, screenUV, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { materials, noiseMap } from './surface'
import { waves } from './wave-map'

// Native node equivalent of water.glsl. Constant biome branches compile out.
export function waterColor(material: T.ShaderMaterial) {
  const u = material.uniforms
  const controls = u.lakeData.value as T.Vector4
  const zone = controls.x
  const t = uniform(0).onRenderUpdate(() => Number(u.clock.value))
  const p = positionWorld.xz
  const incident = positionWorld.sub(cameraPosition).normalize()
  const depth = uv().x.max(0.002)
  const shore = uv().y.max(0)
  const open = shore.smoothstep(0, 0.72)
  const drift = texture(waves, p.mul(vec2(0.076, 0.134)).add(t.mul(vec2(0.012, -0.024))))
  const detail = texture(waves, p.yx.mul(vec2(0.27, 0.17)).add(t.mul(vec2(-0.036, 0.019))))
  let slope = drift.rg.add(detail.gr.mul(0.48)).sub(0.74).mul(controls.y).mul(open.mul(0.66).add(0.34))
  let ripple: T.Node<'float'> = float(0)
  for (const step of u.wakes.value as T.Vector3[]) {
    const origin = uniform(step),
      age = t.sub(origin.z)
    const delta = p.sub(origin.xy)
    const radius = delta.length()
    const front = radius.sub(age.mul(1.38))
    const ring = front.abs().mul(-8).exp().mul(age.smoothstep(0.15, 2.5).oneMinus())
    ripple = ripple.add(ring)
    slope = slope.add(delta.div(radius.max(0.01)).mul(front.mul(29).sin()).mul(ring).mul(0.15))
  }
  const normal = vec3(slope.x, 1, slope.y).normalize()
  const bounce = incident.reflect(normal)
  const facing = incident.negate().dot(normal).clamp()
  const fresnel = facing.oneMinus().pow(5)
  const offset = slope.mul(vec2(0.133, -0.29)).clamp(vec2(-0.05, -0.08), vec2(0.05, 0.08))
  const coord = vec2(screenUV.x, screenUV.y.oneMinus()).add(offset).clamp(0.002, 0.998)
  const live = texture((u.mirror.value as T.Texture | null) ?? noiseMap, coord)
  live.onRenderUpdate(() => (u.mirror.value as T.Texture | null) ?? noiseMap)
  const haze = uniform(u.haze.value as T.Color),
    top = uniform(u.zenith.value as T.Color)
  const sky = bounce.y.abs().smoothstep(0, 0.87).mix(haze, top)
  const amount = uniform(0).onRenderUpdate(() => controls.z)
  const environment = amount.mix(sky, live.rgb)
  const refracted = incident.refract(normal, 0.752)
  const bedUV = p.add(refracted.xz.mul(depth).div(refracted.y.negate().max(0.25)))
  const grit = texture(materials.soil.albedo, bedUV.mul(0.48)).rgb.dot(vec3(0.9, 1.3, 0.9))
  const path = depth.div(facing.mul(0.64).add(0.36))
  const a = texture(waves, bedUV.mul(0.19).add(drift.rg.mul(0.071)).add(t.mul(0.007))).b
  const b = texture(waves, bedUV.yx.mul(0.14).add(detail.rg.mul(0.049)).sub(t.mul(0.005))).b
  const caustic = a.min(b)
  const shallow = uniform(u.shallow.value as T.Color),
    deep = uniform(u.deep.value as T.Color),
    gleam = uniform(u.gleam.value as T.Color)
  const bed = shallow.mul(grit.mul(grit).mul(0.79).add(0.19).add(caustic.mul(1.4)))
  const water = path.mul(-2.65).exp().mix(deep, bed)
  const weight = fresnel
    .mul(0.94 - controls.w)
    .add(controls.w)
    .mul(open.mul(0.49).add(0.51))
  const edge = shore.smoothstep(0, 0.19).oneMinus().mul(drift.a.mul(0.6).add(0.4))
  let color = weight
    .mix(water, environment)
    .add(shallow.mul(edge))
    .add(
      gleam
        .mul(ripple)
        .mul(uniform(0).onRenderUpdate(() => Number(u.pulse.value) + 0.14))
        .mul(open),
    )
  if (zone === 0 || zone === 10) {
    const sun = bounce.dot(vec3(0.19, 0.232, -1).normalize()).max(0)
    const q = bounce.xz.div(bounce.y.max(0.09)).mul(12)
    const star = q.floor().dot(vec2(12.31, 7.34)).sin().mul(12653.3).fract().step(0.946)
    color = color
      .add(vec3(1, 0.65, 0.27).mul(sun.pow(1300).mul(2).add(sun.pow(120).mul(0.22))))
      .add(
        vec3(0.65, 0.83, 1)
          .mul(star)
          .mul(q.fract().sub(0.5).length().smoothstep(0.01, 0.15).oneMinus())
          .mul(open),
      )
  } else if (zone === 2) {
    const eyes = p.sub(vec2(t.mul(0.43).sin().mul(1.7).add(6.4), -31.1)).add(slope.mul(8))
    const iris = vec2(eyes.x.abs().sub(0.22), eyes.y.mul(facing.mul(1.45).max(0.28))).length()
    const blink = t.mul(1.54).cos().smoothstep(0.94, 1).oneMinus()
    const shine = iris.mul(-18).exp().mul(1.45).add(iris.mul(-4).exp().mul(0.085))
    color = color.add(
      vec3(1, 0.53, 0.14)
        .mul(uniform(0).onRenderUpdate(() => Number(u.pulse.value)))
        .mul(blink)
        .mul(shine),
    )
  } else if (zone === 4) {
    const moon = bounce.dot(vec3(-0.24, 0.36, -1).normalize()).max(0)
    color = color.add(
      gleam.mul(moon.pow(125).mul(0.44).add(caustic.mul(0.25)).add(detail.a.pow(24).mul(0.36))),
    )
  } else if (zone === 8) {
    const beat = t
      .mul(4.2)
      .sub(p.sub(vec2(-11, -91)).length().mul(2))
      .sin()
      .max(0)
      .pow(5)
    const rootUV = p.mul(0.095).add(drift.gr.mul(0.086)).add(detail.rg.mul(0.028))
    const vein = texture(waves, rootUV).b.pow(2)
    const fin = bedUV.sub(vec2(t.mul(1.4).mod(27).sub(19.1), t.sin().mul(0.8).sub(91)))
    const bend = fin.x.add(fin.y.abs().mul(0.59)).sub(t.mul(2).add(fin.y.mul(1.5)).sin().mul(0.23))
    const shadow = vec2(bend.mul(0.86), fin.y.mul(0.31)).length().smoothstep(0.75, 1.25).oneMinus()
    color = color
      .add(gleam.mul(vein).mul(beat.mul(0.68).add(0.074).add(ripple.mul(0.61))))
      .mul(shadow.mul(open).mul(0.83).oneMinus())
  }
  if (zone !== 10) return color
  const sample = vec2(incident.x.mul(0.51).add(0.5), incident.y.mul(-0.88).add(0.16)).add(offset)
  const past = texture(u.past.value as T.Texture, sample)
  const next = texture(u.next.value as T.Texture, sample)
  past.onRenderUpdate(() => u.past.value as T.Texture)
  next.onRenderUpdate(() => u.next.value as T.Texture)
  const fade = uniform(0).onRenderUpdate(() => Number(u.fade.value))
  const reveal = uniform(0).onRenderUpdate(() => Number(u.reveal.value))
  return reveal.mul(open).mul(0.95).mix(color, fade.mix(past.rgb, next.rgb))
}
