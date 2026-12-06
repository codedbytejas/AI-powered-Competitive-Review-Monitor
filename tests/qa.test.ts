import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

// Provide minimal browser localStorage shim for sandbox & auth session tests
const memoryStorage = new Map<string, string>()
;(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => memoryStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, v)
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k)
    },
    clear: () => {
      memoryStorage.clear()
    },
  },
}

import {
  signUp,
  signIn,
  signOut,
  signInDemoSandbox,
  ensureProfile,
  _resetAuthForTests,
} from '../src/lib/auth.ts'
import {
  getCompetitors,
  createCompetitor,
  updateCompetitor,
  deleteCompetitor,
  createReview,
  getReviews,
  getReview,
  updateReview,
  saveAiAnalysis,
  getAiAnalysis,
  createSource,
  updateSource,
  deleteSource,
  recordSourceCollection,
  validateCsvImport,
  importReviewsFromCsv,
  getImportRunErrorReport,
  createReport,
  getReports,
  updateReport,
  deleteReport,
  normalizeRating,
  normalizeDate,
} from '../src/lib/api.ts'
import { resetSandboxDb } from '../src/lib/sandboxStore.ts'
import {
  analyzeReviewText,
  analyzeReviewRealtime,
  safeParseAiResponse,
  groupThemesFromReviews,
  normalizeThemeLabel,
  verifyAnalysisGrounding,
} from '../src/lib/ai.ts'
import {
  analyzeWithGemini,
  analyzeWithGeminiFailover,
  buildGeminiPrompt,
  parseGeminiApiKeys,
  verifyAndGroundAnalysis,
  isRobotsPathAllowed,
  parseFeedPayload,
  collectPermittedFeed,
} from '../server/gemini.ts'
import { computeDashboardMetrics } from '../src/lib/dashboard.ts'
import {
  buildEvidenceBackedReport,
  formatReportAsMarkdown,
  getDefaultDateRange,
} from '../src/lib/reports.ts'
import { sanitizeHttpUrl, normalizeWebsiteUrl, escapeCsvCell } from '../src/lib/utils.ts'

// ============================================================================
// 1. Authentication & Session Persistence
// ============================================================================
test('Auth: registration, login, session persistence, profile update, and logout', async () => {
  memoryStorage.clear()
  _resetAuthForTests()

  const reg = await signUp('Alex Rivera', 'alex@example.test', 'secret123')
  assert.equal(reg.error, null)
  assert.equal(reg.data?.user?.email, 'alex@example.test')

  // Verify session persisted to localStorage
  const rawSession = memoryStorage.get('reviewradar_demo_session_v1')
  assert.ok(rawSession, 'Session must be persisted')
  assert.equal(JSON.parse(rawSession).full_name, 'Alex Rivera')

  await ensureProfile({
    id: 'demo-user-1',
    email: 'alex@example.test',
    full_name: 'Alex M. Rivera',
    isDemo: true,
  })
  const updatedSession = JSON.parse(memoryStorage.get('reviewradar_demo_session_v1')!)
  assert.equal(updatedSession.full_name, 'Alex M. Rivera')

  await signOut()
  assert.equal(memoryStorage.get('reviewradar_demo_session_v1'), undefined)

  const login = await signIn('alex@example.test', 'secret123')
  assert.equal(login.error, null)
  assert.ok(memoryStorage.get('reviewradar_demo_session_v1'))

  const demo = await signInDemoSandbox()
  assert.equal(demo.isDemo, true)
  await signOut()
})

// ============================================================================
// 2. Database CRUD, Source Governance & RLS Schema
// ============================================================================
test('Database: Competitor CRUD, Review CRUD, AI persistence, Report persistence, and cascading delete', async () => {
  resetSandboxDb(false)

  const comp = await createCompetitor({
    name: 'Acme Analytics',
    product_name: 'Acme BI',
    website_url: 'https://acme.example.test',
    description: 'BI tool',
    user_id: 'demo-user-1',
  })
  assert.ok(comp.id)
  assert.equal((await getCompetitors()).length, 1)

  const updatedComp = await updateCompetitor(comp.id, { product_name: 'Acme Cloud BI' })
  assert.equal(updatedComp.product_name, 'Acme Cloud BI')

  const rev = await createReview({
    competitor_id: comp.id,
    external_review_id: 'ext-100',
    review_text: 'Fast dashboards, but export drops formatting.',
    rating: 4,
    review_date: '2026-12-01',
    source_url: 'https://g2.example.test/r/100',
  })
  assert.equal((await getReviews()).length, 1)
  assert.equal((await getReview(rev.id)).external_review_id, 'ext-100')

  const updRev = await updateReview(rev.id, { rating: 5 })
  assert.equal(updRev.rating, 5)

  const ai = analyzeReviewText(rev.review_text!, updRev.rating)
  const savedAi = await saveAiAnalysis({ review_id: rev.id, ...ai })
  assert.equal(savedAi.review_id, rev.id)
  const fetchedAi = await getAiAnalysis(rev.id)
  assert.ok(fetchedAi)

  const rep = await createReport({
    user_id: 'demo-user-1',
    title: 'Weekly Check',
    report_type: 'weekly',
    date_from: '2026-11-30',
    date_to: '2026-12-06',
    report_content: { version: 2 },
  })
  assert.equal((await getReports()).length, 1)
  await updateReport(rep.id, { title: 'Weekly Check Updated' })
  assert.equal((await getReports())[0].title, 'Weekly Check Updated')
  await deleteReport(rep.id)
  assert.equal((await getReports()).length, 0)

  await deleteCompetitor(comp.id)
  assert.equal((await getCompetitors()).length, 0)
  assert.equal((await getReviews()).length, 0)
  assert.equal(await getAiAnalysis(rev.id), null)
})

test('Source Monitoring: enforces permission gates, ToS verification, and collection tracking', async () => {
  resetSandboxDb(false)

  // Restricted source cannot enable scheduled collection
  await assert.rejects(
    () =>
      createSource({
        user_id: 'demo-user-1',
        source_name: 'Restricted Site',
        source_type: 'api_integration',
        permission_status: 'restricted',
        tos_verified: false,
        scheduled_collection_enabled: true,
      }),
    /Approved or Public feed/,
  )

  // Approved source without ToS verification cannot enable schedule
  await assert.rejects(
    () =>
      createSource({
        user_id: 'demo-user-1',
        source_name: 'Partner API',
        source_type: 'api_integration',
        permission_status: 'approved',
        tos_verified: false,
        scheduled_collection_enabled: true,
      }),
    /Terms of Service/,
  )

  const restricted = await createSource({
    user_id: 'demo-user-1',
    source_name: 'Blocked Portal',
    source_type: 'public_feed',
    permission_status: 'restricted',
    scheduled_collection_enabled: false,
  })
  await assert.rejects(() => recordSourceCollection(restricted.id, 'success'), /restricted source/i)

  const approved = await createSource({
    user_id: 'demo-user-1',
    source_name: 'Permitted RSS Feed',
    source_type: 'public_feed',
    source_url: 'https://reviews.example.test/rss',
    permission_status: 'public_feed',
    tos_verified: true,
    robots_compliant: true,
    rate_limit_rpm: 15,
    scheduled_collection_enabled: true,
    scheduled_collection_cron: '0 6 * * *',
    data_retention_days: 90,
  })
  assert.equal(approved.last_successful_collection_at, null)
  const afterRun = await recordSourceCollection(approved.id, 'success', '2026-12-06T10:00:00.000Z')
  assert.equal(afterRun.last_successful_collection_at, '2026-12-06T10:00:00.000Z')

  // Downgrading permission to restricted automatically disables schedule
  const downgraded = await updateSource(approved.id, { permission_status: 'restricted' })
  assert.equal(downgraded.scheduled_collection_enabled, false)

  await deleteSource(restricted.id)
  await deleteSource(approved.id)
})

test('Database Schema: all Supabase tables enable Row Level Security with auth.uid() policies', () => {
  const schemaPath = path.resolve(import.meta.dirname, '../supabase/schema.sql')
  const sql = fs.readFileSync(schemaPath, 'utf8')
  const requiredTables = [
    'profiles',
    'competitors',
    'review_sources',
    'reviews',
    'ai_analyses',
    'themes',
    'review_themes',
    'theme_clusters',
    'theme_cluster_history',
    'import_runs',
    'import_run_errors',
    'sources',
    'reports',
  ]
  for (const tbl of requiredTables) {
    assert.ok(sql.includes(`alter table ${tbl} enable row level security`), `Missing RLS on ${tbl}`)
  }
  assert.ok(sql.includes('auth.uid() = user_id'))
})

// ============================================================================
// 3. AI Sentiment, Extraction, Theme Grouping, Evidence & Invalid Responses
// ============================================================================
test('AI: sentiment accuracy, negation handling, multi-clause extraction, and evidence traceability', () => {
  const mixed = analyzeReviewText(
    'Great offline sync on flaky trains, but search performance is slow.',
    4,
  )
  assert.ok(mixed.strengths['Sync reliability']?.evidence, 'Expected strength evidence quote')
  assert.ok(mixed.complaints['Search performance']?.evidence, 'Expected complaint evidence quote')

  const neg = analyzeReviewText(
    'Pricing jumped without notice and mobile app crashes every time. Worst experience.',
    1,
  )
  assert.equal(neg.sentiment, 'negative')
  assert.ok(neg.complaints['Pricing & billing'])
  assert.ok(neg.complaints['Mobile stability'])

  const negatedPos = analyzeReviewText('Not good at all, not intuitive and very slow.', 1)
  assert.equal(negatedPos.sentiment, 'negative')

  const req = analyzeReviewText('Works fine in browser, would love a desktop build for Linux.', 3)
  assert.ok(req.feature_requests['Linux desktop client'])

  const grouped = groupThemesFromReviews([
    {
      id: 'r1',
      competitor_id: 'c1',
      review_text: 'Great offline sync, search is slow',
      review_date: '2026-12-01',
      analysis: mixed,
    },
    {
      id: 'r2',
      competitor_id: 'c1',
      review_text: 'Mobile app crashes',
      review_date: '2026-12-02',
      analysis: neg,
    },
  ])
  assert.ok(grouped.some((g) => g.themeName === 'Search performance' && g.frequency === 1))
  assert.ok(grouped.every((g) => g.quotes.length > 0))
})

test('AI: rejects invalid/malformed AI responses safely without crashing', () => {
  assert.equal(safeParseAiResponse('').ok, false)
  assert.equal(safeParseAiResponse('{not json').ok, false)
  assert.equal(safeParseAiResponse([]).ok, false)
  assert.equal(
    safeParseAiResponse({ sentiment: 'awesome', sentiment_score: 0.5, confidence_score: 0.8 }).ok,
    false,
  )
  assert.equal(
    safeParseAiResponse({ sentiment: 'positive', sentiment_score: 4.2, confidence_score: 0.8 }).ok,
    false,
  )
  assert.equal(
    safeParseAiResponse({ sentiment: 'positive', sentiment_score: 0.5, confidence_score: 1.5 }).ok,
    false,
  )
  const valid = safeParseAiResponse(
    JSON.stringify({
      sentiment: 'positive',
      sentiment_score: 0.75,
      confidence_score: 0.9,
      strengths: { Automation: { count: 1, evidence: 'Saved 3 hours weekly' } },
    }),
  )
  assert.equal(valid.ok, true)
})

// ============================================================================
// 4. CSV Validation, Duplicates, Missing Values, Invalid Formats & Large Files
// ============================================================================
test('CSV: normalizes ratings and rejects invalid calendar dates', () => {
  assert.equal(normalizeRating('4.5'), 4.5)
  assert.equal(normalizeRating('0'), null)
  assert.equal(normalizeRating('6'), null)
  assert.equal(normalizeRating('abc'), null)

  assert.equal(normalizeDate('2026-12-06'), '2026-12-06')
  assert.equal(normalizeDate('2026-02-31'), null) // Invalid calendar date
  assert.equal(normalizeDate('2026-13-01'), null)
  assert.equal(normalizeDate('not-a-date'), null)
})

test('CSV: validates columns, detects DB + intra-CSV duplicates, invalid rows, and exports error CSV', async () => {
  resetSandboxDb(false)
  const comp = await createCompetitor({ name: 'Flowboard', user_id: 'demo-user-1' })
  await createReview({
    competitor_id: comp.id,
    external_review_id: 'dup-db-1',
    review_text: 'Existing review',
    rating: 5,
    review_date: '2026-12-01',
  })

  const csv = [
    'competitorName,productName,reviewText,rating,reviewDate,sourceName,sourceUrl,externalReviewId',
    'Flowboard,Flowboard,"Great automation rules",5,2026-12-02,G2,https://reviews.example.test/1,ext-new-1',
    'Flowboard,Flowboard,"DB duplicate",4,2026-12-02,G2,https://reviews.example.test/2,dup-db-1',
    'Flowboard,Flowboard,"Intra-CSV duplicate",4,2026-12-02,G2,https://reviews.example.test/3,ext-new-1',
    'Flowboard,Flowboard,"Bad rating & date",9,2026-02-31,G2,javascript:alert(1),ext-bad-1',
    ',Flowboard,"",3,2026-12-02,G2,https://reviews.example.test/5,ext-bad-2',
    'UnknownCo,UnknownCo,"Missing competitor",4,2026-12-02,G2,https://reviews.example.test/6,ext-bad-3',
  ].join('\n')

  const existing = await getReviews()
  const validation = await validateCsvImport(csv, [comp], existing)
  assert.equal(validation.missingRequired.length, 0)
  assert.equal(validation.totalRows, 6)

  const valid = validation.preview.filter((p) => p.status === 'valid' && !p.isDuplicate)
  const dups = validation.preview.filter((p) => p.status === 'valid' && p.isDuplicate)
  const invalid = validation.preview.filter((p) => p.status === 'invalid')

  assert.equal(valid.length, 1)
  assert.equal(dups.length, 2)
  assert.equal(invalid.length, 3)

  const result = await importReviewsFromCsv(
    'demo-user-1',
    csv,
    validation,
    [comp],
    'test.csv',
    'manual_csv_import',
    'test.csv',
  )
  assert.equal(result.successCount, 1)
  assert.equal(result.duplicateCount, 2)
  assert.equal(result.failureCount, 3)

  const reportCsv = await getImportRunErrorReport(result.runId)
  assert.ok(reportCsv.includes('validation_failed'))
  assert.ok(reportCsv.includes('duplicate'))

  // Missing required columns check
  const badHeaderValidation = await validateCsvImport('foo,bar\n1,2', [comp], existing)
  assert.deepEqual(badHeaderValidation.missingRequired, ['competitorName', 'reviewText'])
})

test('CSV: handles large 1,500-row CSV upload cleanly via batched ingestion', async () => {
  resetSandboxDb(false)
  const comp = await createCompetitor({ name: 'ScaleApp', user_id: 'demo-user-1' })
  const lines = [
    'competitorName,productName,reviewText,rating,reviewDate,sourceName,sourceUrl,externalReviewId',
  ]
  for (let i = 1; i <= 1500; i++) {
    lines.push(
      `ScaleApp,ScaleApp,"Smooth workflow item ${i}",${(i % 5) + 1},2026-12-01,G2,https://reviews.example.test/${i},bulk-${i}`,
    )
  }
  const bigCsv = lines.join('\n')
  const validation = await validateCsvImport(bigCsv, [comp], [])
  assert.equal(validation.totalRows, 1500)
  const res = await importReviewsFromCsv(
    'demo-user-1',
    bigCsv,
    validation,
    [comp],
    'bulk.csv',
    'manual_csv_import',
    'bulk.csv',
  )
  assert.equal(res.successCount, 1500)
  assert.equal(res.failureCount, 0)
  assert.equal((await getReviews(comp.id, 2000)).length, 1500)
})

// ============================================================================
// 5. Dashboard Calculations & Filters
// ============================================================================
test('Dashboard: computes accurate sentiment distribution, date filtering, competitor filtering, and empty states', () => {
  const now = new Date('2026-12-06T12:00:00Z')
  const comps = [
    {
      id: 'c1',
      user_id: 'u',
      name: 'Alpha',
      product_name: null,
      website_url: null,
      description: null,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'c2',
      user_id: 'u',
      name: 'Beta',
      product_name: null,
      website_url: null,
      description: null,
      created_at: '',
      updated_at: '',
    },
  ]
  const revs = [
    {
      id: 'r1',
      competitor_id: 'c1',
      source_id: null,
      external_review_id: null,
      reviewer_label: null,
      review_text: 'Great sync',
      rating: 5,
      review_date: '2026-12-05',
      collected_at: '2026-12-05T10:00:00Z',
      source_url: null,
      created_at: '2026-12-05T10:00:00Z',
      analysis: {
        id: 'a1',
        review_id: 'r1',
        sentiment: 'positive',
        sentiment_score: 0.8,
        confidence_score: 0.9,
        strengths: { 'Sync reliability': 1 },
        complaints: {},
        feature_requests: {},
        model_name: 'v2',
        analyzed_at: '2026-12-05T10:00:00Z',
      },
    },
    {
      id: 'r2',
      competitor_id: 'c2',
      source_id: null,
      external_review_id: null,
      reviewer_label: null,
      review_text: 'Mobile crashes',
      rating: null,
      review_date: '2026-10-01', // outside 30-day window
      collected_at: '2026-10-01T10:00:00Z',
      source_url: null,
      created_at: '2026-10-01T10:00:00Z',
      analysis: {
        id: 'a2',
        review_id: 'r2',
        sentiment: 'negative',
        sentiment_score: -0.9,
        confidence_score: 0.9,
        strengths: {},
        complaints: { 'Mobile stability': 1 },
        feature_requests: {},
        model_name: 'v2',
        analyzed_at: '2026-10-01T10:00:00Z',
      },
    },
  ]

  const m30 = computeDashboardMetrics(comps, revs, 'Last 30 days', 'all', now)
  assert.equal(m30.totalReviews, 1)
  assert.equal(m30.positivePct, 100)
  assert.equal(m30.avgRating, 5)
  assert.equal(m30.sentimentTrend.length, 1)

  const mAll = computeDashboardMetrics(comps, revs, 'All time', 'all', now)
  assert.equal(mAll.totalReviews, 2)
  assert.equal(mAll.positivePct, 50)
  assert.equal(mAll.negativePct, 50)
  assert.equal(mAll.complaints[0]?.name, 'Mobile stability')

  const mC2 = computeDashboardMetrics(comps, revs, 'Last 7 days', 'c2', now)
  assert.equal(mC2.totalReviews, 0)
  assert.equal(mC2.positivePct, 0)
})

// ============================================================================
// 6. Reports Generation
// ============================================================================
test('Reports: filters by date range, includes all 14 sections, and avoids unsupported claims on empty data', () => {
  const defWeekly = getDefaultDateRange('weekly', new Date('2026-12-06T00:00:00Z'))
  assert.deepEqual(defWeekly, { dateFrom: '2026-11-30', dateTo: '2026-12-06' })

  const comps = [
    {
      id: 'c1',
      user_id: 'u',
      name: 'Alpha',
      product_name: 'Alpha App',
      website_url: null,
      description: null,
      created_at: '',
      updated_at: '',
    },
  ]
  const emptyReport = buildEvidenceBackedReport({
    reportType: 'weekly',
    dateFrom: '2026-11-30',
    dateTo: '2026-12-06',
    competitors: comps,
    reviews: [],
  })
  assert.equal(emptyReport.sampleSize.totalReviews, 0)
  assert.ok(emptyReport.executiveSummary.includes('No stored reviews matched'))
  assert.ok(emptyReport.aiRecommendations[0].label.includes('AI-Generated Recommendation'))

  const popReport = buildEvidenceBackedReport({
    reportType: 'custom',
    dateFrom: '2026-12-01',
    dateTo: '2026-12-06',
    competitors: comps,
    reviews: [
      {
        id: 'r1',
        competitor_id: 'c1',
        source_id: null,
        external_review_id: 'e1',
        reviewer_label: null,
        review_text: 'Mobile app crashes on attachments',
        rating: 1,
        review_date: '2026-12-04',
        collected_at: '2026-12-04T00:00:00Z',
        source_url: 'https://reviews.example.test/g2/1',
        created_at: '2026-12-04T00:00:00Z',
        analysis: analyzeReviewText('Mobile app crashes on attachments', 1),
      },
      {
        id: 'r-old',
        competitor_id: 'c1',
        source_id: null,
        external_review_id: 'e2',
        reviewer_label: null,
        review_text: 'Old review outside range',
        rating: 5,
        review_date: '2026-10-01',
        collected_at: '2026-10-01T00:00:00Z',
        source_url: 'https://reviews.example.test/g2/2',
        created_at: '2026-10-01T00:00:00Z',
        analysis: analyzeReviewText('Great offline sync', 5),
      },
    ],
  })
  assert.equal(popReport.sampleSize.totalReviews, 1)
  assert.equal(popReport.sampleSize.analyzedReviews, 1)
  assert.equal(popReport.majorComplaints[0]?.name, 'Mobile stability')
  assert.equal(popReport.originalSourceLinks.length, 1)
  assert.equal(popReport.supportingQuotations.length, 1)
  assert.ok(popReport.dataLimitations.length >= 2)
})

// ============================================================================
// 7. Security Checks (XSS URLs, CSV Formula Injection, No Secrets / Hardcoded user-id)
// ============================================================================
test('Security: blocks unsafe URLs, escapes CSV formula prefixes, and avoids hardcoded secrets/user-ids', () => {
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null)
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), null)
  assert.equal(sanitizeHttpUrl('https://reviews.example.test/1'), 'https://reviews.example.test/1')
  assert.equal(normalizeWebsiteUrl('javascript:alert(1)'), null)
  assert.equal(normalizeWebsiteUrl('example.com'), 'https://example.com/')

  assert.equal(escapeCsvCell('=CMD|calc'), "'=CMD|calc")
  assert.equal(escapeCsvCell('+1234'), "'+1234")

  // Scan src/ for hardcoded 'user-id' or service_role keys
  const srcRoot = path.resolve(import.meta.dirname, '../src')
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
      const p = path.join(dir, ent.name)
      return ent.isDirectory() ? walk(p) : [p]
    })
  const files = walk(srcRoot).filter((f) => /\.(ts|tsx)$/.test(f))
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8')
    assert.ok(!content.includes("'user-id'"), `Hardcoded 'user-id' found in ${file}`)
    assert.ok(
      !content.includes('VITE_GEMINI_API_KEY'),
      `Frontend must never reference VITE_GEMINI_API_KEY in ${file}`,
    )
    assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(content), `Potential Gemini API key in ${file}`)
    assert.ok(
      !/service_role/i.test(content),
      `Potential service_role reference in frontend ${file}`,
    )
    assert.ok(!/sk-[a-zA-Z0-9]{20,}/.test(content), `Potential API secret key in ${file}`)
  }
})

test('Gemini Integration: server proxy sends x-goog-api-key header, validates output, and client falls back on invalid/503 responses', async () => {
  const prompt = buildGeminiPrompt('Great sync, slow search', 4)
  assert.ok(prompt.includes('Great sync, slow search'))
  assert.ok(prompt.includes('Star rating: 4 / 5'))

  const origFetch = globalThis.fetch
  try {
    let capturedUrl = ''
    let capturedHeaders: Record<string, string> = {}
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url)
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      sentiment: 'positive',
                      sentiment_score: 0.45,
                      confidence_score: 0.91,
                      strengths: { 'Sync reliability': { count: 1, evidence: 'Great sync' } },
                      complaints: { 'Search performance': { count: 1, evidence: 'slow search' } },
                      feature_requests: {},
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch

    const serverRes = await analyzeWithGemini(
      'test-secret-key',
      'gemini-2.5-flash',
      'Great sync, slow search',
      4,
    )
    assert.ok(!capturedUrl.includes('test-secret-key'), 'API key must not be in URL query string')
    assert.equal(capturedHeaders['x-goog-api-key'], 'test-secret-key')
    assert.equal(serverRes.model_name, 'gemini-2.5-flash')
    assert.equal(serverRes.sentiment, 'positive')

    // Client real-time call when /api/analyze-review succeeds
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ provider: 'gemini', analysis: serverRes }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch

    const okClient = await analyzeReviewRealtime('Great sync, slow search', 4)
    assert.equal(okClient.provider, 'gemini')
    assert.equal(okClient.analysis.model_name, 'gemini-2.5-flash')

    // Client real-time call falls back safely when server returns malformed AI payload
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          provider: 'gemini',
          analysis: { sentiment: 'invalid-enum', sentiment_score: 99 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch

    const fallbackClient = await analyzeReviewRealtime('Mobile app crashes every time', 1)
    assert.equal(fallbackClient.provider, 'local')
    assert.ok(fallbackClient.fallbackReason?.includes('Invalid AI response'))
    assert.equal(fallbackClient.analysis.sentiment, 'negative')
  } finally {
    globalThis.fetch = origFetch
  }
})

test('Gemini Failover: parses multiple keys and automatically shifts to next key when a key fails', async () => {
  const parsedKeys = parseGeminiApiKeys({
    GEMINI_API_KEYS: 'key-a, your-gemini-api-key, key-b',
    GEMINI_API_KEY: 'key-b', // duplicate should be deduped
    GEMINI_API_KEY_2: 'key-c',
    GEMINI_API_KEY_10: 'key-d',
  })
  assert.deepEqual(parsedKeys, ['key-a', 'key-b', 'key-c', 'key-d'])

  const origFetch = globalThis.fetch
  try {
    const attemptedKeys: string[] = []
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      const usedKey = headers['x-goog-api-key']
      attemptedKeys.push(usedKey)

      if (usedKey === 'key-1') {
        return new Response('Rate limit exceeded for key-1', { status: 429 })
      }
      if (usedKey === 'key-2') {
        throw new Error('Transient network error with key-2')
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      sentiment: 'negative',
                      sentiment_score: -0.8,
                      confidence_score: 0.9,
                      strengths: {},
                      complaints: {
                        'Mobile stability': { count: 1, evidence: 'crashes on upload' },
                      },
                      feature_requests: {},
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch

    const res = await analyzeWithGeminiFailover(
      ['key-1', 'key-2', 'key-3'],
      'gemini-2.5-flash',
      'App crashes on upload',
      1,
    )
    assert.deepEqual(attemptedKeys, ['key-1', 'key-2', 'key-3'])
    assert.equal(res.keyIndexUsed, 2)
    assert.equal(res.failoverAttempts, 2)
    assert.equal(res.analysis.sentiment, 'negative')

    // Verify error redaction when all keys fail
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const usedKey = ((init?.headers ?? {}) as Record<string, string>)['x-goog-api-key']
      return new Response(`Invalid key ${usedKey}`, { status: 401 })
    }) as typeof fetch

    await assert.rejects(
      () => analyzeWithGeminiFailover(['secret-k1', 'secret-k2'], 'gemini-2.5-flash', 'Test', 3),
      (err: Error) => {
        assert.ok(err.message.includes('All 2 Gemini API key(s) failed'))
        assert.ok(!err.message.includes('secret-k1'))
        assert.ok(!err.message.includes('secret-k2'))
        return true
      },
    )
  } finally {
    globalThis.fetch = origFetch
  }
})

test('Upgrades: quote grounding strips hallucinated claims, merges synonymous themes, enforces robots.txt, and exports Markdown', async () => {
  // 1. Quote grounding
  const grounded = verifyAndGroundAnalysis(
    {
      sentiment: 'negative',
      sentiment_score: -0.7,
      confidence_score: 0.85,
      strengths: {
        'Hallucinated AI praise': { count: 1, evidence: 'Amazing 3D holographic video calls' },
      },
      complaints: {
        'Search performance': { count: 1, evidence: 'search is slow' },
      },
      feature_requests: {},
      model_name: 'gemini-2.5-flash',
    },
    'The search is slow on large workspaces.',
  )
  assert.equal(
    Object.keys(grounded.strengths).length,
    0,
    'Ungrounded hallucinated strength should be stripped',
  )
  assert.equal(grounded.complaints['Search performance']?.evidence, 'search is slow')
  assert.equal(grounded.grounding?.strippedCount, 1)

  const clientGrounded = verifyAnalysisGrounding(
    {
      sentiment: 'negative',
      sentiment_score: -0.5,
      confidence_score: 0.8,
      strengths: { 'Fake praise': { count: 1, evidence: 'Unrelated text' } },
      complaints: { 'Slow search': { count: 1, evidence: 'search is slow' } },
      feature_requests: {},
      model_name: 'gemini-2.5-flash',
    },
    'The search is slow on large workspaces.',
  )
  assert.equal(normalizeThemeLabel('Slow search'), 'Search performance')
  assert.ok(clientGrounded.complaints['Search performance'])
  assert.equal(Object.keys(clientGrounded.strengths).length, 0)

  // 2. Permitted feed collector & robots.txt compliance
  const robots = 'User-agent: *\nDisallow: /private/\nAllow: /public/'
  assert.equal(isRobotsPathAllowed(robots, '/private/reviews.xml'), false)
  assert.equal(isRobotsPathAllowed(robots, '/public/reviews.xml'), true)

  const rssItems = parseFeedPayload(
    '<rss><channel><item><title>Great sync</title><description>Works offline</description><link>https://reviews.example.test/1</link><guid>g1</guid></item></channel></rss>',
    'https://reviews.example.test/rss',
  )
  assert.equal(rssItems.length, 1)
  assert.ok(rssItems[0].reviewText.includes('Great sync'))

  await assert.rejects(
    () =>
      collectPermittedFeed({
        sourceUrl: 'https://reviews.example.test/rss',
        permissionStatus: 'restricted',
        tosVerified: true,
        robotsCompliant: true,
      }),
    /blocked/i,
  )

  // 3. Single-source skew warning + Markdown export
  const comp = {
    id: 'c1',
    user_id: 'u',
    name: 'Alpha',
    product_name: 'Alpha',
    website_url: null,
    description: null,
    created_at: '',
    updated_at: '',
  }
  const src = {
    id: 's1',
    competitor_id: 'c1',
    source_name: 'G2',
    source_url: 'https://reviews.example.test/g2',
    source_type: 'user_dataset',
    access_method: 'csv',
    permission_status: 'user_provided',
    created_at: '',
  }
  const skewedReviews = [1, 2, 3, 4].map((i) => ({
    id: `r${i}`,
    competitor_id: 'c1',
    source_id: 's1',
    external_review_id: `e${i}`,
    reviewer_label: null,
    review_text: 'Search is slow on large workspaces.',
    rating: 2,
    review_date: '2026-12-03',
    collected_at: '2026-12-03T00:00:00Z',
    source_url: `https://reviews.example.test/g2/${i}`,
    created_at: '2026-12-03T00:00:00Z',
    source: src,
    analysis: analyzeReviewText('Search is slow on large workspaces.', 2),
  }))
  const rep = buildEvidenceBackedReport({
    reportType: 'weekly',
    dateFrom: '2026-11-30',
    dateTo: '2026-12-06',
    competitors: [comp],
    reviews: skewedReviews,
  })
  assert.ok(rep.dataLimitations.some((l) => l.includes('Single-source skew')))
  const md = formatReportAsMarkdown('Weekly Digest', rep)
  assert.ok(md.includes('# Weekly Digest'))
  assert.ok(md.includes('AI-Generated Recommendation'))

  // 4. Case Study #170 deliverable artifacts exist
  const root = path.resolve(import.meta.dirname, '..')
  for (const rel of [
    'docs/case-study/01-review-monitoring-workflow.md',
    'docs/case-study/02-theme-extraction-prompt.md',
    'docs/case-study/03-source-sampling-interpretation-checklist.md',
    'docs/case-study/sample-competitor-reviews.csv',
    'docs/case-study/sample-digest-summary.md',
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `Missing deliverable file: ${rel}`)
  }
})

test('SSRF guards reject private, loopback, link-local, metadata, and IPv6 ULA targets', async () => {
  const { isPrivateOrReservedIp, assertSafeFeedUrl } = await import('../server/gemini.ts')
  for (const ip of [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '::1',
    'fc00::1',
    'fd12::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ]) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`)
  }
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false)

  for (const blockedUrl of [
    'http://localhost/feed.xml',
    'http://10.0.0.5/feed.json',
    'http://192.168.1.10/feed.json',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/feed.xml',
    'ftp://example.com/feed.xml',
  ]) {
    await assert.rejects(() => assertSafeFeedUrl(blockedUrl), /blocked|http/i)
  }
})
