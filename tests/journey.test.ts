import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chapters,
  initialMode,
  windowIndices,
  nextProbe,
  subject,
  intensity,
  short,
  layerLabels,
} from '../src/journey'
import { LIMIT } from '../src/model/decoder'
test('The new map keeps both older modes and the original comparison link', () => {
  assert.equal(initialMode(''), 'journey')
  assert.equal(initialMode('?model=bert'), 'journey')
  assert.equal(initialMode('?example=lion'), 'explore')
  assert.equal(initialMode('?mode=journey&example=lion'), 'journey')
  assert.equal(initialMode('?mode=guided'), 'guided')
  assert.equal(initialMode('?mode=explore'), 'explore')
  assert.equal(chapters.length, 8)
})
test('The diagram includes the selected position and its clue at both length limits', () => {
  for (const n of [1, 2, 6, 7, 8, 12, LIMIT]) {
    for (let at = 0; at < n; at++) {
      for (const target of [0, at, n - 1]) {
        const view = windowIndices(n, at, target)
        assert.equal(view.length, Math.min(n, 7))
        assert.ok(view.includes(at) && view.includes(target))
        assert.ok(view.every((i, j) => i >= 0 && i < n && (j === 0 || view[j - 1] < i)))
      }
    }
  }
  const view = windowIndices(12, 7, 0, 7, [1, 5, 10])
  for (const i of [0, 1, 5, 7, 10]) assert.ok(view.includes(i))
  assert.deepEqual(windowIndices(0, 0, 0), [])
})
test('Quiz covers a lone token, punctuation, Unicode and a final position', () => {
  assert.equal(subject(['A', ' small', ' robot', ' walked', ' into', ' the']), 2)
  assert.equal(nextProbe(0, ['Hello'], false), 0)
  assert.equal(nextProbe(0, ['I', ' love', ' दिल्ली', '.'], false), 2)
  assert.equal(nextProbe(2, ['a', 'b', 'c'], false), 1)
  assert.equal(nextProbe(1, ['[CLS]', '[MASK]', '[SEP]'], true), 1)
  assert.equal(short(' robot'), 'robot')
  assert.equal(short('🚀🚀🚀', 2), '🚀…')
})
test('Each model has the correct layer order and finite brightness bands', () => {
  assert.deepEqual(layerLabels(false), ['Normalize', 'Attention + add', 'Normalize', 'Refine + add'])
  assert.deepEqual(layerLabels(true), ['Attention', 'Add + normalize', 'Refine', 'Add + normalize'])
  assert.equal(intensity(0, 0), 0)
  assert.equal(intensity(-1, 1), 5)
  assert.equal(intensity(0.5, 1), intensity(-0.5, 1))
})
