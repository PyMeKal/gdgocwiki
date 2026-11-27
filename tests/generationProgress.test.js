import assert from 'node:assert/strict'
import test from 'node:test'
import { getGenerationProgress } from '../src/utils/generationProgress.js'

test('estimated generation progress advances over 20 seconds but never completes a pending job', () => {
  assert.deepEqual(getGenerationProgress(0), { percent: 0, topicConnected: false, waiting: false })
  assert.deepEqual(getGenerationProgress(10_000), { percent: 47.5, topicConnected: true, waiting: false })
  assert.deepEqual(getGenerationProgress(20_000), { percent: 95, topicConnected: true, waiting: true })
  assert.deepEqual(getGenerationProgress(60_000), getGenerationProgress(20_000))
  let previous = 0
  for (let elapsed = 0; elapsed <= 20_000; elapsed += 100) {
    const progress = getGenerationProgress(elapsed)
    assert.ok(progress.percent >= previous && progress.percent < 100)
    assert.equal(progress.topicConnected, elapsed >= 10_000)
    previous = progress.percent
  }
})
