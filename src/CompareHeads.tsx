import { Fragment, useRef, type KeyboardEvent } from 'react'
import { ArrowRight, LockKeyhole, Repeat2, Waypoints } from 'lucide-react'
import { Selector, type ViewProps } from './Attention'
import { HEADS, LAYERS } from './model/decoder'
import { compareHeads, endingA, endingB, lionPrompts, pronoun } from './model/comparison'
import { percent, tone, word } from './utils'

type CompareProps = ViewProps & {
  text: string
  target?: number
  setTarget: (n: number) => void
  busy: boolean
  switchEnding: (s: string) => void
  close: () => void
}

export function CompareHeads({
  ids,
  labels,
  trace,
  inspect,
  target,
  setTarget,
  text,
  busy,
  switchEnding,
  close,
}: CompareProps) {
  const { layer, head, at, matrix } = trace
  const row = matrix[at]
  const key = target === undefined ? row.indexOf(Math.max(...row)) : Math.min(at, target)
  const { cells, ranked, mean, count } = compareHeads(trace, key)
  const name = (i: number) => word(labels[ids[i]])
  const tokens = ids.map((_, i) => i + 1 + ' · ' + name(i))
  const lesson = lionPrompts.indexOf(text)
  const board = useRef<HTMLDivElement>(null)
  const selected = layer * HEADS + head
  const pickHead = (index: number) => {
    const cell = cells[index]
    if (cell) {
      setTarget(key)
      inspect(cell.layer, cell.head, at)
    }
  }
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offset = (
      { ArrowUp: -HEADS, ArrowDown: HEADS, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>
    )[event.key]
    if (!offset) return
    event.preventDefault()
    const next = index + offset
    if (!cells[next]) return
    pickHead(next)
    board.current?.querySelectorAll('button')[next]?.focus()
  }
  return (
    <div className="compare-body">
      <div className="pair-line">
        <Selector
          title="Query"
          options={tokens}
          value={at}
          change={(i) => {
            setTarget(Math.min(i, key))
            inspect(layer, head, i)
          }}
        />
        <ArrowRight size={16} />
        <Selector title="Key" options={tokens.slice(0, at + 1)} value={key} change={setTarget} />
      </div>
      <div className="mask-demo">
        <div
          className="context-pieces"
          aria-label="Tokens visible to the selected query and the masked ending"
        >
          {ids.map((id, i) => (
            <Fragment key={i}>
              {i === at + 1 && <LockKeyhole aria-label="Hidden future" size={13} />}
              <span
                style={tone(i)}
                className={i > at ? 'future' : i === key || i === at ? 'pair-token' : ''}
              >
                {labels[id]}
              </span>
            </Fragment>
          ))}
        </div>
        <div className="mask-caption">
          <span>
            {lesson !== -1 && at === pronoun ? (
              <>Both endings are hidden at “it”. Switch endings and watch the weight stay the same.</>
            ) : at === ids.length - 1 ? (
              'This query sees the whole prompt so far.'
            ) : (
              <>
                At “{name(at)}”, GPT-2 can only read through token {at + 1}. The dimmed ending is hidden.
              </>
            )}
          </span>
          {lesson !== -1 && at === pronoun && (
            <button
              className="text-link"
              disabled={busy}
              onClick={() => switchEnding(lionPrompts[1 - lesson])}
            >
              <Repeat2 size={14} />
              Try “{(lesson === 0 ? endingB : endingA).slice(0, -1)}”
            </button>
          )}
        </div>
      </div>
      <div className="comparison">
        <div className="head-plot">
          <div className="plot-axis">Head →</div>
          <div
            className="head-tiles"
            ref={board}
            role="group"
            aria-label="Layers down, heads across. Select a cell or use the arrow keys."
          >
            <span className="layer-axis">L ↓</span>
            {cells.slice(0, HEADS).map((c) => (
              <span key={c.head}>{c.head + 1}</span>
            ))}
            {Array.from({ length: LAYERS }, (_, l) => (
              <Fragment key={l}>
                <span>{l + 1}</span>
                {cells.slice(l * HEADS, (l + 1) * HEADS).map((c) => {
                  const i = l * HEADS + c.head
                  const desc = 'Layer ' + (l + 1) + ', head ' + (c.head + 1) + ' · ' + percent(c.weight)
                  return (
                    <button
                      key={i}
                      aria-label={desc}
                      aria-pressed={selected === i}
                      title={desc}
                      disabled={busy}
                      tabIndex={selected === i ? 0 : -1}
                      onKeyDown={(e) => move(e, i)}
                      onClick={() => pickHead(i)}
                      style={{
                        backgroundColor:
                          'color-mix(in srgb, var(--mint) ' +
                          (3 + 97 * Math.sqrt(c.weight / ranked[0].weight || 0)) +
                          '%, var(--field))',
                      }}
                    />
                  )
                })}
              </Fragment>
            ))}
          </div>
          <div className="color-key">
            <span>0%</span>
            <i />
            <span>{percent(ranked[0].weight)}</span>
          </div>
          <small>
            Layers run down. Brighter cells have more weight for this pair. The scale adjusts to its
            peak.
          </small>
        </div>
        <section className="head-stats">
          <div className="selection" aria-live="polite">
            <span className="mono">
              <b style={tone(at)}>{name(at)}</b> → <b style={tone(key)}>{name(key)}</b>
            </span>
            <strong>{percent(row[key])}</strong>
            <span>
              Layer {layer + 1} · Head {head + 1}
            </span>
          </div>
          <div className="mean-line">
            Mean of {cells.length} heads <b className="mono">{percent(mean)}</b>
          </div>
          <h3>Highest weights for this pair</h3>
          {ranked.slice(0, 3).map((c) => (
            <button
              key={c.layer * HEADS + c.head}
              className="head-rank"
              disabled={busy}
              onClick={() => pickHead(c.layer * HEADS + c.head)}
              aria-pressed={c.layer === layer && c.head === head}
            >
              <span>
                Layer {c.layer + 1} · Head {c.head + 1}
              </span>
              <b className="mono">{percent(c.weight)}</b>
            </button>
          ))}
          <small>
            “{name(key)}” has the largest weight in {count} of {cells.length} heads for this query.
          </small>
          <button className="ghost" onClick={close}>
            <Waypoints size={15} /> View selected head
          </button>
        </section>
      </div>
      <p className="compare-tip">
        {lesson !== -1 && at === pronoun && (
          <>
            A reader uses “swim” to infer the lion or “deep” to infer the river. Try selecting a later
            query to see its context.{' '}
          </>
        )}
        Each head uses these weights to blend value vectors. Even the highest weight can’t establish what
        a pronoun refers to.
      </p>
    </div>
  )
}
