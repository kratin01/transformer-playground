import { useEffect, useRef, type Dispatch } from 'react'
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
} from 'lucide-react'
import { type ViewProps } from './Attention'
import { durations, OUTPUT, type Tour, type TourAction } from './tour'
import { percent, tone, visible, word } from './utils'
import { stages } from './Explorer'

export function ModeSwitch({ guided, change }: { guided: boolean; change: (on: boolean) => void }) {
  return (
    <div role="group" aria-label="Playground mode" className="seg mode-switch">
      <button
        className={!guided ? 'active' : ''}
        aria-pressed={!guided}
        onClick={() => change(false)}
        title="Inspect any stage at your own pace"
      >
        <MousePointer2 size={15} />
        Explore
      </button>
      <button
        className={guided ? 'active' : ''}
        aria-pressed={guided}
        onClick={() => change(true)}
        title="Watch the five stages of a prediction"
      >
        <CirclePlay size={16} />
        Guided
      </button>
    </div>
  )
}

type PlayerProps = { tour: Tour; dispatch: Dispatch<TourAction>; blocked: boolean }
// Only the small progress bar updates every frame. The tensor panels render on stage changes.
function Timeline({ tour, dispatch, blocked }: PlayerProps) {
  const elapsed = useRef(0)
  const bar = useRef<HTMLSpanElement>(null)
  const { stage, playing, speed, revision } = tour
  useEffect(() => {
    if (!playing || blocked) return
    let last = performance.now()
    let frame = 0
    function update(now: number) {
      if (!document.hidden) elapsed.current += Math.max(0, now - last) * speed
      last = now
      const fraction = Math.min(elapsed.current / durations[stage], 1)
      if (bar.current) bar.current.style.transform = 'scaleX(' + fraction + ')'
      if (fraction >= 1) dispatch({ type: 'advance', revision })
      else frame = requestAnimationFrame(update)
    }
    function sync() {
      last = performance.now()
    }
    document.addEventListener('visibilitychange', sync)
    frame = requestAnimationFrame(update)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [playing, blocked, speed, revision, stage, dispatch])
  return (
    <div className="timeline" aria-hidden="true">
      {stages.map(({ label }, i) => (
        <span key={label} className={i < stage ? 'passed' : ''}>
          {i === stage && <span ref={bar} />}
        </span>
      ))}
    </div>
  )
}

const titles = ['Split the text', 'Add position', 'Mix the context', 'Update each token']
function Lesson({
  stage,
  ids,
  labels,
  trace: t,
  generated,
}: { stage: number; generated: number } & ViewProps) {
  const { at, token, position, matrix, block, layer, head } = t
  const focus = generated > 0 ? ids.length - 1 : at
  const row = matrix[at]
  const key = row.indexOf(Math.max(...row))
  const piece = (i: number, spaces = false) => (
    <span className="lesson-token" style={tone(i)} title={JSON.stringify(labels[ids[i]])}>
      {spaces ? visible(labels[ids[i]]) : word(labels[ids[i]])}
    </span>
  )
  const { Icon } = stages[stage]
  const value = (v: number) => v.toFixed(3)
  return (
    <div className="lesson" key={stage} aria-live="polite" aria-atomic="true">
      <div className="lesson-kicker">
        <Icon size={17} />
        {stages[stage].label}
      </div>
      <h2>{stage === 0 && generated > 0 ? 'Extend the sequence' : titles[stage]}</h2>
      {stage === 0 && (
        <>
          {generated > 0 ? (
            <p>
              Appending {piece(ids.length - 1)} brings the sequence to <b>{ids.length} tokens</b>. The
              model reuses the earlier calculations and processes the new token to predict what follows.
            </p>
          ) : (
            <p>
              This input contains{' '}
              <b>
                {ids.length} {ids.length === 1 ? 'token' : 'tokens'}
              </b>
              . A token can be a word, part of a word or punctuation. GPT-2 looks up an ID for each piece
              with its byte-level BPE tokenizer.
            </p>
          )}
          <div className="example-data">
            <div className="visual-line">
              {piece(focus, true)}
              <ArrowRight size={18} />
              <b>ID {ids[focus]}</b>
            </div>
            <small>Token {focus + 1} · A dot marks a space</small>
          </div>
        </>
      )}
      {stage === 1 && (
        <>
          <p>
            GPT-2 looks up 768 numbers for {piece(at)} in its own embedding table. It adds a learned
            vector for position {at + 1}, so the same word can look different in another spot.
          </p>
          <div className="example-data">
            <div className="visual-line sums">
              <span>
                {value(token[0])}
                <small>Token</small>
              </span>{' '}
              +{' '}
              <span>
                {value(position[0])}
                <small>Position</small>
              </span>{' '}
              ={' '}
              <b>
                {value(token[0] + position[0])}
                <small>Input</small>
              </b>
            </div>
            <small>Dimension 1 of 768 · rounded</small>
          </div>
        </>
      )}
      {stage === 2 && (
        <>
          <p>
            {ids.length === 1 ? (
              'With one token, the only place to look is the token itself.'
            ) : (
              <>
                Each token looks at itself and earlier tokens. For {piece(at)}, the strongest connection
                in this head is {key === at ? 'to itself' : <>to {piece(key)}</>}.
              </>
            )}{' '}
            The weights blend value vectors. A strong link alone can’t tell you what a word refers to.
          </p>
          <div className="example-data">
            <div className="visual-line">
              {piece(at)}
              <span className="weight-link">
                {percent(row[key])}
                <i />
              </span>
              {piece(key)}
            </div>
            <small>
              Layer {layer + 1} · Head {head + 1} · Positions {at + 1} → {key + 1}
            </small>
          </div>
        </>
      )}
      {stage === 3 && (
        <>
          <p>
            The MLP expands and reshapes each token’s values, then adds the change back to its input.
            GPT-2 repeats attention and this update in <b>12 layers</b> before predicting.
          </p>
          <div className="example-data">
            <div className="visual-line mlp-sizes">
              <span>{block.residual.length}</span>
              <ArrowRight size={15} />
              <b>{block.hidden.length.toLocaleString('en-US')}</b>
              <ArrowRight size={15} />
              <span>{block.output.length}</span>
            </div>
            <small>Vector sizes · Layer {layer + 1} of 12</small>
          </div>
        </>
      )}
    </div>
  )
}
type Controls = { seek: (stage: number) => void; replay: () => void }
export function Walkthrough(
  props: PlayerProps & ViewProps & Controls & { auto: number; generated: number; stopAuto: () => void },
) {
  const { tour, dispatch, blocked, seek, auto, stopAuto } = props
  const { stage, playing, speed } = tour
  return (
    <section className="panel walkthrough" aria-label="Guided walkthrough">
      <div className="walk-top">
        <div className="row">
          <b>
            Stage {stage + 1} <span>of 5</span>
          </b>
          <label className="selector rate">
            {speed}× <ChevronDown size={13} />
            <select
              value={speed}
              aria-label="Playback speed"
              onChange={(e) => dispatch({ type: 'speed', speed: Number(e.target.value) })}
            >
              {[0.5, 1, 1.5, 2, 3].map((n) => (
                <option value={n} key={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        </div>
        <Timeline key={tour.revision} tour={tour} dispatch={dispatch} blocked={blocked} />
      </div>
      <Lesson key={tour.revision} {...props} stage={stage} />
      <div className="walk-bottom">
        <div className="walk-transport">
          <button
            className="ghost"
            title="Previous stage"
            aria-label="Previous stage"
            disabled={stage === 0 || blocked}
            onClick={() => seek(stage - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="primary"
            disabled={blocked}
            onClick={() => dispatch({ type: playing ? 'pause' : 'resume' })}
          >
            {playing ? (
              <>
                <Pause size={15} fill="currentColor" />
                Pause
              </>
            ) : (
              <>
                <Play size={15} fill="currentColor" />
                Play
              </>
            )}
          </button>
          <button
            className="ghost"
            title="Next stage"
            aria-label="Next stage"
            disabled={blocked}
            onClick={() => seek(stage + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="row">
          {auto ? (
            <button className="stop-auto" onClick={stopAuto}>
              Stop auto · {auto} left
            </button>
          ) : (
            <button onClick={props.replay} disabled={blocked}>
              <RotateCcw size={13} />
              Replay
            </button>
          )}
          <button onClick={() => seek(OUTPUT)} disabled={blocked}>
            Skip to output <SkipForward size={13} />
          </button>
        </div>
      </div>
    </section>
  )
}

export function Finish({ seek, replay }: Controls) {
  return (
    <div className="finish row">
      <button onClick={() => seek(OUTPUT - 1)} title="Previous stage" aria-label="Previous stage">
        <ChevronLeft size={15} />
      </button>
      <b role="status">Stage 5 of 5 · Output</b>
      <button onClick={replay}>
        <RotateCcw size={13} />
        Replay
      </button>
    </div>
  )
}
