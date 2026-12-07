import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { startAppServer } = require(path.join(root, 'electron/server-bundle.cjs'))
const tmp = mkdtempSync(path.join(tmpdir(), 'top8-desktop-'))

const server = await startAppServer({
  distDir: path.join(root, 'dist'),
  cacheDir: path.join(tmp, 'sha-cache'),
  userAssetsDir: path.join(tmp, 'user-assets'),
  savesDir: path.join(tmp, 'saves'),
  host: '127.0.0.1',
  port: 0,
})

const failures = []
async function check(name, fn) {
  try {
    await fn()
    console.log('ok', name)
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : err}`)
    console.error('FAIL', name, err)
  }
}

await check('index', async () => {
  const res = await fetch(server.url)
  if (!res.ok) throw new Error(String(res.status))
  const html = await res.text()
  if (!html.includes('id="root"')) throw new Error('missing root')
  if (!html.includes('/assets/')) throw new Error('missing assets')
})

await check('asset js', async () => {
  const html = await (await fetch(server.url)).text()
  const match = html.match(/\/assets\/[^"]+\.js/)
  if (!match) throw new Error('no js')
  const res = await fetch(new URL(match[0], server.url))
  if (!res.ok) throw new Error(String(res.status))
  const js = await res.text()
  if (!js.includes('TOP8')) throw new Error('bundle missing app')
})

await check('save roundtrip', async () => {
  const url = new URL('/api/saves/sf6/doc', server.url)
  const payload = { tournamentName: 'smoke' }
  const post = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!post.ok) throw new Error('post ' + post.status)
  const get = await fetch(url)
  if (!get.ok) throw new Error('get ' + get.status)
  const body = await get.json()
  if (body.tournamentName !== 'smoke') throw new Error(JSON.stringify(body))
})

await check('upload image', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const res = await fetch(new URL('/api/user-assets/upload', server.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: png, prefix: 'smoke', gameCode: 'sf6' }),
  })
  if (!res.ok) throw new Error(String(res.status) + ' ' + (await res.text()))
  const body = await res.json()
  const file = await fetch(new URL(body.url, server.url))
  if (!file.ok) throw new Error('file ' + file.status)
  const bytes = Buffer.from(await file.arrayBuffer())
  if (bytes.length < 8) throw new Error('empty image')
})

await check('spa fallback', async () => {
  const res = await fetch(new URL('/no-such-page', server.url))
  if (!res.ok) throw new Error(String(res.status))
  const html = await res.text()
  if (!html.includes('id="root"')) throw new Error('not index')
})

await server.close()
rmSync(tmp, { recursive: true, force: true })
if (failures.length) {
  console.error(failures.join('\n'))
  process.exit(1)
}
console.log('server smoke passed', server.url)
