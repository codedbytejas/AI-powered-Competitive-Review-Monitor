import { z } from 'zod'
import { supabase, isSupabaseConfigured } from './supabase'

export type SentimentLabel = 'positive' | 'neutral' | 'negative'

export interface ExtractedThemeEvidence {
  theme: string
  category: 'strength' | 'complaint' | 'feature_request'
  evidence: string
}

export interface ValidatedAiAnalysis {
  sentiment: SentimentLabel
  sentiment_score: number
  confidence_score: number
  strengths: Record<string, { count: number; evidence?: string }>
  complaints: Record<string, { count: number; evidence?: string }>
  feature_requests: Record<string, { count: number; evidence?: string }>
  model_name: string
}

const ThemeBucketValueSchema = z.union([
  z.number().nonnegative(),
  z.string().min(1),
  z.object({
    count: z.number().nonnegative().optional().default(1),
    evidence: z.string().optional(),
  }),
])

const RawAiResponseSchema = z.object({
  sentiment: z.enum(['positive', 'neutral', 'negative']),
  sentiment_score: z.number().min(-1).max(1),
  confidence_score: z.number().min(0).max(1),
  strengths: z.record(z.string(), ThemeBucketValueSchema).optional().default({}),
  complaints: z.record(z.string(), ThemeBucketValueSchema).optional().default({}),
  feature_requests: z.record(z.string(), ThemeBucketValueSchema).optional().default({}),
  model_name: z.string().min(1).optional().default('reviewradar-local'),
})

function normalizeBuckets(
  raw: Record<string, number | string | { count?: number; evidence?: string }> | undefined,
): Record<string, { count: number; evidence?: string }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, { count: number; evidence?: string }> = {}
  for (const [key, val] of Object.entries(raw)) {
    const cleanKey = key.trim()
    if (!cleanKey) continue
    if (typeof val === 'number') {
      out[cleanKey] = { count: val > 0 ? val : 1 }
    } else if (typeof val === 'string') {
      out[cleanKey] = { count: 1, evidence: val }
    } else if (val && typeof val === 'object') {
      out[cleanKey] = {
        count: typeof val.count === 'number' && val.count > 0 ? val.count : 1,
        evidence:
          typeof val.evidence === 'string' && val.evidence.trim() ? val.evidence.trim() : undefined,
      }
    }
  }
  return out
}

export type SafeAiParseResult =
  { ok: true; data: ValidatedAiAnalysis } | { ok: false; error: string }

/**
 * Parses and validates an untrusted AI response (JSON string or object).
 * Never throws; returns a structured validation error on malformed payloads.
 */
export function safeParseAiResponse(input: unknown): SafeAiParseResult {
  let payload: unknown = input
  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return { ok: false, error: 'AI response was empty.' }
    try {
      payload = JSON.parse(trimmed)
    } catch {
      return { ok: false, error: 'AI response is not valid JSON.' }
    }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'AI response must be a JSON object.' }
  }
  const parsed = RawAiResponseSchema.safeParse(payload)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue?.path?.join('.') || 'payload'
    return {
      ok: false,
      error: `Invalid AI response at "${path}": ${issue?.message ?? 'schema mismatch'}`,
    }
  }
  return {
    ok: true,
    data: {
      sentiment: parsed.data.sentiment,
      sentiment_score: Math.round(parsed.data.sentiment_score * 1000) / 1000,
      confidence_score: Math.round(parsed.data.confidence_score * 1000) / 1000,
      strengths: normalizeBuckets(parsed.data.strengths),
      complaints: normalizeBuckets(parsed.data.complaints),
      feature_requests: normalizeBuckets(parsed.data.feature_requests),
      model_name: parsed.data.model_name,
    },
  }
}

/**
 * Normalizes stored strength/complaint/request maps from legacy or enriched DB rows.
 */
export function extractBucketEntries(
  bucket: Record<string, unknown> | null | undefined,
): { name: string; count: number; evidence?: string }[] {
  if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) return []
  const entries: { name: string; count: number; evidence?: string }[] = []
  for (const [name, raw] of Object.entries(bucket)) {
    if (!name.trim()) continue
    if (typeof raw === 'number') {
      entries.push({ name, count: raw > 0 ? raw : 1 })
    } else if (typeof raw === 'string') {
      entries.push({ name, count: 1, evidence: raw })
    } else if (raw && typeof raw === 'object') {
      const obj = raw as { count?: unknown; evidence?: unknown }
      entries.push({
        name,
        count: typeof obj.count === 'number' && obj.count > 0 ? obj.count : 1,
        evidence:
          typeof obj.evidence === 'string' && obj.evidence.trim() ? obj.evidence.trim() : undefined,
      })
    }
  }
  return entries
}

const POSITIVE_WORDS = new Set([
  'great',
  'good',
  'excellent',
  'love',
  'loved',
  'amazing',
  'awesome',
  'fast',
  'smooth',
  'smoothly',
  'powerful',
  'best',
  'helpful',
  'easy',
  'intuitive',
  'solid',
  'reliable',
  'responsive',
  'clean',
  'praised',
  'saved',
  'fantastic',
  'well',
  'impressive',
  'seamless',
  'stable',
])

const NEGATIVE_WORDS = new Set([
  'bad',
  'slow',
  'crash',
  'crashes',
  'crashed',
  'broken',
  'confusing',
  'expensive',
  'overpriced',
  'frustrating',
  'poor',
  'worst',
  'hard',
  'disappointing',
  'bug',
  'bugs',
  'ugly',
  'noise',
  'overwhelming',
  'unhelpful',
  'dropped',
  'drops',
  'lose',
  'loses',
  'lost',
  'exposed',
  'jumped',
  'flaky',
  'laggy',
  'lag',
  'terrible',
  'horrible',
  'missing',
  'fail',
  'fails',
  'failed',
])

const NEGATIONS = new Set([
  'not',
  'no',
  'never',
  "don't",
  'dont',
  "doesn't",
  'doesnt',
  "isn't",
  'isnt',
  "wasn't",
  'wasnt',
  'hardly',
  'barely',
  'without',
])

interface ThemeRule {
  theme: string
  category: 'strength' | 'complaint' | 'feature_request'
  patterns: RegExp[]
}

const THEME_RULES: ThemeRule[] = [
  // Strengths
  {
    theme: 'Sync reliability',
    category: 'strength',
    patterns: [/\boffline sync\b/i, /\bsync works\b/i, /\bgreat.*sync\b/i, /\breliable sync\b/i],
  },
  {
    theme: 'Performance',
    category: 'strength',
    patterns: [/\bfast\b/i, /\bsmooth(?:ly)?\b/i, /\bresponsive\b/i, /\bwhiteboard performance\b/i],
  },
  {
    theme: 'Ease of use',
    category: 'strength',
    patterns: [
      /\beasy\b/i,
      /\bsimple\b/i,
      /\bintuitive\b/i,
      /\bsolid for small teams\b/i,
      /\bsetup took\b/i,
    ],
  },
  {
    theme: 'Automation',
    category: 'strength',
    patterns: [
      /\bautomation(?:s)?\b.*\b(powerful|saved|great|love)\b/i,
      /\brecurring automations\b/i,
    ],
  },
  {
    theme: 'API & integrations',
    category: 'strength',
    patterns: [/\bgood api\b/i, /\bapi docs\b/i, /\bintegrations?\b.*\b(easy|good|great|day)\b/i],
  },

  // Complaints
  {
    theme: 'Search performance',
    category: 'complaint',
    patterns: [/\bsearch\b.*\b(slow|takes|broken|bad|poor|unhelpful)\b/i, /\bslow\b.*\bsearch\b/i],
  },
  {
    theme: 'Pricing & billing',
    category: 'complaint',
    patterns: [
      /\bpric(?:e|ing)\b.*\b(jumped|expensive|overpriced|up|unclear|surprise)\b/i,
      /\boverpriced\b/i,
      /\bexpensive\b/i,
      /\brenewal\b.*\b(no warning|notice)\b/i,
    ],
  },
  {
    theme: 'Mobile stability',
    category: 'complaint',
    patterns: [/\bcrash(?:es|ed|ing)?\b/i, /\bmobile\b.*\b(bug|unstable|freeze)\b/i],
  },
  {
    theme: 'Permissions & access',
    category: 'complaint',
    patterns: [
      /\bpermission(?:s)?\b.*\b(confusing|hard|exposed|broken)\b/i,
      /\bguest access\b.*\bhard\b/i,
      /\bexposed a folder\b/i,
    ],
  },
  {
    theme: 'Notification noise',
    category: 'complaint',
    patterns: [
      /\bnotification(?:s)?\b.*\b(overwhelming|too many|noisy|mute|spam)\b/i,
      /\bmute the whole workspace\b/i,
    ],
  },
  {
    theme: 'Export formatting',
    category: 'complaint',
    patterns: [
      /\bexport\b.*\b(drops|broken|lose|loses|formatting)\b/i,
      /\bpdf\b.*\b(drops|broken|lose)\b/i,
    ],
  },
  {
    theme: 'Support responsiveness',
    category: 'complaint',
    patterns: [/\bsupport\b.*\b(unhelpful|slow|bad|ignored)\b/i],
  },

  // Feature requests
  {
    theme: 'Linux desktop client',
    category: 'feature_request',
    patterns: [/\blinux\b.*\b(client|desktop|build|app)\b/i, /\bdesktop build for linux\b/i],
  },
  {
    theme: 'Desktop application',
    category: 'feature_request',
    patterns: [/\b(?:need|needs|want|wish|would love)\b.*\bdesktop\b/i],
  },
  {
    theme: 'Requested enhancements',
    category: 'feature_request',
    patterns: [
      /\b(?:would love|wish it had|please add|needs a|missing feature|feature request)\b/i,
    ],
  },
]

function splitClauses(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\s+\b(?:but|however|although|though|yet)\b\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * Deterministic negation-aware sentiment & theme extractor with per-clause evidence traceability.
 */
export function analyzeReviewText(text: string, rating?: number | null): ValidatedAiAnalysis {
  const clean = text.trim()
  if (!clean) {
    return {
      sentiment: 'neutral',
      sentiment_score: 0,
      confidence_score: 0.3,
      strengths: {},
      complaints: {},
      feature_requests: {},
      model_name: 'reviewradar-local-v2',
    }
  }

  const clauses = splitClauses(clean)
  let rawScore = 0
  let signalTokens = 0

  for (const clause of clauses) {
    const tokens = clause.toLowerCase().match(/[a-z']+/g) ?? []
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]
      const prev1 = i > 0 ? tokens[i - 1] : ''
      const prev2 = i > 1 ? tokens[i - 2] : ''
      const negated = NEGATIONS.has(prev1) || NEGATIONS.has(prev2)

      if (POSITIVE_WORDS.has(tok)) {
        rawScore += negated ? -1 : 1
        signalTokens++
      } else if (NEGATIVE_WORDS.has(tok)) {
        rawScore += negated ? 0.5 : -1
        signalTokens++
      }
    }
  }

  // Blend in normalized star rating only as a gentle tie-breaker when text signals are sparse
  let textScore =
    signalTokens > 0 ? Math.max(-1, Math.min(1, rawScore / Math.max(2, signalTokens * 0.75))) : 0
  if (typeof rating === 'number' && Number.isFinite(rating) && rating >= 1 && rating <= 5) {
    const ratingSignal = (rating - 3) / 2 // -1..1
    textScore = signalTokens === 0 ? ratingSignal : textScore * 0.75 + ratingSignal * 0.25
  }
  textScore = Math.max(-1, Math.min(1, Math.round(textScore * 1000) / 1000))

  const sentiment: SentimentLabel =
    textScore > 0.15 ? 'positive' : textScore < -0.15 ? 'negative' : 'neutral'

  const strengths: Record<string, { count: number; evidence?: string }> = {}
  const complaints: Record<string, { count: number; evidence?: string }> = {}
  const feature_requests: Record<string, { count: number; evidence?: string }> = {}

  for (const clause of clauses) {
    for (const rule of THEME_RULES) {
      if (rule.patterns.some((p) => p.test(clause))) {
        const target =
          rule.category === 'strength'
            ? strengths
            : rule.category === 'complaint'
              ? complaints
              : feature_requests
        if (!target[rule.theme]) {
          target[rule.theme] = { count: 1, evidence: clause }
        } else {
          target[rule.theme].count += 1
        }
      }
    }
  }

  const themeHits =
    Object.keys(strengths).length +
    Object.keys(complaints).length +
    Object.keys(feature_requests).length
  const confidence = Math.min(
    0.96,
    Math.round(
      (0.48 + Math.min(0.32, signalTokens * 0.08) + Math.min(0.16, themeHits * 0.06)) * 100,
    ) / 100,
  )

  return {
    sentiment,
    sentiment_score: textScore,
    confidence_score: confidence,
    strengths,
    complaints,
    feature_requests,
    model_name: 'reviewradar-local-v2',
  }
}

const CANONICAL_THEME_ALIASES: Record<string, string> = {
  'slow search': 'Search performance',
  'search speed': 'Search performance',
  'search lag': 'Search performance',
  pricing: 'Pricing & billing',
  'pricing changes': 'Pricing & billing',
  'price hike': 'Pricing & billing',
  'seat pricing': 'Pricing & billing',
  crashes: 'Mobile stability',
  'mobile crashes': 'Mobile stability',
  'app crashes': 'Mobile stability',
  permissions: 'Permissions & access',
  'permissions model': 'Permissions & access',
  'guest permissions': 'Permissions & access',
  notifications: 'Notification noise',
  'alert noise': 'Notification noise',
  export: 'Export formatting',
  'pdf export': 'Export formatting',
  'linux client': 'Linux desktop client',
  'linux desktop': 'Linux desktop client',
  'canvas performance': 'Performance',
  'whiteboard performance': 'Performance',
}

/**
 * Normalizes synonymous extracted theme labels into canonical cluster names.
 */
export function normalizeThemeLabel(raw: string): string {
  const clean = raw.trim()
  const mapped = CANONICAL_THEME_ALIASES[clean.toLowerCase()]
  return mapped ?? clean
}

/**
 * Verifies every extracted theme's evidence quote against the original review text.
 * Strips completely ungrounded claims and repairs paraphrased quotes to the closest source clause.
 */
export function verifyAnalysisGrounding(
  analysis: ValidatedAiAnalysis,
  reviewText: string,
): ValidatedAiAnalysis {
  const normSource = reviewText.replace(/\s+/g, ' ').trim().toLowerCase()
  const clauses = splitClauses(reviewText)

  const groundBucket = (
    bucket: Record<string, { count: number; evidence?: string }>,
  ): Record<string, { count: number; evidence?: string }> => {
    const out: Record<string, { count: number; evidence?: string }> = {}
    for (const [name, entry] of Object.entries(bucket)) {
      const canonical = normalizeThemeLabel(name)
      const ev = entry.evidence?.trim() ?? ''
      if (ev && normSource.includes(ev.replace(/\s+/g, ' ').toLowerCase())) {
        out[canonical] = { count: entry.count, evidence: ev }
        continue
      }
      const probe = new Set(
        `${ev} ${canonical}`
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 3),
      )
      let bestClause: string | null = null
      let bestHits = 0
      for (const clause of clauses) {
        const hits = clause
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => probe.has(w)).length
        if (hits > bestHits) {
          bestHits = hits
          bestClause = clause
        }
      }
      if (bestClause && bestHits >= 1) {
        out[canonical] = { count: entry.count, evidence: bestClause }
      }
    }
    return out
  }

  return {
    ...analysis,
    strengths: groundBucket(analysis.strengths),
    complaints: groundBucket(analysis.complaints),
    feature_requests: groundBucket(analysis.feature_requests),
  }
}

/**
 * Groups analyzed reviews into canonical theme clusters with sentiment breakdown & evidence quotations.
 */
export function groupThemesFromReviews(
  reviews: Array<{
    id: string
    competitor_id: string
    review_text: string | null
    review_date: string | null
    analysis?: {
      sentiment?: string | null
      sentiment_score?: number | null
      strengths?: Record<string, unknown> | null
      complaints?: Record<string, unknown> | null
      feature_requests?: Record<string, unknown> | null
    } | null
  }>,
): {
  themeName: string
  category: 'strength' | 'complaint' | 'feature_request'
  frequency: number
  competitorIds: string[]
  sentimentBreakdown: { positive: number; neutral: number; negative: number }
  avgSentimentScore: number
  quotes: {
    text: string
    reviewId: string
    competitorId: string
    date: string
    sentiment: SentimentLabel
  }[]
}[] {
  const map = new Map<
    string,
    {
      themeName: string
      category: 'strength' | 'complaint' | 'feature_request'
      frequency: number
      competitorIds: Set<string>
      sentimentBreakdown: { positive: number; neutral: number; negative: number }
      scoreSum: number
      quotes: {
        text: string
        reviewId: string
        competitorId: string
        date: string
        sentiment: SentimentLabel
      }[]
    }
  >()

  for (const r of reviews) {
    const a = r.analysis
    if (!a) continue
    const sent = (
      a.sentiment === 'positive' || a.sentiment === 'negative' ? a.sentiment : 'neutral'
    ) as SentimentLabel
    const score = typeof a.sentiment_score === 'number' ? a.sentiment_score : 0
    const pairs: Array<
      ['strength' | 'complaint' | 'feature_request', Record<string, unknown> | null | undefined]
    > = [
      ['strength', a.strengths],
      ['complaint', a.complaints],
      ['feature_request', a.feature_requests],
    ]
    for (const [cat, bucket] of pairs) {
      for (const entry of extractBucketEntries(bucket)) {
        const canonicalName = normalizeThemeLabel(entry.name)
        const key = `${cat}::${canonicalName.toLowerCase()}`
        const existing = map.get(key) ?? {
          themeName: canonicalName,
          category: cat,
          frequency: 0,
          competitorIds: new Set<string>(),
          sentimentBreakdown: { positive: 0, neutral: 0, negative: 0 },
          scoreSum: 0,
          quotes: [],
        }
        existing.frequency += 1
        existing.competitorIds.add(r.competitor_id)
        existing.sentimentBreakdown[sent] += 1
        existing.scoreSum += score
        const snippet = entry.evidence ?? r.review_text ?? ''
        if (snippet) {
          existing.quotes.push({
            text: snippet,
            reviewId: r.id,
            competitorId: r.competitor_id,
            date: r.review_date ?? '',
            sentiment: sent,
          })
        }
        map.set(key, existing)
      }
    }
  }

  return Array.from(map.values())
    .map((g) => ({
      themeName: g.themeName,
      category: g.category,
      frequency: g.frequency,
      competitorIds: Array.from(g.competitorIds),
      sentimentBreakdown: g.sentimentBreakdown,
      avgSentimentScore: g.frequency ? Math.round((g.scoreSum / g.frequency) * 100) / 100 : 0,
      quotes: g.quotes,
    }))
    .sort((a, b) => b.frequency - a.frequency)
}

export interface RealtimeAiStatus {
  geminiConfigured: boolean
  keyCount: number
  model: string
}

export async function getRealtimeAiStatus(): Promise<RealtimeAiStatus> {
  if (typeof fetch !== 'function') {
    return { geminiConfigured: false, keyCount: 0, model: 'reviewradar-local-v2' }
  }
  try {
    const res = await fetch('/api/ai-status', { method: 'GET' })
    if (!res.ok) return { geminiConfigured: false, keyCount: 0, model: 'reviewradar-local-v2' }
    const data = (await res.json()) as Partial<RealtimeAiStatus>
    return {
      geminiConfigured: Boolean(data.geminiConfigured),
      keyCount: typeof data.keyCount === 'number' ? data.keyCount : data.geminiConfigured ? 1 : 0,
      model: typeof data.model === 'string' && data.model ? data.model : 'gemini-2.5-flash',
    }
  } catch {
    return { geminiConfigured: false, keyCount: 0, model: 'reviewradar-local-v2' }
  }
}

export interface RealtimeAnalysisResult {
  analysis: ValidatedAiAnalysis
  provider: 'gemini' | 'local'
  keySlot?: number
  failoverAttempts?: number
  fallbackReason?: string
}

/**
 * Calls the server-side Gemini endpoint (/api/analyze-review or Supabase Edge Function)
 * and validates the response with Zod. Falls back cleanly to deterministic local NLP
 * if GEMINI_API_KEY is not configured or the upstream response fails validation.
 */
export async function analyzeReviewRealtime(
  text: string,
  rating?: number | null,
): Promise<RealtimeAnalysisResult> {
  const cleanText = text.trim()
  if (!cleanText) {
    return { analysis: analyzeReviewText('', rating), provider: 'local' }
  }

  let rawCandidate: unknown = null
  let keySlot: number | undefined
  let failoverAttempts: number | undefined
  let failureReason: string | undefined

  if (typeof fetch === 'function') {
    try {
      const res = await fetch('/api/analyze-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewText: cleanText, rating: rating ?? null }),
      })
      if (res.ok) {
        const json = (await res.json()) as {
          analysis?: unknown
          keySlot?: number
          failoverAttempts?: number
        }
        rawCandidate = json.analysis
        keySlot = json.keySlot
        failoverAttempts = json.failoverAttempts
      } else {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string }
        failureReason = errJson.error || `Server returned ${res.status}`
      }
    } catch (err: unknown) {
      failureReason =
        err instanceof Error ? err.message : 'Network error calling /api/analyze-review'
    }
  }

  // In production static deployments with Supabase, try the Supabase Edge Function
  if (!rawCandidate && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.functions.invoke('analyze-review', {
        body: { reviewText: cleanText, rating: rating ?? null },
      })
      if (!error && data?.analysis) {
        rawCandidate = data.analysis
        keySlot = data.keySlot
        failoverAttempts = data.failoverAttempts
        failureReason = undefined
      } else if (error) {
        failureReason = error.message
      }
    } catch (err: unknown) {
      failureReason = err instanceof Error ? err.message : 'Edge function unavailable'
    }
  }

  if (rawCandidate) {
    const validated = safeParseAiResponse(rawCandidate)
    if (validated.ok) {
      return {
        analysis: verifyAnalysisGrounding(validated.data, cleanText),
        provider: 'gemini',
        keySlot,
        failoverAttempts,
      }
    }
    failureReason = validated.error
  }

  return {
    analysis: analyzeReviewText(cleanText, rating),
    provider: 'local',
    fallbackReason: failureReason,
  }
}
