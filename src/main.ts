import './style.css'
import { isSoftwareRenderer, options, setupQuality, preference, Pacer } from './quality'
import { benchmark, Monitor } from './benchmark'
import { Journey } from './world'
import { Soundscape } from './audio'
import { type Position, step, clamp, smooth, names, passage } from './journey'
import { discovery, finds } from './field'

function el(id: string) {
  return document.getElementById(id)!
}
const cover = el('cover'),
  enter = el('enter') as HTMLButtonElement,
  journal = el('journal'),
  message = el('message')
const mobile = matchMedia('(pointer:coarse)').matches
const settings = el('settings') as HTMLDetailsElement
const pace = new Pacer(),
  meter = new Monitor()
setupQuality(() => {
  if (enter.disabled) return
  pace.reset()
  pace.scale = 1
  game.resize()
  draw()
})
let player: Position = { id: 0, x: 0, s: 0, yaw: 0 }
let pitch = -0.045,
  t = 7,
  still = 0,
  bob = 0,
  ending = 0,
  playing = false,
  started = false,
  done = false,
  locked = false
let last = 0,
  lastFind = -20
let invert = 0,
  animation = 0

const engines = el('engine') as HTMLSelectElement
const params = new URLSearchParams(location.search)
const selected = params.get('engine')
const requested = selected === 'webgl' || selected === 'webgpu' ? selected : 'auto'
engines.value = requested
engines.onchange = () => {
  if (engines.value === 'auto') params.delete('engine')
  else params.set('engine', engines.value)
  params.set('preset', (el('quality') as HTMLSelectElement).value)
  location.search = params.toString()
}

async function startGame() {
  if (requested !== 'webgl' && navigator.gpu) {
    let candidate: Journey | undefined
    let gpu: Journey['gpu']
    try {
      const { webgpu } = await import('./webgpu')
      gpu = await webgpu()
      const journey = new Journey(gpu)
      candidate = journey
      await gpu.firstFrame(() => draw(journey))
      return journey
    } catch (error) {
      console.warn('WebGPU startup failed. Trying WebGL 2.', error)
      candidate?.reset()
      await gpu?.dispose().catch((cause: unknown) => console.warn('WebGPU cleanup failed.', cause))
    }
  }
  const journey = new Journey()
  draw(journey)
  return journey
}

const game: Journey = await startGame().catch((error: unknown) => {
  enter.textContent = 'Could not start graphics. Enable hardware acceleration and reload.'
  throw error
})
el('rendererWarning').hidden = !isSoftwareRenderer(game.device, game.gpu?.isFallbackAdapter)
const fallback = requested === 'webgpu' && !game.gpu
if (fallback) engines.value = 'webgl'
if (game.gpu) {
  for (const name of ['taps', 'fog', 'shadows']) el(name).parentElement!.hidden = true
}
el('engineNote').textContent = fallback
  ? 'WebGPU unavailable. Using WebGL 2.'
  : game.gpu
    ? 'Using WebGPU. MSAA uses 4× when enabled. Advanced mist, occlusion and shadows require WebGL 2.'
    : 'Using WebGL 2.'
if (params.has('benchmark') || fallback) settings.open = true
const canvas = game.canvas
el('game').append(canvas)
const sound = new Soundscape()
for (const [name, key] of [
  ['master', 'masterLevel'],
  ['ambience', 'ambienceLevel'],
  ['music', 'musicLevel'],
  ['effects', 'effectsLevel'],
] as const) {
  const slider = el(name) as HTMLInputElement
  slider.value = preference(name) ?? String(sound[key] * 100)
  sound[key] = slider.valueAsNumber / 100
  slider.oninput = () => {
    preference(name, slider.value)
    sound[key] = slider.valueAsNumber / 100
  }
}
const busy = benchmark(game, () => {
  game.resize(pace.scale)
  draw()
})
const visited = new Set<number>()
const found = new Map<number, string>()
const keys = new Set<string>()
const stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }
let looking = -1,
  px = 0,
  py = 0
const clear = () => {
  keys.clear()
  stick.id = looking = -1
  stick.dx = stick.dy = 0
}
function notify(title: string, body = '') {
  message.querySelector('strong')!.textContent = title
  message.querySelector('p')!.textContent = body
  message.hidden = true
  void message.offsetHeight
  message.hidden = false
}
function resume() {
  if (playing || enter.disabled) return
  clear()
  settings.open = false
  playing = started = true
  cover.hidden = journal.hidden = true
  el('touch').hidden = !mobile
  sound.start()
  if (!mobile && canvas.requestPointerLock) {
    try {
      canvas.requestPointerLock()?.catch(() => {
        locked = false
      })
    } catch {
      locked = false
    }
  }
  last = performance.now()
  pace.reset()
  animation = requestAnimationFrame(frame)
}
function pause(read = false) {
  playing = false
  meter.clear()
  cancelAnimationFrame(animation)
  message.hidden = true
  clear()
  locked = false
  if (document.pointerLockElement) document.exitPointerLock()
  sound.pause()
  el('touch').hidden = true
  cover.hidden = read
  journal.hidden = !read
  enter.textContent = 'Resume'
  el('read').hidden = false
  el('restart').hidden = !done
  if (read) {
    const entries = el('entries')
    entries.replaceChildren()
    if (!found.size) entries.textContent = 'Step off the trail to find something worth recording.'
    for (const [i, url] of found) {
      const article = document.createElement('article')
      const image = new Image()
      image.src = url
      image.alt = finds[i][0]
      const title = document.createElement('h3'),
        copy = document.createElement('p')
      title.textContent = finds[i][0]
      copy.textContent = finds[i][1]
      article.append(image, title, copy)
      entries.append(article)
    }
  }
}
function look(dx: number, dy: number) {
  player.yaw -= dx * 0.0022
  pitch = clamp(pitch - dy * 0.0022, -1.49, 1.49)
}
enter.onclick = resume
el('close').onclick = resume
el('notes').onclick = el('read').onclick = () => pause(true)
el('pause').onclick = () => pause()
el('restart').onclick = () => location.reload()
sound.muted = preference('muted') === 'true'
el('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'
el('mute').onclick = () => {
  sound.muted = !sound.muted
  preference('muted', String(sound.muted))
  el('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) locked = true
  else if (locked && playing) pause()
})
window.addEventListener('blur', () => {
  if (playing) pause()
})
window.addEventListener('keydown', (e) => {
  if (busy(e)) return
  if (enter.disabled) return
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  if (!playing && settings.open) {
    if (e.code === 'Escape') settings.open = false
    return
  }
  if (e.code === 'Escape' && started) {
    if (playing || !journal.hidden) pause()
    return
  }
  if (e.code === 'KeyJ' && started) {
    if (journal.hidden) pause(true)
    else resume()
    return
  }
  if (!playing) {
    if (e.code === 'Enter' && e.target === document.body) resume()
    return
  }
  keys.add(e.code)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
canvas.onpointerdown = (e) => {
  if (!playing || locked) return
  canvas.setPointerCapture(e.pointerId)
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45)
    Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY })
  else {
    looking = e.pointerId
    px = e.clientX
    py = e.clientY
  }
}
canvas.onpointermove = (e) => {
  if (!playing || locked) return
  if (e.pointerId === stick.id) {
    stick.dx = clamp((e.clientX - stick.x) / 54, -1, 1)
    stick.dy = clamp((stick.y - e.clientY) / 54, -1, 1)
  } else if (e.pointerId === looking) {
    look((e.clientX - px) * 1.75, (e.clientY - py) * 1.75)
    px = e.clientX
    py = e.clientY
  }
}
canvas.onpointercancel = canvas.onpointerup = (e) => {
  if (e.pointerId === looking) looking = -1
  if (e.pointerId === stick.id) {
    stick.id = -1
    stick.dx = stick.dy = 0
  }
}
document.addEventListener('mousemove', (e) => {
  if (locked && playing) look(e.movementX, e.movementY)
})
function move(dt: number) {
  const key = (k: string) => Number(keys.has(k))
  player.yaw += (key('ArrowLeft') - key('ArrowRight')) * dt * 1.85
  pitch = clamp(pitch + (key('PageUp') - key('PageDown')) * dt * 1.35, -1.49, 1.49)
  const forward = key('KeyW') + key('ArrowUp') - key('KeyS') - key('ArrowDown') + stick.dy
  const lateral = key('KeyD') - key('KeyA') + stick.dx
  const speed =
    (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5.7 : 2.85) / Math.max(1, Math.hypot(forward, lateral))
  const a = player.yaw,
    dx = (lateral * Math.cos(a) - forward * Math.sin(a)) * speed
  const ds = (forward * Math.cos(a) + lateral * Math.sin(a)) * speed
  const moving = Math.abs(dx) + Math.abs(ds) > 0.1
  still = moving ? 0 : still + dt
  bob += (Number(moving) - bob) * Math.min(1, dt * 8)
  const n = Math.ceil((dt * speed) / 0.08)
  for (let i = 0; i < n; i++) {
    const sign = player.yaw === a ? 1 : -1
    player = step(player, (sign * dx * dt) / n, (sign * ds * dt) / n, game.get(player.id).obstacles)
  }
  const { id, x, s } = player
  if (!passage(id) && !visited.has(id) && s >= 2) {
    visited.add(id)
    notify(names[id / 2], id === 0 ? 'Follow the seeds against the wind.' : '')
    lastFind = t - 5
  }
  if (id === 10 && (s > 10 || ending > 0)) ending += dt
  if (ending >= 25 && !done) {
    done = true
    el('ending').hidden = false
  }
  if (id === 6 && Math.hypot(x + 14, s - 82) < 1.8 && invert === 0) invert = t
  if (id === 2 && game.get(id).listen?.(x, s, t)) sound.treeSong(x)
  sound.update(id, x, s, t, moving, ending)
}
function draw(journey: Journey = game) {
  const sway = 0.034 * bob * Math.sin(t * 9) + 0.012 * Math.sin(t * 1.6)
  const age = t - invert
  const inversion = player.id === 6 && invert ? smooth(age / 2) * smooth((12 - age) / 2) : 0
  journey.draw(player, pitch, sway, t, still, ending, inversion)
}
let resizePending = false
function frame(now: number) {
  if (!playing) return
  if (!pace.ready(now, options.limit)) {
    animation = requestAnimationFrame(frame)
    return
  }
  // Resizing clears the canvas. Always paint the new buffer in this same frame.
  if ((options.dynamic && pace.adjust(now)) || resizePending) {
    game.resize(pace.scale)
    resizePending = false
  }
  const ms = Math.max(0, now - last)
  const dt = clamp(ms * 0.001, 0, 0.12)
  last = now
  const begin = performance.now()
  if (options.overlay) game.startTiming()
  t += dt
  move(dt)
  draw()
  if (options.overlay) meter.add(game, game.measure(ms, performance.now() - begin))
  const entry = player.id === 10 && ending < 20 ? -1 : discovery(player, still)
  if (entry !== -1 && !found.has(entry)) {
    const sketch = document.createElement('canvas')
    sketch.width = 600
    sketch.height = 338
    const width = Math.min(canvas.width, (canvas.height * 600) / 338)
    const height = Math.min(canvas.height, (canvas.width * 338) / 600)
    sketch
      .getContext('2d')!
      .drawImage(
        canvas,
        (canvas.width - width) / 2,
        (canvas.height - height) / 2,
        width,
        height,
        0,
        0,
        600,
        338,
      )
    found.set(entry, sketch.toDataURL('image/jpeg', 0.84))
    if (t - lastFind > 12) {
      notify(finds[entry][0], finds[entry][1])
      sound.note()
      lastFind = t
    }
  }
  animation = requestAnimationFrame(frame)
}
window.onresize = () => {
  if (busy()) return
  resizePending = playing
  if (!playing) {
    game.resize(pace.scale)
    draw()
  }
}
el('benchmark').removeAttribute('disabled')
enter.disabled = false
enter.textContent = 'Enter the plains'
