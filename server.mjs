// Production static server for the built Vite app.
// Local dev uses `npm run dev`; on Render this is launched via `npm start`.
// Binds 0.0.0.0:$PORT so Render's port scan can reach it (Vite's dev server only binds localhost).
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { constants, brotliCompress, gzip } from 'node:zlib'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const brotli = promisify(brotliCompress)
const gzipAsync = promisify(gzip)

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist')
const port = Number.parseInt(process.env.PORT ?? '10000', 10)
const host = process.env.HOST ?? '0.0.0.0'

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

// Text-ish assets compress well; photos, fonts and webp are already compact.
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.map'])

// Compressed bodies are memoized by file + mtime + encoding. Renders are
// immutable and fingerprinted, so this is a one-time cost per file per deploy.
const compressedCache = new Map()
const MAX_COMPRESSED = 300

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
}

function send(res, status, body) {
  res.writeHead(status, {
    ...BASE_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

function cacheControl(pathname) {
  // Vite fingerprints assets in /assets/, so they can be cached forever.
  if (pathname.startsWith('/assets/')) return 'public, max-age=31536000, immutable'
  if (pathname === '/index.html') return 'no-cache, no-store, must-revalidate'
  return 'public, max-age=3600'
}

/** Strongest encoding the client accepts. */
function pickEncoding(req) {
  const accept = req.headers['accept-encoding']
  if (typeof accept !== 'string') return null
  if (/\bbr\b/.test(accept)) return 'br'
  if (/\bgzip\b/.test(accept)) return 'gzip'
  return null
}

/** Compress (and cache) a file buffer for the chosen encoding. */
async function compressed(pathname, info, encoding) {
  const key = `${pathname}:${info.mtimeMs}:${encoding}`
  const hit = compressedCache.get(key)
  if (hit) return hit

  const raw = await readFile(path.resolve(root, `.${pathname}`))
  const body =
    encoding === 'br'
      ? await brotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
      : await gzipAsync(raw, { level: 6 })

  if (compressedCache.size >= MAX_COMPRESSED) {
    const oldest = compressedCache.keys().next().value
    if (oldest !== undefined) compressedCache.delete(oldest)
  }
  compressedCache.set(key, body)
  return body
}

/** Shared response for a file: compresses eligible assets when accepted. */
async function sendFile(req, res, pathname, filePath, info, cacheHeader) {
  const ext = path.extname(filePath).toLowerCase()
  const encoding = COMPRESSIBLE.has(ext) ? pickEncoding(req) : null
  const headers = {
    ...BASE_HEADERS,
    'Content-Type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
    'Cache-Control': cacheHeader,
    Vary: 'Accept-Encoding',
  }

  if (encoding) {
    const body = await compressed(pathname, info, encoding)
    headers['Content-Encoding'] = encoding
    headers['Content-Length'] = body.length
    res.writeHead(200, headers)
    res.end(req.method === 'HEAD' ? undefined : body)
    return
  }

  headers['Content-Length'] = info.size
  res.writeHead(200, headers)
  if (req.method === 'HEAD') {
    res.end()
  } else {
    createReadStream(filePath).pipe(res)
  }
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...BASE_HEADERS, Allow: 'GET, HEAD' })
    res.end()
    return
  }

  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  } catch {
    send(res, 400, 'Bad Request')
    return
  }

  // Resolve inside dist/ only — never serve files outside the build output.
  const filePath = path.resolve(root, `.${pathname}`)
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    send(res, 403, 'Forbidden')
    return
  }

  try {
    const info = await stat(filePath)
    if (info.isFile()) {
      await sendFile(req, res, pathname, filePath, info, cacheControl(pathname))
      return
    }
  } catch (err) {
    if (err?.code !== 'ENOENT' && err?.code !== 'ENOTDIR') {
      send(res, 500, 'Internal Server Error')
      return
    }
  }

  // Unknown path: react-router handles it client-side, so return the app shell.
  try {
    const index = path.join(root, 'index.html')
    const info = await stat(index)
    await sendFile(req, res, '/index.html', index, info, 'no-cache, no-store, must-revalidate')
  } catch {
    send(res, 503, 'Build missing — run `npm run build` first.')
  }
})

server.listen(port, host, () => {
  console.log(`Serving dist/ on http://${host}:${port}`)
})
