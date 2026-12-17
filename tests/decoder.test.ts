import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Decoder, LIMIT, softmax } from '../src/model/decoder'
import { Tokenizer } from '../src/model/tokenizer'
import { defaults, distribution, pick, rank } from '../src/model/distribution'
import { compareHeads, lionPrompts, noun, pronoun } from '../src/model/comparison'
import { question, subject } from '../src/journey'

const read = async (name: string) => new Uint8Array(await readFile('public/model/' + name)).buffer
const tokenizer = new Tokenizer(JSON.parse(new TextDecoder().decode(await read('tokenizer.json'))))
const engine = await Decoder.load(read, () => {})
const prompt = 'A small robot walked into the'
const ids = tokenizer.encode(prompt)
const sum = (row: Float32Array) => row.reduce((a, b) => a + b, 0)
const close = (actual: number, expected: number, tol = 1e-5) =>
  assert.ok(Math.abs(actual - expected) < tol, actual + ' vs ' + expected)

test('Journey follows the pronoun while the last position makes the prediction', () => {
  const input = tokenizer.encode(lionPrompts[0])
  const words = input.map((i) => tokenizer.labels[i])
  engine.predict(input)
  const focus = subject(words)
  assert.equal(focus, pronoun)
  const trace = engine.inspect(11, 11, focus)
  const probe = question(trace, words)
  assert.equal(words[probe.target].trim(), 'swim')
  assert.equal(probe.allowed, false)
  assert.deepEqual(trace.firstInput, engine.inspect(0, 0, focus).block.input)
  assert.deepEqual(trace.readout, engine.inspect(0, 0, input.length - 1).final)
  assert.equal(trace.layerSamples.length, 12)
  trace.layerSamples.forEach((sample, i) =>
    assert.deepEqual(sample, engine.inspect(i, 0, focus).block.output.slice(0, 96)),
  )
  const best = compareHeads(trace, noun).ranked[0]
  assert.ok(best.weight > trace.matrix[pronoun][noun])
  assert.equal(best.weight, engine.inspect(best.layer, best.head, focus).matrix[pronoun][noun])
})

test('GPT-2 BPE IDs and byte-level round trips', () => {
  assert.deepEqual(ids, [32, 1402, 9379, 6807, 656, 262])
  assert.deepEqual(tokenizer.encode('Hello, world!'), [15496, 11, 995, 0])
  for (const s of [
    '   spaces and  tabs\t',
    'हैलो 🌍\n你好',
    'café 👋🏽',
    '\n\nA',
    'My cat’s name is…',
    'constructor',
  ]) {
    assert.equal(tokenizer.decode(tokenizer.encode(s)), s)
  }
})
test('quantized logits stay close to reference FP32 predictions for the demo', () => {
  const logits = engine.predict(ids)
  assert.equal(logits.length, 50257)
  assert.ok(logits.every(Number.isFinite))
  assert.equal(rank(logits)[0], 2119)
  assert.equal(tokenizer.labels[2119], ' room')
  const p = softmax(logits)
  close(sum(p), 1)
  // Independently calculated with the uncompressed checkpoint and PyTorch.
  close(p[2119], 0.1091, 0.025)
  close(p[2607], 0.0489, 0.015)
})
test('all 144 attention heads are causal and normalized', () => {
  engine.predict(ids)
  for (let layer = 0; layer < 12; layer++)
    for (let head = 0; head < 12; head++) {
      const { matrix } = engine.inspect(layer, head, 0)
      matrix.forEach((row, i) => {
        assert.equal(row.length, i + 1)
        close(sum(row), 1)
        assert.ok(row.every((x) => x >= 0 && x <= 1))
      })
    }
})
test('compare reads the same it → lion weights as all 144 individual attention matrices', () => {
  const input = tokenizer.encode('the lion never cross the river beacuse it cannot swim')
  assert.deepEqual(
    input.slice(6, 10).map((id) => tokenizer.labels[id]),
    [' be', 'ac', 'use', ' it'],
  )
  engine.predict(input)
  const trace = engine.inspect(11, 11, 9)
  const stats = compareHeads(trace, 1)
  assert.equal(stats.cells.length, 144)
  for (const c of stats.cells) assert.equal(c.weight, engine.inspect(c.layer, c.head, 9).matrix[9][1])
  close(trace.matrix[9][1], 0.094932, 0.00001)
  close(stats.ranked[0].weight, 0.205984)
  close(stats.mean, 0.029485)
  assert.equal(stats.count, 0)
  assert.throws(() => compareHeads(trace, 10), RangeError)
  const first = compareHeads(engine.inspect(0, 0, 0), 0)
  assert.equal(first.mean, 1)
  assert.equal(first.count, 144)
})
test('the lion demo changes the ending and next prediction, preserving every attention weight at it', async () => {
  const [a, b] = lionPrompts.map((s) => tokenizer.encode(s))
  assert.deepEqual(a.slice(0, pronoun + 1), b.slice(0, pronoun + 1))
  assert.equal(tokenizer.labels[a[pronoun]], ' it')
  assert.equal(tokenizer.labels[a[noun]], ' lion')
  const logits = engine.predict(a)
  const trace = engine.inspect(11, 11, pronoun)
  const result = compareHeads(trace, noun)
  assert.equal(result.count, 3)
  close(result.ranked[0].weight, 0.73046)
  assert.deepEqual([result.ranked[0].layer, result.ranked[0].head], [4, 3])
  // Recompute the prefix independently to avoid relying on cache reuse.
  engine.predict([0])
  assert.notDeepEqual(engine.predict(b), logits)
  const other = engine.inspect(11, 11, pronoun)
  assert.deepEqual(trace.headRows, other.headRows)
  assert.notDeepEqual(trace.matrix.at(-1), other.matrix.at(-1))
})
test('visible values match QK softmax, value mixing, residuals and adjacent layers', () => {
  engine.predict(ids)
  const l = 3,
    h = 2,
    i = ids.length - 1
  const tr = engine.inspect(l, h, i)
  const keys = ids.map((_, j) => engine.inspect(l, h, j).block.qkv)
  const scores = Float32Array.from(keys, (k) => {
    let s = 0
    for (let d = h * 64; d < (h + 1) * 64; d++) s += tr.block.qkv[d] * k[768 + d]
    return s / 8
  })
  const w = softmax(scores)
  w.forEach((v, j) => close(v, tr.matrix[i][j]))
  close(
    tr.block.mixed[h * 64],
    keys.reduce((s, k, j) => s + k[1536 + h * 64] * w[j], 0),
  )
  close(tr.block.residual[11] + tr.block.update[11], tr.block.output[11])
  assert.deepEqual(tr.block.output, engine.inspect(l + 1, h, i).block.input)
  close(tr.token[4] + tr.position[4], engine.inspect(0, h, i).block.input[4])
})
test('append, undo and branch reuse only identical prefixes', () => {
  const before = engine.predict(ids)
  const visited: number[] = []
  const a = engine.predict([...ids, 2119], (n) => visited.push(n))
  assert.deepEqual(visited, [ids.length + 1])
  assert.deepEqual(engine.predict(ids), before)
  const b = engine.predict([...ids, 2607])
  assert.notEqual(rank(a)[0], rank(b)[0])
  engine.predict([0])
  assert.deepEqual(engine.predict([...ids, 2607]), b)
})
test('invalid lengths leave the cache intact', () => {
  const logits = engine.predict(ids)
  assert.throws(() => engine.predict([]))
  assert.throws(() => engine.predict(new Array(LIMIT + 1).fill(0)))
  assert.deepEqual(engine.predict(ids), logits)
})
test('stable temperature, Top-K, nucleus sampling and greedy selection', () => {
  const x = new Float32Array([1000, 999, 1001])
  const r = rank(x)
  const base = distribution(x, r, defaults)
  assert.deepEqual(
    base.map((c) => c.id),
    [2, 0, 1],
  )
  close(
    base.reduce((s, c) => s + c.p, 0),
    1,
  )
  assert.ok(distribution(x, r, { ...defaults, temperature: 0.5 })[0].p > base[0].p)
  const two = distribution(x, r, { ...defaults, topK: 2 })
  close(two[0].p + two[1].p, 1)
  assert.equal(distribution(x, r, { ...defaults, topP: 0.6 }).length, 1)
  assert.equal(distribution(x, r, { ...defaults, topP: 0.8 }).length, 2)
  assert.equal(pick(two, 'greedy', 0.99).id, 2)
  assert.equal(pick(two, 'sample', 0.99).id, 0)
})
