import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { analyzeReviewRealtime, type RealtimeAnalysisResult } from '@/lib/ai'
import { getCompetitors, getReviews, getSources, getReports } from '@/lib/api'
import {
  Workflow,
  Terminal,
  FileSpreadsheet,
  ClipboardCheck,
  Sparkles,
  ArrowRight,
  CheckSquare,
  Square,
  RotateCcw,
} from 'lucide-react'

type Tab = 'workflow' | 'prompt' | 'sample' | 'checklist'

const CHECKLIST_STORAGE_KEY = 'reviewradar_case_study_checklist_v1'

const CHECKLIST_SECTIONS = [
  {
    section: 'A. Source Permission & Compliance',
    items: [
      {
        id: 'src-type',
        label:
          'Source is an approved API integration, permitted public feed, or user-provided CSV.',
      },
      {
        id: 'src-tos',
        label: 'Terms of Service explicitly allow collection/export (tos_verified = true).',
      },
      {
        id: 'src-robots',
        label: 'robots.txt allow/disallow directives verified for public feeds.',
      },
      {
        id: 'src-rate',
        label:
          'API rate limits, auth headers, and retention days configured without bypassing controls.',
      },
    ],
  },
  {
    section: 'B. Sampling & Data Quality',
    items: [
      {
        id: 'smp-size',
        label: 'Exact sample size (N) and analyzed count disclosed; N < 30 flagged as preliminary.',
      },
      {
        id: 'smp-date',
        label: 'Explicit collection window (date_from to date_to) shown on charts and digests.',
      },
      {
        id: 'smp-dedup',
        label: 'Duplicate external review IDs and duplicate content payloads removed.',
      },
      {
        id: 'smp-bias',
        label: 'Platform selection skew (>70% single source) and self-selection bias checked.',
      },
    ],
  },
  {
    section: 'C. Interpretation & PM Sharing',
    items: [
      {
        id: 'int-quotes',
        label: 'Every strength, complaint, and feature request links to verbatim customer quotes.',
      },
      { id: 'int-links', label: 'Original source URLs remain attached to citations and reports.' },
      {
        id: 'int-grounding',
        label: 'AI extractions verified against review text; AI recommendations clearly labeled.',
      },
      {
        id: 'int-caveats',
        label: 'Data limitations and small-sample comparators flagged before sharing with PMs.',
      },
    ],
  },
] as const

const FALLBACK_EXTRACTION_PROMPT = `You are an evidence-first competitive product review analyst.
Analyze the customer review below and return ONLY valid JSON matching this schema:
{
  "sentiment": "positive" | "neutral" | "negative",
  "sentiment_score": number between -1 and 1,
  "confidence_score": number between 0 and 1,
  "strengths": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } },
  "complaints": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } },
  "feature_requests": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } }
}
Rules:
- Only extract strengths, complaints, or feature requests explicitly supported by the review text.
- Every evidence value MUST be a verbatim substring from the review text.
- If a category has no evidence in the review, return {}.
- Do not invent facts or extra claims.`

export function Deliverables() {
  const [tab, setTab] = useState<Tab>('workflow')
  const [counts, setCounts] = useState({
    sources: 0,
    competitors: 0,
    reviews: 0,
    analyzed: 0,
    reports: 0,
  })
  const [extractionPrompt, setExtractionPrompt] = useState(FALLBACK_EXTRACTION_PROMPT)
  const [clusteringPrompt, setClusteringPrompt] = useState('')
  const [testText, setTestText] = useState(
    'Great offline sync on flaky trains, but search performance is slow and we would love a Linux desktop client.',
  )
  const [testRating, setTestRating] = useState<number>(4)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<RealtimeAnalysisResult | null>(null)
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY)
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
    } catch {
      return {}
    }
  })

  useEffect(() => {
    Promise.all([
      getSources().catch(() => []),
      getCompetitors().catch(() => []),
      getReviews(undefined, 2000).catch(() => []),
      getReports().catch(() => []),
    ]).then(([srcs, comps, revs, reps]) => {
      setCounts({
        sources: srcs.length,
        competitors: comps.length,
        reviews: revs.length,
        analyzed: revs.filter((r) => r.analysis != null).length,
        reports: reps.length,
      })
    })

    fetch('/api/prompt-templates')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { extractionPrompt?: string; clusteringPrompt?: string } | null) => {
        if (data?.extractionPrompt) setExtractionPrompt(data.extractionPrompt)
        if (data?.clusteringPrompt) setClusteringPrompt(data.clusteringPrompt)
      })
      .catch(() => {
        // fallback prompt already set
      })
  }, [])

  const toggleCheck = (id: string) => {
    setChecked((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const totalChecklistItems = CHECKLIST_SECTIONS.reduce((s, sec) => s + sec.items.length, 0)
  const completedChecklistItems = Object.values(checked).filter(Boolean).length

  const runLivePromptTest = async () => {
    if (!testText.trim()) {
      toast('Enter review text to test the prompt.', 'error')
      return
    }
    setTesting(true)
    try {
      const res = await analyzeReviewRealtime(testText, testRating)
      setTestResult(res)
      toast(
        res.provider === 'gemini'
          ? `Verified Gemini extraction (${res.analysis.model_name}).`
          : 'Ran local fallback extraction (configure GEMINI_API_KEY in .env for live LLM).',
        res.provider === 'gemini' ? 'success' : 'info',
      )
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Case Study Deliverables</h1>
            <Badge tone="default">Case Study #170</Badge>
          </div>
          <p className="text-sm text-muted">
            Interactive specification for workflow, extraction prompts, sample dataset & summary,
            and compliance checklist.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['workflow', '1. Monitoring Workflow', Workflow],
            ['prompt', '2. Extraction Prompt & Tester', Terminal],
            ['sample', '3. Sample Dataset & Summary', FileSpreadsheet],
            [
              'checklist',
              `4. Checklist (${completedChecklistItems}/${totalChecklistItems})`,
              ClipboardCheck,
            ],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-sm transition-colors ${
              tab === key
                ? 'bg-ink text-white'
                : 'border border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'workflow' && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[
            {
              step: 'Step 1 · Source Governance',
              route: '/sources',
              metric: `${counts.sources} configured source(s)`,
              desc: 'Register approved APIs, permitted public feeds, and user-provided datasets. Verify Terms of Service, robots directives, rate limits, and retention rules before enabling schedules.',
            },
            {
              step: 'Step 2 · Permitted Ingestion',
              route: '/import',
              metric: `${counts.reviews} stored review(s)`,
              desc: 'Upload 8-column CSVs or fetch permitted RSS/JSON feeds. Validates columns, star ratings (1–5), calendar dates, URL safety, and deduplicates before batched insert.',
            },
            {
              step: 'Step 3 · Prompt Extraction',
              route: '/reviews',
              metric: `${counts.analyzed} / ${counts.reviews} analyzed`,
              desc: 'Run Gemini real-time analysis (with multi-key failover, Zod schema validation, and verbatim quote grounding) to extract strengths, complaints, and feature requests.',
            },
            {
              step: 'Step 4 · Theme Clustering',
              route: '/themes',
              metric: `${counts.competitors} competitor(s)`,
              desc: 'Canonicalize synonymous labels and aggregate sentiment breakdowns, frequency counts, observation dates, and linked review quotations.',
            },
            {
              step: 'Step 5 · Cross-Product Comparison',
              route: '/comparison',
              metric: '7d / 30d / 90d / All time',
              desc: 'Compare sentiment share, volume trends, complaints, and requests across competitors while flagging small samples (<10 analyzed reviews).',
            },
            {
              step: 'Step 6 · PM Feedback Digest',
              route: '/reports',
              metric: `${counts.reports} saved report(s)`,
              desc: 'Generate Weekly, Monthly, or Custom evidence-backed reports with limitations, source links, clearly labeled AI recommendations, PDF export, and Markdown copy.',
            },
          ].map((s) => (
            <Card key={s.step} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-lavender">
                    {s.step}
                  </span>
                  <Badge tone="neutral">{s.metric}</Badge>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-ink/85">{s.desc}</p>
              </div>
              <Link
                to={s.route}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-lavender hover:underline"
              >
                Open module <ArrowRight size={14} />
              </Link>
            </Card>
          ))}
        </div>
      )}

      {tab === 'prompt' && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="p-5">
            <CardHeader
              title="Theme Extraction & Evidence Prompt"
              subtitle="Live prompt template enforced by server/gemini.ts & Supabase Edge Function"
            />
            <pre className="mt-4 max-h-80 overflow-auto rounded-xl border border-line bg-canvas p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
              {extractionPrompt}
            </pre>
            {clusteringPrompt && (
              <>
                <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
                  Cross-Review Semantic Clustering Prompt
                </div>
                <pre className="mt-2 max-h-48 overflow-auto rounded-xl border border-line bg-canvas p-3 font-mono text-xs whitespace-pre-wrap">
                  {clusteringPrompt}
                </pre>
              </>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader
              title="Interactive Prompt & Grounding Tester"
              subtitle="Test structured JSON extraction and verbatim quote grounding on a sample review"
            />
            <div className="mt-4 space-y-3">
              <textarea
                rows={4}
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface p-3 text-sm outline-none focus:border-lavender"
                placeholder="Paste a customer review…"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-muted">
                  Star rating:
                  <select
                    value={testRating}
                    onChange={(e) => setTestRating(Number(e.target.value))}
                    className="h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={runLivePromptTest}
                  disabled={testing}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-60"
                >
                  <Sparkles size={14} />
                  {testing ? 'Running prompt…' : 'Run extraction prompt'}
                </button>
              </div>

              {testResult && (
                <div className="mt-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={testResult.provider === 'gemini' ? 'positive' : 'default'}>
                      Provider: {testResult.provider} ({testResult.analysis.model_name})
                    </Badge>
                    <Badge tone="blue">Sentiment: {testResult.analysis.sentiment}</Badge>
                  </div>
                  <pre className="max-h-64 overflow-auto rounded-xl border border-line bg-canvas p-3 font-mono text-xs whitespace-pre-wrap">
                    {JSON.stringify(testResult.analysis, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === 'sample' && (
        <Card className="p-6 space-y-5">
          <CardHeader
            title="Sample Review Dataset & Summary"
            subtitle="32-review multi-week dataset (docs/case-study/sample-competitor-reviews.csv) across 4 competitors & 5 sources"
            action={
              <Link
                to="/import"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink/85"
              >
                Import in Review Collection
              </Link>
            }
          />
          <div className="grid gap-4 md:grid-cols-4">
            {[
              {
                name: 'Notion-like Docs',
                count: 8,
                avg: '3.0 / 5',
                top: 'Sync reliability vs. Search performance & Pricing',
              },
              {
                name: 'Flowboard',
                count: 8,
                avg: '2.8 / 5',
                top: 'Automation vs. Mobile attachment crashes',
              },
              {
                name: 'TaskHive',
                count: 8,
                avg: '3.1 / 5',
                top: 'Ease of use vs. Permissions & Notification noise',
              },
              {
                name: 'Canvasly',
                count: 8,
                avg: '3.6 / 5',
                top: 'Whiteboard performance vs. PDF export formatting',
              },
            ].map((c) => (
              <div key={c.name} className="rounded-xl border border-line bg-canvas/60 p-4 text-sm">
                <div className="font-semibold">{c.name}</div>
                <div className="mt-1 text-xs text-muted">
                  {c.count} reviews · Avg {c.avg}
                </div>
                <p className="mt-2 text-xs text-ink/80">{c.top}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-xs text-amber-900">
            <strong>Sample Caveat:</strong> With 8 reviews per competitor (32 total), per-competitor
            counts fall below the <code>N &gt;= 10</code> comparison threshold and{' '}
            <code>N &gt;= 30</code> statistical threshold. See{' '}
            <code>docs/case-study/sample-competitor-reviews.csv</code> and{' '}
            <code>docs/case-study/sample-digest-summary.md</code> in the repository.
          </div>
        </Card>
      )}

      {tab === 'checklist' && (
        <Card className="p-6">
          <CardHeader
            title="Source, Sampling & Interpretation Checklist"
            subtitle={`${completedChecklistItems} of ${totalChecklistItems} checks verified for this workspace`}
            action={
              <button
                type="button"
                onClick={() => {
                  setChecked({})
                  try {
                    window.localStorage.removeItem(CHECKLIST_STORAGE_KEY)
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs text-muted hover:text-ink"
              >
                <RotateCcw size={12} /> Reset
              </button>
            }
          />
          <div className="mt-5 grid gap-6 lg:grid-cols-3">
            {CHECKLIST_SECTIONS.map((sec) => (
              <div
                key={sec.section}
                className="space-y-3 rounded-xl border border-line bg-canvas/40 p-4"
              >
                <h3 className="text-sm font-semibold">{sec.section}</h3>
                <ul className="space-y-2.5">
                  {sec.items.map((item) => {
                    const isChecked = Boolean(checked[item.id])
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleCheck(item.id)}
                          className="flex w-full items-start gap-2.5 text-left text-xs leading-relaxed"
                        >
                          {isChecked ? (
                            <CheckSquare size={15} className="mt-0.5 shrink-0 text-emerald-600" />
                          ) : (
                            <Square size={15} className="mt-0.5 shrink-0 text-muted" />
                          )}
                          <span className={isChecked ? 'text-ink' : 'text-muted'}>
                            {item.label}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
