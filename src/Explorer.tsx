import { useState } from 'react'
import {
  Braces,
  ChartNoAxesColumn,
  ChevronRight,
  Layers3,
  Network,
  Waypoints,
  ArrowUpRight,
} from 'lucide-react'
import { Attention, Selector, type ViewProps } from './Attention'
import { DIM } from './model/decoder'
import type { Choice, Settings } from './model/distribution'
import { percent, tone, visible, word } from './utils'

export const stages = [
  { label: 'Tokens', Icon: Braces },
  { label: 'Embeddings', Icon: Layers3 },
  { label: 'Attention', Icon: Waypoints },
  { label: 'Refine', Icon: Network },
  { label: 'Output', Icon: ChartNoAxesColumn },
]
export function Vector({ name, values }: { name: string; values: Float32Array }) {
  const [start, setStart] = useState(0)
  const [index, setIndex] = useState(0)
  const max = Math.max(0.000001, ...values.map(Math.abs))
  const shown = Math.min(64, values.length)
  return (
    <section className="vector">
      <div>
        <b>{name}</b>
        {values.length > 64 ? (
          <select
            aria-label={name + ' dimensions'}
            value={start}
            onChange={(e) => {
              setStart(Number(e.target.value))
              setIndex(Number(e.target.value))
            }}
          >
            {Array.from({ length: Math.ceil(values.length / shown) }, (_, i) => (
              <option key={i} value={i * shown}>
                {i * shown + 1}–{(i + 1) * shown} of {values.length}
              </option>
            ))}
          </select>
        ) : (
          <small>{shown} values</small>
        )}
      </div>
      <div className="stripe">
        {Array.from(values.slice(start, start + shown), (v, i) => (
          <button
            key={i}
            title={'Dimension ' + (start + i + 1) + ' = ' + v.toFixed(6)}
            onMouseEnter={() => setIndex(start + i)}
            onFocus={() => setIndex(start + i)}
            onClick={() => setIndex(start + i)}
            style={{
              backgroundColor: v > 0 ? 'var(--mint)' : 'var(--c1)',
              opacity: 0.12 + 0.88 * Math.sqrt(Math.abs(v) / max),
            }}
          />
        ))}
      </div>
      <div className="small mono">
        <span>
          dim {index + 1} = {values[index]?.toFixed(6)}
        </span>
        <span>max |x| = {max.toFixed(4)}</span>
      </div>
    </section>
  )
}
function Position({ trace, inspect, ids, labels }: ViewProps) {
  return (
    <Selector
      title="Token"
      value={trace.at}
      options={ids.map((id, i) => i + 1 + ' · ' + word(labels[id]))}
      change={(i) => inspect(trace.layer, trace.head, i)}
    />
  )
}
export function QKV(props: ViewProps) {
  const { trace: t, inspect } = props
  const { block: b, head, layer } = t
  const WIDTH = t.token.length,
    bert = t.maskAt !== undefined
  const qkv = (i: number) => b.qkv.slice(i * WIDTH + DIM * head, i * WIDTH + DIM * (head + 1))
  return (
    <>
      <div className="selectors wrap">
        <Position {...props} />
        <Selector
          count={t.headRows.length}
          title="Layer"
          value={layer}
          change={(l) => inspect(l, head, t.at)}
        />
        <Selector
          count={WIDTH / DIM}
          title="Head"
          value={head}
          change={(h) => inspect(layer, h, t.at)}
        />
      </div>
      <p>
        One head gives each piece three lists of numbers. A query describes what it looks for, a key
        helps other pieces find it, and a value carries the information it can share.
      </p>
      <Vector name="Layer input" values={b.input} />
      {!bert && <Vector name="Input after rescaling" values={b.normalized} />}
      {['Query', 'Key', 'Value'].map((name, i) => (
        <Vector name={name} key={i} values={qkv(i)} />
      ))}
      <div className="formula">weights = softmax(QKᵀ / √64{bert ? '' : ' + causal mask'})</div>
      <p>
        {bert
          ? 'BERT compares the selected piece with every piece.'
          : 'GPT-2 compares the selected piece with itself and earlier pieces.'}{' '}
        A better match gets a larger share of attention. Each head uses those shares to blend the values.
      </p>
      <Vector name="Weighted values" values={b.mixed.slice(head * DIM, head * DIM + DIM)} />
      <Vector name="All heads combined" values={b.mixed} />
      <Vector name="Combined update" values={b.projected} />
      <Vector name="Layer output after attention" values={b.residual} />
    </>
  )
}

export function Explorer(
  props: ViewProps & {
    stage: number
    setStage: (n: number) => void
    hold?: () => void
    guided: boolean
    choices: Choice[]
    settings: Settings
    more: () => void
  },
) {
  const { stage, setStage, trace: t, ids, labels, inspect, choices, settings, more } = props
  const b = t.block
  const bert = t.maskAt !== undefined
  const source = t.maskAt ?? ids.length - 1
  return (
    <section className="panel explorer" onPointerDownCapture={props.hold} onKeyDownCapture={props.hold}>
      <nav className="stages" aria-label="Model stages">
        {stages.map(({ label, Icon }, i) => (
          <div key={label}>
            <button
              className={stage === i ? 'selected' : ''}
              aria-pressed={stage === i}
              onClick={() => setStage(i)}
            >
              <Icon size={16} />
              {label}
            </button>
            {i !== 4 && <ChevronRight className="between" size={14} />}
          </div>
        ))}
      </nav>
      {stage === 2 ? (
        <Attention {...props} />
      ) : (
        <div key={stage} className="inspect">
          {stage === 0 && (
            <>
              <h2>Split the sentence into pieces</h2>
              <p>
                Each piece is called a token. Its ID is its number in the model’s dictionary.{' '}
                {bert
                  ? 'BERT uses lowercase text. [CLS] marks the start, [SEP] the end and [MASK] your blank. A piece starting with ## continues the previous word.'
                  : 'GPT-2 can split a word into smaller parts. A dot marks a space and ↵ marks a new line.'}
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Position</th>
                    <th>Token</th>
                    <th>Token ID</th>
                    <th>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {ids.map((id, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td>
                        <button
                          className="chip"
                          style={tone(i)}
                          onClick={() => {
                            inspect(t.layer, t.head, i)
                            setStage(1)
                          }}
                        >
                          {visible(labels[id])}
                        </button>
                      </td>
                      <td>{id}</td>
                      <td>
                        <button
                          className="text-link"
                          onClick={() => {
                            inspect(t.layer, t.head, i)
                            setStage(1)
                          }}
                        >
                          See numbers <ArrowUpRight size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {stage === 1 && (
            <>
              <div className="subhead">
                <h2>Turn each piece into numbers</h2>
                <Position {...props} />
              </div>
              <p>
                An embedding is a list of numbers the model learned for a piece of text.{' '}
                {bert
                  ? 'BERT adds information about position and sentence, then rescales the result.'
                  : 'GPT-2 adds a second list for position. The same word in a different spot starts with different numbers.'}
              </p>
              <Vector name={'Token · ID ' + ids[t.at]} values={t.token} />
              <Vector name={'Position · index ' + t.at} values={t.position} />
              {t.segment && <Vector name="Sentence marker" values={t.segment} />}
              <Vector
                name={bert ? 'Piece + position + sentence marker' : 'Piece + position'}
                values={t.token.map((v, i) => v + t.position[i] + (t.segment?.[i] ?? 0))}
              />
            </>
          )}
          {stage === 3 && (
            <>
              <div className="subhead">
                <h2>Refine each piece</h2>
                <div className="selectors">
                  <Position {...props} />
                  <Selector
                    count={t.headRows.length}
                    title="Layer"
                    value={t.layer}
                    change={(l) => inspect(l, t.head, t.at)}
                  />
                </div>
              </div>
              <p>
                After sharing information, each piece gets its own update. A small network called the MLP
                expands {b.input.length} numbers to {b.hidden.length.toLocaleString('en-US')}, adjusts
                them, then shrinks the list back to {b.input.length}. The model adds that update to what
                it already knows.
              </p>
              <Vector name="After attention" values={b.residual} />
              {!bert && <Vector name="After rescaling" values={b.norm2} />}
              <Vector name="Expanded list" values={b.hidden} />
              <Vector name="Adjusted values (GELU)" values={b.activated} />
              <Vector name="Update to add" values={b.update} />
              <Vector name={'Layer ' + (t.layer + 1) + ' output'} values={b.output} />
            </>
          )}
          {stage === 4 && (
            <>
              <h2>{bert ? 'Which piece fits the blank?' : 'What comes next?'}</h2>
              <p className="output-summary">
                {bert
                  ? 'BERT uses the blank’s final numbers to score each possible piece.'
                  : 'GPT-2 uses the last piece to score every possible next piece.'}{' '}
                A calculation called softmax turns scores into percentages.{' '}
                <strong>{word(labels[choices[0].id])}</strong> leads at{' '}
                <strong>{percent(choices[0].p)}</strong>.{' '}
                {bert
                  ? 'Choose any suggestion to try it in the sentence.'
                  : settings.mode === 'greedy'
                    ? 'Step picks the top choice.'
                    : 'Step makes a random choice using these percentages.'}
              </p>
              {t.at === source ? (
                <Vector
                  name={bert ? 'Numbers used to fill the blank' : 'Numbers used for the next guess'}
                  values={t.final}
                />
              ) : (
                <button className="text-link" onClick={() => inspect(t.layer, t.head, source)}>
                  See the numbers behind the guesses <ArrowUpRight size={14} />
                </button>
              )}
              <details className="technical">
                <summary>How the scores become chances</summary>
                <p>
                  A raw score is called a logit. Softmax turns higher scores into larger shares of the
                  total.{' '}
                  {bert
                    ? 'The model compares 30,522 possible pieces.'
                    : 'Temperature changes how close the chances are. Filters can remove choices before the remaining shares are rescaled.'}
                </p>
                <div className="formula">P(i) ∝ exp(logitᵢ / {settings.temperature.toFixed(2)})</div>
              </details>
              <table>
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Score</th>
                    <th>Chance</th>
                  </tr>
                </thead>
                <tbody>
                  {choices.slice(0, 5).map((c) => (
                    <tr key={c.id}>
                      <td>{visible(labels[c.id])}</td>
                      <td>{c.logit.toFixed(4)}</td>
                      <td>{percent(c.p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button className="text-link" onClick={more}>
                See every guess <ArrowUpRight size={14} />
              </button>
            </>
          )}
          {(stage === 1 || stage === 3) && (
            <p className="small">
              Hover or tap a cell to read its value. Mint is positive and purple is negative. Each row
              has its own brightness scale.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
