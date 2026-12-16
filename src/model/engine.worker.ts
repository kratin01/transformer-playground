import { Decoder, type Trace } from './decoder'
import { Tokenizer } from './tokenizer'
import { readAsset } from './assets'
export type Request =
  | { type: 'run'; seq: number; layer: number; head: number; ids?: number[]; text?: string; at?: number }
  | { type: 'inspect'; seq: number; layer: number; head: number; at: number }

export type Prediction = { ids: number[]; text: string; logits: Float32Array; ms: number; trace: Trace }
export type Reply =
  | { type: 'loaded'; labels: string[] }
  | { type: 'progress'; fraction: number }
  | { type: 'retry' }
  | { type: 'error'; message: string; fatal?: boolean }
  | { type: 'result'; seq: number; result: Prediction }
  | { type: 'trace'; seq: number; trace: Trace }

function send(message: Reply) {
  self.postMessage(message)
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function start(base: string) {
  const read = (file: string, size?: number, report?: (bytes: number) => void) =>
    readAsset(new URL('model/' + file, base), size, report, () => send({ type: 'retry' }))
  const [model, tokenizer] = await Promise.all([
    Decoder.load(read, (fraction) => send({ type: 'progress', fraction })),
    read('tokenizer.json').then((buf) => new Tokenizer(JSON.parse(new TextDecoder().decode(buf)))),
  ])
  self.onmessage = ({ data }: MessageEvent<Request>) => {
    const { seq, layer, head } = data
    try {
      if (data.type === 'run') {
        const start = performance.now()
        const ids = data.ids ?? tokenizer.encode(data.text!)
        const logits = model.predict(ids)
        const trace = model.inspect(layer, head, data.at ?? ids.length - 1)
        send({
          type: 'result',
          seq,
          result: { ids, text: tokenizer.decode(ids), logits, trace, ms: performance.now() - start },
        })
      } else {
        send({ type: 'trace', seq, trace: model.inspect(layer, head, data.at) })
      }
    } catch (e) {
      send({ type: 'error', message: message(e) })
    }
  }
  send({ type: 'loaded', labels: tokenizer.labels })
}
self.onmessage = ({ data }: MessageEvent<string>) => {
  start(data).catch((e) => send({ type: 'error', fatal: true, message: message(e) }))
}
