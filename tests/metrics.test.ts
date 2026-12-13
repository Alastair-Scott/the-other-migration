import { test } from 'node:test'
import assert from 'node:assert/strict'
import { segments, shot, summarize } from '../src/metrics.ts'
import { isSoftwareRenderer, Pacer } from '../src/quality.ts'
import { trail } from '../src/journey.ts'

test('renderer warnings recognise software adapters without guessing from a generic GPU name', () => {
  for (const device of [
    'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'D3D11 WARP',
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
    'llvmpipe (LLVM 17.0.6, 256 bits)',
    'Apple Software Renderer',
  ])
    assert.equal(isSoftwareRenderer(device), true, device)
  assert.equal(isSoftwareRenderer('WebGPU adapter', true), true)
  for (const device of ['AMD Radeon RX 7900 XTX', 'Apple M1', 'Intel UHD Graphics', 'WebKit WebGL', ''])
    assert.equal(isSoftwareRenderer(device), false, device)
})

test('each benchmark crossing samples both landscapes and follows the bend', () => {
  for (let i = 1; i < segments.length; i += 2) {
    const ids = new Set<number>()
    for (let frame = 0; frame <= 120; frame++) {
      const { id, x, s } = shot(i, frame / 120).position
      ids.add(id)
      assert.equal(x, trail(id, s))
    }
    assert.deepEqual([...ids], [i - 1, i, i + 1])
  }
})

test('FPS is frame count over elapsed time and the low uses the slowest one percent', () => {
  const frames = Array.from({ length: 200 }, (_, i) => ({
    ms: [40, 60][i] ?? 10,
    cpu: 3,
    calls: 15,
    triangles: 500,
  }))
  const result = summarize(frames)
  assert.equal(result.fps, 96.15)
  assert.equal(result.low, 20)
  assert.equal(result.worstMs, 60)
  assert.equal(result.gpuMs, null)
})

test('non-divisible caps keep phase and a slower display never skips every other frame', () => {
  for (const [refresh, cap] of [
    [144, 60],
    [144, 144],
    [120, 90],
    [60, 144],
    [240, 0],
  ]) {
    const clock = new Pacer()
    let count = 0
    for (let i = 0; i < refresh * 3; i++) {
      if (clock.ready((i * 1000) / refresh, cap)) count++
    }
    assert.equal(count, Math.min(refresh, cap || Infinity) * 3)
  }
})
