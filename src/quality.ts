export const presets = {
  ultra: {
    height: 2160,
    samples: 4,
    reflection: 0.72,
    portal: 1,
    grass: 28,
    taps: 16,
    shadows: 2,
    fog: 7,
    models: 36,
    vegetation: 1,
  },
  high: {
    height: 1440,
    samples: 4,
    reflection: 0.55,
    portal: 1,
    grass: 22,
    taps: 12,
    shadows: 2,
    fog: 5,
    models: 23,
    vegetation: 1,
  },
  balanced: {
    height: 1080,
    samples: 2,
    reflection: 0.38,
    portal: 0.8,
    grass: 17,
    taps: 8,
    shadows: 1,
    fog: 3,
    models: 17,
    vegetation: 0.8,
  },
  performance: {
    height: 810,
    samples: 0,
    reflection: 0,
    portal: 0.55,
    grass: 12,
    taps: 4,
    shadows: 0,
    fog: 0,
    models: 11,
    vegetation: 0.55,
  },
}
export const quality = { ...presets.high }
export const options = { limit: 0, target: 60, resolution: 100, dynamic: true, overlay: false }

// Some browsers hide the GPU name. Warn only on positive evidence.
export function isSoftwareRenderer(device: string, isFallbackAdapter = false) {
  return (
    isFallbackAdapter ||
    /\b(?:warp|swiftshader|llvmpipe|softpipe|swrast|lavapipe|microsoft basic render driver|software rasterizer|software renderer)\b/i.test(
      device,
    )
  )
}

export function preference(key: string, value?: string) {
  try {
    const name = 'migration.' + key
    if (value !== undefined) localStorage.setItem(name, value)
    return localStorage.getItem(name)
  } catch {
    return null
  }
}

export function setupQuality(changed: () => void) {
  const select = document.querySelector<HTMLSelectElement>('#quality')!
  const controls = document.querySelector('#tuning')!
  const detail = {
    height: [
      'Resolution cap',
      [720, 810, 1080, 1440, 2160, 4320],
      ['720p', '810p', '1080p', '1440p', '4K', 'Native (up to 8K)'],
    ],
    samples: ['Anti-aliasing', [0, 2, 4], ['Off', '2×', '4×']],
    shadows: ['Shadows', [0, 1, 2], ['Off', 'Medium', 'High']],
    reflection: [
      'Reflections',
      [0, 0.38, 0.55, 0.72, 1],
      ['Sky only', 'Medium', 'High', 'Ultra', 'Full resolution'],
    ],
    portal: ['Arch resolution', [0.55, 0.8, 1], ['Low', 'Medium', 'Full']],
    fog: ['Mist', [0, 3, 5, 7], ['Off', 'Medium', 'High', 'Ultra']],
    taps: ['Occlusion & glow', [4, 8, 12, 16], ['Low', 'Medium', 'High', 'Ultra']],
    vegetation: ['Vegetation', [0.55, 0.8, 1], ['Sparse', 'Medium', 'Full']],
    grass: ['Grass detail', [12, 17, 22, 28], ['Low', 'Medium', 'High', 'Ultra']],
    models: ['Model detail', [11, 17, 23, 36], ['Low', 'Medium', 'High', 'Ultra']],
  } satisfies Record<keyof typeof quality, [string, number[], string[]]>
  const keys = Object.keys(detail) as (keyof typeof detail)[]
  const url = new URL(location.href)
  const saved = url.searchParams.get('preset') ?? preference('quality')
  function rememberPreset() {
    preference('quality', select.value)
    if (url.searchParams.has('preset')) {
      url.searchParams.set('preset', select.value)
      history.replaceState(null, '', url)
    }
  }
  const initial = matchMedia('(pointer:coarse)').matches ? 'balanced' : 'high'
  select.value = saved && (Object.keys(presets).includes(saved) || saved === 'custom') ? saved : initial
  function sync() {
    const preset = Object.entries(presets).find(([k]) => k === select.value)?.[1]
    for (const key of keys) {
      const value = Number(preference(key) ?? NaN)
      quality[key] = preset?.[key] ?? (detail[key][1].includes(value) ? value : presets[initial][key])
      document.querySelector<HTMLSelectElement>('#' + key)!.value = String(quality[key])
    }
  }
  for (const key of keys) {
    const [name, values, labels] = detail[key]
    const field = document.createElement('select')
    field.id = key
    values.forEach((value, i) => field.add(new Option(labels[i], String(value))))
    const label = document.createElement('label')
    label.append(name, field)
    controls.append(label)
    field.onchange = () => {
      quality[key] = Number(field.value)
      select.value = 'custom'
      for (const k of keys) preference(k, String(quality[k]))
      rememberPreset()
      changed()
    }
  }
  sync()
  select.onchange = () => {
    if (select.value === 'custom') {
      document.querySelector<HTMLDetailsElement>('#advanced')!.open = true
      for (const key of keys) preference(key, String(quality[key]))
    }
    rememberPreset()
    sync()
    changed()
  }
  for (const key of ['limit', 'target', 'resolution', 'dynamic', 'overlay'] as const) {
    const field = document.querySelector<HTMLInputElement | HTMLSelectElement>('#' + key)!
    const stored = preference(key)
    if (stored !== null) {
      if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = stored === 'true'
      else if (field instanceof HTMLInputElement || Array.from(field.options).some((o) => o.value === stored))
        field.value = stored
    }
    const update = () => {
      if (key === 'overlay' || key === 'dynamic')
        options[key] = field instanceof HTMLInputElement && field.checked
      else options[key] = Number(field.value)
      document.querySelector('output')!.textContent = options.resolution + '%'
      document.querySelector<HTMLSelectElement>('#target')!.disabled = !options.dynamic
    }
    update()
    field.onchange = () => {
      update()
      preference(key, String(options[key]))
      changed()
    }
    if (key === 'resolution') field.oninput = update
  }
}

// Phase-lock caps to the display. A slower display must not cause the
// dynamic scaler to chase a frame rate that requestAnimationFrame can't reach.
export class Pacer {
  due = 0
  private last = 0
  private fastest = Infinity
  private samples = 0
  private start = 0
  private healthy = 0
  scale = 1
  reset() {
    this.due = this.last = this.start = this.samples = this.healthy = 0
    this.fastest = Infinity
  }
  ready(now: number, limit: number) {
    if (this.last && now - this.last > 3) this.fastest = Math.min(this.fastest, now - this.last)
    this.last = now
    if (!limit) return true
    if (now < this.due - 0.4) return false
    const delta = 1000 / limit
    this.due = this.due + delta > now ? this.due + delta : now + delta
    return true
  }
  adjust(now: number) {
    if (!this.start) {
      this.start = now
      return false
    }
    this.samples++
    if (now - this.start < 2000) return false
    const target = Math.min(options.target, options.limit || Infinity, Math.max(60, 1000 / this.fastest))
    const ratio = (this.samples * 1000) / (now - this.start) / target
    this.start = now
    this.samples = 0
    this.healthy = ratio > 0.97 ? this.healthy + 1 : 0
    const before = this.scale
    if (ratio < 0.93) this.scale = Math.max(0.5, this.scale - (ratio < 0.75 ? 0.15 : 0.05))
    else if (this.healthy >= 4) {
      this.scale = Math.min(1, this.scale + 0.05)
      this.healthy = 0
    }
    return this.scale !== before
  }
}
