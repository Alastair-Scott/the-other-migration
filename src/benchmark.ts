import { duration, segments, shot, summarize, type Sample } from './metrics'
import { quality, options } from './quality'
import type { Journey } from './world'

const el = (name: string) => document.getElementById(name)!
const overlay = el('telemetry'),
  report = el('report'),
  progress = el('progress')
const number = (value?: number | null) => (value == null ? 'N/A' : value.toLocaleString('en-GB'))

export class Monitor {
  private frames: Sample[] = []
  private elapsed = 0
  clear() {
    this.frames = []
    this.elapsed = 0
    overlay.hidden = true
  }
  add(game: Journey, sample: Sample) {
    if (!options.overlay) return
    this.elapsed += sample.ms
    this.frames.push(sample)
    if (this.elapsed < 750) return
    const { fps, low, cpuMs, gpuMs, calls, triangles, textures, textureMiB } = summarize(this.frames)
    overlay.textContent = [
      game.engine + '   ' + game.canvas.width + ' × ' + game.canvas.height,
      Math.round(fps) + ' FPS   ' + Math.round(low) + ' low 1%',
      'JS ' + cpuMs + ' ms   GPU ' + (gpuMs === null ? 'N/A' : gpuMs + ' ms'),
      number(calls) + ' draws   ' + number(triangles) + ' tris',
      'Textures ' + number(textures) + (textureMiB ? '   ~' + Math.round(textureMiB) + ' MiB' : ''),
    ].join('\n')
    overlay.hidden = false
    this.frames = []
    this.elapsed = 0
  }
}

export function benchmark(game: Journey, restore: () => void) {
  const meter = new Monitor()
  let running = false,
    animation = 0,
    index = 0,
    start = 0,
    previous = 0,
    warming = true
  let data: Sample[][] = []
  let notes = ''
  function stop(show = false) {
    cancelAnimationFrame(animation)
    running = false
    game.benchmarking = false
    game.reset()
    meter.clear()
    progress.hidden = true
    report.hidden = !show
    el('cover').hidden = show
    restore()
  }
  function results() {
    const all = summarize(data.flat())
    const shots = data.map((s, i) => ({ scene: segments[i], ...summarize(s) }))
    const preset = (el('quality') as HTMLSelectElement).value
    const file = {
      version: 1,
      notes,
      date: new Date().toISOString(),
      engine: game.engine,
      device: game.device,
      browser: navigator.userAgent,
      width: game.canvas.width,
      height: game.canvas.height,
      preset,
      settings: {
        ...quality,
        ...game.features(),
        renderScale: options.resolution,
        overlay: options.overlay,
        limit: 0,
        dynamic: false,
      },
      durationPerSceneMs: duration,
      overall: all,
      shots,
    }
    el('summary').textContent =
      game.engine +
      ' · ' +
      preset +
      ' · ' +
      file.width +
      ' × ' +
      file.height +
      ' · ' +
      all.fps +
      ' FPS · ' +
      all.low +
      ' FPS low 1%'
    const table = document.createElement('table')
    for (const row of [
      ['Scene', 'FPS', '1% low', 'Worst ms', 'JS ms', 'GPU ms', 'Draws', 'Triangles'],
      ...shots.map((s) => [s.scene, s.fps, s.low, s.worstMs, s.cpuMs, s.gpuMs, s.calls, s.triangles]),
    ]) {
      const tr = table.insertRow()
      for (const v of row) tr.insertCell().textContent = typeof v === 'string' ? v : number(v)
    }
    el('results').replaceChildren(table)
    el('metadata').textContent =
      game.device +
      ' · ' +
      navigator.userAgent +
      ' · Peak texture estimate ' +
      number(all.textureMiB) +
      ' MiB · Fixed scale, no game cap. Display refresh can limit FPS. JS covers frame submission. GPU timing is optional. No results uploaded.'
    const machine = el('machine') as HTMLInputElement
    const json = () => JSON.stringify({ ...file, deviceLabel: machine.value.trim() }, null, 2)
    machine.oninput = () => {
      el('copy').textContent = 'Copy results'
    }
    el('copy').textContent = 'Copy results'
    el('copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(json())
        el('copy').textContent = 'Copied'
      } catch {
        el('copy').textContent = 'Use Save JSON instead'
      }
    }
    el('download').onclick = () => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([json()], { type: 'application/json' }))
      a.download = `migration-${game.gpu ? 'webgpu' : 'webgl'}-${preset}-${Date.now()}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    }
    stop(true)
  }
  function frame(now: number) {
    if (!running) return
    if (!start) {
      start = now
      progress.querySelector('span')!.textContent =
        index + 1 + ' / ' + segments.length + ' · ' + segments[index]
    }
    // Give each shot a warmup pass before collecting frame intervals.
    if (warming && now - start >= 800) {
      start = previous = now
      warming = false
    }
    const elapsed = now - start
    const tick = performance.now()
    const view = shot(index, warming ? Math.min(1, elapsed / 650) : Math.min(1, elapsed / duration))
    if (!warming) game.startTiming()
    game.draw(view.position, view.pitch, 0, view.time, 0, 0)
    if (!warming) {
      const sample = game.measure(now - previous, performance.now() - tick)
      if (sample.ms > 0) {
        data[index].push(sample)
        meter.add(game, sample)
      }
      previous = now
      if (elapsed >= duration) {
        if (++index === segments.length) return results()
        warming = true
        start = 0
      }
    }
    animation = requestAnimationFrame(frame)
  }
  function run() {
    if (running) return
    notes = el('engineNote').textContent ?? ''
    game.reset()
    game.benchmarking = running = true
    game.resize()
    data = segments.map(() => [])
    index = start = 0
    warming = true
    el('cover').hidden = report.hidden = true
    progress.hidden = false
    animation = requestAnimationFrame(frame)
  }
  const cancel = () => {
    if (running) stop()
  }
  el('cancel').onclick = cancel
  el('return').onclick = () => {
    report.hidden = true
    el('cover').hidden = false
  }
  el('repeat').onclick = el('benchmark').onclick = run
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel()
  })
  window.addEventListener('resize', cancel)
  return (event?: KeyboardEvent) => {
    if (!running && report.hidden) return false
    if (event?.code === 'Escape') {
      if (running) cancel()
      else el('return').click()
    }
    return true
  }
}
