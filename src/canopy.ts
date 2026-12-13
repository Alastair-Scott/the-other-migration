import * as T from 'three'
import { random } from './journey'
import { tau, type Point, type Paint, tint } from './sculpt'

// The atlas stores a brightness multiplier. The biome tint supplies the
// colour, and UV.y runs from the woody attachment to the fluttering tip.
export const sprig = await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL + 'trees/sprays.webp')
sprig.anisotropy = 4

export class Canopy {
  private vertices: number[] = []
  private cols: number[] = []
  private uv: number[] = []
  private indices: number[] = []
  private r = random(38476)

  crown([x, y, z]: Point, radius: number, color: Paint, dir = 1) {
    const r = this.r
    const spokes = 11
    for (let j = 0; j < spokes; j++) {
      const a = (tau * (j + r() * 0.71)) / spokes
      const dx = Math.sin(a),
        dz = Math.cos(a)
      const depth = radius * (0.67 + r() * 0.51)
      const width = radius * (0.53 + r() * 0.38)
      const roll = (r() - 0.5) * 0.88
      const rise = radius * (0.14 + r() * 0.4 - (j % 4 === 0 ? 0.26 : 0))
      const curl = radius * (0.064 + r() * 0.13)
      const sideways = radius * (r() - 0.5) * 0.37
      const light = tint(color, 0.73 + r() * 0.87)
      const column = r() > 0.5 ? 1 : 0
      const reverse = r() > 0.5
      // Curved sprays prevent the canopy becoming a flat disk from below.
      // Changing the pitch across the fold catches light on individual tips.
      for (let k = 0; k <= 2; k++) {
        const t = k * 0.5
        const sideBend = t * t * sideways
        const i = this.vertices.length / 3
        for (const side of [-1, 1]) {
          const span = width * side * (0.68 + 0.32 * t)
          const across = span + sideBend
          const height = rise * t + span * roll * (0.35 + 0.65 * t) + (k === 1 ? curl : 0)
          this.vertices.push(
            x + dx * depth * t + dz * across,
            y + dir * height,
            z + dz * depth * t - dx * across,
          )
          const shade = (0.35 + 1.27 * t + (0.24 * height) / radius) * (1 + 0.23 * side * roll)
          this.cols.push(light.r * shade, light.g * shade, light.b * shade)
          const u = (side === 1) !== reverse ? 1 : 0
          this.uv.push((column + u) * 0.5, t)
        }
        if (k) this.indices.push(i - 2, i - 1, i, i, i - 1, i + 1)
      }
    }
  }
  mesh(clock: T.Uniform<number>) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.cols, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.indices)
    const mat = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      alphaTest: 0.32,
      map: sprig,
    })
    mat.name = 'leaves'
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.clock = clock
      shader.vertexShader =
        'uniform float clock;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
       vec3 transformed=position;
       float flutter=sin(position.x*.65+position.z*.44+clock*1.21);
       transformed.x+=uv.y*(.077*flutter+.028*sin(clock*3.+position.y*5.));
       transformed.y+=uv.y*.043*flutter;
       vColor.rgb*=1.+.39*uv.y*pow(max(0.,dot(normalize(position-cameraPosition),vec3(.18,.21,-.96))),5.);
     `,
        )
    }
    return new T.Mesh(geo, mat)
  }
}
