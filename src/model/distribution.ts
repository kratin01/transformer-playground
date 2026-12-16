export type Settings = {
  mode: 'greedy' | 'sample'
  temperature: number
  topK: number
  topP: number
  steps: number
}
export const defaults: Settings = { mode: 'greedy', temperature: 1, topK: 0, topP: 1, steps: 12 }
export type Choice = { id: number; logit: number; p: number }

export function rank(logits: Float32Array) {
  return Uint32Array.from(logits.keys()).sort((a, b) => logits[b] - logits[a])
}
export function distribution(logits: Float32Array, order: Uint32Array, settings: Settings): Choice[] {
  const { temperature, topK, topP } = settings
  const n = topK ? Math.min(topK, order.length) : order.length
  const weights = new Float64Array(n)
  let total = 0
  for (let i = 0; i < n; i++)
    total += weights[i] = Math.exp((logits[order[i]] - logits[order[0]]) / temperature)
  let mass = 0
  const choices: Choice[] = []
  for (let i = 0; i < n; i++) {
    const id = order[i]
    mass += weights[i]
    choices.push({ id, logit: logits[id], p: weights[i] })
    if (topP < 1 && mass >= topP * total) break
  }
  for (const item of choices) item.p /= mass
  return choices
}
export function pick(choices: Choice[], mode: Settings['mode'], draw = Math.random()) {
  if (mode === 'greedy') return choices[0]
  for (const item of choices) {
    draw -= item.p
    if (draw < 0) return item
  }
  return choices[choices.length - 1]
}
