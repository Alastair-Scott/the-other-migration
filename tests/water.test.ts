import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bankRadius, inWater, ponds } from '../src/biomes.ts'
import { gates, gateAt, ground } from '../src/journey.ts'

test('wading follows the irregular bank without a step in camera height', () => {
  for (const [key, pond] of Object.entries(ponds)) {
    if (!pond) continue
    const id = Number(key)
    for (let i = 0; i < 160; i++) {
      const a = (i * Math.PI) / 80
      const radius = bankRadius(pond, a)
      const point = (d: number) =>
        [pond.x + (radius + d) * Math.cos(a), pond.s + (radius + d) * Math.sin(a)] as const
      assert.ok(inWater(id, ...point(-0.05)))
      assert.ok(!inWater(id, ...point(0.05)))
      assert.ok(ground(id, ...point(-1)) < 0)
      assert.ok(ground(id, ...point(1)) > 0)
      assert.ok(Math.abs(ground(id, ...point(-0.05)) - ground(id, ...point(0.05))) < 0.02)
    }
    for (const dir of gates(id)) assert.ok(!inWater(id, 0, gateAt(id, dir)))
  }
})

test('the last walk returns to the original shoreline', () => {
  for (let s = 30; s < 52; s += 0.1) {
    assert.equal(inWater(0, -11, s), inWater(10, -11, s))
  }
  assert.ok(inWater(10, -11, 38))
})
