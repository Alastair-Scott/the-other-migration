import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crossing } from '../src/gait.ts'

test('foot cadence tracks distance through acceleration, braking and the cycle boundary', () => {
  const speed = 1.2
  const walk = (t: number) => crossing(t, speed, 8, 4, 0)
  const dt = 0.0001
  for (const t of [0, 0.19, 0.5, 4, 7.5, 7.81, 8, 12, 12.1]) {
    const velocity = (walk(t + dt).distance - walk(t - dt).distance) / (2 * dt)
    assert.ok(Math.abs(velocity - speed * walk(t).pace) < 0.000001)
  }
  assert.equal(walk(12).distance, 7.5 * speed)
})

test('one animal can graze without drifting while another walks past', () => {
  const resting = crossing(9, 1, 8, 4, 0)
  assert.equal(resting.graze, 1)
  assert.equal(resting.pace, 0)
  assert.equal(resting.distance, crossing(11, 1, 8, 4, 0).distance)
  const passing = crossing(9, 1, 8, 4, 5)
  assert.equal(passing.pace, 1)
  assert.equal(passing.graze, 0)
})
