import type { CSSProperties } from 'react'

export const examples = [
  'A small robot walked into the',
  'The cat sat on the',
  'The capital of France is',
  'Once upon a time, there was a',
  'The quick brown fox jumps over the',
  'In the year 2050, humans will',
  'The best way to learn is to',
]
export const colors = [
  '#5be2bd',
  '#b099ff',
  '#ffbb71',
  '#6fb6ff',
  '#f38fba',
  '#a5dc7c',
  '#f6dc78',
  '#74d4ed',
]
export const tone = (i: number) => ({ '--tone': 'var(--c' + (i % colors.length) + ')' }) as CSSProperties
export const visible = (s: string) =>
  s.replace(/ /g, '·').replace(/\n/g, '↵').replace(/\r/g, '␍').replace(/\t/g, '⇥')
export const word = (s: string) => visible(/^ \S/u.test(s) ? s.slice(1) : s)
export const percent = (p: number) => (p > 0 && p < 0.0001 ? '<0.01%' : (100 * p).toFixed(2) + '%')
export const label = (s: string, id: number, i: number) =>
  'Position ' + (i + 1) + ' · ID ' + id + ' · ' + JSON.stringify(s)
