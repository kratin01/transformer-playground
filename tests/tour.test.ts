import { test } from 'node:test'
import assert from 'node:assert/strict'
import { durations, initialTour, OUTPUT, transition, type Tour } from '../src/tour'

function advance(tour: Tour) {
  return transition(tour, { type: 'advance', revision: tour.revision })
}
test('Guided reveals exactly five stages, waits for a choice, then starts over', () => {
  let t = transition(initialTour(true), { type: 'start' })
  assert.equal(t.stage, 0)
  for (const stage of [0, 1, 2, 3]) {
    assert.equal(t.stage, stage)
    assert.ok(t.playing && durations[t.stage] > 0)
    t = advance(t)
  }
  assert.equal(t.stage, OUTPUT)
  assert.equal(t.playing, false)
  assert.equal(advance(t), t)
  const next = transition(t, { type: 'start' })
  assert.equal(next.stage, 0)
  assert.ok(next.playing)
})
test('pause, resume and speed adjustments preserve the current stage', () => {
  let t = advance(transition(initialTour(true), { type: 'start' }))
  const rev = t.revision
  t = transition(t, { type: 'speed', speed: 2 })
  t = transition(t, { type: 'pause' })
  assert.equal(t.speed, 2)
  assert.equal(t.revision, rev)
  assert.equal(advance(t), t)
  assert.equal(t.stage, 1)
  t = advance(transition(t, { type: 'resume' }))
  assert.equal(t.stage, 2)
  assert.equal(t.speed, 2)
})
test('manual navigation pauses and old callbacks cannot skip a stage on replay', () => {
  const t = transition(initialTour(true), { type: 'start' })
  const earlier = { type: 'advance', revision: t.revision } as const
  const inspection = transition(t, { type: 'seek', stage: 3 })
  assert.equal(inspection.stage, 3)
  assert.ok(!inspection.playing)
  const replayed = transition(inspection, { type: 'start' })
  assert.equal(transition(replayed, earlier), replayed)
  assert.equal(replayed.stage, 0)
  assert.equal(transition(replayed, { type: 'seek', stage: 6 }).stage, OUTPUT)
  assert.equal(transition(replayed, { type: 'seek', stage: -1 }).stage, 0)
})
test('Explore remains manual and switching modes cancels playback', () => {
  const explore = initialTour(false)
  assert.equal(explore.stage, 2)
  assert.equal(transition(explore, { type: 'start' }), explore)
  const guided = transition(explore, { type: 'mode', guided: true, ready: true })
  assert.ok(guided.playing)
  const manual = transition(advance(guided), { type: 'mode', guided: false, ready: true })
  assert.equal(manual.stage, 1)
  assert.equal(advance(manual), manual)
  assert.ok(!manual.playing)
  assert.ok(!transition(manual, { type: 'mode', guided: true, ready: false }).playing)
})
