import { LIMIT } from './decoder'

export const MASK = 103
const blank = /_{3,}|\[mask\]/gi
export const bertExamples = [
  'The ___ was barking loudly.',
  'The ___ was ringing loudly.',
  'The capital of France is ___.',
  'I wore a ___ because it was raining.',
  'The lion stayed on the bank because it could not ___.',
  'The lion stayed on the bank because it was too ___.',
  'She sat on the bank of the ___.',
  'He deposited his money at the ___.',
]
export function fillBlank(text: string, piece: string) {
  const split = text.split(blank)
  if (split.length !== 2) return text
  return (piece.startsWith('##') ? split[0].trimEnd() + piece.slice(2) : split[0] + piece) + split[1]
}

export class WordPiece {
  readonly labels: string[]
  private ids: Map<string, number>
  constructor(vocab: string) {
    this.labels = vocab.trimEnd().split(/\r?\n/)
    this.ids = new Map(this.labels.map((s, i) => [s, i]))
    if (this.labels.length !== 30522 || this.labels[MASK] !== '[MASK]')
      throw Error('BERT vocabulary is incomplete. Reload to retry.')
  }
  private pieces(chunk: string) {
    const basic = chunk
      .replace(/[\0\uFFFD]/gu, '')
      .replace(/[\t\n\r\p{Zs}]/gu, ' ')
      .replace(/\p{C}/gu, '')
      .replace(
        /([\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{2A6DF}\u{2A700}-\u{2B73F}\u{2B740}-\u{2B81F}\u{2B820}-\u{2CEAF}\u{2F800}-\u{2FA1F}])/gu,
        ' $1 ',
      )
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Mn}/gu, '')
      .replace(/([\p{P}!-/:-@[-\x60{-~])/gu, ' $1 ')
    const result: number[] = []
    for (const word of basic.split(/\s+/u).filter(Boolean)) {
      const chars = Array.from(word)
      if (chars.length > 100) {
        result.push(100)
        continue
      }
      const ids: number[] = []
      for (let i = 0; i < chars.length;) {
        let end = chars.length,
          id
        while (end > i) {
          id = this.ids.get((i ? '##' : '') + chars.slice(i, end).join(''))
          if (id !== undefined) break
          end--
        }
        if (id === undefined) {
          ids.length = 0
          ids.push(100)
          break
        }
        ids.push(id)
        i = end
      }
      result.push(...ids)
    }
    return result
  }
  encode(text: string) {
    const parts = text.split(blank)
    if (parts.length !== 2)
      throw Error('Leave one blank using ___ or [MASK]. For example, “The sky is ___.”')
    const ids = [101, ...this.pieces(parts[0]), MASK, ...this.pieces(parts[1]), 102]
    if (ids.length > LIMIT)
      throw Error('Shorten the sentence to 126 pieces or fewer. BERT adds a start and an end marker.')
    return ids
  }
}
