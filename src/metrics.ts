import { lengthOf, names, trail } from './journey.ts'

export const segments = Array.from({ length: 10 }, (_, i) => (i % 2 ? 'Arch ' + (i + 1) / 2 : names[i / 2]))
export const duration = 4000

// Absolute time, rather than a fixed number of frames, gives slow and fast
// displays the same route and the same amount of time in each environment.
export function shot(index: number, progress: number) {
  const zone = index - (index % 2)
  let id = zone
  let s = [0, 60, 95, 6, 16][zone / 2] + progress * 24
  if (index % 2) {
    const distance = progress * 48 - 8
    id += distance < 0 ? 0 : distance < 32 ? 1 : 2
    s = distance < 0 ? lengthOf(zone) + distance : distance < 32 ? distance : distance - 32
  }
  const x = trail(id, s)
  const yaw = -Math.atan2(trail(id, s + 0.6) - trail(id, s - 0.6), 1.2)
  const pitch = index % 2 ? 0.09 : [0.04, 0.14, 0.18, 0.54, 0.24][zone / 2]
  return { position: { x, s, id, yaw }, pitch, time: 7 + 4 * (index + progress) }
}

export type Sample = {
  ms: number
  cpu: number
  gpu?: number
  calls: number
  triangles: number
  textures?: number
  textureBytes?: number
}
const round = (n: number) => Math.round(n * 100) / 100
export function summarize(samples: Sample[]) {
  if (!samples.length) throw Error('Missing benchmark samples')
  const times = samples.map((v) => v.ms).sort((a, b) => b - a)
  const average = (list: number[]) => list.reduce((sum, x) => sum + x, 0) / list.length
  const gpu = samples.flatMap((v) => (v.gpu === undefined ? [] : [v.gpu]))
  return {
    frames: times.length,
    fps: round(1000 / average(times)),
    low: round(1000 / average(times.slice(0, Math.ceil(times.length * 0.01)))),
    frameMs: round(average(times)),
    worstMs: round(times[0]),
    cpuMs: round(average(samples.map((v) => v.cpu))),
    gpuMs: gpu.length ? round(average(gpu)) : null,
    calls: Math.round(average(samples.map((v) => v.calls))),
    triangles: Math.round(average(samples.map((v) => v.triangles))),
    textures: samples.at(-1)?.textures ?? null,
    textureMiB: samples.some((v) => v.textureBytes)
      ? round(Math.max(...samples.map((v) => v.textureBytes ?? 0)) / 1048576)
      : null,
  }
}

// GPU results arrive several frames later. Never wait on the GPU or
// attribute an unresolved/disjoint measurement to the current frame.
export class Timers {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
  private pending: { query: WebGLQuery; sample: Sample }[] = []
  private query?: WebGLQuery
  private gl: WebGL2RenderingContext
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  }
  start() {
    const gl = this.gl,
      ext = this.ext
    if (!ext) return
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT)
    while (this.pending.length) {
      const { query, sample } = this.pending[0]
      if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break
      if (!disjoint) sample.gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
      gl.deleteQuery(query)
      this.pending.shift()
    }
    if (this.pending.length < 8) {
      this.query = gl.createQuery() ?? undefined
      if (this.query) gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query)
    }
  }
  finish(sample: Sample) {
    if (!this.query || !this.ext) return
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)
    this.pending.push({ query: this.query, sample })
    this.query = undefined
  }
}
