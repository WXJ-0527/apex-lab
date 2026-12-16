import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const port = Number(process.env.PORT || 4173)
const root = new URL('../', import.meta.url)
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', json: 'application/json' }

createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? 'index.html' : path.slice(1)
  try {
    if (!/^(?:index\.html|icon\.svg|style\.css|src\/[\w-]+\.js|models\/[\w-]+\.json)$/.test(file)) throw Error()
    const body = await readFile(new URL(file, root))
    res.writeHead(200, { 'Content-Type': types[file.split('.').pop()] + '; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(body)
  } catch {
    res.writeHead(404).end('Not found')
  }
}).listen(port, '127.0.0.1', () => console.log('Apex Lab → http://127.0.0.1:' + port))
