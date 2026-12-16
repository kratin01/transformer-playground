// Download only missing pieces. An interrupted request is retried independently.
// Content-addressed pieces can safely come from a previous browser session.
export async function readAsset(
  url: URL,
  size?: number,
  report?: (bytes: number) => void,
  retry?: () => void,
  request: typeof fetch = fetch,
): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController()
    let timeout: ReturnType<typeof setTimeout>
    const watch = () => {
      clearTimeout(timeout)
      timeout = setTimeout(() => controller.abort(), 20000)
    }
    watch()
    try {
      const response = await request(url, {
        signal: controller.signal,
        cache: attempt ? 'reload' : size ? 'force-cache' : 'default',
      })
      if (!response.ok) throw Error('HTTP ' + response.status)
      if (!size || !response.body) {
        const buffer = await response.arrayBuffer()
        if (size && buffer.byteLength !== size) throw Error('Wrong file length')
        if (url.pathname.endsWith('.json')) JSON.parse(new TextDecoder().decode(buffer))
        return buffer
      }
      const bytes = new Uint8Array(size)
      const reader = response.body.getReader()
      let offset = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        watch()
        bytes.set(value, offset)
        offset += value.length
        report?.(offset)
      }
      if (offset !== size) throw Error('Truncated file')
      if (crypto.subtle) {
        const hash = await crypto.subtle.digest('SHA-256', bytes)
        const tag = Array.from(new Uint8Array(hash, 0, 8), (b) => b.toString(16).padStart(2, '0')).join(
          '',
        )
        if (!url.pathname.endsWith('/' + tag + '.bin')) throw Error('Checksum mismatch')
      }
      return bytes.buffer
    } catch {
      controller.abort()
      report?.(0)
      if (attempt >= 4)
        throw Error('Model download interrupted. Check your connection and reload to resume.')
      retry?.()
    } finally {
      clearTimeout(timeout!)
    }
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt))
  }
}
