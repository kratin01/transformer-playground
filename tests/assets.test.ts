import test from 'node:test'
import assert from 'node:assert/strict'
import { readAsset } from '../src/model/assets'
import { createHash } from 'node:crypto'

test('The model loader retries truncated and corrupted pieces, then accepts only the original bytes', async () => {
  const data = new Uint8Array([5, 7, 0, 9])
  const name = createHash('sha256').update(data).digest('hex').slice(0, 16) + '.bin'
  const replies = [data.slice(0, 2), new Uint8Array(4), data]
  let retries = 0
  const progress: number[] = []
  const received = await readAsset(
    new URL('https://example.org/playground/model/' + name),
    4,
    (n) => progress.push(n),
    () => retries++,
    async () => new Response(replies.shift()),
  )
  assert.equal(retries, 2)
  assert.deepEqual(new Uint8Array(received), data)
  assert.equal(progress.at(-1), 4)
})
test('Retry a failed model manifest fetch without discarding other downloads', async () => {
  let attempts = 0
  const data = await readAsset(
    new URL('https://example.org/playground/model/index.json'),
    undefined,
    undefined,
    undefined,
    async () => {
      if (++attempts === 1) throw Error('interrupted')
      return new Response('{"ok":true}')
    },
  )
  assert.equal(attempts, 2)
  assert.equal(new TextDecoder().decode(data), '{"ok":true}')
})
