// Convert the pinned safetensors checkpoint into row-major, per-output int8 matrices.
// No Python, model runtime or Hugging Face credentials required.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import wabt from 'wabt'

const cache = process.argv[2] || '.cache'
const out = 'public/model'
await mkdir(cache, { recursive: true })
await mkdir(out, { recursive: true })
const source =
  'https://huggingface.co/openai-community/gpt2/resolve/607a30d783dfa663caf39e06633721c8d4cfcd7e/'
const sha = (data) => createHash('sha256').update(data).digest('hex')

async function checkpoint(name, hash) {
  const path = join(cache, name)
  let bytes
  try {
    bytes = await readFile(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    console.log('Downloading', name)
    const r = await fetch(source + name)
    if (!r.ok) throw Error('Download failed: ' + r.status)
    bytes = Buffer.from(await r.arrayBuffer())
    if (sha(bytes) === hash) await writeFile(path, bytes)
  }
  if (sha(bytes) !== hash) throw Error('Unexpected SHA-256 for ' + path)
  return bytes
}
const tokenizer = await checkpoint(
  'tokenizer.json',
  '8414cab924d8b9b33013f0d221c5862f365ee9be39c5c2bfae8a5a9e970478a6',
)
await writeFile(join(out, 'tokenizer.json'), tokenizer)
const weights = await checkpoint(
  'model.safetensors',
  '248dfc3911869ec493c76e65bf2fcf7f615828b0254c12b473182f0f81d3a707',
)
const start = Number(weights.readBigUInt64LE()) + 8
const header = JSON.parse(weights.toString('utf8', 8, start))
// Align tensor data from older safetensors files with an unpadded header.
weights.copy(weights, 0, start)
const packed = Buffer.alloc(132 * 1024 * 1024)
const tensors = {}
let offset = 0
for (const [name, t] of Object.entries(header)) {
  // The causal mask is implicit in the incremental decoder.
  if (name === '__metadata__' || name.endsWith('.attn.bias')) continue
  if (t.dtype !== 'F32') throw Error('Unsupported tensor ' + name)
  const [a, b] = t.shape
  const src = new Float32Array(weights.buffer, weights.byteOffset + t.data_offsets[0], a * (b || 1))
  if (!b || name === 'wpe.weight') {
    tensors[name] = { offset, size: src.length }
    new Float32Array(packed.buffer, offset, src.length).set(src)
    offset += src.byteLength
    continue
  }
  // The original GPT-2 Conv1D layers store weights as [input, output].
  const transpose = name !== 'wte.weight'
  const [rows, cols] = transpose ? [b, a] : [a, b]
  tensors[name] = { offset, size: rows * cols, rows, cols }
  const values = new Int8Array(packed.buffer, offset, rows * cols)
  offset += values.byteLength
  const scales = new Float32Array(packed.buffer, offset, rows)
  offset += scales.byteLength
  for (let row = 0; row < rows; row++) {
    const base = transpose ? row : row * cols
    const step = transpose ? rows : 1
    let max = 0
    for (let j = 0; j < cols; j++) max = Math.max(max, Math.abs(src[base + j * step]))
    scales[row] = max / 127 || 1
    for (let j = 0; j < cols; j++)
      values[row * cols + j] = Math.round(src[base + j * step] / scales[row])
  }
}
const chunks = []
// Keep retries cheap on connections that frequently drop large files.
const chunkSize = 1024 * 1024
for (let i = 0; i < offset; i += chunkSize) {
  const data = packed.subarray(i, Math.min(i + chunkSize, offset))
  const file = sha(data).slice(0, 16) + '.bin'
  await writeFile(join(out, file), data)
  chunks.push({ file, offset: i, size: data.length })
}
const compiler = await wabt()
const kernel = compiler.parseWat('dot.wat', await readFile('scripts/dot.wat', 'utf8'), { simd: true })
kernel.validate()
await writeFile(join(out, 'dot.wasm'), kernel.toBinary({}).buffer)
await writeFile(join(out, 'index.json'), JSON.stringify({ tensors, chunks, bytes: offset }))
console.log('Prepared GPT-2 Small:', offset, 'bytes,', chunks.length, 'chunks')
