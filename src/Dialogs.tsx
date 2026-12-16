import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, Plus, Search } from 'lucide-react'
import { defaults, type Choice, type Settings } from './model/distribution'
import { percent, visible } from './utils'

export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-title">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
      </div>
    </dialog>
  )
}

export function Controls({
  settings: s,
  update,
  close,
}: {
  settings: Settings
  update: (s: Settings) => void
  close: () => void
}) {
  const slider = (
    key: Exclude<keyof Settings, 'mode'>,
    name: string,
    help: string,
    min: number,
    max: number,
    step: number,
  ) => (
    <label className="slider">
      <b>
        {name}
        <span className="mono">{key === 'topK' && !s[key] ? 'Off' : s[key]}</span>
      </b>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={s[key]}
        onChange={(e) => update({ ...s, [key]: Number(e.target.value) })}
      />
      <small>{help}</small>
    </label>
  )
  return (
    <>
      <div className="seg mode">
        {(['greedy', 'sample'] as const).map((m) => (
          <button
            key={m}
            className={s.mode === m ? 'active' : ''}
            onClick={() => update({ ...s, mode: m })}
          >
            {m === 'greedy' ? 'Greedy' : 'Sampling'}
          </button>
        ))}
      </div>
      <p>
        {s.mode === 'greedy'
          ? 'Step and Auto always take the highest probability. Adjustments change the displayed probabilities.'
          : 'Step and Auto draw a random token from this distribution. Lower-ranked tokens can win.'}
      </p>
      {slider(
        'temperature',
        'Temperature',
        'Lower values concentrate probability on the top tokens.',
        0.1,
        2,
        0.05,
      )}
      {slider('topK', 'Top-K', 'Keep only the K highest logits. Zero includes all tokens.', 0, 100, 1)}
      {slider(
        'topP',
        'Top-P',
        'Keep the smallest set reaching this probability after Top-K.',
        0.05,
        1,
        0.01,
      )}
      {slider(
        'steps',
        'Auto steps',
        'Stop automatically after this many new tokens or at the context limit.',
        1,
        48,
        1,
      )}
      <div className="row">
        <button className="ghost" onClick={() => update(defaults)}>
          Restore defaults
        </button>
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
    </>
  )
}
export function Candidates({
  choices,
  labels,
  append,
  disabled,
}: {
  choices: Choice[]
  labels: string[]
  append: (id: number) => void
  disabled: boolean
}) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(50)
  const results = choices.filter(
    (c) => !query || labels[c.id].toLowerCase().includes(query.toLowerCase()) || String(c.id) === query,
  )
  return (
    <>
      <div className="search">
        <Search size={17} />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(50)
          }}
          placeholder="Search by token or ID"
          aria-label="Search tokens"
        />
      </div>
      <p>
        {results.length.toLocaleString('en-US')} matches in the active distribution. Click to append. A
        dot represents a space.
      </p>
      <div className="candidate-row small">
        <span>Token</span>
        <span>ID</span>
        <span>Logit</span>
        <span>Chance</span>
      </div>
      {results.slice(0, limit).map((c) => (
        <button
          key={c.id}
          className="candidate-row mono"
          onClick={() => append(c.id)}
          disabled={disabled}
        >
          <span>{visible(labels[c.id])}</span>
          <span>{c.id}</span>
          <span>{c.logit.toFixed(2)}</span>
          <span>{percent(c.p)}</span>
          <Plus size={14} />
        </button>
      ))}
      {results.length > limit && (
        <button className="ghost" onClick={() => setLimit(limit + 50)}>
          Show more
        </button>
      )}
    </>
  )
}
export function Guide() {
  return (
    <div className="guide">
      <h3>Explore or follow a prediction</h3>
      <p>
        Explore opens every stage for inspection. Guided plays the stages of the current prediction in
        sequence. Press Run model to start from Tokens. The model computes a complete trace, then the
        player reveals it at reading speed. Adjust the speed or pause to inspect a value.
      </p>
      <p>
        At Output, choose a token or press Step to watch another pass. Auto repeats the walkthrough for
        each generated token. Replay shows the same pass again. Undo restores the previous choices.
      </p>
      <h3>1. Start with unfinished text</h3>
      <p>
        Enter a prompt and press Run model or Enter. Shift + Enter inserts a line break. Try removing a
        trailing space, since GPT-2 often pairs spaces with the next word.
      </p>
      <h3>2. Follow the model stages</h3>
      <p>
        Click a colored token to see its embedding. Each of the 12 layers uses attention to share context
        across positions, followed by a feed-forward network (MLP) to update each position.
      </p>
      <h3>3. Read the connections</h3>
      <p>
        Each query on the left looks at keys on the right, up to its own position. Thicker, brighter
        lines mean that this head gives more weight to a value vector. Select a query, then a key to
        compare that pair across 12 layers and 12 heads per layer. You can also click a matrix cell. The
        mean is a summary for comparison. GPT-2 combines each head’s output through a learned projection.
      </p>
      <h3>Why might “it” pay little attention to “lion”?</h3>
      <p>
        Pick the lion and river example. At “it”, the model has yet to see “could not swim” or “was too
        deep”. Its attention at “it” is identical for both endings. Later positions can use those clues.
        A large weight shows how one head mixes information, and doesn’t prove that GPT-2 resolved the
        pronoun. Earlier layers may already have mixed in information from other words.
      </p>
      <h3>4. Choose a continuation</h3>
      <p>
        Output shows how scores become probabilities. The bars compare tokens to the highest ranked
        option. Percentages use the full active distribution. Click a choice to append it, or use Step
        and Auto. Undo removes one generated token so you can branch. Editing and running starts a new
        prompt.
      </p>
      <h3>5. Experiment with decoding</h3>
      <p>
        Open the sliders next to Next token to try sampling, temperature, Top-K and Top-P. The model
        stops at the end token or 128 total tokens.
      </p>
    </div>
  )
}
export function ModelInfo() {
  return (
    <div className="guide">
      <h3>OpenAI GPT-2 Small · 124.4M parameters</h3>
      <p>
        This open-weight English text completion model predicts what might come next. It can repeat
        itself, be incorrect or produce biased text. It isn’t trained to follow chat instructions.
      </p>
      <dl className="model-facts">
        <dt>Tokenizer</dt>
        <dd>
          GPT-2 byte-level byte-pair encoding (BPE). It starts from bytes and merges frequent pairs. The
          vocabulary has 50,257 IDs.
        </dd>
        <dt>Embeddings</dt>
        <dd>
          GPT-2 has its own learned tables. Each token ID retrieves 768 numbers. The model adds 768
          learned values for its absolute position.
        </dd>
        <dt>Attention</dt>
        <dd>
          12 decoder layers × 12 causal heads. Each head uses 64 numbers per query, key and value. A
          token can read itself and earlier positions.
        </dd>
        <dt>MLP</dt>
        <dd>Each layer expands 768 values to 3,072, applies GELU and projects back to 768.</dd>
        <dt>Output</dt>
        <dd>
          The last position is normalized and scored against the same token embedding table. Softmax
          turns scores into next-token probabilities.
        </dd>
        <dt>Context</dt>
        <dd>
          GPT-2 supports 1,024 positions. This inspector keeps up to 128 tokens, including generated
          ones, to limit memory use.
        </dd>
        <dt>Runtime</dt>
        <dd>
          Browser worker with WebAssembly acceleration. The 8-bit weights take 127.7 MB. Positions and
          hidden states use 32-bit floats. Compression can change the scores.
        </dd>
      </dl>
      <p>
        Prompts stay in this tab. Refresh to clear the session. No cloud API, account or database is
        used.
      </p>
      <div className="row">
        <a href="https://huggingface.co/openai-community/gpt2" target="_blank" rel="noreferrer">
          Model card ↗
        </a>
        <a
          href="https://huggingface.co/openai-community/gpt2/blob/607a30d783dfa663caf39e06633721c8d4cfcd7e/tokenizer.json"
          target="_blank"
          rel="noreferrer"
        >
          Tokenizer ↗
        </a>
        <a href="./GPT2-LICENSE.txt" target="_blank" rel="noreferrer">
          GPT-2 license ↗
        </a>
      </div>
    </div>
  )
}
