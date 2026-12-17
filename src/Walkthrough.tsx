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
  Box,
} from 'lucide-react'
import { type ViewProps } from './Attention'
import { durations, OUTPUT, type Tour, type TourAction } from './tour'
import { percent, tone, visible, word } from './utils'
import { stages } from './Explorer'

import type { Mode } from './journey'
export function ModeSwitch({ mode, change }: { mode: Mode; change: (mode: Mode) => void }) {
  return (
    <div role="group" aria-label="Playground mode" className="seg mode-switch">
      <button
        className={mode === 'journey' ? 'active' : ''}
        aria-pressed={mode === 'journey'}
        onClick={() => change('journey')}
        title="Fly through a real prediction"
      >
        <Box size={16} /> Visual Journey
      </button>
      <button
        className={mode === 'explore' ? 'active' : ''}
        aria-pressed={mode === 'explore'}
        onClick={() => change('explore')}
        title="Inspect any stage at your own pace"
      >
        <MousePointer2 size={15} />
        Explore
      </button>
      <button
        className={mode === 'guided' ? 'active' : ''}
        aria-pressed={mode === 'guided'}
        onClick={() => change('guided')}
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

const titles = ['Split the text', 'Turn text into numbers', 'Share information', 'Update each piece']
function Lesson({
  stage,
  ids,
  labels,
  trace: t,
  generated,
}: { stage: number; generated: number } & ViewProps) {
  const { at, token, position, matrix, block, layer, head } = t
  const bert = t.maskAt !== undefined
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
              Adding {piece(ids.length - 1)} brings the sequence to <b>{ids.length} tokens</b>. The model
              reuses the earlier calculations and processes the new token to predict what follows.
            </p>
          ) : (
            <p>
              The model splits your text into <b>{ids.length} pieces</b> called tokens. Each gets a
              number.{' '}
              {bert
                ? '[MASK] marks your blank. BERT also adds start and end markers.'
                : 'A piece can be a word, part of a word or punctuation.'}
            </p>
          )}
          <div className="example-data">
            <div className="visual-line">
              {piece(focus, true)}
              <ArrowRight size={18} />
              <b>ID {ids[focus]}</b>
            </div>
            <small>
              Token {focus + 1} · {bert ? 'The blank counts as one piece' : 'A dot marks a space'}
            </small>
          </div>
        </>
      )}
      {stage === 1 && (
        <>
          <p>
            The model looks up {token.length} numbers for {piece(at)}. It adds information about position{' '}
            {at + 1}
            {bert ? ' and which sentence it belongs to' : ''}. This list of numbers is called an
            embedding.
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
              </span>
              {t.segment && (
                <>
                  <i>+</i>
                  <span>
                    {value(t.segment[0])}
                    <small>Sentence</small>
                  </span>
                </>
              )}{' '}
              ={' '}
              <b>
                {value(token[0] + position[0] + (t.segment?.[0] ?? 0))}
                <small>{bert ? 'Before rescaling' : 'Input'}</small>
              </b>
            </div>
            <small>First number of {token.length} · rounded</small>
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
                {bert
                  ? 'BERT can look in both directions.'
                  : 'GPT-2 can look back, but can’t see later words.'}{' '}
                For {piece(at)}, the strongest link in this head is{' '}
                {key === at ? 'to itself' : <>to {piece(key)}</>}.
              </>
            )}{' '}
            A head is one way to combine clues. A strong link alone can’t tell you what “it” means.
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
            Each piece gets an update from a small network called the MLP. First it expands the list,
            then brings it back to its original size. {bert ? 'BERT' : 'GPT-2'} repeats attention and
            this update across <b>{t.headRows.length} layers</b>.
          </p>
          <div className="example-data">
            <div className="visual-line mlp-sizes">
              <span>{block.residual.length}</span>
              <ArrowRight size={15} />
              <b>{block.hidden.length.toLocaleString('en-US')}</b>
              <ArrowRight size={15} />
              <span>{block.output.length}</span>
            </div>
            <small>
              List sizes · Layer {layer + 1} of {t.headRows.length}
            </small>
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
