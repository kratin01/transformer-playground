import { useEffect, useRef, useState } from 'react'
import {
  Grid3X3,
  Waypoints,
  MousePointer2,
  ArrowUpRight,
  ChevronDown,
  CircleHelp,
  LayoutGrid,
} from 'lucide-react'
import { colors, percent, tone, word, label } from './utils'
import type { Trace } from './model/decoder'
import { selectedKey } from './model/comparison'

export type ViewProps = {
  ids: number[]
  labels: string[]
  trace: Trace
  inspect: (layer: number, head: number, at: number) => void
  open: (name: 'qkv' | 'guide') => void
  compare: (query: number, key?: number) => void
  comparing: boolean
  compareTarget?: number
}
export function Selector({
  title,
  value,
  options,
  count = 12,
  change,
}: {
  title: string
  value: number
  options?: string[]
  count?: number
  change: (n: number) => void
}) {
  return (
    <label className="selector">
      <span>{title}</span> <b>{options ? options[value] : value + 1}</b>
      <ChevronDown size={13} />
      <select aria-label={title} value={value} onChange={(e) => change(Number(e.target.value))}>
        {(options || Array.from({ length: count }, (_, i) => title + ' ' + (i + 1))).map((s, i) => (
          <option key={i} value={i}>
            {s}
          </option>
        ))}
      </select>
    </label>
  )
}

type Focus = { side: 0 | 1; i: number; key?: number }
export function Attention({
  ids,
  labels,
  trace,
  inspect,
  open,
  compare,
  comparing,
  compareTarget,
}: ViewProps) {
  const { layer, head, matrix } = trace
  const bert = trace.maskAt !== undefined
  const layers = trace.headRows.length,
    heads = trace.headRows[0].length / matrix[trace.at].length
  const [grid, setGrid] = useState(false)
  const [hover, setHover] = useState<Focus | null>(null)
  const [savedPin, setPin] = useState<Focus | null>(null)
  // A shorter prompt can arrive before the effect that clears the previous selection.
  const pin = savedPin && savedPin.i < ids.length && (savedPin.key ?? 0) < ids.length ? savedPin : null
  const focus = pin || hover
  const ref = useRef<HTMLDivElement>(null)
  const n = ids.length
  useEffect(() => {
    const el = ref.current!
    const mask = trace.maskAt
    el.scrollTop =
      mask === undefined
        ? el.scrollHeight
        : ((mask + (grid ? 1 : 0) + 0.5) * el.scrollHeight) / (n + (grid ? 1 : 0)) - el.clientHeight / 2
    if (grid)
      el.scrollLeft =
        mask === undefined
          ? el.scrollWidth
          : 80 + ((mask + 0.5) * (el.scrollWidth - 80)) / n - el.clientWidth / 2
    setPin(mask === undefined || grid ? null : { side: 0, i: mask })
    setHover(null)
  }, [ids, grid, trace.maskAt, n])
  useEffect(() => {
    if (!comparing) return
    setHover(null)
    const row = matrix[trace.at]
    const key = selectedKey(row, compareTarget)
    setPin({ side: 0, i: trace.at, key })
    const el = ref.current!
    if (!grid) el.scrollTop = ((trace.at + 0.5) * el.scrollHeight) / n - el.clientHeight / 2
    else {
      el.scrollTop = ((trace.at + 1) * el.scrollHeight) / (n + 1) - el.clientHeight / 2
      el.scrollLeft = 80 + ((key + 0.5) * (el.scrollWidth - 80)) / n - el.clientWidth / 2
    }
  }, [ids, comparing, trace.at, grid, n, compareTarget, matrix])
  function choose(side: 0 | 1, i: number) {
    if (side === 1 && pin?.side === 0) {
      if (bert || i <= pin.i) compare(pin.i, i)
      return
    }
    if (pin?.i === i && pin.side === side) setPin(null)
    else {
      setPin({ i, side })
      if (side === 0) inspect(layer, head, i)
    }
  }
  const query =
    pin?.side === 0 ? pin.i : pin?.side === 1 ? (bert ? trace.at : Math.max(pin.i, trace.at)) : trace.at
  const next = ids
    .slice(query + 1, query + 5)
    .map((id) => labels[id])
    .join('')
    .trim()
  const match = (i: number, j: number) => !focus || (focus.side === 0 ? focus.i === i : focus.i === j)
  const description = (i: number, j: number) =>
    word(labels[ids[i]]) + ' → ' + word(labels[ids[j]]) + ' · ' + percent(matrix[i][j])
  const spread = Math.max(6, n)
  const y = (i: number) => ((i + 0.5) * spread * 52) / n
  function column(side: 0 | 1) {
    return (
      <div className={'flow-side side-' + side}>
        {ids.map((id, i) => {
          const on = focus?.side === side && focus.i === i
          const weight =
            focus && focus.side !== side
              ? side === 0
                ? matrix[i]?.[focus.i]
                : matrix[focus.i]?.[i]
              : undefined
          const faded = focus && !on && weight === undefined
          return (
            <div
              key={i}
              className={'node' + (on ? ' focused' : '') + (faded ? ' faded' : '')}
              style={tone(i)}
            >
              <button
                title={
                  pin?.side === 0 && side === 1
                    ? bert || i <= pin.i
                      ? 'Compare this pair in every head'
                      : 'The selected piece can’t see this far ahead'
                    : label(labels[id], id, i)
                }
                aria-label={(side === 0 ? 'Query ' : 'Key ') + (i + 1) + ' · ' + word(labels[id])}
                disabled={!bert && side === 1 && pin?.side === 0 && i > pin.i}
                aria-pressed={pin?.i === i && pin.side === side}
                onMouseEnter={() => setHover({ i, side })}
                onMouseLeave={() => setHover(null)}
                onClick={() => choose(side, i)}
              >
                <span>{word(labels[id])}</span>
              </button>
              {weight !== undefined && <small>{percent(weight)}</small>}
            </div>
          )
        })}
      </div>
    )
  }
  return (
    <div className="attn-section">
      <div className="subhead">
        <h2>
          Attention{' '}
          <button className="plain" title="How attention works" onClick={() => open('guide')}>
            <CircleHelp size={15} />
          </button>
        </h2>
        <div className="selectors">
          <Selector
            count={layers}
            title="Layer"
            value={layer}
            change={(l) => inspect(l, head, trace.at)}
          />
          <Selector
            count={heads}
            title="Head"
            value={head}
            change={(h) => inspect(layer, h, trace.at)}
          />
          <div className="seg">
            <button
              className={!grid ? 'active' : ''}
              aria-label="Flow view"
              title="Flow view"
              onClick={() => setGrid(false)}
            >
              <Waypoints size={16} />
            </button>
            <button
              className={grid ? 'active' : ''}
              aria-label="Matrix view"
              title="Matrix view"
              onClick={() => setGrid(true)}
            >
              <Grid3X3 size={15} />
            </button>
          </div>
        </div>
      </div>
      <div className="attention-note">
        <span>
          {pin?.side === 0 ? (
            <>
              {pin.key !== undefined ? (
                <b className="pair-summary mono">{description(query, pin.key)}</b>
              ) : (
                <>
                  <b>“{word(labels[ids[query]])}”</b> sees{' '}
                  {bert
                    ? 'the entire sentence'
                    : query === 0
                      ? 'only itself'
                      : 'pieces 1–' + (query + 1)}
                  .
                </>
              )}
              {!bert && next && (
                <>
                  {' '}
                  “{next}
                  {n - query > 5 ? '…' : ''}” is hidden.
                </>
              )}
            </>
          ) : bert ? (
            'Each head looks for a different pattern. BERT can use words on both sides.'
          ) : (
            'Each head can look back. A strong link alone can’t tell you what “it” means.'
          )}
        </span>
        <button className="text-link" onClick={() => compare(query, pin?.side === 1 ? pin.i : pin?.key)}>
          <LayoutGrid size={14} /> Compare heads
        </button>
      </div>
      <div className={'flow-area' + (grid ? ' as-grid' : '')}>
        {!grid && (
          <div className="flow-title">
            <span>From</span>
            <span>Looks at</span>
          </div>
        )}
        <div className="flow-scroll" ref={ref}>
          {grid ? (
            <div
              className="heatmap"
              style={{
                minWidth: 80 + 57 * n,
                gridTemplateColumns: '80px repeat(' + n + ', minmax(54px, 1fr))',
              }}
            >
              <div className="axis">From ↓</div>
              {ids.map((id, i) => (
                <div key={i} className="axis" title={label(labels[id], id, i)} style={tone(i)}>
                  {word(labels[id])}
                </div>
              ))}
              {matrix.map((row, i) => (
                <div className="heatrow" key={i}>
                  <div className="axis" style={tone(i)} title={label(labels[ids[i]], ids[i], i)}>
                    {word(labels[ids[i]])}
                  </div>
                  {ids.map((_, j) =>
                    !bert && j > i ? (
                      <span className="masked" key={j} title="Masked future position">
                        –
                      </span>
                    ) : (
                      <button
                        key={j}
                        className={
                          pin?.side === 0 && pin.i === i && pin.key === j ? 'pair-cell' : undefined
                        }
                        title={description(i, j) + ' · Compare all heads'}
                        aria-label={'Compare ' + (i + 1) + ' to ' + (j + 1) + ' · ' + description(i, j)}
                        onClick={() => compare(i, j)}
                        style={{
                          background: 'rgba(98,226,189,' + (0.045 + Math.sqrt(row[j]) * 0.95) + ')',
                          color: row[j] > 0.29 ? '#052b22' : undefined,
                        }}
                      >
                        {(100 * row[j]).toFixed(1)}%
                      </button>
                    ),
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div
              className="flow"
              style={{ minHeight: n > 6 ? n * 48 : 0 }}
              onClick={(e) => {
                if (!(e.target as Element).closest('button')) setPin(null)
              }}
            >
              {column(0)}
              <svg
                className="edges"
                viewBox={'0 0 600 ' + spread * 52}
                preserveAspectRatio="none"
                aria-label="How much each piece on the left uses each piece on the right"
              >
                <defs>
                  {colors.map((_, i) =>
                    colors.map((__, j) => (
                      <linearGradient
                        key={i + '-' + j}
                        id={'grad' + i + j}
                        x1="0"
                        x2="1"
                        y1="0"
                        y2="0"
                        gradientUnits="userSpaceOnUse"
                        gradientTransform="scale(600 1)"
                      >
                        <stop stopColor={'var(--c' + i + ')'} />
                        <stop offset="1" stopColor={'var(--c' + j + ')'} />
                      </linearGradient>
                    )),
                  )}
                </defs>
                {matrix.map((row, i) =>
                  Array.from(row, (p, j) => {
                    if (p < 0.0005 && !focus) return null
                    const active = match(i, j)
                    if (!active && p < 0.02) return null
                    const d = 'M0 ' + y(i) + ' C270 ' + y(i) + ' 330 ' + y(j) + ' 600 ' + y(j)
                    return (
                      <path
                        key={i + '-' + j}
                        d={d}
                        fill="none"
                        stroke={'url(#grad' + (i % 8) + (j % 8) + ')'}
                        strokeWidth={1 + Math.sqrt(p) * 9}
                        strokeOpacity={active ? (focus ? 0.57 : 0.19) + Math.sqrt(p) * 0.53 : 0.045}
                      >
                        <title>{description(i, j)}</title>
                      </path>
                    )
                  }),
                )}
              </svg>
              {column(1)}
            </div>
          )}
        </div>
      </div>
      <div className="footnote">
        <span>
          <MousePointer2 size={14} />
          {grid
            ? 'Rows sum to 100%. Click a cell to compare heads.'
            : pin?.side === 0
              ? 'Pick a piece on the right to compare.'
              : pin
                ? 'Click again to clear your selection.'
                : 'Pick a piece on the left, then one on the right.'}
        </span>
        <button className="text-link" onClick={() => open('qkv')}>
          See the math <ArrowUpRight size={14} />
        </button>
      </div>
    </div>
  )
}
