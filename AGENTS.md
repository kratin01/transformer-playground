# Transformer Playground | Guide for the next coding agent

Start here if this is the only file you received. The owner wants beginners to see how a transformer makes a guess, change one part of the sentence and watch the result change. Keep explanations short and show the actual numbers.

## Where to work

- The configured Git checkout is the **Transformer Playground** folder on the owner’s Windows Desktop. Run `git status --short --branch` there first. Preserve local edits.
- Source lives in the private [kratin01/transformer-playground](https://github.com/kratin01/transformer-playground) repository on `main`. If the checkout is missing, use authorized GitHub access to clone it. This document contains no credentials.
- The dedicated address is [transformerplayground.store](https://transformerplayground.store/). Try [BERT](https://transformerplayground.store/?model=bert), [Guided](https://transformerplayground.store/?mode=guided) or the [lion experiment](https://transformerplayground.store/?example=lion). Test the same query strings on localhost. The earlier address was `saarthios.space/playground/`.
- SaarthiOS is a separate application on the same EC2 instance. Keep its repositories, root site, API, database, certificates and processes separate. The playground serves static files only.

## A two-minute tour

The front page opens **Visual Journey**. Drag the map, click a part, or play the sequence. Run model starts at Tokens. The tour pauses for a question about what the selected position can see, then hands control back at Output. Test [the lion question](https://transformerplayground.store/?mode=journey&example=lion) as well as the older comparison link. `?mode=explore` and `?mode=guided` are still available. The URL contains only mode, model or a preset name. Keep personal text in the tab.

The 3D diagram uses projected SVG shapes, with real sampled values and simplified dimensions. Each side path adds earlier information back. The overview expands one layer and also shows the full stack. `firstInput` is the selected piece entering layer one. `layerSamples` keeps its first 96 output values at each layer. `readout` always comes from GPT-2’s final position or BERT’s blank, even when following another piece. Changing a head or replaying the journey reads the saved calculation. Choosing a different continuation triggers a fresh prediction. Swapping the last generated piece compares the two top guesses and keeps the prefix intact.

1. **GPT-2 · Continue text** starts with “A small robot walked into the”. Pick “room” and see the next guess. Undo and choose “office”. The results should differ. Step adds one piece. Auto repeats the operation.
2. **BERT · Fill a blank** starts with “The ___ was barking loudly.” Select “dog” to preview the whole sentence. Change “barking” to “ringing” and try again. The leading guess becomes “phone”. Only one blank is supported, written as three underscores or `[MASK]`. It represents one vocabulary piece, which may be smaller than a word.
3. **Guided** reveals Tokens → Embeddings → Attention → Refine → Output. Each run calculates the result once. Playback reveals those saved intermediate values. Pausing or replaying should not generate more text.
4. **Explore** lets people inspect a piece, pick a layer and head, or compare a pair across every head. In the lion example, “it” cannot see the words that follow it in GPT-2. Switch endings and the row at “it” must stay identical. In BERT, later words are available.

## The data path

```text
Prompt and model choice in React
    ↓ message to the browser worker
Split text into token IDs → look up learned numbers → add position
    ↓
Repeat attention and a per-piece update for each layer
    ↓
GPT-2 scores the next piece          BERT scores the missing piece
    ↓
React shows ranked choices and actual values from the selected step
```

The server sends app files, fonts, the selected model’s vocabulary and weights, and a tiny shared math module. Predictions run in a Web Worker in the visitor’s tab. Keep prompts out of URLs, telemetry, server logs and persistent storage. A cold visit needs the model files. A loaded tab can keep predicting if its static server stops. Reloading or switching can require another download. No paid model API, account, backend, database or server GPU is needed. Internet transfer can still cost money.

| Detail | GPT-2 Small | Google BERT Small, uncased |
| --- | --- | --- |
| Task | Add the next token | Predict one blank |
| First download | About 130 MB | About 30 MB |
| Text splitting | Byte-level BPE, 50,257 entries | WordPiece, 30,522 entries |
| Learned lists | 768 values for word and position | 512 values for word, position and sentence |
| Layers and heads | 12 × 12 | 4 × 8 |
| What each position sees | Itself and earlier positions | Every position |
| Update size | 768 → 3,072 → 768 | 512 → 2,048 → 512 |
| Model assets | `public/model/` | `public/bert/` |

Both use 64 values per attention head. The inspector limits sequences to 128 pieces. BERT reserves two for [CLS] and [SEP]. Large tables use 8-bit weights. Small differences from full precision are expected. An attention percentage measures how one head combines information. It cannot establish what a pronoun means or whether the answer is true.

## Which files to open

| If the task concerns | Start with |
| --- | --- |
| Model switching, input, predictions, undo, loading | `src/App.tsx` |
| Journey lessons, camera, diagrams, timing and chapter logic | `src/VisualJourney.tsx`, `src/JourneyScene.tsx`, `src/journey.ts`, `src/journey.css` |
| Guided stage timing and pausing | `src/tour.ts`, `src/Walkthrough.tsx` |
| Explanations, model details, scores, token lists | `src/Explorer.tsx`, `src/Dialogs.tsx` |
| Connections, matrix, comparison and lion example | `src/Attention.tsx`, `src/CompareHeads.tsx`, `src/model/comparison.ts` |
| Worker, file download, progress and retries | `src/model/engine.worker.ts`, `src/model/assets.ts` |
| GPT-2 and shared math | `src/model/decoder.ts`, `tokenizer.ts`, `distribution.ts` in that folder, `scripts/dot.wat` |
| BERT and how a blank is filled | `src/model/bert.ts`, `src/model/wordpiece.ts` |
| Styling and mobile layout | `src/style.css`, `details.css`, `walkthrough.css`, `comparison.css`, `tasks.css` |
| Build, model preparation, local serving and release | `package.json`, `scripts/`, `vite.config.ts` |

## Run locally

The portable copy already has `dist/`. Double-click **Start Transformer Playground.cmd** or run `npm start` with Node.js 22.16 or newer. Open the printed loopback URL. Opening the HTML file directly prevents worker loading.

For development use `npm ci` once and `npm run dev`. On Windows use `npm.cmd` if PowerShell blocks npm. The dev, test and build commands restore missing prepared models from `dist/`. Preserve that folder until both models are restored.

For a fresh Git clone, run these steps from the repository root with Python 3.11 or 3.12 in a virtual environment. Model preparation downloads about 665 MB once. Python is used only when preparing BERT.

```sh
git clone https://github.com/kratin01/transformer-playground.git
cd transformer-playground
npm ci
python -m pip install numpy
python -m pip install torch==2.9.1 --index-url https://download.pytorch.org/whl/cpu
npm run prepare:model
npm run prepare:bert
npm test
npm run build
npm start
```

Both conversion scripts pin the source revision and verify hashes. Prepared weights, the original checkpoints, `.cache/`, `dist/`, private keys and environment files stay outside source control. Keep the model licenses and third-party notices with each release.

## Before handing back changes

- Check the Journey at laptop and phone widths. Try the lion ending swap and the strongest link. The first keeps the weight unchanged. The second selects a different head. In BERT try the barking and ringing example. In GPT-2 try the robot prompt, compare room with office and undo. Keep one-token and long prompts usable.
- Run `npm test`, `npm run build` and `git diff --check`. Test both tasks, both themes and Guided playback. Try a long input, a one-piece input, a missing blank, two blanks and switching models while loading.
- Verify that a BERT-only page requests BERT weights and the shared `model/dot.wasm`. GPT-2 should skip BERT weights. Test a new prompt after loading with the local static server stopped.
- Keep model-specific dimensions and row lengths. The last BERT key can be to the right of its query. Check that selecting another head keeps that key. Rows sum to one before rounding. Preserve real scores, even when the result is surprising.
- Use common language first and put formulas in optional details. Write “The model splits text into pieces. Each piece is called a token.” Explain an unusual result with a concrete example.
- Report what changed, what was verified, any remaining limits and whether the live site actually changed.

## How a release works

For a requested release from the configured Desktop checkout, commit the intended changes to a clean `main` and run `npm run deploy`. This runs tests and a local production build, pushes source to GitHub, then pushes `main` and a small built `site` branch to the `ec2` remote. A GitHub push alone does not publish.

The EC2 remote is a bare repository at `~/transformer-playground.git`. The host is in the local Git remote, and the SSH key path is in the local Git setting `playground.identityFile`. Use those configured values without printing keys or tokens. A new checkout needs its own authorized remote and SSH setup. Never put credentials in this document.

`scripts/publish.sh` checks both commit IDs and SHA-256 hashes for both prepared models under `/var/www/transformerplayground.store`. It copies assets before the index and records the live source and site IDs in `~/transformer-playground.git/deployed`. Model files are provisioned separately. A checksum failure means stop publication and compare the manifests with the matching local build. Do not bypass the checks. A normal code release requires no Nginx restart.

GoDaddy is the registrar. Cloudflare Free manages DNS and HTTPS for the new domain. Nginx uses a dedicated virtual host and a separate origin certificate. Check the root, www, both model links and their static files after deployment, plus the existing SaarthiOS homepage and API health check. If a change breaks production, revert that change with a new Git commit and publish the known working version. Preserve other contributors’ changes and the model versions it expects.
