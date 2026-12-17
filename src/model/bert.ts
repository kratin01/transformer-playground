import { add, PackedModel, softmax, LIMIT, type Block, type Position, type Trace } from './decoder'
import { MASK } from './wordpiece'
const WIDTH = 512,
  HEADS = 8,
  DIM = 64,
  LAYERS = 4
// BERT uses the erf form of GELU. Approximate erf to within about 1.5e-7.
function gelu(v: number) {
  const x = Math.abs(v) * Math.SQRT1_2,
    t = 1 / (1 + 0.3275911 * x)
  const erf =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x)
  return 0.5 * v * (1 + Math.sign(v) * erf)
}
export class Bert {
  private positions: Position[] = []
  private maskAt = 0
  private segment: Float32Array
  private constructor(private p: PackedModel) {
    this.segment = p.segment(WIDTH)
  }
  static async load(...args: Parameters<typeof PackedModel.load>) {
    return new Bert(await PackedModel.load(...args))
  }
  predict(ids: number[]) {
    if (ids.length > LIMIT || ids.filter((id) => id === MASK).length !== 1)
      throw Error('Use one blank and a shorter sentence.')
    const p = this.p,
      n = ids.length
    this.maskAt = ids.indexOf(MASK)
    this.positions = ids.map((id, i) => {
      const { token, position } = p.embed(id, i, WIDTH)
      const initial = p.norm(add(add(token, this.segment), position), 'bert.embeddings.LayerNorm', 1e-12)
      return { id, token, position, blocks: [], final: initial }
    })
    // Every query sees all positions. Finish an entire layer before moving to the next.
    for (let layer = 0; layer < LAYERS; layer++) {
      const base = 'bert.encoder.layer.' + layer + '.'
      const all = this.positions.map(({ final }) => {
        const qkv = new Float32Array(WIDTH * 3)
        ;['query', 'key', 'value'].forEach((name, i) =>
          qkv.set(p.linear(final, base + 'attention.self.' + name), i * WIDTH),
        )
        return qkv
      })
      this.positions.forEach((pos, i) => {
        const input = pos.final,
          qkv = all[i]
        const attention = new Float32Array(HEADS * n),
          mixed = new Float32Array(WIDTH)
        for (let head = 0; head < HEADS; head++) {
          const start = head * DIM,
            scores = new Float32Array(n)
          for (let j = 0; j < n; j++) {
            let score = 0
            for (let k = start; k < start + DIM; k++) score += qkv[k] * all[j][WIDTH + k]
            scores[j] = score / Math.sqrt(DIM)
          }
          const weights = softmax(scores)
          attention.set(weights, head * n)
          for (let j = 0; j < n; j++)
            for (let k = start; k < start + DIM; k++) mixed[k] += weights[j] * all[j][2 * WIDTH + k]
        }
        const projected = p.linear(mixed, base + 'attention.output.dense')
        const residual = p.norm(add(input, projected), base + 'attention.output.LayerNorm', 1e-12)
        const hidden = p.linear(residual, base + 'intermediate.dense')
        const activated = hidden.map(gelu)
        const update = p.linear(activated, base + 'output.dense')
        const output = p.norm(add(residual, update), base + 'output.LayerNorm', 1e-12)
        const block: Block = {
          input,
          normalized: input,
          qkv,
          attention,
          mixed,
          projected,
          residual,
          norm2: residual,
          hidden,
          activated,
          update,
          output,
        }
        pos.blocks.push(block)
        pos.final = output
      })
    }
    const mask = this.positions[this.maskAt]
    const prediction = p.linear(mask.final, 'cls.predictions.transform.dense').map(gelu)
    mask.final = p.norm(prediction, 'cls.predictions.transform.LayerNorm', 1e-12)
    return p.linear(mask.final, 'wte')
  }
  inspect(layer: number, head: number, at: number): Trace {
    const { blocks, token, position, final } = this.positions[at]
    const n = this.positions.length
    const matrix = this.positions.map((pos) =>
      pos.blocks[layer].attention.slice(head * n, (head + 1) * n),
    )
    return {
      layer,
      head,
      at,
      block: blocks[layer],
      token,
      position,
      final,
      matrix,
      headRows: blocks.map((b) => b.attention),
      segment: this.segment,
      firstInput: blocks[0].input,
      readout: this.positions[this.maskAt].final,
      layerSamples: blocks.map((b) => b.output.slice(0, 96)),
      maskAt: this.maskAt,
    }
  }
}
