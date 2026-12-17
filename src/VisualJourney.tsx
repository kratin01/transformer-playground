import { useEffect, useLayoutEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Lightbulb,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react'
import { Selector, type ViewProps } from './Attention'
import { JourneyScene } from './JourneyScene'
import { chapters, question, lastChapter, rowPeak, short, layerLabels, type Start } from './journey'
import { percent, visible, word, tone } from './utils'
import type { Choice } from './model/distribution'
import { lionPrompts, compareHeads, pronoun, noun } from './model/comparison'
import { bertExamples } from './model/wordpiece'
type Props = ViewProps & {
  start: Start
  blocked: boolean
  dirty: boolean
  text: string
  choices: Choice[]
  disabled: boolean
  done: boolean
  completion: string
  append: (id: number) => void
  branch?: { other: number; previous?: Choice }
  substitute: () => void
  more: () => void
  settings: () => void
  undo?: () => void
  step: () => void
  tryExample: (s: string, chapter: number) => void
  explore: (stage: number) => void
}
const durations = [0, 6200, 8200, 6400, 9200, 7500, 8100, 0]
const detailStages = [0, 0, 1, 2, 2, 3, 3, 4]
function Strip({ values }: { values: Float32Array }) {
  const part = values.subarray(0, 32)
  const peak = Math.max(...part.map(Math.abs)) || 1
  return (
    <div className="j-strip" aria-label="First 32 values">
      {Array.from(part, (v, i) => (
        <i
          key={i}
          title={'Value ' + (i + 1) + ' · ' + v.toFixed(5)}
          style={{
            background: v < 0 ? 'var(--c1)' : 'var(--mint)',
            opacity: 0.17 + 0.83 * Math.sqrt(Math.abs(v) / peak),
          }}
        />
      ))}
    </div>
  )
}
function JourneyOutput({
  choices,
  append,
  disabled,
  done,
  labels,
  completion,
  more,
  settings,
  undo,
  step,
  trace,
}: Props) {
  const bert = trace.maskAt !== undefined
  return (
    <>
      {!done && (
        <div className="j-ranks">
          {choices.slice(0, 4).map((c) => (
            <button
              key={c.id}
              disabled={disabled}
              onClick={() => append(c.id)}
              title={JSON.stringify(labels[c.id]) + ' · ID ' + c.id}
            >
              <b>{word(labels[c.id])}</b>
              <span>
                <i style={{ width: (100 * c.p) / choices[0].p + '%' }} />
              </span>
              <em>{percent(c.p)}</em>
              <Plus size={14} />
            </button>
          ))}
        </div>
      )}
      {completion && (
        <div className="j-note" role="status">
          {completion}
        </div>
      )}
      <div className="j-row">
        {!done && (
          <button className="text-link" onClick={more}>
            All guesses <ArrowUpRight size={13} />
          </button>
        )}
        {!bert && (
          <div className="j-row">
            {undo && (
              <button
                className="j-mini"
                onClick={undo}
                aria-label="Undo last token"
                title="Undo last token"
              >
                <Undo2 size={15} />
              </button>
            )}
            {!done && (
              <>
                <button
                  className="j-mini"
                  onClick={settings}
                  title="Choosing tokens"
                  aria-label="How to choose the next piece"
                >
                  <SlidersHorizontal size={14} />
                </button>
                <button className="j-mini" disabled={disabled} onClick={step}>
                  Step <ArrowRight size={14} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}
export function Journey(props: Props) {
  const {
    trace: t,
    ids,
    labels,
    start,
    blocked,
    dirty,
    text,
    choices,
    branch,
    done,
    inspect,
    compare,
    explore,
    tryExample,
  } = props
  const { layer, head, at, maskAt } = t
  const bert = maskAt !== undefined,
    model = bert ? 'BERT' : 'GPT-2',
    n = t.layerSamples.length,
    heads = bert ? 8 : 12
  const words = ids.map((id) => labels[id])
  const focus = short(words[at], 18),
    sample = words.map((s, i) => i + 1 + ' · ' + short(s, 18))
  const { target, allowed } = question(t, words)
  const row = t.matrix[at],
    peak = rowPeak(row)
  const [chapter, setChapter] = useState(start.chapter)
  const [running, setRunning] = useState(start.play)
  const [speed, setSpeed] = useState(1)
  const [answer, setAnswer] = useState<boolean | 'skip'>()
  const [compareResult, setCompareResult] = useState<{
    label: string
    score: number
    id: number
    example: string
  }>()
  const elapsed = useRef(0),
    meter = useRef<HTMLSpanElement>(null)
  const previous = useRef(start),
    lastFocus = useRef({ ids, at })
  const quiz = chapter === 3,
    waiting = quiz && answer === undefined,
    end = chapter === lastChapter
  const isPlaying = running && !end && !blocked && !waiting
  function go(ch: number, play = false) {
    elapsed.current = 0
    setRunning(play && ch > 0 && ch < lastChapter)
    setChapter(ch)
    if (ch === 3) setAnswer(undefined)
    if (meter.current) meter.current.style.transform = 'scaleX(0)'
  }
  useLayoutEffect(() => {
    if (previous.current !== start) {
      previous.current = start
      go(start.chapter, start.play)
    }
  }, [start])
  useLayoutEffect(() => {
    if (lastFocus.current.ids === ids && lastFocus.current.at !== at) setRunning(false)
    lastFocus.current = { ids, at }
    setAnswer(undefined)
  }, [at, ids])
  useEffect(() => {
    if (dirty) setRunning(false)
  }, [dirty])
  useEffect(() => {
    const stop = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRunning(false)
    }
    window.addEventListener('keydown', stop)
    return () => window.removeEventListener('keydown', stop)
  }, [])
  useEffect(() => {
    if (!isPlaying) return
    let frame = 0,
      last = performance.now()
    function tick(now: number) {
      if (!document.hidden) elapsed.current += Math.max(0, now - last) * speed
      last = now
      const fraction = Math.min(1, elapsed.current / durations[chapter])
      if (meter.current) meter.current.style.transform = 'scaleX(' + fraction + ')'
      if (fraction >= 1) go(chapter + 1, true)
      else frame = requestAnimationFrame(tick)
    }
    const resetClock = () => {
      last = performance.now()
    }
    document.addEventListener('visibilitychange', resetClock)
    frame = requestAnimationFrame(tick)
    return () => {
      document.removeEventListener('visibilitychange', resetClock)
      cancelAnimationFrame(frame)
    }
  }, [chapter, isPlaying, speed])
  function pause() {
    setRunning(false)
  }
  function select(i: number, l = layer, h = head) {
    pause()
    inspect(l, h, i)
  }
  function play() {
    if (end || chapter === 0) go(1, true)
    else if (waiting) {
      setAnswer('skip')
      setRunning(true)
    } else setRunning(!running)
  }
  const lion = !bert && lionPrompts.includes(text) && at === pronoun
  const best = lion && chapter === 4 ? compareHeads(t, noun).ranked[0] : undefined
  const bark = bert && bertExamples.slice(0, 2).includes(text)
  const tryOther = () => {
    const other = bert
      ? bertExamples[Number(text === bertExamples[0])]
      : lionPrompts[Number(text === lionPrompts[0])]
    if (bert)
      setCompareResult({
        label: word(labels[choices[0].id]),
        score: choices[0].p,
        id: choices[0].id,
        example: other,
      })
    tryExample(other, bert ? 7 : 4)
  }
  const titles = [
    'Follow a prediction',
    'Split the sentence',
    'Give each piece a starting point',
    'Which clues can it use?',
    'Mix the clues',
    'Update each piece',
    'Repeat the process',
    done ? 'End of this run' : bert ? 'Fill the blank' : 'Pick the next piece',
  ]
  const layerPicker = <Selector title="Layer" value={layer} count={n} change={(l) => select(at, l)} />
  const contrast = lion && (
    <button className="j-mini" onClick={tryOther}>
      <RotateCcw size={14} /> Try “{text === lionPrompts[0] ? 'was too deep' : 'could not swim'}”
    </button>
  )
  const state = compareResult?.example === text ? compareResult : undefined
  const active = 'Step ' + chapter + ' of ' + lastChapter
  return (
    <section className={'journey panel' + (dirty ? ' j-stale' : '')} aria-label="Visual Journey">
      <nav className="j-nav" inert={dirty} aria-label="Journey chapters">
        {chapters.map((name, i) => (
          <button
            key={name}
            aria-label={name}
            title={name}
            aria-current={chapter === i ? 'step' : undefined}
            onClick={() => go(i)}
            className={chapter === i ? 'here' : chapter > i ? 'visited' : ''}
          >
            {i === 0 ? <Box size={16} /> : <i>{i}</i>}
            <span>{name}</span>
          </button>
        ))}
      </nav>
      <div className="j-body" inert={dirty}>
        <JourneyScene
          trace={t}
          ids={ids}
          words={words}
          labels={labels}
          choices={choices}
          done={done}
          chapter={chapter}
          lion={lion}
          reveal={!waiting}
          go={go}
          select={(i) => select(i)}
          chooseLayer={(l) => select(at, l)}
          append={props.append}
          pause={pause}
        />
        <article className="j-lesson">
          <div className="j-copy">
            <div className="j-row j-status">
              <span className="j-overline">
                {chapter === 0 ? 'Model overview' : active + '  /  ' + chapters[chapter]}
              </span>
              {chapter !== 0 && !end && (
                <button
                  className="j-speed"
                  onClick={() => setSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : s === 2 ? 0.5 : 1))}
                  aria-label={'Playback speed ' + speed + ' times'}
                >
                  {speed}×
                </button>
              )}
            </div>
            <h2 aria-live="polite">{titles[chapter]}</h2>
            {chapter === 0 && (
              <>
                <p>
                  {bert
                    ? 'How does BERT fill a blank? Follow a piece through the model and see what it can learn from both sides.'
                    : 'How does GPT-2 choose what comes next? Follow one piece through the model, then pick what it writes.'}
                </p>
                <div className="j-facts">
                  <button onClick={() => go(1)}>
                    <strong>{ids.length}</strong>Tokens
                  </button>
                  <button onClick={() => go(6)}>
                    <strong>{n}</strong>Layers
                  </button>
                  <button onClick={() => go(4)}>
                    <strong>{heads}</strong>Heads / layer
                  </button>
                </div>
                <div className="j-row j-focus">
                  <span>Follow a piece</span>
                  <Selector title="Token" value={at} options={sample} change={(i) => select(i)} />
                </div>
                <button className="text-link j-skip" onClick={() => go(7)}>
                  Jump to the guesses <ArrowRight size={15} />
                </button>
                <details>
                  <summary>How do I read the map?</summary>
                  <p>
                    The model updates every piece. The tiles show some of the numbers for “{focus}”. Each
                    layer mixes clues and then updates each piece separately. The two dotted paths add
                    earlier information back. The stack shows all {n} layers, including the one shown in
                    detail.
                  </p>
                  <p>
                    {bert
                      ? 'BERT makes its guess at the blank.'
                      : 'GPT-2 makes its guess at the final position.'}{' '}
                    The animation replays the calculation at reading speed.
                  </p>
                </details>
              </>
            )}
            {chapter === 1 && (
              <>
                <p>
                  {model} splits your text into pieces called <b>tokens</b>.{' '}
                  {bert
                    ? 'Including the special markers, there are ' + ids.length + ' tokens.'
                    : ids.length === 1
                      ? 'This text fits in one token.'
                      : 'This text uses ' + ids.length + ' tokens.'}{' '}
                  Each one has a dictionary number called an ID.
                </p>
                <div className="j-note">
                  <div className="j-row">
                    <b className="j-word" style={tone(at)}>
                      {short(visible(words[at]), 16)}
                    </b>
                    <ArrowRight size={16} />
                    <b className="mono">ID {ids[at]}</b>
                  </div>
                  <p>
                    {bert
                      ? '[CLS] and [SEP] mark the edges. [MASK] holds the blank. A ## piece continues a word.'
                      : 'A dot marks a space. “robot” and “·robot” can have different IDs.'}
                  </p>
                </div>
                <p>
                  Choose a piece above to follow it.
                  {ids.length > 6 ? ' The diagram shows a window around your selection.' : ''}
                </p>
              </>
            )}
            {chapter === 2 && (
              <>
                <p>
                  “{focus}” points to a row of <b>{t.token.length} numbers</b> learned during training.
                  That row is its embedding. The model adds a second list for position {at + 1}
                  {bert ? ' and a third for the sentence group' : ''}.
                </p>
                <div className="j-note">
                  <div className="j-row">
                    Token alone <span>First 32 values</span>
                  </div>
                  <Strip values={t.token} />
                  <span>{bert ? 'Combined and normalized' : 'With position'}</span>
                  <Strip values={t.firstInput} />
                  <p>Mint is positive. Purple is negative. Each strip has its own brightness scale.</p>
                </div>
              </>
            )}
            {chapter === 3 && (
              <>
                <p>
                  At position {at + 1}, can <b>“{focus}”</b> use{' '}
                  <b>
                    {target === at
                      ? 'itself'
                      : '“' + short(words[target], 14) + '” at position ' + (target + 1)}
                  </b>{' '}
                  in {model}?
                </p>
                <div className="j-answers">
                  {[true, false].map((a) => (
                    <button
                      key={String(a)}
                      aria-pressed={a === answer}
                      className="ghost"
                      onClick={() => {
                        setAnswer(a)
                        if (!waiting) pause()
                      }}
                    >
                      {answer !== undefined && a === allowed && <Check size={16} />}
                      {a ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
                {waiting ? (
                  <div className="j-note">
                    <CircleHelp size={16} /> Make a prediction. We’ll reveal the pieces this position can
                    use.
                  </div>
                ) : (
                  <div className="j-note" role="status">
                    <b>
                      {answer === 'skip'
                        ? allowed
                          ? 'Yes.'
                          : 'No.'
                        : answer === allowed
                          ? 'You got it.'
                          : allowed
                            ? 'It can.'
                            : 'It can’t.'}
                    </b>{' '}
                    {bert
                      ? 'BERT uses clues on both sides, including words after the blank.'
                      : 'GPT-2 can use itself and earlier pieces. Later words are hidden at this position.'}
                    {lion && <p>You know how the sentence ends. At “it”, the model doesn’t yet.</p>}
                  </div>
                )}
                {!waiting && contrast}
              </>
            )}
            {chapter === 4 && (
              <>
                <p>
                  One <b>head</b> is one way of combining clues. Here “{focus}” gives the biggest share
                  to {peak === at ? 'itself' : '“' + short(words[peak], 16) + '”'}{' '}
                  <b>({percent(row[peak])})</b>.
                </p>
                <div className="j-row j-pickers">
                  {layerPicker}
                  <Selector
                    title="Head"
                    count={heads}
                    value={head}
                    change={(h) => select(at, layer, h)}
                  />
                </div>
                {best ? (
                  <div className="j-note">
                    <div className="j-row">
                      <b>it → lion</b>
                      <b className="mono">{percent(row[noun])}</b>
                    </div>
                    <p>
                      Change the ending and this number stays the same. Change the head and it can jump.
                      Neither score tells us what “it” refers to.
                    </p>
                    <div className="j-compare">
                      {contrast}
                      <button
                        className="j-mini"
                        title="Switch between the original head and the one with the highest share for lion"
                        onClick={() =>
                          best.layer === layer && best.head === head
                            ? select(at, n - 1, heads - 1)
                            : select(at, best.layer, best.head)
                        }
                      >
                        {best.layer === layer && best.head === head
                          ? 'Back to original head'
                          : 'Try strongest link · ' + percent(best.weight)}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p>
                    Thicker lines mean a larger share. A strong link alone can’t tell us what a word
                    means.
                  </p>
                )}
                <div className="j-row">
                  <button
                    className="text-link"
                    onClick={() => {
                      pause()
                      compare(at, lion ? noun : peak)
                    }}
                  >
                    Compare heads <ArrowUpRight size={14} />
                  </button>
                  <button
                    className="text-link"
                    onClick={() => {
                      pause()
                      props.open('qkv')
                    }}
                  >
                    Q, K, V <ArrowUpRight size={14} />
                  </button>
                </div>
              </>
            )}
            {chapter === 5 && (
              <>
                <p>
                  Attention mixed clues from different pieces. Now a small network called the <b>MLP</b>{' '}
                  works on “{focus}” by itself.
                </p>
                <div className="j-note">
                  <b className="mono">
                    {t.token.length} → {t.block.activated.length.toLocaleString('en-US')} →{' '}
                    {t.token.length}
                  </b>
                  <p>
                    It expands the list, reshapes the numbers and shrinks it again. The side path adds
                    the earlier list back so the update can build on it.
                  </p>
                </div>
                <p>
                  {bert
                    ? 'BERT adjusts the scale after adding each update.'
                    : 'GPT-2 adjusts the scale before attention and before the MLP.'}{' '}
                  This is called normalization.
                </p>
              </>
            )}
            {chapter === 6 && (
              <>
                <p>
                  Each layer builds on the previous one. Click any layer to see how “{focus}” changes
                  across <b>{n} rounds</b>.
                </p>
                <div className="j-row">
                  {layerPicker}
                  <span className="j-dim">First 32 numbers</span>
                </div>
                <div className="j-note">
                  Before layer {layer + 1}
                  <Strip values={t.block.input} />
                  After layer {layer + 1}
                  <Strip values={t.block.output} />
                  <p>Mint is positive. Purple is negative. Each strip uses its own scale.</p>
                </div>
                <details
                  onToggle={(e) => {
                    if (e.currentTarget.open) pause()
                  }}
                >
                  <summary>Inside one layer</summary>
                  <p>
                    {layerLabels(bert).join(' → ')}. Each addition keeps a path for earlier information.
                  </p>
                </details>
              </>
            )}
            {end && (
              <>
                <p>
                  {done
                    ? props.undo
                      ? 'Undo a step or enter a new prompt.'
                      : 'Enter a shorter prompt to continue.'
                    : bert
                      ? 'BERT uses the blank’s updated numbers to score every token. Pick one to preview it.'
                      : 'GPT-2 uses the updated numbers at the last piece, “' +
                        short(words.at(-1)!, 15) +
                        '”, to predict what follows. Pick a token to continue.'}
                </p>
                <JourneyOutput {...props} />
                {!done && !bert && branch && (
                  <div className="j-note">
                    {branch.previous && (
                      <div role="status" className="j-branches">
                        <div>
                          After “{short(labels[branch.other], 12)}”{' '}
                          <b>
                            “{short(labels[branch.previous.id], 12)}” · {percent(branch.previous.p)}
                          </b>
                        </div>
                        <div>
                          After “{short(words.at(-1)!, 12)}”{' '}
                          <b>
                            “{short(labels[choices[0].id], 12)}” · {percent(choices[0].p)}
                          </b>
                        </div>
                      </div>
                    )}
                    <button className="j-mini" onClick={props.substitute}>
                      <RotateCcw size={13} /> Try “{short(labels[branch.other], 16)}” instead
                    </button>
                  </div>
                )}
                {!done && bark && (
                  <>
                    {state && (
                      <p className="j-delta" role="status">
                        “{state.label}” went from {percent(state.score)} to{' '}
                        {percent(choices.find((c) => c.id === state.id)?.p ?? 0)}.
                      </p>
                    )}
                    <button className="j-mini" onClick={tryOther}>
                      <RotateCcw size={13} /> Change to “
                      {text === bertExamples[0] ? 'ringing' : 'barking'}”
                    </button>
                  </>
                )}
                {!done && (
                  <details>
                    <summary>How do scores become chances?</summary>
                    <p>
                      {bert
                        ? 'The blank gets one last update.'
                        : 'GPT-2 adjusts the scale one last time.'}{' '}
                      The model compares the resulting numbers with its{' '}
                      {labels.length.toLocaleString('en-US')} dictionary entries. Softmax turns the
                      scores into shares that total 100% before rounding. The chart shows the leaders.
                    </p>
                  </details>
                )}
              </>
            )}
            {chapter !== 0 && (
              <button className="text-link j-explore" onClick={() => explore(detailStages[chapter])}>
                Inspect in Explore <ArrowUpRight size={14} />
              </button>
            )}
          </div>
          <div className="j-transport">
            <div className="j-meter">
              <span ref={meter} />
            </div>
            {chapter === 0 ? (
              <button className="primary j-start" onClick={play}>
                <Play fill="currentColor" size={16} /> Play journey
              </button>
            ) : (
              <div className="j-row">
                <button className="ghost" onClick={() => go(chapter - 1)} aria-label="Previous chapter">
                  <ChevronLeft size={17} />
                </button>
                <button
                  className={end ? 'ghost' : 'primary'}
                  aria-label={
                    waiting
                      ? 'Reveal and play'
                      : isPlaying
                        ? 'Pause journey'
                        : end
                          ? 'Replay journey'
                          : 'Play journey'
                  }
                  onClick={play}
                >
                  {isPlaying ? (
                    <Pause size={16} />
                  ) : end ? (
                    <RotateCcw size={16} />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                  {waiting ? 'Reveal' : isPlaying ? 'Pause' : end ? 'Replay' : 'Play'}
                </button>
                <button
                  className={end ? 'primary' : 'ghost'}
                  onClick={() => go(end ? 0 : chapter + 1)}
                  aria-label={end ? 'Return to map' : waiting ? 'Skip question' : 'Next chapter'}
                >
                  {end ? 'Map' : waiting ? 'Skip' : 'Next'}
                  {end ? <Box size={15} /> : <ChevronRight size={16} />}
                </button>
              </div>
            )}
          </div>
        </article>
      </div>
      {dirty && (
        <div className="j-shield">
          <Lightbulb size={24} />
          <b>Ready for a new journey?</b>
          <p>Run the model to use your edited text.</p>
        </div>
      )}
    </section>
  )
}
