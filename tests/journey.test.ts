import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  type Position,
  passageWidth,
  shoulder,
  gates,
  gateAt,
  lengthOf,
  step,
  through,
  trail,
} from '../src/journey.ts'

test('the entire migration is walkable in both directions without a position or heading jump', () => {
  let p: Position = { id: 0, x: 0, s: 0, yaw: 0.3 }
  for (const dir of [1, -1]) {
    const seen = [p.id]
    for (let i = 0; i < 30000; i++) {
      if (!gates(p.id).includes(dir)) break
      const before = p,
        ds = dir * 0.07
      p = step(before, trail(p.id, p.s + ds) - p.x, ds)
      if (before.id === p.id) continue
      assert.equal(p.id, before.id + dir)
      assert.equal(p.yaw, before.yaw)
      const offset = dir === 1 ? p.s : lengthOf(p.id) - p.s
      assert.ok(offset >= 0 && offset <= 0.071)
      seen.push(p.id)
    }
    assert.deepEqual(
      seen,
      Array.from({ length: 11 }, (_, i) => (dir === 1 ? i : 10 - i)),
    )
  }
})

test('walking around either pillar stays in the same world, even across the gate plane', () => {
  for (let id = 0; id <= 10; id += 2)
    for (const dir of gates(id))
      for (const side of [-1, 1]) {
        let p = { id, s: gateAt(id, dir) - dir * 3, x: 0, yaw: 0 }
        for (let i = 0; i < 100; i++) p = step(p, side * 0.065, 0)
        for (let i = 0; i < 100; i++) p = step(p, 0, dir * 0.06)
        for (let i = 0; i < 100; i++) p = step(p, -side * 0.065, 0)
        assert.equal(p.id, id)
        assert.ok(Math.abs(p.x) < 0.001)
        assert.ok(Math.abs(p.s - gateAt(id, dir) - dir * 3) < 0.001)
      }
})

test('the portal camera and crossing agree from the front and back of the same arch', () => {
  for (const reverse of [false, true]) {
    const ds = reverse ? -0.08 : 0.08
    const p = { id: 2, x: 0.66, s: lengthOf(2) - ds / 2, yaw: reverse ? Math.PI : 0 }
    const q = step(p, 0, ds)
    assert.deepEqual(q, through({ ...p, s: p.s + ds }, 1, reverse))
    assert.ok(q.s > 0)
    assert.ok(Math.cos(q.yaw) > 0.99)
  }
})

test('walking against either wall follows the changing width all the way out of each bend', () => {
  for (let id = 1; id < 10; id += 2)
    for (const side of [-1, 1])
      for (const dir of [-1, 1]) {
        let p: Position = { id, x: 0, s: dir === 1 ? 0.1 : lengthOf(id) - 0.1, yaw: 0 }
        for (let i = 0; i < 600 && p.id === id; i++) {
          p = step(p, 0.048 * side, 0.062 * dir)
          if (p.id === id) {
            const gap = passageWidth(id, p.s) - Math.abs(p.x - trail(id, p.s))
            assert.ok(gap >= shoulder - 0.00001)
          }
        }
        assert.equal(p.id, id + dir)
      }
})
