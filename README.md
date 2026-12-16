# Transformer Playground

A React and TypeScript playground for following one GPT-2 prediction at a time. The browser performs the model computations. The server only reads static files from the built application.

Open [the public playground](https://saarthios.space/playground/) or [start in Guided mode](https://saarthios.space/playground/?mode=guided). A fresh visit downloads about 130 MB. The 8-bit weights are split into 122 pieces up to 1 MiB each, with automatic retries and a checksum check on HTTPS. Browser caching can reduce repeat transfers.

## Start from a Git clone

Use Node.js 22.16 or later. Git tracks the source, tokenizer implementation, conversion scripts and tests. Generate the model once on your development machine. Allow about 550 MB for the pinned download and around 130 MB per prepared model copy.

```sh
git clone https://github.com/kratin01/transformer-playground.git
cd transformer-playground
npm ci
npm run prepare:model
npm test
npm run dev
```

Run `npm run build` before using the Windows launcher in a fresh clone. The portable Desktop copy already includes a working build.

## Open the included app

On Windows, extract the ZIP first, then double-click **Start Transformer Playground.cmd**. Keep its window open while using the app. Press Ctrl+C in that window to stop the server. Node.js 22.16 or later is recommended.

On any platform, from the folder containing this file, run `node scripts/serve.mjs` and open the loopback URL printed in the terminal. The default is http://127.0.0.1:5173/. If that port is busy, the server picks a free one. Opening index.html directly as a file will prevent the worker from loading.

The included build contains the prepared model, fonts and icons. You can use it offline with Node.js and a modern browser. No API key, account, database or GPU setup is needed. Prompt text stays in memory in the current tab. Refreshing clears the session.

## Follow a prediction

**Explore** retains the original free-form inspector and instant predictions. **Guided** walks through the current example or a new prompt. Select Guided and press **Run model** to see Tokens → Embeddings → Attention → MLP → Output. The model computes one trace and the player reveals it at reading speed. Attention and the MLP are repeated in every transformer layer. The tour focuses on one selected layer and head, then shows the actual final output.

The first four stages take about 29 seconds in total at normal speed. Use the speed menu (0.5× to 3×), pause, step between stages or jump to Output. Clicking inside the inspector pauses playback. **Replay** restarts the same pass without generating anything.

At Output, click a candidate or use **Step** to append one token and watch the next pass. **Auto** repeats this process for the number of steps in decoding settings. Undo returns to the previous choices. You can switch modes without losing the current sentence. Add `?mode=guided` to the local URL to open the player at the first stage, ready to run.

## Try branching

1. Run **A small robot walked into the**. Choose **office** in the prediction list and watch the next distribution change.
2. Click **Undo**, then **Step** to follow the highest-ranked token with the default settings. **Auto** repeats up to 12 times by default. Click Pause or press Escape to stop early.
3. Click **Greedy** to open the decoding settings. Select **Sampling**, set Top-K to 2 and compare the two remaining probabilities. Change the temperature and watch their balance shift.
4. Open **View all** to search candidate text or an exact token ID. Choices always append the selected ID. New prompts are tokenized again when you run them.
5. Use the prompt’s reset arrow to discard edits or remove generated tokens. With no edits or generated tokens, it clears the input.

## What can “it” see?

Open the [lion and river experiment](https://saarthios.space/playground/?example=lion) or choose it in **Examples**. Switch between “could not swim” and “was too deep”. The likely referent changes for a reader. At “it”, GPT-2 has seen the same prefix both times, so all 144 attention rows there are identical. Choose a later query to inspect how it uses the rest of the sentence.

For your own prompt, select a query on the left and an earlier key on the right, or click a matrix cell. **Compare heads** shows the weight for that pair in each layer and head, the arithmetic mean and the three largest weights. Select a cell to change the inspector. Brightness is scaled to the largest weight for that pair. The mean is a display statistic. The model combines the heads’ value mixtures with a learned projection. A weight cannot tell you the probability that two words refer to the same thing.

Open **GPT-2 Small** in the header for the tokenizer, learned embeddings, architecture and browser runtime.

## Inspect a prediction

- **Tokens** shows byte-pair encoding pieces and IDs. A dot marks a space in detailed token tables. A token may encode only part of a Unicode character. In that case the chip shows its bytes and the combined prompt decodes the entire sequence.
- **Embeddings** adds a learned 768-dimensional token vector to its positional vector. Select a dimension range and hover a cell for its numeric value.
- **Attention** traces a query on the left to available keys on the right. Lines use a square-root scale for visibility. Flow view suppresses weights below 0.05% when nothing is selected. Matrix view includes all weights, rounded for display. Future positions are masked. The Q, K, V inspector shows the pre-attention layer normalization, projections, value mixing and residual addition. Attention alone does not establish why a prediction occurred.
- **MLP** shows the second normalization, the 3,072-unit expansion, GELU, output projection and residual connection for one layer and token. Each vector is scaled independently.
- **Output** shows final normalization and the ranked logits for the last position. The decoder applies temperature, Top-K, then Top-P and renormalizes retained probabilities. Bar lengths are relative to the top candidate. Percentages reflect all eligible tokens. Greedy selects rank one even when the distribution is broad.

## Develop locally

The Windows launcher and `npm start` serve the existing build without installing dependencies. To edit the application, use a recent Node.js 22 release or newer and run the following in the project folder.

```sh
npm ci
npm test
npm run dev
```

In Windows PowerShell you can use `npm.cmd` in place of `npm`. The portable archive keeps a single model copy in `dist/model`. The dev, test and build scripts restore it under `public/model` as needed. Keep the dist folder until the first restore.

To regenerate the checkpoint from scratch, run `npm run prepare:model`. This optional step fetches approximately 550 MB from the pinned [GPT-2 Small repository](https://huggingface.co/openai-community/gpt2/tree/607a30d783dfa663caf39e06633721c8d4cfcd7e) without authentication, validates SHA-256 hashes, packs matrices and compiles the WebAssembly kernel. An existing directory with model.safetensors and tokenizer.json may be passed via `node scripts/prepare.mjs path/to/cache`.

Run `npm run build` to type-check and regenerate the static **dist** folder. It is ready to serve on a static host with the directory structure intact. No deployment or publishing is required for local use.

## Publish from the configured Desktop checkout

Commit your changes on `main`, then run `npm run deploy`. This tests and builds locally, pushes the source to GitHub, and pushes the same source plus a small `site` branch to the EC2 Git remote over SSH. A GitHub push alone leaves the live site unchanged. Each release checks the model files already on the server against local SHA-256 hashes before copying the assets and updating the page. A different model needs to be provisioned separately. The last deployed source and site commit IDs are in `~/transformer-playground.git/deployed` on EC2.

The Desktop copy has a local `ec2` remote and a local Git setting for the path to the SSH identity. The key and machine-specific settings stay outside Git. To configure another authorized checkout, use a trusted SSH host with a bare repository at `~/transformer-playground.git`, Git, Bash, rsync, flock and a writable `/var/www/html/playground/` with the matching model. Configure `git remote add ec2 user@host:transformer-playground.git`. Use your SSH agent or set `git config --local playground.identityFile "/absolute/path/to/key.pem"`. Verify the SSH host key before deploying.

## Code map

| File | Responsibility |
| --- | --- |
| src/model/tokenizer.ts | GPT-2 byte mapping, BPE and decoding |
| src/model/assets.ts | Streamed downloads, checksum verification and retries |
| src/model/decoder.ts | Causal forward pass, incremental prefix cache and tensor inspection |
| scripts/dot.wat | SIMD dot products with int8 weights and int16 inputs |
| src/model/engine.worker.ts | Local model loading and worker message handling |
| src/model/distribution.ts | Ranking, temperature, filtering and selection |
| src/App.tsx | Prompt, generation loop, branching and application state |
| src/tour.ts and src/Walkthrough.tsx | Stage order, playback, timing and prompt-specific explanations |
| tests/tour.test.ts | Mode changes, pause, replay and progression checks |
| src/Attention.tsx and src/Explorer.tsx | Attention flow, matrix and numerical inspectors |
| tests/decoder.test.ts | Token, attention, sampling, reference probability and cache checks |

## Limits and attribution

This is an educational, 8-bit version of [GPT-2 Small](https://huggingface.co/openai-community/gpt2) for English text completion. GPT-2 can produce incorrect, repetitive or biased text. Its weights are quantized per output row. Matrix inputs are dynamically scaled for integer dot products. Other activations, normalizations and positional embeddings use float32. Scores and ranks can differ from full precision. The playground caps each sequence at 128 tokens including generated tokens to bound memory for all 12 layers of intermediate values.

The model and tokenizer are credited to OpenAI. The original license is included in [GPT2-LICENSE.txt](public/GPT2-LICENSE.txt). Indicate when sharing text that it was generated by GPT-2. Runtime library, icon and font notices are in [THIRD-PARTY.txt](public/THIRD-PARTY.txt).
