import { smooth } from './journey.ts'

// Integrate a walk with half-second acceleration and braking ramps. Distance
// drives the foot cycle, so slowing down never makes the legs skate in place.
export function crossing(time: number, speed: number, walking: number, rest: number, offset: number) {
  const cycle = walking + rest
  const elapsed = time + offset
  const laps = Math.floor(elapsed / cycle)
  const t = elapsed - laps * cycle
  const ramp = 0.5
  const span = walking - ramp
  let distance = span
  let pace = 0
  if (t < walking) {
    const edge = Math.min(t, walking - t)
    const k = Math.min(1, edge / ramp)
    pace = smooth(k)
    const integrated = edge < ramp ? ramp * k * k * k * (1 - 0.5 * k) : edge - ramp * 0.5
    distance = t < walking * 0.5 ? integrated : span - integrated
  }
  const graze = smooth((t - walking) / 0.98) * smooth((cycle - t) / 0.78)
  return { distance: speed * (laps * span + distance), pace, graze }
}
