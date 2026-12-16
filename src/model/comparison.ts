import type { Trace } from './decoder'

export const endingA = 'could not swim.'
export const endingB = 'was too deep.'
export const lionPrefix = 'The lion never crossed the river because it'
export const lionPrompts = [lionPrefix + ' ' + endingA, lionPrefix + ' ' + endingB]
// Token positions in the two preset prompts, verified against the pinned GPT-2 tokenizer.
export const pronoun = 7
export const noun = 1

// GPT-2 stops at the query. BERT also allows keys to its right.
export function selectedKey(row: Float32Array, target?: number) {
  return target === undefined ? row.indexOf(Math.max(...row)) : Math.min(row.length - 1, target)
}

export function compareHeads({ at, headRows, matrix }: Trace, key: number) {
  const size = matrix[at].length
  if (!Number.isInteger(key) || key < 0 || key >= size) throw RangeError('Key is outside this row')
  const HEADS = headRows[0].length / size
  const cells = headRows.flatMap((rows, layer) =>
    Array.from({ length: HEADS }, (_, head) => {
      const row = rows.subarray(head * size, (head + 1) * size)
      const weight = row[key]
      return { layer, head, weight, highest: weight === Math.max(...row) }
    }),
  )
  const ranked = [...cells].sort((a, b) => b.weight - a.weight)
  const mean = cells.reduce((sum, c) => sum + c.weight, 0) / cells.length
  const count = cells.filter((c) => c.highest).length
  return { cells, ranked, mean, count }
}
