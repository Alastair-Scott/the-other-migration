import * as T from 'three'
import { mix } from './journey'

export type Point = [number, number, number]
export type Paint = T.Color | string | number
export const tau = 2 * Math.PI
export const tint = (c: Paint, k: number) => new T.Color(c).multiplyScalar(k)
export const blend = (a: Paint, b: Paint, k: number) => new T.Color(a).lerp(new T.Color(b), k)
export const solid = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
const poly = new T.IcosahedronGeometry(1, 0)
const detailed = new T.IcosahedronGeometry(1, 1)
const light = new T.Vector3(0.48, 0.72, -0.5).normalize()
const v = new T.Vector3(),
  w = new T.Vector3(),
  n = new T.Vector3()

// Bake the light into the vertices. Hundreds of individual branches, tufts and
// animals can then share one draw call without real-time shadow maps.
export class Shape {
  xyz: number[] = []
  rgb: number[] = []
  faces: number[] = []
  vertex(x: number, y: number, z: number, c: T.Color) {
    this.xyz.push(x, y, z)
    this.rgb.push(c.r, c.g, c.b)
    return this.xyz.length / 3 - 1
  }
  triangle(a: Point, b: Point, c: Point, paint: Paint, lit = true) {
    const color = new T.Color(paint)
    if (lit) {
      v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      w.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
      n.crossVectors(v, w).normalize()
      color.multiplyScalar(0.68 + 0.36 * n.dot(light) + 0.15 * n.y)
    }
    const i = this.vertex(...a, color)
    this.vertex(...b, color)
    this.vertex(...c, color)
    this.faces.push(i, i + 1, i + 2)
  }
  oval(center: Point, r: Point, paint: Paint, detail = false, tilt = 0) {
    const attr = (detail ? detailed : poly).attributes.position
    const a = Math.cos(tilt),
      b = Math.sin(tilt)
    const pt = (i: number): Point => {
      const x = attr.getX(i) * r[0],
        y = attr.getY(i) * r[1]
      return [center[0] + x * a - y * b, center[1] + y * a + x * b, center[2] + attr.getZ(i) * r[2]]
    }
    for (let i = 0; i < attr.count; i += 3) this.triangle(pt(i), pt(i + 1), pt(i + 2), paint)
  }
  limb(a: Point, b: Point, r1: number, r2: number, paint: Paint, sides = 5) {
    const axis = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)).normalize()
    const u = new T.Vector3(0, 0, 1)
    if (Math.abs(axis.z) > 0.93) u.set(1, 0, 0)
    u.cross(axis).normalize()
    const cross = axis.clone().cross(u)
    const color = new T.Color(paint)
    for (let i = 0; i < sides; i++) {
      const angle = (tau * i) / sides
      const off = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(cross, Math.sin(angle))
      const shade = color.clone().multiplyScalar(0.75 + 0.34 * off.dot(light))
      const k = this.vertex(a[0] + off.x * r1, a[1] + off.y * r1, a[2] + off.z * r1, shade)
      this.vertex(b[0] + off.x * r2, b[1] + off.y * r2, b[2] + off.z * r2, shade)
      const j = i === sides - 1 ? k - 2 * i : k + 2
      this.faces.push(k, j, k + 1, k + 1, j, j + 1)
    }
  }
  branch(points: Point[], r0: number, r1: number, c: Paint, sides = 5) {
    const last = points.length - 1
    for (let i = 0; i < last; i++) {
      const r = mix(r0, r1, i / last)
      this.limb(points[i], points[i + 1], r, mix(r0, r1, (i + 1) / last), c, sides)
      if (i) this.oval(points[i], [r * 1.07, r * 1.07, r * 1.07], c)
    }
  }
  // Sweep a single connected skin over a spline. Parallel transport keeps
  // the rings aligned even where a root curls back over itself.
  sweep(points: Point[], radii: number[], paint: Paint, sides = 9, steps = points.length * 2, rough = 0.06) {
    if (!Number.isInteger(steps) || steps < 1)
      throw new RangeError('A sweep needs a positive whole number of steps')
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const frames = curve.computeFrenetFrames(steps, false)
    const color = new T.Color(paint)
    const pos = new T.Vector3(),
      normal = new T.Vector3(),
      shade = new T.Color()
    for (let row = 0; row <= steps; row++) {
      const t = row / steps,
        u = curve.getUtoTmapping(t, 0)
      const a = u * (radii.length - 1),
        i = Math.min(radii.length - 2, Math.floor(a))
      const radius = mix(radii[i], radii[i + 1], a - i)
      curve.getPoint(u, pos)
      for (let j = 0; j < sides; j++) {
        const phase = (j * tau) / sides
        normal
          .copy(frames.normals[row])
          .multiplyScalar(Math.cos(phase))
          .addScaledVector(frames.binormals[row], Math.sin(phase))
        const size =
          radius * (1 + rough * Math.sin(phase * 5 + t * 4) + rough * 0.5 * Math.cos(phase * 3 - t * 5))
        shade
          .copy(color)
          .multiplyScalar(
            0.76 + 0.32 * normal.dot(light) + 0.11 * normal.y + 0.055 * Math.sin(phase * 5 + t * 4),
          )
        const k = this.vertex(
          pos.x + size * normal.x,
          pos.y + size * normal.y,
          pos.z + size * normal.z,
          shade,
        )
        const next = j === sides - 1 ? k - j : k + 1
        if (row) this.faces.push(k - sides, next - sides, k, k, next - sides, next)
      }
    }
  }
  mesh(material: T.Material = solid) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    geo.setIndex(this.faces)
    return new T.Mesh(geo, material)
  }
}
export function glowMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [p, a] of [
    [0, 1],
    [0.06, 0.94],
    [0.18, 0.4],
    [0.48, 0.085],
    [1, 0],
  ])
    gradient.addColorStop(p, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}
export const halo = glowMap()
export function glow(color: Paint, size: number, strength = 1) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: halo,
      color,
      transparent: true,
      opacity: strength,
      depthWrite: false,
      fog: false,
      blending: T.AdditiveBlending,
    }),
  )
  sprite.scale.set(size, size, 1)
  return sprite
}
// Include detail levels that aren't currently attached to a visible mesh.
export function release(group: T.Object3D, geometries = new Set<T.BufferGeometry>()) {
  const materials = new Set<T.Material>()
  group.traverse((child) => {
    if (child instanceof T.InstancedMesh) child.dispose()
    if (child instanceof T.Mesh || child instanceof T.Points || child instanceof T.Line)
      geometries.add(child.geometry)
    if (
      child instanceof T.Mesh ||
      child instanceof T.Sprite ||
      child instanceof T.Points ||
      child instanceof T.Line
    )
      if (child.material !== solid) materials.add(child.material)
  })
  geometries.forEach((g) => g.dispose())
  materials.forEach((m) => m.dispose())
}
