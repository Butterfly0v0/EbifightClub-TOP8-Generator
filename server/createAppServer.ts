import { createReadStream, existsSync, statSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Connect } from 'vite'
import { attachLocalApis, type LocalApiDirs } from './localApi.ts'

export type AppServerOptions = LocalApiDirs & {
  distDir: string
  host?: string
  port?: number
}

export type AppServerHandle = {
  url: string
  port: number
  close: () => Promise<void>
}

type Handler = Connect.NextHandleFunction

function contentType(file: string): string {
  const ext = path.extname(file).toLowerCase()
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8'
    case '.js':
    case '.mjs':
      return 'text/javascript; charset=utf-8'
    case '.css':
      return 'text/css; charset=utf-8'
    case '.json':
      return 'application/json; charset=utf-8'
    case '.svg':
      return 'image/svg+xml'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.ico':
      return 'image/x-icon'
    case '.woff2':
      return 'font/woff2'
    case '.woff':
      return 'font/woff'
    case '.ttf':
      return 'font/ttf'
    case '.txt':
      return 'text/plain; charset=utf-8'
    case '.map':
      return 'application/json; charset=utf-8'
    default:
      return 'application/octet-stream'
  }
}

function isInside(root: string, file: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(file))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function resolveStatic(distDir: string, userAssetsDir: string, urlPath: string): string | null {
  let pathname = urlPath.split('?')[0] || '/'
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (pathname.includes('\0')) return null
  const rel = pathname.replace(/^\/+/, '')
  if (rel.split('/').some((part) => part === '..')) return null

  if (pathname === '/' || rel === '') {
    const index = path.join(distDir, 'index.html')
    return existsSync(index) ? index : null
  }

  if (pathname.startsWith('/user-assets/')) {
    const userRel = pathname.slice('/user-assets/'.length)
    const userFile = path.resolve(userAssetsDir, ...userRel.split('/').filter(Boolean))
    if (isInside(userAssetsDir, userFile) && existsSync(userFile) && statSync(userFile).isFile()) {
      return userFile
    }
  }

  const file = path.resolve(distDir, ...rel.split('/').filter(Boolean))
  if (!isInside(distDir, file)) return null
  if (existsSync(file) && statSync(file).isFile()) return file
  return null
}

function sendFile(res: ServerResponse, file: string): void {
  const stat = statSync(file)
  res.statusCode = 200
  res.setHeader('Content-Type', contentType(file))
  res.setHeader('Content-Length', String(stat.size))
  if (path.basename(file) === 'index.html') {
    res.setHeader('Cache-Control', 'no-cache')
  } else if (file.includes(`${path.sep}assets${path.sep}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  }
  createReadStream(file).pipe(res)
}

function proxyTo(req: IncomingMessage, res: ServerResponse, origin: string, pathAndQuery: string): void {
  const dest = new URL(pathAndQuery, origin)
  const lib = dest.protocol === 'https:' ? https : http
  const headers: http.OutgoingHttpHeaders = { ...req.headers, host: dest.host }
  delete headers.connection
  const preq = lib.request(
    {
      protocol: dest.protocol,
      hostname: dest.hostname,
      port: dest.port || (dest.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: `${dest.pathname}${dest.search}`,
      headers,
      timeout: 45000,
    },
    (pres) => {
      const responseHeaders = { ...pres.headers }
      delete responseHeaders['transfer-encoding']
      delete responseHeaders.connection
      res.writeHead(pres.statusCode || 502, responseHeaders)
      pres.pipe(res)
    },
  )
  preq.on('timeout', () => preq.destroy())
  preq.on('error', () => {
    if (!res.headersSent) {
      res.statusCode = 502
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.end('上游请求失败')
    }
  })
  req.pipe(preq)
}

function attachProxies(handlers: Handler[]): void {
  handlers.push((req, res, next) => {
    const url = req.url ?? ''
    const pathname = url.split('?')[0] ?? ''
    if (pathname === '/api/startgg' || pathname.startsWith('/api/startgg/')) {
      const rewritten = `/gql/alpha${pathname.slice('/api/startgg'.length)}${url.includes('?') ? url.slice(url.indexOf('?')) : ''}`
      proxyTo(req, res, 'https://api.start.gg', rewritten)
      return
    }
    if (pathname === '/api/challonge' || pathname.startsWith('/api/challonge/')) {
      const rewritten = `${pathname.slice('/api/challonge'.length) || '/'}${url.includes('?') ? url.slice(url.indexOf('?')) : ''}`
      proxyTo(req, res, 'https://api.challonge.com', rewritten)
      return
    }
    next()
  })
}

function attachStatic(handlers: Handler[], distDir: string, userAssetsDir: string): void {
  handlers.push((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next()
      return
    }
    const url = req.url ?? '/'
    const pathname = url.split('?')[0] || '/'
    if (pathname.startsWith('/api/')) {
      next()
      return
    }

    const file = resolveStatic(distDir, userAssetsDir, url)
    if (file) {
      if (req.method === 'HEAD') {
        const stat = statSync(file)
        res.statusCode = 200
        res.setHeader('Content-Type', contentType(file))
        res.setHeader('Content-Length', String(stat.size))
        res.end()
        return
      }
      sendFile(res, file)
      return
    }

    const hasExt = path.posix.extname(pathname) !== ''
    if (!hasExt) {
      const index = path.join(distDir, 'index.html')
      if (existsSync(index)) {
        if (req.method === 'HEAD') {
          res.statusCode = 200
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end()
          return
        }
        sendFile(res, index)
        return
      }
    }

    next()
  })
}

export function startAppServer(opts: AppServerOptions): Promise<AppServerHandle> {
  const handlers: Handler[] = []
  attachLocalApis(
    {
      middlewares: {
        use(fn) {
          handlers.push(fn)
        },
      },
    },
    opts,
  )
  attachProxies(handlers)
  attachStatic(handlers, opts.distDir, opts.userAssetsDir)

  const server = http.createServer((req, res) => {
    let index = 0
    const next = (err?: unknown) => {
      if (err) {
        if (!res.headersSent) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end(err instanceof Error ? err.message : '服务器错误')
        }
        return
      }
      const handler = handlers[index]
      index += 1
      if (!handler) {
        if (!res.headersSent) {
          res.statusCode = 404
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('Not found')
        }
        return
      }
      try {
        handler(req, res, next)
      } catch (error) {
        next(error)
      }
    }
    next()
  })

  const host = opts.host ?? '127.0.0.1'
  const port = opts.port ?? 0

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      const addr = server.address()
      const bound = typeof addr === 'object' && addr ? addr.port : port
      resolve({
        port: bound,
        url: `http://${host}:${bound}/`,
        close: () =>
          new Promise((done, fail) => {
            server.close((err) => (err ? fail(err) : done()))
          }),
      })
    })
  })
}
