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
  TextCursorInput,
  Undo2,
  X,
} from 'lucide-react'
import { type Prediction, type Reply, type Request } from './model/engine.worker'
import { LIMIT } from './model/decoder'
import { defaults, distribution, pick, rank } from './model/distribution'
import { EOS } from './model/tokenizer'
import { examples, label, percent, tone, word } from './utils'
import { Explorer, QKV } from './Explorer'
import { Candidates, Controls, Guide, Modal, ModelInfo } from './Dialogs'
import { CompareHeads } from './CompareHeads'
import { lionPrompts, noun, pronoun } from './model/comparison'

const demo = new URLSearchParams(location.search).get('example') === 'lion'
const initialPrompt = demo ? lionPrompts[0] : examples[0]
const titles = {
  guide: 'Playground guide',
  qkv: 'Inside self-attention',
  settings: 'Decoding settings',
  candidates: 'Next-token probabilities',
  model: 'Model & tokenizer',
  compare: 'Compare attention heads',
}
type Dialog = keyof typeof titles

export default function App() {
  const [light, setLight] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [menu, setMenu] = useState(false)
  const [draft, setDraft] = useState(initialPrompt)
  const [target, setTarget] = useState<number | undefined>(demo ? noun : undefined)
  const lessonPending = useRef(demo)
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
        if (newPrompt.current) setBase(r.ids.length)
        setResult(r)
        if (lessonPending.current) {
          lessonPending.current = false
          dispatch({ type: 'seek', stage: 2 })
          setDialog('compare')
        }
        setDraft(r.text)
        setBusy(false)
        if (r.ids.at(-1) === EOS || r.ids.length >= LIMIT) setAuto(0)
      } else if (d.seq === seq.current && d.type === 'trace') {
        setResult((prev) => prev && { ...prev, trace: d.trace })
      }
    }
    w.onerror = () => {
      setError('The local inference worker could not start. Reload the page to retry.')
      setFatal(true)
      dispatch({ type: 'pause' })
      setBusy(false)
      setAuto(0)
    }
    w.postMessage(new URL('./', document.baseURI).href)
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
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 1 + 'px'
    el.style.overflowY = el.scrollHeight > 150 ? 'auto' : 'hidden'
    if (result?.text === draft) el.scrollTop = el.scrollHeight
  }, [draft, result?.text])
  useLayoutEffect(() => {
    if (chips.current) chips.current.scrollLeft = chips.current.scrollWidth
  }, [result?.ids])

  const ids = result?.ids || []
  const dirty = result?.text !== draft
  const done = ids.at(-1) === EOS || ids.length >= LIMIT
  const disabled = busy || dirty || done || teaching
  const blocked = busy || dirty || !!dialog || menu || fatal
  const logits = result?.logits
  const order = useMemo(() => logits && rank(logits), [logits])
  const choices = useMemo(
    () => (logits && order ? distribution(logits, order, settings) : []),
    [logits, order, settings],
  )
  const generated = ids.length - base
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
  function changeMode(on: boolean) {
    if (on === guided) return
    setAuto(0)
    setMenu(false)
    dispatch({ type: 'mode', guided: on, ready: !!result && !dirty && !busy })
    const url = new URL(location.href)
    if (on) url.searchParams.set('mode', 'guided')
    else url.searchParams.delete('mode')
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
    if (guided && !dirty && !error) {
      const bounds = workspace.current.getBoundingClientRect()
      if (bounds.bottom > window.innerHeight + 5 || bounds.top < 0) {
        workspace.current.scrollIntoView({
          block: 'start',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
      }
    }
  }, [guided, busy, dirty, error])
  function run(value: string | number[], review = false, lesson = false) {
    if (busy) return
    lessonPending.current = lesson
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
    <div className={'app' + (light ? ' light' : '')}>
      <header className="topbar">
        <div className="shell row">
          <div className="brand">
            <img src="./mark.svg" alt="" />
            <h1>
              Transformer <span>Playground</span>
            </h1>
          </div>
          <ModeSwitch guided={guided} change={changeMode} />
          <div className="actions">
            <button
              onClick={() => open('model')}
              className="model"
              title="View the model, tokenizer and embeddings"
              aria-label="GPT-2 Small model and tokenizer details"
            >
              <i className={'dot' + (fatal ? ' failed' : '')} />
              GPT-2 Small <span className="spec-label">· Details</span>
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
            <label htmlFor="prompt">
              <TextCursorInput size={18} />
              Prompt
            </label>
            <div className="actions">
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
                    <button className="lion-demo" onClick={() => run(lionPrompts[0], false, true)}>
                      What can “it” see? · Lion &amp; river <ArrowRight size={14} />
                    </button>
                    {examples.map((e) => (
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
          <div className="editor">
            <textarea
              id="prompt"
              rows={1}
              maxLength={4096}
              ref={input}
              spellCheck={false}
              placeholder="Write a sentence to explore…"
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
                <span className="hint">Run the edited prompt to update the analysis.</span>
              ) : (
                <>
                  <div className="chip-strip" ref={chips}>
                    {ids.map((id, i) => (
                      <button
                        key={i}
                        style={tone(i)}
                        className={'chip' + (i >= base ? ' generated' : '')}
                        onClick={() => {
                          inspect(result.trace.layer, result.trace.head, i)
                          seek(1)
                        }}
                        title={label(labels[id], id, i)}
                      >
                        {word(labels[id])}
                      </button>
                    ))}
                    {!done && !teaching && (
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
                      Next token
                    </h2>
                    <button
                      className="settings"
                      aria-label="Decoding settings"
                      title="Decoding settings"
                      onClick={() => open('settings')}
                    >
                      <SlidersHorizontal size={15} />
                      {settings.mode === 'greedy' ? 'Greedy' : 'Sampling'}
                      <ChevronDown size={13} />
                    </button>
                  </div>
                  <div className="mini-prompt" aria-live="polite">
                    {result.text.length > 110 ? '…' + result.text.slice(-110) : result.text}
                  </div>
                  <div className="probs">
                    {done ? (
                      <div className="completed">
                        <Check size={28} />
                        <h2>{ids.length >= LIMIT ? 'Context limit reached' : 'End of text'}</h2>
                        <p>Undo the last step or run a new prompt to continue.</p>
                      </div>
                    ) : (
                      <>
                        <div className="row prob-label">
                          <span>Token</span>
                          <span>Probability</span>
                        </div>
                        <div className="ranks">
                          {top.map((c, i) => (
                            <button
                              key={c.id}
                              className="rank"
                              disabled={disabled}
                              onClick={() => append(c.id)}
                              title={
                                'Append ' +
                                JSON.stringify(labels[c.id]) +
                                ' · ID ' +
                                c.id +
                                ' · logit ' +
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
                </section>
              )}
            </div>
            <footer>
              <span>
                <Cpu size={14} /> Running locally <i />{' '}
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
              <h2>Loading GPT-2 Small</h2>
              <progress max="1" value={progress} />
              <p role="status">
                {retrying
                  ? 'Connection interrupted. Retrying…'
                  : progress >= 1
                    ? 'Preparing the tokenizer and first prediction…'
                    : progress === 0
                      ? 'Connecting to model files…'
                      : (progress * 127.696).toFixed(1) +
                        ' of 127.7 MB · ' +
                        Math.floor(progress * 100) +
                        '%'}
              </p>
              <small>First load is about 130 MB. Predictions run in this browser.</small>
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
            <ModelInfo />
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
            <Controls settings={settings} update={setSettings} close={() => setDialog(null)} />
          ) : dialog === 'qkv' && view ? (
            <QKV {...view} />
          ) : (
            <Candidates choices={choices} labels={labels} append={append} disabled={disabled} />
          )}
        </Modal>
      )}
    </div>
  )
}
