import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Bert } from '../src/model/bert'
import { WordPiece, MASK, bertExamples, fillBlank } from '../src/model/wordpiece'
import { softmax } from '../src/model/decoder'
import { compareHeads, selectedKey } from '../src/model/comparison'
import { question } from '../src/journey'

const read = async (name: string) =>
  new Uint8Array(await readFile('public/' + (name === 'dot.wasm' ? 'model/' : 'bert/') + name)).buffer
const tokenizer = new WordPiece(new TextDecoder().decode(await read('vocab.txt')))
const engine = await Bert.load(read, () => {})
const predict = (s: string) => softmax(engine.predict(tokenizer.encode(s)))
const best = (p: Float32Array) => tokenizer.labels[p.indexOf(Math.max(...p))]

test('Journey keeps the blank as the output even when following another piece', () => {
  for (const [i, example] of bertExamples.slice(0, 2).entries()) {
    const input = tokenizer.encode(example)
    engine.predict(input)
    const words = input.map((id) => tokenizer.labels[id])
    const mask = engine.inspect(0, 0, input.indexOf(MASK))
    const probe = question(mask, words)
    assert.equal(words[probe.target], i ? 'ringing' : 'barking')
    assert.equal(probe.allowed, true)
    const trace = engine.inspect(3, 7, probe.target)
    assert.deepEqual(trace.readout, mask.final)
    assert.deepEqual(trace.firstInput, engine.inspect(0, 0, probe.target).block.input)
    assert.equal(trace.layerSamples.length, 4)
    trace.layerSamples.forEach((sample, l) =>
      assert.deepEqual(sample, engine.inspect(l, 0, probe.target).block.output.slice(0, 96)),
    )
  }
})

test('BERT lowercases, splits words, handles accents and finds exactly one blank', () => {
  assert.deepEqual(
    tokenizer.encode('The capital of FRANCE is ___.'),
    [101, 1996, 3007, 1997, 2605, 2003, 103, 1012, 102],
  )
  assert.deepEqual(
    tokenizer.encode('THÉ Capital of France is [MASK].'),
    tokenizer.encode('The capital of France is ___.'),
  )
  assert.deepEqual(
    tokenizer.encode('shines ___!').map((id) => tokenizer.labels[id]),
    ['[CLS]', 'shine', '##s', '[MASK]', '!', '[SEP]'],
  )
  assert.throws(() => tokenizer.encode('no blank'))
  assert.throws(() => tokenizer.encode('a [MASK] and ___'))
  assert.throws(() => tokenizer.encode('the '.repeat(126) + '___'))
  assert.equal(tokenizer.encode('the '.repeat(125) + '___').length, 128)
  assert.equal(fillBlank('The ___ ran.', 'dog'), 'The dog ran.')
  assert.equal(fillBlank('shine[MASK]!', '##s'), 'shines!')
  for (const text of bertExamples)
    assert.equal(tokenizer.encode(text).filter((id) => id === MASK).length, 1)
})

test('BERT output is close to an independent full precision PyTorch forward pass', () => {
  const p = predict('The capital of France is ___.')
  assert.equal(p.length, 30522)
  assert.equal(best(p), 'paris')
  assert.ok(Math.abs(Math.max(...p) - 0.15568) < 0.01)
  assert.ok(Math.abs(p.reduce((x, y) => x + y, 0) - 1) < 1e-5)
  assert.equal(engine.inspect(0, 0, 6).maskAt, 6)
})

test('later clues change the blank and all 32 heads see both sides', () => {
  assert.equal(best(predict(bertExamples[0])), 'dog')
  const trace = engine.inspect(0, 0, 2)
  const pair = compareHeads(trace, 4)
  assert.equal(selectedKey(trace.matrix[2], 4), 4)
  assert.equal(selectedKey(engine.inspect(3, 7, 2).matrix[2], 7), 7)
  assert.equal(pair.cells.length, 32)
  assert.equal(trace.token.length, 512)
  assert.equal(trace.segment?.length, 512)
  assert.equal(trace.block.hidden.length, 2048)
  for (const cell of pair.cells) {
    const matrix = engine.inspect(cell.layer, cell.head, 2).matrix
    assert.equal(matrix[2][4], cell.weight)
    for (const row of matrix) {
      assert.equal(row.length, 8)
      assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-5)
    }
  }
  assert.ok(pair.mean > 0)
  assert.equal(best(predict(bertExamples[1])), 'phone')
  assert.notDeepEqual(engine.inspect(0, 0, 2).headRows, trace.headRows)
})
