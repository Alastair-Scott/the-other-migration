import * as T from 'three'
import { animal } from './animal'

// The calf and its reflection use the same pivots as the adult. Keep a
// matching tip transform for the thread of light between the two trunks.
export function elephant(young = false, night = false) {
  const { mesh: model, motion, gesture, clock } = animal(young ? 'elephantCalf' : 'elephant', false)
  if (night) model.material.color.setRGB(0.39, 0.52, 0.94)
  const trunk = new T.Object3D()
  trunk.position.set(2.29, 2.1, 0)
  model.add(trunk)
  function pose(t: number, lift: number) {
    clock.value = t
    const phase = young ? t * 1.32 + 2.4 : t
    const breath = Math.sin(phase * 1.28 + 0.28 * Math.sin(phase * 0.64))
    const beat = phase + 0.43 * Math.sin(0.69 * phase)
    const fan = Math.max(0, Math.cos(beat * 1.16)) ** 5
    const shake = Math.sin(beat * 8) * Math.max(0, Math.cos(beat * 0.91)) ** 9
    const sniff = Math.max(0, Math.sin(0.72 * phase + 0.5 * Math.cos(phase * 0.39))) ** 4
    const dip =
      0.08 + 0.041 * breath + (0.26 * sniff + 0.049 * Math.sin(phase * 2.29)) * (1 - lift) + lift * 1.62
    const turn =
      (0.11 * Math.sin(phase * 0.92) + 0.06 * Math.sin(phase * 1.77) + 0.18 * sniff) * (1 - 0.84 * lift)
    motion.set(0, 0, dip, turn)
    gesture.set(
      0.14 * Math.sin(phase * 1.63),
      0.04 * breath + 0.34 * fan + 0.11 * shake + 0.16 * lift,
      0.61 * breath,
      0,
    )
    trunk.rotation.set(0, -turn, dip, 'YXZ')
  }
  return { model, pose, trunk }
}
