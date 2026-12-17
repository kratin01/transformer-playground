// One causal GPT-2 forward pass, retaining intermediate values for inspection.
// Matrices are int8 per row. Biases, activations, layer norms and positions use fp32.
export const WIDTH = 768,
  HEADS = 12,
  DIM = 64,
  LAYERS = 12,
  LIMIT = 128
type Vector = Float32Array
type Tensor = { offset: number; size: number; rows: number; cols: number }
type Chunk = { file: string; offset: number; size: number }
type Index = { tensors: Record<string, Tensor>; chunks: Chunk[]; bytes: number }
type Kernel = (weights: number, input: number, output: number, cols: number, rows: number) => void
export type Block = {
  input: Vector
  normalized: Vector
  qkv: Vector
  attention: Vector
  mixed: Vector
  projected: Vector
  residual: Vector
  norm2: Vector
  hidden: Vector
  activated: Vector
  update: Vector
  output: Vector
}
export type Position = { id: number; token: Vector; position: Vector; blocks: Block[]; final: Vector }
export type Trace = {
  firstInput: Vector
  readout: Vector
  layerSamples: Vector[]
  segment?: Vector
  maskAt?: number
  layer: number
  head: number
  at: number
  matrix: Vector[]
  // One causal row per head at the inspected position, grouped by layer.
  headRows: Vector[]
  block: Block
  token: Vector
  position: Vector
  final: Vector
}

export function add(a: Vector, b: Vector) {
  const result = new Float32Array(a.length)
  for (let i = 0; i < a.length; i++) result[i] = a[i] + b[i]
  return result
}

export function softmax(x: Vector) {
  let max = -Infinity
  for (const v of x) if (v > max) max = v
  const y = new Float32Array(x.length)
  let sum = 0
  for (let i = 0; i < x.length; i++) sum += y[i] = Math.exp(x[i] - max)
  for (let i = 0; i < x.length; i++) y[i] /= sum
  return y
}

export class PackedModel {
  private x: Int16Array
  private y: Int32Array
  private floats: Record<string, Vector> = {}
  private weights: Record<string, Int8Array> = {}
  private scales: Record<string, Vector> = {}
  private constructor(
    private tensors: Index['tensors'],
    memory: WebAssembly.Memory,
    offset: number,
    private dot?: Kernel,
  ) {
    this.x = new Int16Array(memory.buffer, offset, WIDTH * 4)
    this.y = new Int32Array(memory.buffer, offset + 2 * this.x.length, 50257)
    for (const [name, t] of Object.entries(tensors)) {
      if (t.rows) {
        this.weights[name] = new Int8Array(memory.buffer, t.offset, t.size)
        this.scales[name] = new Float32Array(memory.buffer, t.offset + t.size, t.rows)
      } else this.floats[name] = new Float32Array(memory.buffer, t.offset, t.size)
    }
  }

  static async load(
    read: (path: string, size?: number, received?: (bytes: number) => void) => Promise<ArrayBuffer>,
    progress: (n: number) => void,
  ) {
    const meta: Index = JSON.parse(new TextDecoder().decode(await read('index.json')))
    const scratch = Math.ceil(meta.bytes / 16) * 16
    const memory = new WebAssembly.Memory({ initial: Math.ceil((scratch + 220000) / 65536) })
    let kernel: Kernel | undefined
    const bytes = await read('dot.wasm')
    if (WebAssembly.validate(bytes)) {
      const wasm = await WebAssembly.instantiate(bytes, { env: { memory } })
      kernel = wasm.instance.exports.dot as Kernel
    }
    let loaded = 0
    let lastUpdate = -100
    const active = new Map<number, number>()
    const report = () => {
      const now = performance.now()
      if (now - lastUpdate < 90 && loaded < meta.bytes) return
      lastUpdate = now
      let total = loaded
      for (const n of active.values()) total += n
      progress(Math.min(1, total / meta.bytes))
    }
    const pending = [...meta.chunks]
    async function loadPart() {
      for (let part = pending.shift(); part; part = pending.shift()) {
        const offset = part.offset
        const data = await read(part.file, part.size, (n) => {
          active.set(offset, n)
          report()
        })
        if (data.byteLength !== part.size) throw Error('Incomplete model file. Reload to try again.')
        new Uint8Array(memory.buffer, part.offset, part.size).set(new Uint8Array(data))
        loaded += part.size
        active.delete(offset)
        report()
      }
    }
    await Promise.all(Array.from({ length: 4 }, loadPart))
    return new PackedModel(meta.tensors, memory, scratch, kernel)
  }

  norm(x: Vector, name: string, epsilon = 1e-5) {
    const w = this.floats[name + '.weight'],
      b = this.floats[name + '.bias']
    let mean = 0,
      variance = 0
    for (const v of x) mean += v
    mean /= x.length
    for (const v of x) variance += (v - mean) ** 2
    const inv = 1 / Math.sqrt(variance / x.length + epsilon)
    return x.map((v, i) => (v - mean) * inv * w[i] + b[i])
  }

  linear(input: Vector, name: string) {
    const key = name + '.weight'
    const { offset, rows, cols } = this.tensors[key]
    const scales = this.scales[key],
      bias = this.floats[name + '.bias']
    let max = 0
    for (let i = 0; i < cols; i++) max = Math.max(max, Math.abs(input[i]))
    // 4095 * 127 * 3072 fits a signed int32, even for the widest projection.
    const scale = max / 4095 || 1
    for (let i = 0; i < cols; i++) this.x[i] = Math.round(input[i] / scale)
    if (this.dot) this.dot(offset, this.x.byteOffset, this.y.byteOffset, cols, rows)
    else {
      const w = this.weights[key]
      for (let r = 0; r < rows; r++) {
        let s = 0
        for (let j = 0; j < cols; j++) s += this.x[j] * w[r * cols + j]
        this.y[r] = s
      }
    }
    const out = new Float32Array(rows)
    for (let i = 0; i < rows; i++) out[i] = this.y[i] * scales[i] * scale + (bias ? bias[i] : 0)
    return out
  }

  embed(id: number, at: number, width: number) {
    const token = Float32Array.from(
      this.weights['wte.weight'].subarray(id * width, (id + 1) * width),
      (v) => v * this.scales['wte.weight'][id],
    )
    const position = this.floats['wpe.weight'].slice(at * width, (at + 1) * width)
    return { token, position }
  }
  segment(width: number) {
    return this.floats['bert.embeddings.token_type_embeddings.weight'].slice(0, width)
  }
}

export class Decoder {
  private positions: Position[] = []
  private constructor(private params: PackedModel) {}
  static async load(...args: Parameters<typeof PackedModel.load>) {
    return new Decoder(await PackedModel.load(...args))
  }
  private attend(layer: number, qkv: Vector) {
    const all = this.positions.map((p) => p.blocks[layer].qkv)
    all.push(qkv)
    const attention = new Float32Array(HEADS * all.length),
      mixed = new Float32Array(WIDTH)
    for (let head = 0; head < HEADS; head++) {
      const base = head * DIM,
        scores = new Float32Array(all.length)
      for (let j = 0; j < all.length; j++) {
        let dot = 0
        for (let k = base; k < base + DIM; k++) dot += qkv[k] * all[j][WIDTH + k]
        scores[j] = dot / Math.sqrt(DIM)
      }
      const weights = softmax(scores)
      attention.set(weights, head * all.length)
      for (let j = 0; j < all.length; j++) {
        for (let k = base; k < base + DIM; k++) mixed[k] += weights[j] * all[j][WIDTH * 2 + k]
      }
    }
    return { attention, mixed }
  }

  private forward(id: number) {
    const { token, position } = this.params.embed(id, this.positions.length, WIDTH)
    const blocks: Block[] = []
    let input = add(token, position)
    for (let l = 0; l < LAYERS; l++) {
      const prefix = 'h.' + l + '.'
      const normalized = this.params.norm(input, prefix + 'ln_1')
      const qkv = this.params.linear(normalized, prefix + 'attn.c_attn')
      const { attention, mixed } = this.attend(l, qkv)
      const projected = this.params.linear(mixed, prefix + 'attn.c_proj')
      const residual = add(input, projected)
      const norm2 = this.params.norm(residual, prefix + 'ln_2')
      const hidden = this.params.linear(norm2, prefix + 'mlp.c_fc')
      const activated = hidden.map(
        (v) => 0.5 * v * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (v + 0.044715 * v ** 3))),
      )
      const update = this.params.linear(activated, prefix + 'mlp.c_proj')
      const output = add(residual, update)
      blocks.push({
        input,
        normalized,
        qkv,
        attention,
        mixed,
        projected,
        residual,
        norm2,
        hidden,
        activated,
        update,
        output,
      })
      input = output
    }
    this.positions.push({ id, token, position, blocks, final: this.params.norm(input, 'ln_f') })
  }

  predict(ids: number[], progress?: (n: number) => void) {
    if (!ids.length || ids.length > LIMIT) throw Error('Enter between 1 and ' + LIMIT + ' tokens.')
    // Reuse every position whose causal prefix is unchanged, including on undo.
    let i = 0
    while (i < ids.length && this.positions[i]?.id === ids[i]) i++
    this.positions.length = i
    for (; i < ids.length; i++) {
      this.forward(ids[i])
      progress?.(i + 1)
    }
    return this.params.linear(this.positions.at(-1)!.final, 'wte')
  }

  inspect(layer: number, head: number, at: number): Trace {
    const { token, position, blocks, final } = this.positions[at]
    const matrix = this.positions.map(({ blocks }, i) => {
      const row = blocks[layer].attention
      return row.slice(head * (i + 1), (head + 1) * (i + 1))
    })
    const headRows = blocks.map((b) => b.attention)
    return {
      layer,
      head,
      at,
      token,
      position,
      block: blocks[layer],
      matrix,
      headRows,
      final,
      firstInput: blocks[0].input,
      readout: this.positions.at(-1)!.final,
      layerSamples: blocks.map((b) => b.output.slice(0, 96)),
    }
  }
}
