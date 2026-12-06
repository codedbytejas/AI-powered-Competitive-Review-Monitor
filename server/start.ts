import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createApiHandler, parseGeminiApiKeys } from './gemini.ts'

const DIST_DIR = path.resolve(import.meta.dirname, '..', 'dist')
const PORT = Number(process.env.PORT) || 4173
const HOST = process.env.HOST || '0.0.0.0'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.csv': 'text/csv; charset=utf-8',
}

function setSecurityHeaders(res: http.ServerResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
}

async function resolveStaticFile(pathname: string): Promise<string | null> {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  const candidate = path.resolve(DIST_DIR, rel)
  if (
    !candidate.startsWith(DIST_DIR + path.sep) &&
    candidate !== path.join(DIST_DIR, 'index.html')
  ) {
    return null
  }
  try {
    const stat = await fs.stat(candidate)
    if (stat.isFile()) return candidate
  } catch {
    // fall through to SPA index handling
  }
  return null
}

const handleApi = createApiHandler(() => ({
  apiKeys: parseGeminiApiKeys(process.env as Record<string, string | undefined>),
  model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
}))

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res)
  const pathname = (req.url || '/').split('?')[0]

  if (pathname === '/healthz') {
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ ok: true, service: 'reviewradar-ai' }))
    return
  }

  if (pathname.startsWith('/api/')) {
    const handled = await handleApi(req, res)
    if (!handled) {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: 'API endpoint not found.' }))
    }
    return
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.end('Method Not Allowed')
    return
  }

  const staticPath = await resolveStaticFile(pathname)
  const targetFile = staticPath ?? path.join(DIST_DIR, 'index.html')

  try {
    const data = await fs.readFile(targetFile)
    const ext = path.extname(targetFile).toLowerCase()
    res.statusCode = 200
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream')
    res.setHeader(
      'Cache-Control',
      targetFile.includes(`${path.sep}assets${path.sep}`)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    )
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch {
    res.statusCode = 500
    res.end('Production bundle not found. Run `npm run build` first.')
  }
})

server.listen(PORT, HOST, () => {
  console.warn(`ReviewRadar AI production server listening on http://${HOST}:${PORT}`)
})
