import { inWater } from './biomes'
import { groveSite, sites } from './field'
import { Score } from './music'
import { clamp, mix, passage, smooth } from './journey'

const windCutoff = [610, 370, 680, 450, 220, 540]
const whistles = [392, 440, 329.63]
const embers = sites.find((site) => site.kind === 'embers')!

// All sounds are generated locally. The two neighbouring soundscapes share
// one wind bed, so walking backwards also reverses the acoustic transition.
export class Soundscape {
  private context?: AudioContext
  private output!: GainNode
  private air!: BiquadFilterNode
  private breezes: { gain: AudioParam; next: number }[] = []
  private nextWind = 0
  private noise!: AudioBuffer
  private nextCall = 0
  private nextFoot = 0
  private nextPulse = 0
  private followed = false
  private crossed = false
  private moving = false
  private music!: GainNode
  private effects!: GainNode
  private score!: Score
  private ambience!: GainNode
  masterLevel = 0.88
  ambienceLevel = 0.8
  musicLevel = 0.68
  effectsLevel = 0.75
  muted = false

  start() {
    if (!window.AudioContext) return
    if (!this.context) {
      const ac = (this.context = new AudioContext())
      this.output = ac.createGain()
      this.output.connect(ac.destination)
      this.music = ac.createGain()
      this.effects = ac.createGain()
      this.music.connect(this.output)
      this.effects.connect(this.output)
      this.ambience = ac.createGain()
      this.ambience.connect(this.output)
      this.score = new Score(ac, this.music)
      const buffer = (this.noise = ac.createBuffer(1, ac.sampleRate * 5, ac.sampleRate))
      const samples = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      // Broad, non-resonant filters leave room for the bass in the score.
      const rolloff = ac.createBiquadFilter()
      rolloff.type = 'highpass'
      rolloff.frequency.value = 105
      rolloff.Q.value = -4
      this.air = ac.createBiquadFilter()
      this.air.type = 'lowpass'
      this.air.frequency.value = windCutoff[0]
      this.air.Q.value = -4
      rolloff.connect(this.air).connect(this.ambience)

      // Staggered playback rates and independent swells let the breeze
      // drift across the stereo field without a repeating volume cycle.
      for (const side of [-1, 1]) {
        const wind = ac.createBufferSource()
        wind.buffer = this.noise
        wind.loop = true
        wind.playbackRate.value = side < 0 ? 0.71 : 0.843
        const level = ac.createGain()
        level.gain.value = 0
        const pan = ac.createStereoPanner()
        pan.pan.value = side * 0.52
        wind.connect(level).connect(pan).connect(rolloff)
        wind.start(0, side < 0 ? 0 : 2.1)
        this.breezes.push({ gain: level.gain, next: 0 })
      }
    }
    this.music.gain.value = this.musicLevel
    this.effects.gain.value = this.effectsLevel
    this.ambience.gain.value = this.ambienceLevel
    this.output.gain.value = this.muted ? 0 : 0.55 * this.masterLevel
    if (this.muted) void this.context.suspend()
    else void this.context.resume()
  }
  pause() {
    void this.context?.suspend()
  }
  private voice(
    hz: number,
    to: number,
    gain: number,
    duration: number,
    pan = 0,
    delay = 0,
    noise = false,
    bus = this.effects,
  ) {
    const ac = this.context
    if (!ac || this.muted) return
    const now = ac.currentTime + delay
    const envelope = ac.createGain(),
      panner = ac.createStereoPanner()
    panner.pan.value = clamp(pan, -1, 1)
    envelope.gain.setValueAtTime(0.0001, now)
    envelope.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.18, duration * 0.13))
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    envelope.connect(panner).connect(bus)
    if (noise) {
      const source = ac.createBufferSource(),
        filter = ac.createBiquadFilter()
      source.buffer = this.noise
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(hz, now)
      filter.frequency.exponentialRampToValueAtTime(to, now + duration)
      source.connect(filter).connect(envelope)
      source.start(now, Math.random())
      source.stop(now + duration)
    } else {
      const source = ac.createOscillator()
      source.frequency.setValueAtTime(hz, now)
      source.frequency.exponentialRampToValueAtTime(to, now + duration)
      source.connect(envelope)
      source.start(now)
      source.stop(now + duration)
    }
  }
  treeSong(x: number) {
    const pan = clamp((groveSite.x - x) / 9, -0.75, 0.75)
    for (const [i, hz] of whistles.entries()) {
      const delay = i * groveSite.noteSpacing
      const side = pan + (i - 1) * 0.18
      this.voice(hz, hz * 0.976, 0.061, 1.68, side, delay, false, this.ambience)
      this.voice(hz * 2.01, hz * 1.96, 0.01, 1.08, side, delay, false, this.ambience)
    }
  }
  note() {
    this.voice(660, 659, 0.0288, 2.7, -0.22)
    this.voice(990, 989, 0.0192, 2.8, 0.26, 0.35)
  }
  update(id: number, x: number, s: number, t: number, moving: boolean, end: number) {
    if (!this.context || this.muted) return
    const now = this.context.currentTime,
      inside = passage(id)
    const a = Math.floor(id / 2),
      b = Math.ceil(id / 2),
      f = inside ? smooth(s / 32) : 0
    this.score.update(a, b, f, end)
    if (now >= this.nextWind) {
      this.nextWind = now + 0.2
      const shelter = inside ? smooth(Math.min(s, 32 - s) / 8) : 0
      const cutoff = mix(windCutoff[a], windCutoff[b], f) * (1 - shelter * 0.52)
      this.air.frequency.setTargetAtTime(cutoff, now, 0.45)
      for (const breeze of this.breezes) {
        if (now < breeze.next) continue
        breeze.next = now + 2 + Math.random() * 5
        breeze.gain.setTargetAtTime(0.014 + 0.044 * Math.random() ** 2, now, 0.9 + Math.random())
      }
    }
    if (moving && t > this.nextFoot) {
      this.nextFoot = t + 0.42
      const wet = inWater(id, x, s) || id === 3 || id === 5
      this.voice(wet ? 2100 : 940, 115, 0.204, 0.29, Math.sin(t * 7) * 0.21, 0, true)
      this.voice(wet ? 240 : 106, 45, 0.0444, 0.17)
      if (wet) this.voice(480, 910, 0.0144, 0.19, 0.21, 0.08)
    }
    if (this.moving && !moving && id === 1 && s > 5 && !this.followed) {
      this.followed = true
      this.voice(790, 120, 0.252, 0.31, -0.62, 0.38, true)
      this.voice(830, 110, 0.198, 0.34, -0.46, 0.87, true)
    }
    this.moving = moving
    const call = (hz: number, to: number, gain: number, duration: number, pan: number, delay = 0) =>
      this.voice(hz, to, gain, duration, pan, delay, false, this.ambience)
    if (id === 7 && s > 4 && s < 16 && !this.crossed) {
      this.crossed = true
      call(164, 76, 0.064, 4.2, -0.75, 0.4)
      call(246, 112, 0.031, 3.8, -0.21, 0.7)
      call(85, 41, 0.081, 4.9, 0.72, 2)
    }
    if (t > this.nextCall) {
      this.nextCall = t + 4 + Math.random() * 5
      const side = Math.sin(t * 1.4)
      if (id === 0 || id === 10) {
        for (let j = 0; j < 3; j++) call(1540 + j * 124, 2550 - j * 130, 0.01575, 0.27, side, j * 0.16)
        call(182, 92, 0.03225, 2, -side, 1.05)
      } else if (id === 2 && (moving || Math.hypot(x - embers.x, s - embers.s) > 9)) {
        if (Math.hypot(x - groveSite.x, s - groveSite.s) > 25) {
          for (const [i, hz] of whistles.entries())
            call(hz, hz * 0.976, 0.036, 1.68, side, i * groveSite.noteSpacing)
          call(68, 34, 0.12, 3.1, -side, 1.9)
        }
      } else if (id === 4 || id === 6) {
        for (const [i, n] of [220, 329.63, 493.88, 659.25].entries())
          call(n, n * 1.006, 0.027, 3.6, side, i * 0.37)
      } else if (id === 8) {
        call(311, 155, 0.025, 4.6, side)
        call(158, 206, 0.02, 3.9, -side, 1.6)
      } else if (inside) call(126, 53, 0.066, 3.4, side)
    }
    if (t > this.nextPulse && (id === 8 || id === 6)) {
      this.nextPulse = t + (id === 8 ? 1.49 : 0.37)
      call(85, 36, 0.132, 0.45, -0.1)
      call(65, 37, 0.084, 0.37, 0.15, 0.24)
    }
  }
}
