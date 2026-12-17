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
            {m === 'greedy' ? 'Top choice' : 'Sample'}
          </button>
        ))}
      </div>
      <p>
        {s.mode === 'greedy'
          ? 'Step and Auto always pick the most likely piece.'
          : 'More likely pieces get picked more often. Less likely ones still have a chance.'}
      </p>
      {slider(
        'temperature',
        'Temperature',
        'Turn this down to favor the strongest guesses. Turn it up for more variety.',
        0.1,
        2,
        0.05,
      )}
      {slider(
        'topK',
        'Maximum choices (Top-K)',
        'Keep only this many top guesses. Set to zero to keep them all.',
        0,
        100,
        1,
      )}
      {slider(
        'topP',
        'Share to keep (Top-P)',
        'Keep the top guesses until their chances add up to this share. For example, 0.9 keeps at least 90%.',
        0.05,
        1,
        0.01,
      )}
      {slider(
        'steps',
        'Auto steps',
        'Stop after this many new pieces, or when the text reaches 128 pieces.',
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
  bert,
  choices,
  labels,
  append,
  disabled,
}: {
  bert: boolean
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
        {results.length.toLocaleString('en-US')} matches.{' '}
        {bert
          ? 'Pick a suggestion to fill the blank. ## continues the previous word.'
          : 'Choose a piece to add it. A dot marks a space.'}
      </p>
      <div className="candidate-row small">
        <span>Token</span>
        <span>ID</span>
        <span>Score</span>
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
      <h3>Two ways to play</h3>
      <p>
        <b>GPT-2 · Continue text</b> guesses what comes next. Try “Once upon a” and pick one of its
        suggestions. Each choice changes what comes next.
      </p>
      <p>
        <b>BERT · Fill a blank</b> reads both sides of a gap. Try “The ___ was barking loudly.” Then
        change “barking” to “ringing” and run it again. Use three underscores or [MASK] once.
      </p>
      <h3>Follow one guess</h3>
      <p>
        Visual Journey starts with a map. Play it or choose a chapter. Drag the model to turn it, select
        a token to follow, and try the question about which clues it can use. Output lets you choose a
        new piece or fill a blank. The colored tiles show a sample of the numbers for the selected piece.
        The shapes are a diagram, so their sizes aren’t parameter counts.
      </p>
      <p>
        Choose Guided and press Run model. The model finishes its calculation first. The tour then shows
        the steps at reading speed. Pause to look closer, or switch to Explore to move freely.
      </p>
      <h3>Read the five steps</h3>
      <p>
        <b>Tokens</b> are pieces of text. <b>Embeddings</b> are the numbers the model learns for those
        pieces. <b>Attention</b> lets pieces share clues. <b>Refine</b> updates each piece. <b>Output</b>{' '}
        ranks the guesses.
      </p>
      <h3>Read a connection</h3>
      <p>
        Pick a piece on the left and one on the right. The percentage shows how strongly one attention
        head uses the second piece when updating the first. A head is one of several ways the model
        combines clues. Compare heads to see how much they differ.
      </p>
      <p>
        In GPT-2’s lion example, “it” can’t see “could not swim” yet. Changing those later words leaves
        the links at “it” unchanged. Even a strong link can’t prove which word a pronoun refers to.
      </p>
      <h3>Try a different result</h3>
      <p>
        For GPT-2, Step adds one piece and Auto adds several. Undo lets you try another path. For BERT,
        choose a suggestion to preview it, then choose another. Each percentage is a model guess. It can
        be wrong.
      </p>
      <p>
        Both models run in your browser after download. Use the model name at the top to see how the
        selected model works.
      </p>
    </div>
  )
}
export function ModelInfo({ bert }: { bert: boolean }) {
  const name = bert ? 'BERT Small' : 'GPT-2 Small'
  return (
    <div className="guide">
      <h3>{bert ? 'Google BERT Small · Fill a blank' : 'OpenAI GPT-2 Small · Continue text'}</h3>
      <p>
        {bert
          ? 'BERT looks before and after one blank to guess what fits. A blank holds one piece, which may be part of a word.'
          : 'GPT-2 looks at the text so far and guesses one more piece at a time.'}{' '}
        These models learned patterns in English text. They can make mistakes and repeat biases.
      </p>
      <dl className="model-facts">
        <dt>Tokenizer</dt>
        <dd>
          {bert
            ? 'WordPiece uses lowercase text and breaks longer words into familiar pieces. Its dictionary has 30,522 entries.'
            : 'GPT-2’s byte-level byte-pair encoding (BPE) joins small pieces that often appear together. Its dictionary has 50,257 entries.'}
        </dd>
        <dt>Embeddings</dt>
        <dd>
          {name} has its own table of {bert ? 512 : 768} numbers per piece. It adds a second list for
          where the piece appears{bert ? ' and a third for which sentence it belongs to' : ''}.
        </dd>
        <dt>Attention</dt>
        <dd>
          Each layer is one round of processing. Each head combines clues in its own way.{' '}
          {bert
            ? 'BERT has 4 layers with 8 heads each. Every piece can see the entire sentence.'
            : 'GPT-2 has 12 layers with 12 heads each. A piece can use itself and earlier pieces.'}
        </dd>
        <dt>Output</dt>
        <dd>
          {bert
            ? 'BERT scores possible replacements at [MASK].'
            : 'GPT-2 scores possible next pieces from the last position.'}{' '}
          The scores become percentages.
        </dd>
        <dt>On your device</dt>
        <dd>
          The first download is about {bert ? '30' : '130'} MB. Your browser does the calculations. Your
          prompt stays in this tab. Refreshing clears it.
        </dd>
      </dl>
      <details className="technical">
        <summary>Technical details</summary>
        <p>
          {bert
            ? 'Google’s uncased 4-layer BERT has about 29 million learned parameters. The playground uses the part that predicts masked text.'
            : 'GPT-2 Small has about 124 million learned parameters.'}{' '}
          Each attention head uses 64 numbers. Each layer’s small network (MLP) expands{' '}
          {bert ? '512 numbers to 2,048' : '768 numbers to 3,072'}, applies GELU and shrinks the list
          again. The model reuses its word table for scoring. We keep up to 128 pieces, including any
          special markers.
        </p>
        <p>
          The browser runs TypeScript in a Web Worker with WebAssembly acceleration where supported. We
          compress large weight tables to 8 bits. Scores can differ a little from the original model.
        </p>
      </details>
      <div className="row">
        <a
          href={
            bert
              ? 'https://huggingface.co/google/bert_uncased_L-4_H-512_A-8'
              : 'https://huggingface.co/openai-community/gpt2'
          }
          target="_blank"
          rel="noreferrer"
        >
          Model source ↗
        </a>
        <a href={bert ? './bert/vocab.txt' : './model/tokenizer.json'} target="_blank" rel="noreferrer">
          Dictionary ↗
        </a>
        <a href={bert ? './BERT-LICENSE.txt' : './GPT2-LICENSE.txt'} target="_blank" rel="noreferrer">
          License ↗
        </a>
      </div>
    </div>
  )
}
