import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const mime = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.wasm': 'application/wasm',
}
const server = createServer((req, res) => {
  let path = req.url.split('?')[0]
  if (path === '/') path = '/index.html'
  if (
    !['GET', 'HEAD'].includes(req.method) ||
    !/^\/(?:(?:assets|model|bert)\/)?[a-zA-Z0-9._-]+$/.test(path)
  ) {
    res.writeHead(404)
    res.end()
    return
  }
  const file = join(root, path)
  const info = statSync(file, { throwIfNoEntry: false })
  if (!info?.isFile()) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, {
    'Content-Type': mime[extname(path)] || 'application/octet-stream',
    'Content-Length': info.size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': path.endsWith('.bin') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res)
})
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') server.listen(0, '127.0.0.1')
  else throw e
})
server.listen(5173, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  console.log(
    'Transformer Playground is running at ' + url + '\nKeep this window open. Press Ctrl+C to stop.',
  )
  if (process.argv.includes('--open') && process.platform === 'win32') {
    spawn('explorer.exe', [url], { windowsHide: true }).on('error', () =>
      console.log('Open ' + url + ' in your browser.'),
    )
  }
})
