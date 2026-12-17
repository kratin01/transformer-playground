import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { ModeSwitch, Walkthrough, Finish } from './Walkthrough'
import { initialTour, OUTPUT, transition } from './tour'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  Cpu,
  LoaderCircle,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  StepForward,
  Sun,
  Undo2,
  X,
} from 'lucide-react'
import { type Prediction, type Reply, type Request } from './model/engine.worker'
import { LIMIT } from './model/decoder'
import { defaults, distribution, pick, rank, type Choice } from './model/distribution'
import { EOS } from './model/tokenizer'
import { examples, label, percent, tone, word } from './utils'
import { Explorer, QKV } from './Explorer'
import { Candidates, Controls, Guide, Modal, ModelInfo } from './Dialogs'
import { CompareHeads } from './CompareHeads'
import { lionPrompts, noun, pronoun } from './model/comparison'

import { bertExamples, fillBlank } from './model/wordpiece'
import { Journey } from './VisualJourney'
import { initialMode, lastChapter, type Mode, type Start } from './journey'
const titles = {
  guide: 'Playground guide',
  qkv: 'How attention works',
  settings: 'How to choose the next piece',
  candidates: 'All predictions',
  model: 'Model & tokenizer',
  compare: 'Compare attention heads',
}
type Dialog = keyof typeof titles

type Saved = { text: string; draft: string; ids?: number[]; base: number }
export default function App() {
  const [bert, setBert] = useState(new URLSearchParams(location.search).get('model') === 'bert')
  const [light, setLight] = useState(false)
  const previous = useRef<Record<string, Saved>>({})
  const id = bert ? 'bert' : 'gpt2'
  return (
    <Playground
      key={id}
      bert={bert}
      light={light}
      setLight={setLight}
      saved={previous.current[id]}
      changeModel={(saved) => {
        previous.current[id] = saved
        const url = new URL(location.href)
        url.searchParams.delete('example')
        if (bert) url.searchParams.delete('model')
        else url.searchParams.set('model', 'bert')
        history.replaceState(null, '', url)
        setBert(!bert)
      }}
    />
  )
}

function Playground({
  bert,
  light,
  setLight,
  saved,
  changeModel,
}: {
  bert: boolean
  light: boolean
  setLight: (value: boolean) => void
  saved?: Saved
  changeModel: (s: Saved) => void
}) {
  const demo = !bert && !saved && new URLSearchParams(location.search).get('example') === 'lion'
  const [mode, setMode] = useState(() => initialMode(location.search))
  const journey = mode === 'journey'
  const [route, setRoute] = useState<Start>({ chapter: demo ? 3 : 0, play: false })
  const restart = (chapter = 0, play = false) => setRoute({ chapter, play })
  const initialPrompt = saved?.text ?? (bert ? bertExamples[0] : demo ? lionPrompts[0] : examples[0])
  const modelName = bert ? 'BERT Small' : 'GPT-2 Small'
  const [filled, setFilled] = useState<number>()
  const [copiedFill, setCopiedFill] = useState(false)
  const restore = useRef(saved)

  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [menu, setMenu] = useState(false)
  const [draft, setDraft] = useState(saved?.draft ?? initialPrompt)
  const [target, setTarget] = useState<number | undefined>(demo ? noun : undefined)
  const lessonPending = useRef(demo && !journey)
  const [labels, setLabels] = useState<string[]>([])
  const [progress, setProgress] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const [result, setResult] = useState<Prediction>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState(false)
  const [base, setBase] = useState(0)
  const [tour, dispatch] = useReducer(
    transition,
    new URLSearchParams(location.search).get('mode') === 'guided',
    initialTour,
  )
  const { stage, guided } = tour
  const teaching = guided && stage !== OUTPUT
  const workspace = useRef<HTMLDivElement>(null)
  const [settings, setSettings] = useState(defaults)
  const [branch, setBranch] = useState<{ other: number; previous?: Choice }>()
  const [auto, setAuto] = useState(0)
  const [copied, setCopied] = useState(false)
  const worker = useRef<Worker | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const chips = useRef<HTMLDivElement>(null)
  const seq = useRef(0)
  const newPrompt = useRef(true)
  const exampleMenu = useRef<HTMLDivElement>(null)

  function post(data: Request) {
    worker.current?.postMessage(data)
  }
  useEffect(() => {
    const w = new Worker(new URL('./model/engine.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = ({ data: d }: MessageEvent<Reply>) => {
      if (d.type === 'loaded') {
        setLabels(d.labels)
        post({
          type: 'run',
          seq: ++seq.current,
          text: initialPrompt,
          follow: journey,
          ids: bert ? undefined : saved?.ids,
          layer: demo ? 11 : 0,
          head: demo ? 11 : 0,
          at: demo ? pronoun : undefined,
        })
      } else if (d.type === 'progress') {
        setProgress(d.fraction)
        setRetrying(false)
      } else if (d.type === 'retry') setRetrying(true)
      else if (d.type === 'error') {
        lessonPending.current = false
        if (d.fatal) w.terminate()
        setError(d.message)
        setFatal(!!d.fatal)
        dispatch({ type: 'pause' })
        setBusy(false)
        setAuto(0)
      } else if (d.seq === seq.current && d.type === 'result') {
        const r = d.result
        if (newPrompt.current) setBase(restore.current?.base || r.ids.length)
        setResult(r)
        if (lessonPending.current) {
          lessonPending.current = false
          dispatch({ type: 'seek', stage: 2 })
          setDialog('compare')
        }
        setDraft(restore.current?.draft ?? r.text)
        restore.current = undefined
        setBusy(false)
        if (r.ids.at(-1) === EOS || r.ids.length >= LIMIT) setAuto(0)
      } else if (d.seq === seq.current && d.type === 'trace') {
        setResult((prev) => prev && { ...prev, trace: d.trace })
      }
    }
    w.onerror = () => {
      setError('Your browser couldn’t start the model. Reload to try again.')
      setFatal(true)
      dispatch({ type: 'pause' })
      setBusy(false)
      setAuto(0)
    }
    w.postMessage({ base: new URL('./', document.baseURI).href, bert })
    return () => w.terminate()
  }, [])
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!exampleMenu.current?.contains(e.target as Node)) setMenu(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dispatch({ type: 'pause' })
        setMenu(false)
        setAuto(0)
      }
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  useLayoutEffect(() => {
    const el = input.current!
    let width = -1
    const resize = () => {
      if (width === el.clientWidth) return
      width = el.clientWidth
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 1 + 'px'
      el.style.overflowY = el.scrollHeight > 150 ? 'auto' : 'hidden'
      if (result?.text === draft) el.scrollTop = el.scrollHeight
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [draft, result?.text, mode])
  useLayoutEffect(() => {
    const list = chips.current
    if (!list) return
    const focus = list.querySelector<HTMLElement>('.j-current')
    if (focus) {
      const chip = focus.getBoundingClientRect(),
        box = list.getBoundingClientRect()
      if (chip.left < box.left || chip.right > box.right)
        list.scrollLeft += chip.left - box.left + (chip.width - box.width) / 2
    } else list.scrollLeft = list.scrollWidth
  }, [result?.ids, result?.trace.at, mode])

  const ids = result?.ids || []
  const dirty = result?.text !== draft
  const done = !bert && (ids.at(-1) === EOS || ids.length >= LIMIT)
  const disabled = busy || dirty || done || teaching
  const blocked = busy || dirty || !!dialog || menu || fatal
  const logits = result?.logits
  const order = useMemo(() => logits && rank(logits), [logits])
  const choices = useMemo(
    () => (logits && order ? distribution(logits, order, settings) : []),
    [logits, order, settings],
  )
  const generated = ids.length - base
  const completion =
    bert && filled !== undefined && result && !dirty ? fillBlank(result.text, labels[filled]) : ''
  function switchModel() {
    hold()
    changeModel({ text: result?.text ?? initialPrompt, ids: result?.ids, base, draft })
  }
  const top = choices.slice(0, 5)

  function seek(stage: number) {
    setAuto(0)
    dispatch({ type: 'seek', stage })
  }
  function replay() {
    if (busy || dirty) return
    setAuto(0)
    dispatch({ type: 'start' })
  }
  function changeMode(next: Mode) {
    if (next === mode) return
    const on = next === 'guided'
    setMode(next)
    if (next === 'journey') restart()
    setAuto(0)
    setMenu(false)
    dispatch({ type: 'mode', guided: on, ready: !!result && !dirty && !busy })
    const url = new URL(location.href)
    url.searchParams.set('mode', next)
    history.replaceState(null, '', url)
  }
  // A manual inspection holds the current stage until the reader presses Play.
  function hold() {
    dispatch({ type: 'pause' })
    setAuto(0)
  }
  const scrollOnRun = useRef(false)
  useLayoutEffect(() => {
    if (busy || !scrollOnRun.current || !workspace.current) return
    scrollOnRun.current = false
    if ((guided || journey) && !dirty && !error) {
      const bounds = workspace.current.getBoundingClientRect()
      if (bounds.bottom > window.innerHeight + 5 || bounds.top < 0) {
        workspace.current.scrollIntoView({
          block: 'start',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
      }
    }
  }, [guided, journey, busy, dirty, error])
  function run(value: string | number[], review = false, lesson = false, destination?: Start) {
    if (busy) return
    setFilled(undefined)
    setCopiedFill(false)
    // Keep one alternative from this exact prefix. Compare only explicit substitutions.
    if (journey && !bert && Array.isArray(value) && value.length === ids.length + 1) {
      const other = choices.find((c) => c.id !== value.at(-1) && c.id !== EOS)
      setBranch(other ? { other: other.id } : undefined)
    } else if (
      journey &&
      !bert &&
      Array.isArray(value) &&
      value.length === ids.length &&
      ids.length > base &&
      value.at(-1) !== ids.at(-1)
    ) {
      setBranch({ other: ids.at(-1)!, previous: choices[0] })
    } else setBranch(undefined)
    lessonPending.current = lesson && (!journey || dialog === 'compare')
    if (journey && dialog !== 'compare') {
      if (destination) setRoute(destination)
      else if (typeof value !== 'string') restart(lastChapter)
      else if (lesson) restart(3)
      else restart(1, true)
      scrollOnRun.current = typeof value === 'string'
    }
    if (guided && !lesson) {
      const stopped = typeof value !== 'string' && (value.at(-1) === EOS || value.length >= LIMIT)
      if (review || stopped) seek(OUTPUT)
      else dispatch({ type: 'start' })
      scrollOnRun.current = true
    }
    const { layer = 0, head = 0 } = result?.trace || {}
    setError('')
    setBusy(true)
    setMenu(false)
    newPrompt.current = typeof value === 'string'
    if (typeof value === 'string') {
      setDraft(value)
      setAuto(0)
      const startLesson = lesson && dialog !== 'compare'
      if (startLesson) setTarget(noun)
      post({
        type: 'run',
        seq: ++seq.current,
        layer: startLesson ? 11 : layer,
        head: startLesson ? 11 : head,
        text: value,
        follow: journey,
        at: lesson ? pronoun : undefined,
      })
    } else post({ type: 'run', seq: ++seq.current, layer, head, ids: value })
  }
  function inspect(layer: number, head: number, at: number) {
    if (!busy) post({ type: 'inspect', seq: seq.current, layer, head, at })
    hold()
  }
  function append(id: number) {
    if (disabled) return
    setDialog(null)
    setAuto(0)
    if (bert) {
      setFilled(id)
      setCopiedFill(false)
      return
    }
    run([...ids, id])
  }
  function step() {
    if (!disabled) run([...ids, pick(choices, settings.mode).id])
  }
  useEffect(() => {
    if (!auto || disabled || blocked) return
    const id = setTimeout(
      () => {
        step()
        setAuto((n) => Math.max(0, n - 1))
      },
      guided ? 4000 / tour.speed : 650,
    )
    return () => clearTimeout(id)
  }, [auto, disabled, choices, guided, tour.speed, blocked])
  function open(name: Dialog) {
    setAuto(0)
    setDialog(name)
  }
  function reset() {
    if (busy) return
    hold()
    setFilled(undefined)
    if (dirty && result) {
      setDraft(result.text)
      setError('')
    } else if (generated > 0) run(ids.slice(0, base), true)
    else {
      setDraft('')
      input.current?.focus()
    }
  }
  async function copyText() {
    try {
      await navigator.clipboard.writeText(draft)
      setCopied(true)
      setTimeout(() => setCopied(false), 1300)
    } catch {
      input.current?.select()
      setError('Text selected. Use Ctrl+C to copy.')
    }
  }
  function compare(query: number, key?: number) {
    if (busy) return
    if (result && result.trace.at !== query) inspect(result.trace.layer, result.trace.head, query)
    hold()
    setTarget(key)
    setDialog('compare')
  }
  const view = result && {
    ids,
    labels,
    trace: result.trace,
    inspect,
    open,
    compare,
    compareTarget: target,
    comparing: dialog === 'compare',
  }
  return (
    <div className={'app' + (light ? ' light' : '') + (journey ? ' journey-on' : '')}>
      <header className="topbar">
        <div className="shell row">
          <div className="brand">
            <img src="./mark.svg" alt="" />
            <h1>
              Transformer <span>Playground</span>
            </h1>
          </div>
          <ModeSwitch mode={mode} change={changeMode} />
          <div className="actions">
            <button
              onClick={() => open('model')}
              className="model"
              title="View the model, tokenizer and embeddings"
              aria-label={modelName + ' details'}
            >
              <i className={'dot' + (fatal ? ' failed' : '')} />
              {modelName} <span className="spec-label">· Details</span>
              <ChevronDown size={14} />
            </button>
            <span className="divider" />
            <button className="guide-link" aria-label="Guide" onClick={() => open('guide')}>
              <BookOpen size={17} />
              <span>Guide</span>
            </button>
            <button
              className="icon theme"
              aria-label="Toggle color theme"
              title="Toggle color theme"
              onClick={() => setLight(!light)}
            >
              {light ? <Moon size={18} /> : <Sun size={18} />}
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        <section className="panel prompt">
          <div className="row prompt-title">
            <div className="task-switch" role="group" aria-label="Choose a model">
              <button
                aria-pressed={!bert}
                onClick={() => bert && switchModel()}
                title="GPT-2 Small · About 130 MB on first use"
              >
                GPT-2 <span>Continue text</span>
              </button>
              <button
                aria-pressed={bert}
                onClick={() => !bert && switchModel()}
                title="BERT Small · About 30 MB on first use"
              >
                BERT <span>Fill a blank</span>
              </button>
            </div>
            <div className="actions">
              {journey && (
                <button
                  className="j-experiment"
                  disabled={busy}
                  onClick={() =>
                    bert
                      ? run(bertExamples[0], false, false, { chapter: 3, play: false })
                      : run(lionPrompts[0], false, true)
                  }
                >
                  <Sparkles size={14} />
                  {bert ? 'Barking or ringing?' : 'Lion & river'}
                </button>
              )}
              <div className="examples" ref={exampleMenu}>
                <button
                  className="example"
                  aria-expanded={menu}
                  disabled={busy}
                  onClick={() => {
                    setMenu(!menu)
                    setAuto(0)
                  }}
                >
                  <Sparkles size={15} />
                  Examples
                  <ChevronDown size={13} />
                </button>
                {menu && (
                  <div className="menu">
                    {!bert && (
                      <button className="lion-demo" onClick={() => run(lionPrompts[0], false, true)}>
                        What can “it” see? · Lion &amp; river <ArrowRight size={14} />
                      </button>
                    )}
                    {(bert ? bertExamples : examples).map((e) => (
                      <button key={e} onClick={() => run(e)}>
                        {e}
                        <ArrowRight size={14} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span className="divider" />
              <button
                className="icon"
                aria-label="Copy text"
                title="Copy text"
                onClick={copyText}
                disabled={!draft}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
              </button>
              <button
                className="icon"
                aria-label="Reset prompt"
                title={
                  dirty
                    ? 'Restore previous prompt'
                    : generated
                      ? 'Remove generated tokens'
                      : 'Clear prompt'
                }
                disabled={busy}
                onClick={reset}
              >
                <RotateCcw size={16} />
              </button>
            </div>
          </div>
          {bert && (
            <div className="blank-hint">
              <span>
                Use <b>___</b> for one missing piece. BERT reads both sides.
              </span>
              <button
                className="text-link"
                disabled={busy || fatal}
                onClick={() => {
                  const el = input.current!
                  const start = el.selectionStart,
                    end = el.selectionEnd
                  const value = draft.slice(0, start) + '___' + draft.slice(end)
                  setDraft(value)
                  setFilled(undefined)
                  setError('')
                  hold()
                  requestAnimationFrame(() => {
                    el.focus()
                    el.setSelectionRange(start + 3, start + 3)
                  })
                }}
              >
                Insert blank
              </button>
            </div>
          )}
          <div className="editor">
            <textarea
              id="prompt"
              rows={1}
              maxLength={4096}
              ref={input}
              spellCheck={false}
              aria-label="Prompt"
              placeholder={bert ? 'The ___ was barking loudly.' : 'Start a sentence…'}
              value={draft}
              readOnly={busy}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (draft.trim()) run(draft)
                }
              }}
              onChange={(e) => {
                setDraft(e.target.value)
                setFilled(undefined)
                hold()
                setError('')
              }}
            />
            <button
              className="primary run"
              disabled={!draft.trim() || busy || fatal}
              onClick={() => run(draft)}
            >
              {busy ? (
                <>
                  <LoaderCircle size={16} className="spin" />
                  Running
                </>
              ) : (
                <>
                  Run model <ArrowRight size={17} />
                </>
              )}
            </button>
          </div>
          {error && (
            <div className="error" role="alert">
              <CircleAlert size={17} />
              {error}{' '}
              {fatal ? (
                <button onClick={() => location.reload()}>Reload</button>
              ) : (
                <button aria-label="Dismiss" onClick={() => setError('')}>
                  <X size={15} />
                </button>
              )}
            </div>
          )}
          {result && (
            <div className="token-line">
              {dirty ? (
                <span className="hint">Run the model to see results for your changes.</span>
              ) : (
                <>
                  <div className="chip-strip" ref={chips}>
                    {ids.map((id, i) => (
                      <button
                        key={i}
                        style={tone(i)}
                        className={
                          'chip' +
                          (i >= base ? ' generated' : '') +
                          (bert && result.trace.maskAt === i ? ' masked-blank' : '') +
                          (journey && result.trace.at === i ? ' j-current' : '')
                        }
                        onClick={() => {
                          inspect(result.trace.layer, result.trace.head, i)
                          if (!journey) seek(1)
                        }}
                        title={label(labels[id], id, i)}
                      >
                        {word(labels[id])}
                      </button>
                    ))}
                    {!bert && !done && !teaching && !journey && (
                      <button
                        title="Choose the next token"
                        className="unknown"
                        onClick={() => open('candidates')}
                      >
                        ?
                      </button>
                    )}
                  </div>
                  <span className="count mono">
                    {ids.length} token{ids.length === 1 ? '' : 's'}
                  </span>
                </>
              )}
            </div>
          )}
        </section>

        {view && result ? (
          <>
            {journey ? (
              <div ref={workspace} className="journey-anchor">
                <Journey
                  {...view}
                  start={route}
                  blocked={blocked}
                  dirty={dirty}
                  text={result.text}
                  choices={choices}
                  append={append}
                  branch={generated > 0 && !busy ? branch : undefined}
                  substitute={() => {
                    if (branch && !disabled && generated > 0) run([...ids.slice(0, -1), branch.other])
                  }}
                  disabled={disabled}
                  done={done}
                  completion={completion}
                  more={() => open('candidates')}
                  settings={() => open('settings')}
                  tryExample={(s, chapter) => run(s, false, false, { chapter, play: false })}
                  step={step}
                  undo={generated > 0 ? () => run(ids.slice(0, -1), true) : undefined}
                  explore={(index) => {
                    changeMode('explore')
                    seek(index)
                  }}
                />
              </div>
            ) : (
              <div
                ref={workspace}
                className={'workspace' + (guided ? ' guided' : '') + (dirty ? ' stale' : '')}
              >
                <Explorer
                  {...view}
                  guided={guided}
                  stage={stage}
                  setStage={seek}
                  hold={teaching ? hold : undefined}
                  choices={choices}
                  settings={settings}
                  more={() => open('candidates')}
                />
                {teaching ? (
                  <Walkthrough
                    {...view}
                    generated={generated}
                    tour={tour}
                    dispatch={dispatch}
                    blocked={blocked}
                    seek={seek}
                    replay={replay}
                    auto={auto}
                    stopAuto={() => setAuto(0)}
                  />
                ) : (
                  <section className="panel predictions">
                    {guided && <Finish seek={seek} replay={replay} />}
                    <div className="row prediction-heading">
                      <h2>
                        <ChartNoAxesColumn size={19} />
                        {bert ? 'Fill the blank' : 'Next token'}
                      </h2>
                      {bert ? (
                        <span className="blank-badge">BERT</span>
                      ) : (
                        <button
                          className="settings"
                          aria-label="How to choose the next piece"
                          title="How to choose the next piece"
                          onClick={() => open('settings')}
                        >
                          <SlidersHorizontal size={15} />
                          {settings.mode === 'greedy' ? 'Top choice' : 'Sample'}
                          <ChevronDown size={13} />
                        </button>
                      )}
                    </div>
                    <div className="mini-prompt" aria-live="polite">
                      {result.text.length > 110 ? '…' + result.text.slice(-110) : result.text}
                    </div>
                    <div className="probs">
                      {done ? (
                        <div className="completed">
                          <Check size={28} />
                          <h2>{ids.length >= LIMIT ? '128-piece limit reached' : 'End of text'}</h2>
                          <p>Undo the last step or run a new prompt to continue.</p>
                        </div>
                      ) : (
                        <>
                          <div className="row prob-label">
                            <span>Token</span>
                            <span>Chance</span>
                          </div>
                          <div className="ranks">
                            {top.map((c, i) => (
                              <button
                                key={c.id}
                                className={'rank' + (bert && filled === c.id ? ' picked' : '')}
                                disabled={disabled}
                                onClick={() => append(c.id)}
                                title={
                                  (bert ? 'Try ' : 'Add ') +
                                  JSON.stringify(labels[c.id]) +
                                  ' · ID ' +
                                  c.id +
                                  ' · score ' +
                                  c.logit.toFixed(4)
                                }
                              >
                                <span className="rank-id mono">{String(i + 1).padStart(2, '0')}</span>
                                <span className="choice mono">{word(labels[c.id])}</span>
                                <span className="meter">
                                  <span style={{ '--ratio': c.p / top[0].p } as CSSProperties} />
                                </span>
                                <span className="prob mono">{percent(c.p)}</span>
                                <Plus size={15} />
                              </button>
                            ))}
                          </div>
                          <button className="view-all" onClick={() => open('candidates')}>
                            View all {choices.length.toLocaleString('en-US')} tokens{' '}
                            <ArrowUpRight size={14} />
                          </button>
                        </>
                      )}
                    </div>
                    {bert ? (
                      <div className="playback fill-result">
                        <p aria-live="polite">
                          {completion || 'Choose a suggestion to see it in the sentence.'}
                        </p>
                        {completion ? (
                          <div className="fill-actions">
                            <button className="ghost" onClick={() => setFilled(undefined)}>
                              Clear choice
                            </button>
                            <button
                              className="primary"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(completion)
                                  setCopiedFill(true)
                                } catch {
                                  setError('Select the completed sentence to copy it.')
                                }
                              }}
                            >
                              {copiedFill ? 'Copied' : 'Copy result'}
                            </button>
                          </div>
                        ) : (
                          <button
                            className="ghost"
                            onClick={() => run(bertExamples[result.text === bertExamples[0] ? 1 : 0])}
                            disabled={busy || dirty}
                          >
                            {result.text === bertExamples[0]
                              ? 'Try “ringing” instead'
                              : 'Try the barking example'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="playback">
                        <p>
                          {done
                            ? 'Generation stopped'
                            : auto
                              ? 'Auto running · ' + auto + ' steps left'
                              : guided
                                ? 'Choose a token to start the next pass'
                                : 'Click a token above or use the controls'}
                        </p>
                        <div className="buttons">
                          <button
                            className="ghost undo"
                            aria-label="Undo last token"
                            title="Undo last token"
                            disabled={busy || dirty || generated < 1}
                            onClick={() => {
                              setAuto(0)
                              run(ids.slice(0, -1), true)
                            }}
                          >
                            <Undo2 size={17} />
                          </button>
                          <button className="ghost" disabled={disabled || !!auto} onClick={step}>
                            <StepForward size={17} />
                            Step
                          </button>
                          <button
                            className="primary"
                            disabled={disabled && !auto}
                            onClick={() => setAuto(auto ? 0 : settings.steps)}
                          >
                            {auto ? (
                              <>
                                <Pause size={15} fill="currentColor" />
                                Pause
                              </>
                            ) : (
                              <>
                                <Play size={15} fill="currentColor" />
                                Auto
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}
            <footer>
              <span>
                <Cpu size={14} /> In your browser <i />{' '}
                <button className="text-link" onClick={() => open('model')}>
                  Model &amp; tokenizer
                </button>{' '}
                <i /> {Math.ceil(result.ms)} ms
              </span>
              <span className="generated-count" aria-live="polite">
                {generated > 0
                  ? generated + ' token' + (generated === 1 ? '' : 's') + ' generated by GPT-2'
                  : 'Your prompt stays in this browser'}
              </span>
            </footer>
          </>
        ) : (
          !fatal && (
            <div className="panel loading">
              <LoaderCircle className="spin" size={24} />
              <h2>Loading {modelName}</h2>
              <progress max="1" value={progress} />
              <p role="status">
                {retrying
                  ? 'Connection interrupted. Retrying…'
                  : progress >= 1
                    ? 'Preparing the first prediction…'
                    : progress === 0
                      ? 'Connecting to model files…'
                      : (progress * (bert ? 29.962 : 127.696)).toFixed(1) +
                        (bert ? ' of 30 MB · ' : ' of 127.7 MB · ') +
                        Math.floor(progress * 100) +
                        '%'}
              </p>
              <small>
                First load is about {bert ? '30' : '130'} MB. Predictions run in this browser.
              </small>
            </div>
          )
        )}
      </main>
      {dialog && (
        <Modal
          title={titles[dialog]}
          close={() => {
            lessonPending.current = false
            setDialog(null)
          }}
        >
          {dialog === 'guide' ? (
            <Guide />
          ) : dialog === 'model' ? (
            <ModelInfo bert={bert} />
          ) : dialog === 'compare' && view && result ? (
            <CompareHeads
              {...view}
              target={target}
              setTarget={setTarget}
              text={result.text}
              busy={busy}
              switchEnding={(s) => run(s, false, true)}
              close={() => {
                lessonPending.current = false
                setDialog(null)
              }}
            />
          ) : dialog === 'settings' ? (
            <Controls
              settings={settings}
              update={(next) => {
                setSettings(next)
                setBranch(undefined)
              }}
              close={() => setDialog(null)}
            />
          ) : dialog === 'qkv' && view ? (
            <QKV {...view} />
          ) : (
            <Candidates
              bert={bert}
              choices={choices}
              labels={labels}
              append={append}
              disabled={disabled}
            />
          )}
        </Modal>
      )}
    </div>
  )
}
