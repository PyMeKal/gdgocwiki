import assert from 'node:assert/strict'
import test from 'node:test'
import { getGenerationProgress } from '../src/utils/generationProgress.js'

test('estimated progress updates every 30 seconds and waits after two minutes without completing a pending job', () => {
  assert.deepEqual(getGenerationProgress(0), { percent: 0, topicConnected: false, waiting: false })
  assert.deepEqual(getGenerationProgress(-1), getGenerationProgress(0))
  assert.deepEqual(getGenerationProgress(29_999), getGenerationProgress(0))
  assert.deepEqual(getGenerationProgress(30_000), { percent: 23.75, topicConnected: true, waiting: false })
  assert.deepEqual(getGenerationProgress(60_000), { percent: 47.5, topicConnected: true, waiting: false })
  assert.deepEqual(getGenerationProgress(90_000), { percent: 71.25, topicConnected: true, waiting: false })
  assert.equal(getGenerationProgress(119_999).waiting, false)
  assert.deepEqual(getGenerationProgress(120_000), { percent: 95, topicConnected: true, waiting: true })
  assert.deepEqual(getGenerationProgress(180_000), getGenerationProgress(120_000))
})
