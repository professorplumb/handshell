import { createHash, timingSafeEqual } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { API, DEFAULT_MODEL, MINT_HEADERS, isUsableModel, mintBody } from '../common/session-config.js'
import { MAX_TEXT, Relay } from './relay.js'

// The page's own files are served at /, and shared code at /common/ and /vendor/. A browser
// resolves "../common/x.js" from /app.js to /common/x.js, so nothing needs a build.
const FILES = new Map()
for (const [prefix, folder] of [['', '../web/'], ['common/', '../common/'], ['vendor/', '../vendor/']]) {
  const url = new URL(folder, import.meta.url)
  for (const name of readdirSync(url)) FILES.set(prefix + name, new URL(name, url))
}
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
}
const SECURITY = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; font-src 'self'; img-src 'self' data:; " +
    "connect-src 'self' https://api.sign-speak.com; media-src 'self' blob:; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Permissions-Policy': 'camera=(self), microphone=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
// Everything links to /video, so the video can be replaced without a new release.
const VIDEO = 'https://youtu.be/l6CBnaP-hrw'
const STATES = new Set(['started', 'blocked', 'failed'])
const MAX_BODY = 16_384

class HttpError extends Error {
  constructor(status, code) {
    super(code)
    this.status = status
  }
}

const digest = value => createHash('sha256').update(value).digest()
const same = (a, b) => timingSafeEqual(digest(a), digest(b))

/** Allows `max` hits per key in each window. */
function limiter(max, windowMs) {
  const hits = new Map()
  return key => {
    const now = Date.now()
    if (hits.size > 5000) hits.clear()
    const entry = hits.get(key)
    if (!entry || now > entry.until) {
      hits.set(key, { count: 1, until: now + windowMs })
      return true
    }
    return ++entry.count <= max
  }
}

async function readJson(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new HttpError(413, 'too_large')
    chunks.push(chunk)
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (body && typeof body === 'object') return body
  } catch {}
  throw new HttpError(400, 'invalid_json')
}

function tokenOf(req) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization ?? '')?.[1]
  if (!token) throw new HttpError(401, 'invalid_token')
  return token
}

export function createApp({
  apiKey = '', inviteCode = '', relay = new Relay(), fetchImpl = fetch, mintsPerHour = 120, signSpeakTimeoutMs = 7000,
} = {}) {
  const mintLimit = limiter(mintsPerHour, 60 * 60_000)

  // Render's proxy puts the caller's address first.
  const caller = req =>
    String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',')[0].trim()

  async function mint(req) {
    if (!mintLimit(caller(req))) throw new HttpError(429, 'too_many_attempts')
    const { invite, model = DEFAULT_MODEL } = await readJson(req)
    if (!apiKey || !inviteCode) throw new HttpError(503, 'invites_unavailable')
    if (typeof invite !== 'string' || !same(invite, inviteCode)) {
      throw new HttpError(403, 'invalid_invite')
    }
    if (!isUsableModel(model)) throw new HttpError(400, 'invalid_model')
    const ask = () => fetchImpl(`${API}/realtime/client_secrets`, {
      method: 'POST',
      headers: { ...MINT_HEADERS, Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(mintBody(model)),
      signal: AbortSignal.timeout(signSpeakTimeoutMs),
    })
    // Now and then Sign-Speak never answers. The next request usually works.
    const response = await ask().catch(ask).catch(() => { throw new HttpError(504, 'sign_speak_timeout') })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const code = data.error?.code ?? 'sign_speak_error'
      console.error(`Sign-Speak refused a session: ${response.status} ${code}`)
      throw new HttpError(502, code)
    }
    return [201, { client_secret: data.client_secret, ice_servers: data.ice_servers ?? [] }]
  }

  const routes = {
    'GET /healthz': async () => [200, { ok: true }],
    'POST /api/secret': mint,
    'GET /api/messages': async (req, url, signal) => {
      const after = Number(url.searchParams.get('after') ?? 0)
      if (!Number.isSafeInteger(after) || after < 0) throw new HttpError(400, 'invalid_after')
      const { status, ...body } = await relay.collect(tokenOf(req), after, signal)
      return [status, body]
    },
    'POST /api/messages': async req => {
      const token = tokenOf(req)
      const { text, other = '' } = await readJson(req)
      if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
        throw new HttpError(400, 'invalid_text')
      }
      if (typeof other !== 'string' || other.length > MAX_TEXT) throw new HttpError(400, 'invalid_other')
      const { status, ...body } = relay.send(token, text.trim(), other.trim())
      return [status, body]
    },
    'POST /api/state': async req => {
      const token = tokenOf(req)
      const { id, state } = await readJson(req)
      if (!STATES.has(state)) throw new HttpError(400, 'invalid_state')
      return [relay.setState(token, id, state) ? 200 : 404, {}]
    },
    'POST /api/end': async req => {
      relay.end(tokenOf(req))
      return [200, {}]
    },
    'GET /api/ended': async (req, url, signal) => [200, { ended: await relay.waitForEnd(tokenOf(req), signal) }],
    'GET /api/status': async (req, url) => {
      const token = tokenOf(req)
      return [200, {
        online: relay.isOnline(token),
        ended: relay.isEnded(token),
        state: relay.stateOf(token, Number(url.searchParams.get('id'))),
      }]
    },
  }

  async function serveFile(res, path) {
    const name = path === '/' ? 'index.html' : path.slice(1)
    if (!FILES.has(name) || !TYPES[extname(name)]) throw new HttpError(404, 'not_found')
    const body = await readFile(FILES.get(name))
    res.writeHead(200, { ...SECURITY, 'Content-Type': TYPES[extname(name)], 'Cache-Control': name.startsWith('vendor/') ? 'public, max-age=604800' : 'no-cache' })
    res.end(body)
  }

  const server = createServer(async (req, res) => {
    const gone = new AbortController()
    res.on('close', () => gone.abort())
    let reply
    try {
      const url = new URL(req.url, 'http://localhost')
      if (req.method === 'GET' && url.pathname === '/video') {
        return res.writeHead(302, { ...SECURITY, Location: VIDEO, 'Cache-Control': 'no-store' }).end()
      }
      const route = routes[`${req.method} ${url.pathname}`]
      if (!route) {
        if (req.method !== 'GET') throw new HttpError(404, 'not_found')
        return await serveFile(res, url.pathname)
      }
      reply = await route(req, url, gone.signal)
    } catch (error) {
      if (!(error instanceof HttpError)) console.error('Request failed:', error.message)
      reply = [error.status ?? 500, { error: error.status ? error.message : 'internal_error' }]
    }
    if (res.destroyed) return
    res.writeHead(reply[0], {
      ...SECURITY, 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(reply[1]))
  })
  const sweeper = setInterval(() => relay.sweep(), 60_000)
  sweeper.unref()
  server.on('close', () => clearInterval(sweeper))
  return server
}
