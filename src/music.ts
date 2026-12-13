import { smooth } from './journey'

// A shared harmonic clock lets a phrase finish in the next landscape.
// The motif is answered backwards on the ceiling of the inverted plains.
const harmony = [
  [38, 45, 53, 60, 64],
  [34, 41, 50, 57, 60],
  [41, 48, 57, 60, 67],
  [36, 43, 52, 55, 62],
  [38, 45, 53, 57, 65],
  [31, 38, 46, 53, 57],
  [34, 41, 50, 57, 65],
  [36, 43, 50, 55, 62],
]
const melody = [
  [69, 72, 65, 64],
  [62, 65, 69, 72],
  [72, 69, 67, 65],
  [64, 62, 60, 55],
  [57, 62, 65, 69],
  [67, 65, 62, 58],
  [60, 62, 65, 72],
  [67, 64, 62, 60],
]
const partials = {
  strings: [1, 0.42, 0.18, 0.11, 0.09, 0.06, 0.03, 0.028, 0.011],
  reed: [1, 0.07, 0.18, 0.03, 0.015],
  felt: [1, 0.54, 0.25, 0.19, 0.078, 0.025],
  choir: [1, 0.18, 0.44, 0.32, 0.055, 0.013, 0.026],
  wood: [1, 0.15, 0.04, 0.22],
}
type Tone = keyof typeof partials
const beat = 0.96

export class Score {
  private groups: GainNode[]
  private waves = new Map<Tone, PeriodicWave>()
  private next = 0
  private origin: number
  private finale = false
  constructor(
    private ac: AudioContext,
    bus: GainNode,
  ) {
    this.origin = ac.currentTime + 0.04
    const hall = ac.createConvolver(),
      wet = ac.createGain()
    const impulse = ac.createBuffer(2, Math.round(ac.sampleRate * 3.8), ac.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel)
      for (let i = 0; i < data.length; i++)
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3 * Math.min(1, i / 1600)
    }
    hall.buffer = impulse
    wet.gain.value = 0.42
    hall.connect(wet).connect(bus)
    this.groups = harmony.slice(0, 6).map(() => {
      const g = ac.createGain()
      g.gain.value = 0
      g.connect(hall)
      g.connect(bus)
      return g
    })
    for (const name of Object.keys(partials) as Tone[]) {
      const p = partials[name]
      this.waves.set(
        name,
        ac.createPeriodicWave(new Float32Array(p.length + 1), Float32Array.from([0, ...p])),
      )
    }
  }
  private play(
    zone: number,
    kind: Tone,
    note: number,
    at: number,
    strength: number,
    attack: number,
    decay: number,
    pan = 0,
  ) {
    const { ac } = this
    const gain = ac.createGain(),
      space = ac.createStereoPanner()
    space.pan.value = pan
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(strength, at + attack)
    gain.gain.exponentialRampToValueAtTime(0.00001, at + attack + decay)
    gain.connect(space).connect(this.groups[zone])
    const wide = kind === 'strings' || kind === 'choir'
    for (const cents of wide ? [-4, 4] : [0]) {
      const osc = ac.createOscillator()
      osc.setPeriodicWave(this.waves.get(kind)!)
      const hz = 440 * 2 ** ((note - 69 + cents * 0.01) / 12)
      osc.frequency.setValueAtTime(hz * (kind === 'wood' ? 1.31 : kind === 'reed' ? 0.975 : 1), at)
      osc.frequency.exponentialRampToValueAtTime(hz, at + Math.min(0.16, attack + 0.04))
      osc.frequency.linearRampToValueAtTime(hz * (1 + cents * 0.0005), at + attack + decay)
      osc.connect(gain)
      osc.start(at)
      osc.stop(at + attack + decay + 0.02)
    }
  }
  update(a: number, b: number, f: number, end: number) {
    const now = this.ac.currentTime
    for (const [i, g] of this.groups.entries()) {
      const amount = (i === a ? 1 - f : 0) + (i === b ? f : 0)
      const weight = i === 4 ? 0.1 : i === 5 ? 0.28 + 0.72 * smooth(end / 12) : 1
      g.gain.setTargetAtTime(Math.sqrt(amount) * weight, now, 0.33)
    }
    if (b === 5 && end > 3 && !this.finale) {
      this.finale = true
      for (const [j, n] of [38, 45, 50, 53, 57, 62, 65, 69, 74].entries())
        this.play(5, 'choir', n, now + j * 1.49, 0.027, 2.4, 8.5, j % 2 ? 0.45 : -0.45)
    }
    // Schedule on the audio clock, independent of frame rate and pause length.
    this.next = Math.max(this.next, Math.floor((now - this.origin) / beat))
    while (this.origin + this.next * beat < now + 0.22) {
      const i = this.next++,
        bar = Math.floor(i / 4) % 8,
        k = i % 4
      const at = Math.max(now + 0.005, this.origin + i * beat)
      const chord = harmony[bar],
        phrase = melody[bar]
      for (let zone = a; zone <= b; zone++) {
        if (k === 0) {
          for (const [v, note] of chord.entries()) {
            if ((zone === 1 && v > 1) || (zone === 4 && v > 0)) continue
            const airy = zone === 2 || zone === 5
            this.play(
              zone,
              airy ? 'choir' : 'strings',
              note + (airy && v === 0 ? 12 : 0),
              at + v * 0.109,
              zone === 3 ? 0.026 : 0.018,
              1.6 + v * 0.24,
              6.1,
              (v - 2) * 0.23,
            )
          }
        }
        if (zone === 0 || zone === 5) {
          if (k === 0 || k === 2)
            this.play(zone, 'wood', chord[1] + 12, at, 0.044, 0.013, 0.68, k === 0 ? -0.45 : 0.36)
          if (bar % 4 !== 3 && k !== 1)
            this.play(zone, 'felt', phrase[k], at + (k === 2 ? 0.26 : 0), 0.063, 0.023, 3.6, 0.24)
        } else if (zone === 1) {
          if (i % 7 === 3 || i % 7 === 5)
            this.play(zone, 'reed', phrase[k], at, 0.054, 0.38, 3.1, k % 2 ? -0.46 : 0.5)
        } else if (zone === 2) {
          if (k !== 3)
            this.play(zone, 'felt', phrase[k] + (k === 1 ? 12 : 0), at, 0.055, 0.042, 4.7, Math.sin(i) * 0.55)
        } else if (zone === 3) {
          this.play(zone, 'choir', phrase[3 - k], at, 0.018, 1.75, 1.36, Math.cos(i) * 0.55)
        }
      }
    }
  }
}
