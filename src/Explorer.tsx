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
import { DIM, WIDTH } from './model/decoder'
import type { Choice, Settings } from './model/distribution'
import { percent, tone, visible, word } from './utils'

export const stages = [
  { label: 'Tokens', Icon: Braces },
  { label: 'Embeddings', Icon: Layers3 },
  { label: 'Attention', Icon: Waypoints },
  { label: 'MLP', Icon: Network },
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
  const qkv = (i: number) => b.qkv.slice(i * WIDTH + DIM * head, i * WIDTH + DIM * (head + 1))
  return (
    <>
      <div className="selectors wrap">
        <Position {...props} />
        <Selector title="Layer" value={layer} change={(l) => inspect(l, head, t.at)} />
        <Selector title="Head" value={head} change={(h) => inspect(layer, h, t.at)} />
      </div>
      <p>
        GPT-2 normalizes the input and projects it into 12 sets of queries, keys and values. These are
        the vectors for one token and head.
      </p>
      <Vector name="Layer input" values={b.input} />
      <Vector name="Layer norm 1" values={b.normalized} />
      {['Query', 'Key', 'Value'].map((name, i) => (
        <Vector name={name} key={i} values={qkv(i)} />
      ))}
      <div className="formula">weights = softmax(QKᵀ / √64 + causal mask)</div>
      <p>
        Each query looks at keys up to its own position. The weights mix those tokens’ values. Each row
        below uses its own color scale. Mint is positive and purple is negative.
      </p>
      <Vector name="Weighted values" values={b.mixed.slice(head * DIM, head * DIM + DIM)} />
      <Vector name="All heads combined" values={b.mixed} />
      <Vector name="Output projection" values={b.projected} />
      <Vector name="Layer input + projection" values={b.residual} />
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
              <h2>Tokenization</h2>
              <p>
                GPT-2’s byte-level byte-pair encoding (BPE) splits text into pieces from a vocabulary of
                50,257 IDs. A dot marks a space, ↵ marks a newline, and partial UTF-8 bytes appear in
                hex.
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
                          Embedding <ArrowUpRight size={13} />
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
                <h2>Embeddings</h2>
                <Position {...props} />
              </div>
              <p>
                GPT-2 uses its own learned embeddings. It looks up 768 values for this token ID and adds
                768 values for its absolute position. The sum enters layer 1.
              </p>
              <Vector name={'Token · ID ' + ids[t.at]} values={t.token} />
              <Vector name={'Position · index ' + t.at} values={t.position} />
              <Vector name="Token + position" values={t.token.map((v, i) => v + t.position[i])} />
            </>
          )}
          {stage === 3 && (
            <>
              <div className="subhead">
                <h2>Feed-forward network</h2>
                <div className="selectors">
                  <Position {...props} />
                  <Selector title="Layer" value={t.layer} change={(l) => inspect(l, t.head, t.at)} />
                </div>
              </div>
              <p>
                After attention, the MLP expands 768 values to 3,072, applies GELU and projects back to
                768. The residual adds the earlier state back in.
              </p>
              <Vector name="After attention" values={b.residual} />
              <Vector name="Layer norm 2" values={b.norm2} />
              <Vector name="Expansion" values={b.hidden} />
              <Vector name="GELU activation" values={b.activated} />
              <Vector name="Projection" values={b.update} />
              <Vector name={'Layer ' + (t.layer + 1) + ' output'} values={b.output} />
            </>
          )}
          {stage === 4 && (
            <>
              <h2>Logits &amp; softmax</h2>
              {props.guided ? (
                <p className="output-summary">
                  After 12 layers, GPT-2 uses the last token to score all 50,257 possibilities. Softmax
                  turns those scores into probabilities. With these settings,{' '}
                  <strong>{word(labels[choices[0].id])}</strong> leads at{' '}
                  <strong>{percent(choices[0].p)}</strong>.{' '}
                  {settings.mode === 'greedy'
                    ? 'Step picks the leader.'
                    : 'Step samples from this distribution.'}
                </p>
              ) : (
                <p>
                  The last token’s normalized vector is scored against 50,257 token embeddings.
                  Temperature rescales the logits. Filters remove candidates before probabilities are
                  normalized again.
                </p>
              )}
              {t.at === ids.length - 1 ? (
                <Vector name="Final layer norm · last token" values={t.final} />
              ) : (
                <button className="text-link" onClick={() => inspect(t.layer, t.head, ids.length - 1)}>
                  Inspect last token vector <ArrowUpRight size={14} />
                </button>
              )}
              <div className="formula">P(i) ∝ exp(logitᵢ / {settings.temperature.toFixed(2)})</div>
              <table>
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Logit</th>
                    <th>Probability</th>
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
                Explore all candidates <ArrowUpRight size={14} />
              </button>
            </>
          )}
          {(stage === 1 || stage === 3) && (
            <p className="small">
              Hover or tap a cell to read its value. Mint is positive and purple is negative. Intensity
              is scaled per vector.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
