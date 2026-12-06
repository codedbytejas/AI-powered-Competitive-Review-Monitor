import type { Plugin, ViteDevServer, PreviewServer } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import dns from 'node:dns/promises'
import net from 'node:net'

const DEFAULT_MODEL = 'gemini-2.5-flash'
const MAX_BODY_BYTES = 32 * 1024
const MAX_FEED_BYTES = 2 * 1024 * 1024
const MAX_REVIEW_CHARS = 10_000
const FEED_TIMEOUT_MS = 8000

const PLACEHOLDER_KEY_PATTERNS = [/^your[-_]/i, /^replace[-_]/i, /^example/i]

export interface ThemeEvidenceBucket {
  count: number
  evidence?: string
  grounded?: boolean
}

export interface GeminiAnalysisResult {
  sentiment: 'positive' | 'neutral' | 'negative'
  sentiment_score: number
  confidence_score: number
  strengths: Record<string, ThemeEvidenceBucket>
  complaints: Record<string, ThemeEvidenceBucket>
  feature_requests: Record<string, ThemeEvidenceBucket>
  model_name: string
  grounding?: {
    verifiedCount: number
    repairedCount: number
    strippedCount: number
  }
}

export interface GeminiFailoverResult {
  analysis: GeminiAnalysisResult
  keyIndexUsed: number
  failoverAttempts: number
}

export interface CollectedFeedReview {
  reviewText: string
  rating: number | null
  reviewDate: string | null
  sourceUrl: string | null
  externalReviewId: string | null
}

function isUsableKey(raw: string | undefined): raw is string {
  if (!raw) return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  return !PLACEHOLDER_KEY_PATTERNS.some((re) => re.test(trimmed))
}

/**
 * Collects ordered, deduplicated Gemini API keys from GEMINI_API_KEYS (comma-separated),
 * GEMINI_API_KEY, and numbered GEMINI_API_KEY_<N> environment variables.
 */
export function parseGeminiApiKeys(env: Record<string, string | undefined>): string[] {
  const ordered: string[] = []
  const seen = new Set<string>()
  const push = (val: string | undefined) => {
    if (!isUsableKey(val)) return
    const clean = val.trim()
    if (!seen.has(clean)) {
      seen.add(clean)
      ordered.push(clean)
    }
  }

  if (env.GEMINI_API_KEYS) {
    for (const part of env.GEMINI_API_KEYS.split(',')) {
      push(part)
    }
  }

  push(env.GEMINI_API_KEY)

  const numberedKeys = Object.keys(env)
    .filter((k) => /^GEMINI_API_KEY_\d+$/.test(k))
    .sort((a, b) => Number(a.split('_').pop()) - Number(b.split('_').pop()))
  for (const k of numberedKeys) {
    push(env[k])
  }

  return ordered
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(payload))
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        const parsed = raw ? JSON.parse(raw) : {}
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('Invalid JSON payload.'))
          return
        }
        resolve(parsed as Record<string, unknown>)
      } catch {
        reject(new Error('Malformed JSON body.'))
      }
    })
    req.on('error', (err) => reject(err))
  })
}

export function buildGeminiPrompt(reviewText: string, rating?: number | null): string {
  const ratingLine =
    typeof rating === 'number' && Number.isFinite(rating) ? `Star rating: ${rating} / 5\n` : ''
  return [
    'You are an evidence-first competitive product review analyst.',
    'Analyze the customer review below and return ONLY valid JSON matching this schema:',
    '{',
    '  "sentiment": "positive" | "neutral" | "negative",',
    '  "sentiment_score": number between -1 and 1,',
    '  "confidence_score": number between 0 and 1,',
    '  "strengths": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } },',
    '  "complaints": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } },',
    '  "feature_requests": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } }',
    '}',
    'Rules:',
    '- Only extract strengths, complaints, or feature requests explicitly supported by the review text.',
    '- Every evidence value MUST be a verbatim substring from the review text.',
    '- If a category has no evidence in the review, return {}.',
    '- Do not invent facts or extra claims.',
    '',
    `${ratingLine}Review text:\n"""\n${reviewText}\n"""`,
  ].join('\n')
}

export function buildThemeClusteringPrompt(
  themesSummary: { label: string; category: string; count: number }[],
): string {
  return [
    'You are grouping recurring product feedback themes across competitor reviews.',
    'Merge synonymous labels within the same category into canonical 2-4 word theme names.',
    'Return ONLY valid JSON: {"clusters":[{"canonicalTheme":"string","category":"strength|complaint|feature_request","mergedLabels":["string"]}]}',
    'Input themes:',
    JSON.stringify(themesSummary),
  ].join('\n')
}

function normalizeWs(s: string): string {
  return s.replace(/\s+/g, ' ').trim().toLowerCase()
}

function contentTokens(s: string): string[] {
  return normalizeWs(s)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
}

/**
 * Verifies every extracted theme's `evidence` quote against the original review text.
 * Repaired quotes use an exact matching clause from the source review; completely ungrounded
 * claims (no verbatim match and insufficient lexical overlap) are stripped.
 */
export function verifyAndGroundAnalysis(
  analysis: GeminiAnalysisResult,
  reviewText: string,
): GeminiAnalysisResult {
  const normSource = normalizeWs(reviewText)
  const clauses = reviewText
    .split(/(?<=[.!?])\s+|\s+\b(?:but|however|although|though|yet)\b\s+/i)
    .map((c) => c.trim())
    .filter(Boolean)

  let verifiedCount = 0
  let repairedCount = 0
  let strippedCount = 0

  const groundBucket = (
    bucket: Record<string, ThemeEvidenceBucket>,
  ): Record<string, ThemeEvidenceBucket> => {
    const out: Record<string, ThemeEvidenceBucket> = {}
    for (const [themeName, val] of Object.entries(bucket ?? {})) {
      const count = typeof val?.count === 'number' && val.count > 0 ? val.count : 1
      const rawEvidence = typeof val?.evidence === 'string' ? val.evidence.trim() : ''

      if (rawEvidence && normSource.includes(normalizeWs(rawEvidence))) {
        out[themeName] = { count, evidence: rawEvidence, grounded: true }
        verifiedCount++
        continue
      }

      // Attempt to locate the exact matching clause in the source review
      const probeTokens = new Set([...contentTokens(rawEvidence), ...contentTokens(themeName)])
      let bestClause: string | null = null
      let bestHits = 0
      for (const clause of clauses) {
        const cTokens = contentTokens(clause)
        const hits = cTokens.filter((t) => probeTokens.has(t)).length
        if (hits > bestHits) {
          bestHits = hits
          bestClause = clause
        }
      }

      if (bestClause && bestHits >= 1) {
        out[themeName] = { count, evidence: bestClause, grounded: true }
        repairedCount++
      } else {
        strippedCount++
      }
    }
    return out
  }

  return {
    ...analysis,
    strengths: groundBucket(analysis.strengths),
    complaints: groundBucket(analysis.complaints),
    feature_requests: groundBucket(analysis.feature_requests),
    grounding: { verifiedCount, repairedCount, strippedCount },
  }
}

export async function analyzeWithGemini(
  apiKey: string,
  model: string,
  reviewText: string,
  rating?: number | null,
): Promise<GeminiAnalysisResult> {
  const cleanModel = model.replace(/[^a-zA-Z0-9._-]/g, '') || DEFAULT_MODEL
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent`

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: buildGeminiPrompt(reviewText, rating) }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(
      `Gemini API error (${response.status}): ${errText.slice(0, 200) || response.statusText}`,
    )
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text
  if (!rawText) {
    throw new Error('Gemini returned an empty response.')
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>
  const normalizeRawBucket = (raw: unknown): Record<string, ThemeEvidenceBucket> => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const out: Record<string, ThemeEvidenceBucket> = {}
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'number') out[k] = { count: v > 0 ? v : 1 }
      else if (typeof v === 'string') out[k] = { count: 1, evidence: v }
      else if (v && typeof v === 'object') {
        const obj = v as { count?: unknown; evidence?: unknown }
        out[k] = {
          count: typeof obj.count === 'number' && obj.count > 0 ? obj.count : 1,
          evidence: typeof obj.evidence === 'string' ? obj.evidence : undefined,
        }
      }
    }
    return out
  }

  const base: GeminiAnalysisResult = {
    sentiment:
      parsed.sentiment === 'positive' || parsed.sentiment === 'negative'
        ? parsed.sentiment
        : 'neutral',
    sentiment_score:
      typeof parsed.sentiment_score === 'number'
        ? Math.max(-1, Math.min(1, parsed.sentiment_score))
        : 0,
    confidence_score:
      typeof parsed.confidence_score === 'number'
        ? Math.max(0, Math.min(1, parsed.confidence_score))
        : 0.7,
    strengths: normalizeRawBucket(parsed.strengths),
    complaints: normalizeRawBucket(parsed.complaints),
    feature_requests: normalizeRawBucket(parsed.feature_requests),
    model_name: cleanModel,
  }

  return verifyAndGroundAnalysis(base, reviewText)
}

/**
 * Attempts analysis across configured Gemini API keys in order (starting from startIndex
 * and wrapping around) so if one key fails (rate limit, quota, auth, or network error),
 * it automatically shifts to the next key. Never includes raw key values in errors.
 */
export async function analyzeWithGeminiFailover(
  apiKeys: string[],
  model: string,
  reviewText: string,
  rating?: number | null,
  startIndex = 0,
): Promise<GeminiFailoverResult> {
  if (!apiKeys.length) {
    throw new Error('No Gemini API keys configured.')
  }

  const normalizedStart = ((startIndex % apiKeys.length) + apiKeys.length) % apiKeys.length
  const errors: string[] = []

  for (let offset = 0; offset < apiKeys.length; offset++) {
    const idx = (normalizedStart + offset) % apiKeys.length
    const key = apiKeys[idx]
    try {
      const analysis = await analyzeWithGemini(key, model, reviewText, rating)
      return {
        analysis,
        keyIndexUsed: idx,
        failoverAttempts: offset,
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      const safeMsg = msg.split(key).join('[REDACTED]')
      errors.push(`Key #${idx + 1}: ${safeMsg}`)
    }
  }

  throw new Error(`All ${apiKeys.length} Gemini API key(s) failed (${errors.join(' | ')})`)
}

export function isRobotsPathAllowed(robotsTxt: string, targetPath: string): boolean {
  const lines = robotsTxt.split(/\r?\n/)
  let inWildcardAgent = false
  const disallows: string[] = []
  const allows: string[] = []

  for (const rawLine of lines) {
    const line = rawLine.split('#')[0].trim()
    if (!line) continue
    const [directiveRaw, ...rest] = line.split(':')
    const directive = directiveRaw.trim().toLowerCase()
    const value = rest.join(':').trim()

    if (directive === 'user-agent') {
      inWildcardAgent = value === '*'
    } else if (inWildcardAgent && directive === 'disallow' && value) {
      disallows.push(value)
    } else if (inWildcardAgent && directive === 'allow' && value) {
      allows.push(value)
    }
  }

  if (allows.some((prefix) => targetPath.startsWith(prefix))) return true
  return !disallows.some((prefix) => prefix === '/' || targetPath.startsWith(prefix))
}

const XML_ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39);/g, (match) => XML_ENTITY_MAP[match] ?? match)
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseFeedPayload(rawBody: string, fallbackUrl: string): CollectedFeedReview[] {
  const trimmed = rawBody.trim()
  if (!trimmed) return []

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as unknown
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { items?: unknown[] }).items)
        ? (parsed as { items: unknown[] }).items
        : Array.isArray((parsed as { reviews?: unknown[] }).reviews)
          ? (parsed as { reviews: unknown[] }).reviews
          : []
    return arr
      .map((item): CollectedFeedReview | null => {
        const obj = item as Record<string, unknown>
        const text = String(
          obj.reviewText ??
            obj.review_text ??
            obj.content_text ??
            obj.text ??
            obj.summary ??
            obj.title ??
            '',
        ).trim()
        if (!text) return null
        const rawRating = obj.rating ?? obj.stars
        const rating =
          typeof rawRating === 'number' && rawRating >= 1 && rawRating <= 5 ? rawRating : null
        const rawDate = obj.reviewDate ?? obj.review_date ?? obj.date_published ?? obj.date
        const reviewDate =
          typeof rawDate === 'string' && rawDate.length >= 10 ? rawDate.slice(0, 10) : null
        return {
          reviewText: text,
          rating,
          reviewDate,
          sourceUrl: typeof obj.url === 'string' ? obj.url : fallbackUrl,
          externalReviewId: obj.id != null ? String(obj.id) : null,
        }
      })
      .filter((x): x is CollectedFeedReview => x !== null)
      .slice(0, 50)
  }

  // RSS <item> or Atom <entry> XML parsing
  const blocks = trimmed.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) ?? []
  const results: CollectedFeedReview[] = []
  for (const block of blocks.slice(0, 50)) {
    const pick = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
      return m ? decodeXmlEntities(m[1]) : ''
    }
    const title = pick('title')
    const desc = pick('description') || pick('content') || pick('summary')
    const reviewText = [title, desc].filter(Boolean).join(' — ').trim()
    if (!reviewText) continue
    const link = pick('link') || fallbackUrl
    const guid = pick('guid') || pick('id') || link
    const pubDate = pick('pubDate') || pick('updated') || pick('published')
    let reviewDate: string | null = null
    if (pubDate) {
      const d = new Date(pubDate)
      if (Number.isFinite(d.getTime())) reviewDate = d.toISOString().slice(0, 10)
    }
    results.push({
      reviewText,
      rating: null,
      reviewDate,
      sourceUrl: link,
      externalReviewId: guid || null,
    })
  }
  return results
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp
    .trim()
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
    .toLowerCase()
  if (!cleaned) return true

  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split('.').map(Number)
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
      return true
    const [a, b, c] = parts
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
    if (a === 198 && (b === 18 || b === 19)) return true
    if (a === 198 && b === 51 && c === 100) return true
    if (a === 203 && b === 0 && c === 113) return true
    if (a >= 224) return true
    return false
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1') return true
    if (cleaned.startsWith('::ffff:')) {
      const mapped = cleaned.slice('::ffff:'.length)
      if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped)
      return true
    }
    const firstHextet = parseInt(cleaned.split(':')[0] || '0', 16)
    if (Number.isNaN(firstHextet)) return true
    if ((firstHextet & 0xfe00) === 0xfc00) return true // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return true // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true // ff00::/8 multicast
    return false
  }

  return true
}

export async function assertSafeFeedUrl(rawUrl: string): Promise<URL> {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(rawUrl)
  } catch {
    throw new Error('Invalid source URL.')
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are permitted.')
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error('Source URLs with embedded credentials are blocked.')
  }
  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local, private, or metadata network targets are blocked for security.')
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Local, private, or metadata network targets are blocked for security.')
    }
    return parsedUrl
  }

  let resolved: { address: string }[]
  try {
    resolved = await dns.lookup(hostname, { all: true, verbatim: true })
  } catch {
    throw new Error(`Could not resolve host: ${hostname}`)
  }
  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
    throw new Error('Local, private, or metadata network targets are blocked for security.')
  }
  return parsedUrl
}

async function safeFetchText(
  rawUrl: string,
  headers: Record<string, string> = {},
  redirectsRemaining = 2,
): Promise<{ status: number; statusText: string; ok: boolean; body: string }> {
  const safeUrl = await assertSafeFeedUrl(rawUrl)
  const res = await fetch(safeUrl.toString(), {
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
  })
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get('location')
    if (!location || redirectsRemaining <= 0) {
      throw new Error('Feed fetch blocked: too many or invalid redirects.')
    }
    const nextUrl = new URL(location, safeUrl).toString()
    return safeFetchText(nextUrl, headers, redirectsRemaining - 1)
  }
  const declaredLen = Number(res.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLen) && declaredLen > MAX_FEED_BYTES) {
    throw new Error('Feed response exceeds the 2 MB safety limit.')
  }
  const body = await res.text()
  if (Buffer.byteLength(body, 'utf8') > MAX_FEED_BYTES) {
    throw new Error('Feed response exceeds the 2 MB safety limit.')
  }
  return { status: res.status, statusText: res.statusText, ok: res.ok, body }
}

export async function collectPermittedFeed(params: {
  sourceUrl: string
  permissionStatus: string
  tosVerified: boolean
  robotsCompliant: boolean
}): Promise<{ reviews: CollectedFeedReview[]; robotsChecked: boolean }> {
  if (params.permissionStatus !== 'approved' && params.permissionStatus !== 'public_feed') {
    throw new Error(
      'Feed collection is blocked: source permission status must be Approved or Public feed.',
    )
  }
  if (!params.tosVerified) {
    throw new Error('Feed collection is blocked: confirm Terms of Service verification first.')
  }

  const parsedUrl = await assertSafeFeedUrl(params.sourceUrl)

  let robotsChecked = false
  if (params.robotsCompliant) {
    try {
      const robotsRes = await safeFetchText(`${parsedUrl.origin}/robots.txt`)
      if (robotsRes.ok) {
        robotsChecked = true
        if (!isRobotsPathAllowed(robotsRes.body, parsedUrl.pathname)) {
          throw new Error(`Collection blocked by ${parsedUrl.origin}/robots.txt directives.`)
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('robots.txt')) throw err
    }
  }

  const res = await safeFetchText(parsedUrl.toString(), {
    Accept:
      'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml',
  })
  if (!res.ok) {
    throw new Error(`Feed fetch failed (${res.status} ${res.statusText}).`)
  }
  return { reviews: parseFeedPayload(res.body, parsedUrl.toString()), robotsChecked }
}

function createRateLimiter(windowMs: number, maxRequests: number) {
  const hits = new Map<string, number[]>()
  return (req: IncomingMessage): boolean => {
    const key = req.socket.remoteAddress || 'local'
    const now = Date.now()
    const recent = (hits.get(key) ?? []).filter((ts) => now - ts < windowMs)
    if (recent.length >= maxRequests) {
      hits.set(key, recent)
      return false
    }
    recent.push(now)
    hits.set(key, recent)
    return true
  }
}

export function createApiHandler(
  getEnv: () => { apiKeys: string[]; model: string },
): (req: IncomingMessage, res: ServerResponse) => Promise<boolean> {
  let activeKeyIndex = 0
  const allowAnalyze = createRateLimiter(60_000, 40)
  const allowFeed = createRateLimiter(60_000, 15)

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const pathname = (req.url || '/').split('?')[0]

    if (pathname === '/api/ai-status' && req.method === 'GET') {
      const { apiKeys, model } = getEnv()
      sendJson(res, 200, {
        geminiConfigured: apiKeys.length > 0,
        keyCount: apiKeys.length,
        model: model || DEFAULT_MODEL,
      })
      return true
    }

    if (pathname === '/api/prompt-templates' && req.method === 'GET') {
      sendJson(res, 200, {
        extractionPrompt: buildGeminiPrompt('{{reviewText}}', 4),
        clusteringPrompt: buildThemeClusteringPrompt([
          { label: 'Slow search', category: 'complaint', count: 3 },
          { label: 'Search performance', category: 'complaint', count: 2 },
        ]),
      })
      return true
    }

    if (pathname === '/api/collect-feed' && req.method === 'POST') {
      if (!allowFeed(req)) {
        sendJson(res, 429, {
          error: 'Rate limit exceeded for feed collection. Try again in a minute.',
        })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const result = await collectPermittedFeed({
          sourceUrl: typeof body.sourceUrl === 'string' ? body.sourceUrl : '',
          permissionStatus:
            typeof body.permissionStatus === 'string' ? body.permissionStatus : 'restricted',
          tosVerified: Boolean(body.tosVerified),
          robotsCompliant: Boolean(body.robotsCompliant),
        })
        sendJson(res, 200, result)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Feed collection failed.'
        const status = msg.includes('blocked') ? 403 : 400
        sendJson(res, status, { error: msg })
      }
      return true
    }

    if (pathname === '/api/analyze-review' && req.method === 'POST') {
      if (!allowAnalyze(req)) {
        sendJson(res, 429, { error: 'Rate limit exceeded for AI analysis. Try again in a minute.' })
        return true
      }
      const { apiKeys, model } = getEnv()
      if (apiKeys.length === 0) {
        sendJson(res, 503, { error: 'No GEMINI_API_KEY configured on the server.' })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const reviewText = typeof body.reviewText === 'string' ? body.reviewText.trim() : ''
        const rating = typeof body.rating === 'number' ? body.rating : null
        if (!reviewText) {
          sendJson(res, 400, { error: 'reviewText is required.' })
          return true
        }
        if (reviewText.length > MAX_REVIEW_CHARS) {
          sendJson(res, 400, { error: `reviewText exceeds ${MAX_REVIEW_CHARS} character limit.` })
          return true
        }
        const result = await analyzeWithGeminiFailover(
          apiKeys,
          model || DEFAULT_MODEL,
          reviewText,
          rating,
          activeKeyIndex,
        )
        activeKeyIndex = result.keyIndexUsed
        sendJson(res, 200, {
          analysis: result.analysis,
          provider: 'gemini',
          keySlot: result.keyIndexUsed + 1,
          failoverAttempts: result.failoverAttempts,
        })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gemini analysis failed.'
        sendJson(res, 502, { error: msg })
      }
      return true
    }

    return false
  }
}

export function createGeminiMiddlewarePlugin(
  getEnv: () => { apiKeys: string[]; model: string },
): Plugin {
  const handleApi = createApiHandler(getEnv)

  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (req, res, next) => {
      if (await handleApi(req, res)) return
      next()
    })
  }

  return {
    name: 'reviewradar-gemini-proxy',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}
