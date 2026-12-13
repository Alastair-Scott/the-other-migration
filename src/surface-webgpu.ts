import type * as T from 'three/webgpu'
import { dFdx, dFdy, texture, uniform, vec2, vec3, positionGeometry as p, vertexColor } from 'three/tsl'
import { materials, noiseMap } from './surface'

// Node equivalents of grade.glsl and the WebGL scan treatments.
export function develop(rgb: T.Node<'vec3'>) {
  const c = rgb.max(0)
  const luma = c.dot(vec3(0.2126, 0.7152, 0.0722))
  const shade = luma.smoothstep(0.015, 0.24).oneMinus()
  const highlight = luma.smoothstep(0.42, 1)
  const balance = vec3(-0.085, 0.006, 0.087)
    .mul(shade)
    .add(vec3(0.014, 0.003, -0.017).mul(highlight))
    .add(1)
  const film = highlight
    .mul(-0.11)
    .add(1.025)
    .mix(vec3(luma), c)
    .mul(balance)
    .mul(luma.smoothstep(0, 0.17).mul(0.185).add(0.87))
  const over = film.sub(0.76).max(0)
  return film
    .min(0.76)
    .add(over.div(over.mul(1.05).add(1)))
    .max(0)
}

export function surfaceColor(kind: keyof typeof materials, m: T.Material) {
  const maps = materials[kind]
  const mean = uniform(maps.mean)
  function scanned(uv: T.Node<'vec2'>, x: number, y: number) {
    const pigment = texture(maps.albedo, uv).rgb.div(mean)
    const n = texture(maps.relief, uv).rgb.mul(2).sub(1)
    const arm = texture(maps.arm, uv)
    const light = n.xy.dot(vec2(x, y))
    const shade = n.z.add(light.mul(1.53)).clamp(0.27, 1.69)
    const micro = arm.g.oneMinus()
    const glints = light.add(0.28).max(0).pow(3).mul(micro).mul(micro)
    return pigment
      .mul(pigment)
      .mul(arm.r.mul(0.61).add(0.39))
      .mul(shade.add(glints.mul(0.43)))
      .clamp(0.11, 2.8)
  }
  const base = vertexColor().rgb
  if (kind === 'soil') {
    const grit = texture(noiseMap, p.xz.mul(0.17))
    const uv = p.xz.mul(0.48).add(grit.r.mul(0.055))
    const soil = grit.g
      .smoothstep(0.47, 0.75)
      .mix(scanned(uv, 0.68, -0.74), scanned(uv.yx.mul(0.67), -0.74, 0.68))
    const dust = texture(noiseMap, p.xz.mul(0.59).add(grit.r.mul(0.05)))
    return base
      .mul(soil)
      .mul(grit.r.mul(0.66).add(grit.b.mul(0.2)).add(dust.a.mul(0.32)).add(0.42))
      .mul(dust.b.smoothstep(0.78, 0.93).mul(-0.32).add(1))
      .mul(grit.g.smoothstep(0.82, 0.95).mul(0.13).add(1))
  }
  const pos = p.mul(kind === 'stone' ? 0.39 : kind === 'bark' ? 0.53 : 0.31)
  const axis = dFdx(pos).cross(dFdy(pos)).abs()
  const weights = axis.div(axis.x.max(axis.y).max(axis.z).max(1e-7)).pow(4)
  const w = weights.div(weights.dot(vec3(1)).max(0.00001))
  const relief = scanned(pos.zy, -0.5, 0.72)
    .mul(w.x)
    .add(scanned(pos.xz, 0.48, -0.5).mul(w.y))
    .add(scanned(pos.xy, 0.48, 0.72).mul(w.z))
  if (kind === 'bark') {
    const uv = p.xy.add(p.z.mul(vec2(0.76, 0.23)))
    const knots = texture(noiseMap, uv.mul(0.12))
    const fibers = texture(noiseMap, uv.mul(vec2(0.56, 0.095)).add(knots.r.mul(0.21)))
    return base
      .mul(relief.mul(0.91).add(0.09))
      .mul(knots.r.mul(0.7).add(fibers.g.mul(0.38)).add(fibers.a.mul(0.27)).add(0.38))
      .mul(fibers.b.smoothstep(0.13, 0.36).mul(0.28).add(0.72))
  }
  if (kind === 'stone') {
    const uv = p.xy.add(p.z.mul(vec2(0.64, 0.27)))
    const moss = texture(noiseMap, uv.mul(0.125))
    const r = texture(noiseMap, uv.mul(0.38).add(moss.r.mul(0.18)))
    const seam = moss.g.sub(0.47).add(r.r.sub(0.5).mul(0.25)).abs()
    const lichen = moss.r.add(r.b.mul(0.15)).smoothstep(0.58, 0.79).mul(r.g.smoothstep(0.36, 0.75))
    const rock = base
      .mul(relief)
      .mul(moss.r.mul(0.68).add(r.r.mul(0.43)).add(r.a.mul(0.3)).add(0.33))
      .mul(seam.smoothstep(0.002, 0.021).mul(0.44).add(0.56))
    return lichen.mul(0.42).mix(rock, vec3(0.32, 0.34, 0.15))
  }
  const uv = vec2(p.x.add(p.z.mul(0.81)), p.y.add(p.x.mul(0.45)))
  const g = texture(noiseMap, uv.mul(0.14))
  const r = texture(noiseMap, uv.mul(0.42).add(g.r.mul(0.21)))
  const line = g.g.sub(0.52).add(r.r.sub(0.5).mul(0.19)).abs()
  const light = p.z
    .negate()
    .smoothstep(0, 32)
    .mix(uniform(m.userData.entrance as T.Color), uniform(m.userData.exitLight as T.Color))
  const veins = line
    .smoothstep(0.001, 0.009)
    .oneMinus()
    .mul(g.r.add(r.b.mul(0.25)).smoothstep(0.57, 0.83))
  const glow = p.z
    .mul(1.7)
    .add(p.x.mul(0.8))
    .sin()
    .mul(0.5)
    .add(0.5)
    .pow(5)
    .mul(0.055)
    .mul(p.y.sub(1).abs().negate().exp())
  return base
    .mul(relief)
    .mul(g.r.mul(0.8).add(r.b.mul(0.47)).add(r.a.mul(0.29)).add(0.26))
    .mul(line.smoothstep(0.001, 0.022).mul(0.42).add(0.58))
    .add(light.mul(veins.mul(0.65).add(g.r.sub(0.35).max(0).pow(3).mul(0.47)).add(glow)))
}
