import { Fragment, useRef, type KeyboardEvent } from 'react'
import { ArrowRight, LockKeyhole, Repeat2, Waypoints } from 'lucide-react'
import { Selector, type ViewProps } from './Attention'

import { compareHeads, selectedKey, endingA, endingB, lionPrompts, pronoun } from './model/comparison'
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
  const bert = trace.maskAt !== undefined,
    LAYERS = trace.headRows.length,
    HEADS = trace.headRows[0].length / row.length
  const key = selectedKey(row, target)
  const { cells, ranked, mean, count } = compareHeads(trace, key)
  const name = (i: number) => word(labels[ids[i]])
  const tokens = ids.map((_, i) => i + 1 + ' · ' + name(i))
  const lesson = bert ? -1 : lionPrompts.indexOf(text)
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
          title="From"
          options={tokens}
          value={at}
          change={(i) => {
            setTarget(bert ? key : Math.min(i, key))
            inspect(layer, head, i)
          }}
        />
        <ArrowRight size={16} />
        <Selector
          title="Looks at"
          options={tokens.slice(0, row.length)}
          value={key}
          change={setTarget}
        />
      </div>
      <div className="mask-demo">
        <div className="context-pieces" aria-label="What the selected piece can see">
          {ids.map((id, i) => (
            <Fragment key={i}>
              {!bert && i === at + 1 && <LockKeyhole aria-label="Hidden future" size={13} />}
              <span
                style={tone(i)}
                className={!bert && i > at ? 'future' : i === key || i === at ? 'pair-token' : ''}
              >
                {bert && i > 0 ? ' ' : ''}
                {labels[id]}
              </span>
            </Fragment>
          ))}
        </div>
        <div className="mask-caption">
          <span>
            {bert ? (
              'BERT reads the words before and after the blank. Try a word on either side.'
            ) : lesson !== -1 && at === pronoun ? (
              <>Both endings are hidden at “it”. Switch endings and watch the weight stay the same.</>
            ) : at === ids.length - 1 ? (
              'This piece can use everything typed so far.'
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
            style={{ gridTemplateColumns: '20px repeat(' + HEADS + ',minmax(0,1fr))' }}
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
          <small>Each row is a layer. Brighter squares show a stronger link for this pair.</small>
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
            Average of {cells.length} heads <b className="mono">{percent(mean)}</b>
          </div>
          <h3>Strongest links for this pair</h3>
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
            “{name(key)}” gets the most attention in {count} of {cells.length} heads for this starting
            piece.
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
        The percentage tells you how much of one piece’s information this head mixes in. It can’t prove
        what a pronoun means.
      </p>
    </div>
  )
}
