# Transformer Playground

[Continue text with GPT-2](https://transformerplayground.store/) · [Fill a blank with BERT](https://transformerplayground.store/?model=bert) · [Try the guided tour](https://transformerplayground.store/?mode=guided)

Write a sentence and see how a model makes a guess. Both models run in your browser. The server sends the files and your words stay in the tab. Each model downloads when selected. GPT-2 needs about 130 MB on first use and BERT needs about 30 MB.

## Try it

- **Visual Journey** opens on an interactive model diagram. Drag to change the angle, click a part or press **Play journey**. Follow a text piece from its dictionary number to the layers that update it. The tour pauses so you can guess which words it can see. The tiles show samples of real model values. The diagram simplifies their size and layout.
- **[Lion & river](https://transformerplayground.store/?mode=journey&example=lion)** asks whether “it” can see “swim”. Try the other ending, then switch to the head that gives “lion” the most attention. These are two different experiments.
- **Compare continuations** in GPT-2. Go to Output, choose “room” for the opening robot prompt and try “office” instead. The two rows compare the top guess after each choice. Swapping the final token preserves everything before it.
- **GPT-2** adds one piece at a time. Enter “A small robot walked into the”. Choose “room”, undo, then choose “office”. Notice how the next suggestion changes.
- **BERT** reads both sides of a blank. Enter “The ___ was barking loudly.” Then replace “barking” with “ringing”. Click a suggestion to see it in the sentence. Use a single blank written as `___` or `[MASK]`. The missing piece can be part of a word.
- **Guided** shows five steps. The model splits text into pieces, looks up a list of numbers for each one, shares clues between pieces, updates the numbers and ranks guesses. Pause or replay the tour. **Explore** opens the same steps in any order.
- **Attention** shows how strongly one piece uses another at a particular step. Try the [lion and river example](https://transformerplayground.store/?example=lion). Change the ending. GPT-2 cannot see those later words at “it”, so the percentages there stay the same. Attention alone cannot tell you what a pronoun means.

Select the model name in the header to see how it splits text and turns it into numbers. A model can give a wrong or biased answer even when its percentage looks high.

## Run the portable copy

Extract the folder, then double-click **Start Transformer Playground.cmd** on Windows. On other systems run `npm start` and open the printed address. Keep the terminal open. Use Node.js 22.16 or later. The portable folder includes both prepared models. It works offline without an API key or a database.

## Work on the project

Read [AGENTS.md](AGENTS.md) for a self-contained guide to setup, files, model preparation, tests, troubleshooting and deployment. A fresh clone needs both model preparation steps in that guide. On an already prepared checkout, use `npm ci`, `npm run dev`, `npm test` and `npm run build`. Run `npm run deploy` only for an intended release from the configured checkout.

## Sources and attribution

- [OpenAI GPT-2 Small](https://huggingface.co/openai-community/gpt2/tree/607a30d783dfa663caf39e06633721c8d4cfcd7e) · [License](public/GPT2-LICENSE.txt)
- [Google BERT Small uncased](https://huggingface.co/google/bert_uncased_L-4_H-512_A-8/tree/606e4d55252882ac25ba1f1d1a182075830f5a90) · [License and conversion notes](public/BERT-LICENSE.txt)
- [Library, font and icon notices](public/THIRD-PARTY.txt)

The playground compresses large weights to 8 bits and retains up to 128 pieces of text for inspection. Its scores can differ from the original models. Label shared generated text with the model that produced it.
