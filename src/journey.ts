import { word } from './utils'
import type { Trace } from './model/decoder'
export type Mode = 'journey' | 'explore' | 'guided'
export const chapters = [
  'Map',
  'Tokens',
  'Embeddings',
  'Visibility',
  'Attention',
  'Refine',
  'Layers',
  'Output',
] as const
export const lastChapter = chapters.length - 1
export type Start = { chapter: number; play: boolean }
export function initialMode(search: string): Mode {
  const params = new URLSearchParams(search)
  const mode = params.get('mode')
  if (mode === 'guided' || mode === 'explore' || mode === 'journey') return mode
  return params.get('example') === 'lion' ? 'explore' : 'journey'
}
// Pick a position that makes the direction of attention easy to see.
export function subject(tokens: string[]) {
  const it = tokens.findIndex((s) => s.trim().toLowerCase() === 'it')
  return it >= 0 ? it : Math.max(0, Math.floor((tokens.length - 1) / 2))
}
export function nextProbe(at: number, words: string[], bert: boolean) {
  const end = words.length - (bert ? 1 : 0)
  const begin = bert ? 1 : 0
  if (bert) {
    const clue = words.findIndex((s, i) => i > at && /^(barking|ringing)$/.test(s))
    if (clue !== -1) return clue
  }
  for (let i = end - 1; i > at; i--) if (/[\p{L}\p{N}]/u.test(words[i])) return i
  return at > begin ? at - 1 : at
}
// The visible range always includes the focus and one non-local clue, even for long prompts.
export function windowIndices(n: number, at: number, also: number, limit = 7, pinned: number[] = []) {
  if (at < 0 || at >= n || limit <= 0) return []
  const chosen = new Set([at, also, ...pinned].filter((i) => i >= 0 && i < n))
  for (let i = 1; i < n && chosen.size < Math.min(limit, n); i++) {
    if (at - i >= 0) chosen.add(at - i)
    if (at + i < n && chosen.size < limit) chosen.add(at + i)
  }
  return Array.from(chosen)
    .slice(0, limit)
    .sort((a, b) => a - b)
}
export function short(s: string, n = 10) {
  const text = Array.from(word(s))
  return text.length > n ? text.slice(0, n - 1).join('') + '…' : text.join('')
}
export function question(trace: Trace, words: string[]) {
  const target = nextProbe(trace.at, words, trace.maskAt !== undefined)
  return { target, allowed: isVisible(trace, target) }
}
export const isVisible = (t: Trace, key: number) => key >= 0 && key < t.matrix[t.at].length
export function rowPeak(row: Float32Array) {
  return row.indexOf(Math.max(...row))
}
export const layerLabels = (bert: boolean) =>
  bert
    ? ['Attention', 'Add + normalize', 'Refine', 'Add + normalize']
    : ['Normalize', 'Attention + add', 'Normalize', 'Refine + add']
export function intensity(v: number, peak: number) {
  return Math.max(0, Math.min(5, Math.round(5 * Math.sqrt(Math.abs(v) / (peak || 1)))))
}
