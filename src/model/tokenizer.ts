export type Dictionary = { model: { vocab: Record<string, number>; merges: string[] } }
export const EOS = 50256
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
// GPT-2 represents each byte with a printable Unicode symbol before BPE.
const symbols: string[] = []
const codes = new Map<string, number>()
for (let b = 0, extra = 0; b < 256; b++) {
  const keep = (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174
  const symbol = String.fromCodePoint(keep ? b : 256 + extra++)
  symbols.push(symbol)
  codes.set(symbol, b)
}

export class Tokenizer {
  readonly bytes: Uint8Array[] = []
  readonly labels: string[] = []
  private ranks = new Map<string, number>()
  private vocab: Record<string, number>
  constructor({ model }: Dictionary) {
    this.vocab = model.vocab
    model.merges.forEach((pair, i) => this.ranks.set(pair, i))
    for (const [token, id] of Object.entries(model.vocab)) {
      this.bytes[id] = Uint8Array.from(Array.from(token, (s) => codes.get(s)!))
      const raw = decoder.decode(this.bytes[id])
      this.labels[id] =
        id === EOS
          ? '<end>'
          : raw.includes('\uFFFD')
            ? Array.from(this.bytes[id], (b) => '\\x' + b.toString(16).padStart(2, '0')).join('')
            : raw
    }
  }
  decode(ids: number[]) {
    const data = ids.filter((id) => id !== EOS).map((id) => this.bytes[id])
    const merged = new Uint8Array(data.reduce((s, b) => s + b.length, 0))
    let pos = 0
    for (const bytes of data) {
      merged.set(bytes, pos)
      pos += bytes.length
    }
    return decoder.decode(merged)
  }
  encode(text: string) {
    const ids: number[] = []
    const pattern = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu
    for (const [word] of text.matchAll(pattern)) {
      let parts = Array.from(encoder.encode(word), (b) => symbols[b])
      while (parts.length > 1) {
        let best = Infinity,
          index = -1
        for (let j = 1; j < parts.length; j++) {
          const rank = this.ranks.get(parts[j - 1] + ' ' + parts[j])
          if (rank !== undefined && rank < best) {
            best = rank
            index = j
          }
        }
        if (index < 0) break
        const a = parts[index - 1],
          b = parts[index]
        const merged: string[] = []
        for (let j = 0; j < parts.length; j++) {
          if (parts[j] === a && parts[j + 1] === b) {
            merged.push(a + b)
            j++
          } else merged.push(parts[j])
        }
        parts = merged
      }
      for (const item of parts) ids.push(this.vocab[item])
    }
    return ids
  }
}
