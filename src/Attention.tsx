import { useEffect, useRef, useState } from 'react'
import { Grid3X3, Waypoints, MousePointer2, ArrowUpRight, ChevronDown, CircleHelp } from 'lucide-react'
import { colors, percent, tone, word, label } from './utils'
import type { Trace } from './model/decoder'

export type ViewProps = {
  ids: number[]
  labels: string[]
  trace: Trace
  inspect: (layer: number, head: number, at: number) => void
  open: (name: 'qkv' | 'guide') => void
}
export function Selector({
  title,
  value,
  options,
  change,
}: {
  title: string
  value: number
  options?: string[]
  change: (n: number) => void
}) {
  return (
    <label className="selector">
      <span>{title}</span> <b>{options ? options[value] : value + 1}</b>
      <ChevronDown size={13} />
      <select aria-label={title} value={value} onChange={(e) => change(Number(e.target.value))}>
        {(options || Array.from({ length: 12 }, (_, i) => title + ' ' + (i + 1))).map((s, i) => (
          <option key={i} value={i}>
            {s}
          </option>
        ))}
      </select>
    </label>
  )
}

type Focus = { side: 0 | 1; i: number }
export function Attention({ ids, labels, trace, inspect, open }: ViewProps) {
  const { layer, head, matrix } = trace
  const [grid, setGrid] = useState(false)
  const [hover, setHover] = useState<Focus | null>(null)
  const [pin, setPin] = useState<Focus | null>(null)
  const focus = hover || pin
  const ref = useRef<HTMLDivElement>(null)
  const n = ids.length
  useEffect(() => {
    const el = ref.current!
    el.scrollTop = el.scrollHeight
    if (grid) el.scrollLeft = el.scrollWidth
    setPin(null)
    setHover(null)
  }, [ids, grid])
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
                title={label(labels[id], id, i)}
                aria-pressed={pin?.i === i && pin.side === side}
                onMouseEnter={() => setHover({ i, side })}
                onMouseLeave={() => setHover(null)}
                onClick={() => setPin(pin?.i === i && pin.side === side ? null : { i, side })}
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
          Self-attention{' '}
          <button className="plain" title="How attention works" onClick={() => open('guide')}>
            <CircleHelp size={15} />
          </button>
        </h2>
        <div className="selectors">
          <Selector title="Layer" value={layer} change={(l) => inspect(l, head, trace.at)} />
          <Selector title="Head" value={head} change={(h) => inspect(layer, h, trace.at)} />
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
      <div className={'flow-area' + (grid ? ' as-grid' : '')}>
        {!grid && (
          <div className="flow-title">
            <span>Query</span>
            <span>Key</span>
          </div>
        )}
        <div className="flow-scroll" ref={ref}>
          {grid ? (
            <div
              className="heatmap"
              style={{ gridTemplateColumns: '80px repeat(' + n + ', minmax(54px, 1fr))' }}
            >
              <div className="axis">Q ↓ K →</div>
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
                    j > i ? (
                      <span className="masked" key={j} title="Masked future position">
                        –
                      </span>
                    ) : (
                      <span
                        key={j}
                        title={description(i, j)}
                        style={{
                          background: 'rgba(98,226,189,' + (0.045 + Math.sqrt(row[j]) * 0.95) + ')',
                          color: row[j] > 0.29 ? '#052b22' : undefined,
                        }}
                      >
                        {(100 * row[j]).toFixed(1)}%
                      </span>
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
                aria-label="Attention from each query on the left to its keys on the right"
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
            ? 'Each row sums to 100% before rounding.'
            : pin
              ? 'Click the selected token to release it.'
              : 'Hover a token to trace attention'}
        </span>
        <button className="text-link" onClick={() => open('qkv')}>
          Inspect Q, K, V <ArrowUpRight size={14} />
        </button>
      </div>
    </div>
  )
}
