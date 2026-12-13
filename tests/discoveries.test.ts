import { test } from 'node:test'
import assert from 'node:assert/strict'
import { discovery, finds, sites } from '../src/field.ts'
import { trail } from '../src/journey.ts'

test('optional encounters have distinct journal entries and honour their stillness cues', () => {
  const entries = new Set<number>()
  for (const site of sites) {
    const spot = { ...site, yaw: 0 }
    if (site.wait > 0) assert.equal(discovery(spot, site.wait - 0.01), -1, site.kind)
    const entry = discovery(spot, site.wait)
    assert.deepEqual(finds[entry], site.entry)
    entries.add(entry)
    // Staying on the migration trail should leave these for explorers.
    for (let s = site.s - 5; s <= site.s + 5; s += 0.25)
      assert.notEqual(discovery({ ...spot, s, x: trail(site.id, s) }, 10), entry, site.kind)
  }
  assert.equal(entries.size, sites.length)
})
