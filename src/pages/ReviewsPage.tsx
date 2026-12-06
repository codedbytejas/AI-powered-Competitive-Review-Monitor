import { useMemo, useState, useEffect } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Search, Sparkles, ExternalLink } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth'
import {
  analyzeReviewRealtime,
  extractBucketEntries,
  getRealtimeAiStatus,
  type RealtimeAiStatus,
} from '@/lib/ai'
import { sanitizeHttpUrl } from '@/lib/utils'
import {
  getCompetitors,
  getReviews,
  saveAiAnalysis,
  deleteReview,
  type ReviewRecord,
} from '@/lib/api'

type Sentiment = 'positive' | 'neutral' | 'negative'

export function Reviews() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [competitors, setCompetitors] = useState<{ id: string; name: string }[]>([])
  const [reviewsList, setReviewsList] = useState<ReviewRecord[]>([])
  const [loading, setLoading] = useState(true)
  const q = searchParams.get('q') ?? ''
  const [sentiment, setSentiment] = useState<Sentiment | 'all'>('all')
  const [rating, setRating] = useState<number | 'all'>('all')
  const [competitor, setCompetitor] = useState<string>('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [batchAnalyzing, setBatchAnalyzing] = useState(false)
  const [aiStatus, setAiStatus] = useState<RealtimeAiStatus>({
    geminiConfigured: false,
    keyCount: 0,
    model: 'reviewradar-local-v2',
  })

  useEffect(() => {
    let cancelled = false
    const fetchData = async () => {
      try {
        const [comps, allReviews, status] = await Promise.all([
          getCompetitors(),
          getReviews(undefined, 1000),
          getRealtimeAiStatus(),
        ])
        if (!cancelled) {
          setCompetitors(comps.map((c) => ({ id: c.id, name: c.name })))
          setReviewsList(allReviews)
          setAiStatus(status)
        }
      } catch (err: unknown) {
        if (!cancelled)
          toast(err instanceof Error ? err.message : 'Failed to load reviews.', 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [])

  const rows = useMemo(
    () =>
      reviewsList.filter(
        (r) =>
          (sentiment === 'all' || r.analysis?.sentiment === sentiment) &&
          (rating === 'all' || Math.round(r.rating ?? 0) === rating) &&
          (competitor === 'all' || r.competitor_id === competitor) &&
          (!q ||
            `${r.review_text ?? ''} ${r.external_review_id ?? ''}`
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [q, sentiment, rating, competitor, reviewsList],
  )

  const unanalyzedCount = useMemo(
    () => reviewsList.filter((r) => !r.analysis).length,
    [reviewsList],
  )

  const sel = reviewsList.find((r) => r.id === selected)
  const compName = (id: string) => competitors.find((c) => c.id === id)?.name ?? '—'
  const sourceName = (r: ReviewRecord) => r.source?.source_name ?? 'Direct import'

  const selectCls =
    'h-9 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender'

  const analyzeReview = async (id: string) => {
    if (!user) {
      toast('Sign in to analyze reviews.', 'error')
      return
    }
    const review = reviewsList.find((r) => r.id === id)
    if (!review) return
    setAnalyzingId(id)
    try {
      const { analysis, provider, keySlot, failoverAttempts, fallbackReason } =
        await analyzeReviewRealtime(review.review_text ?? '', review.rating)
      const saved = await saveAiAnalysis({
        review_id: id,
        ...analysis,
      })
      setReviewsList((prev) => prev.map((r) => (r.id === id ? { ...r, analysis: saved } : r)))
      if (provider === 'gemini') {
        const failoverNote =
          failoverAttempts && failoverAttempts > 0 && keySlot ? ` via backup key #${keySlot}` : ''
        toast(`Analyzed with Gemini (${analysis.model_name})${failoverNote}.`, 'success')
      } else {
        toast(
          fallbackReason
            ? `Saved local analysis (Gemini fallback: ${fallbackReason}).`
            : 'Saved local analysis.',
          'info',
        )
      }
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Analysis failed.', 'error')
    } finally {
      setAnalyzingId(null)
    }
  }

  const analyzeAllPending = async () => {
    if (!user) {
      toast('Sign in to analyze reviews.', 'error')
      return
    }
    const pending = reviewsList.filter((r) => !r.analysis)
    if (!pending.length) return
    setBatchAnalyzing(true)
    let count = 0
    try {
      const updatedMap = new Map<string, ReviewRecord['analysis']>()
      let geminiCount = 0
      for (const r of pending) {
        const { analysis, provider } = await analyzeReviewRealtime(r.review_text ?? '', r.rating)
        if (provider === 'gemini') geminiCount++
        const saved = await saveAiAnalysis({ review_id: r.id, ...analysis })
        updatedMap.set(r.id, saved)
        count++
      }
      setReviewsList((prev) =>
        prev.map((r) => (updatedMap.has(r.id) ? { ...r, analysis: updatedMap.get(r.id)! } : r)),
      )
      toast(
        geminiCount > 0
          ? `Analyzed ${count} review(s) (${geminiCount} via Gemini).`
          : `Analyzed ${count} review(s) with local engine.`,
        'success',
      )
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Batch analysis failed.', 'error')
    } finally {
      setBatchAnalyzing(false)
    }
  }

  const removeReview = async (id: string) => {
    try {
      await deleteReview(id)
      setReviewsList((prev) => prev.filter((r) => r.id !== id))
      if (selected === id) setSelected(null)
      toast('Review removed.', 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    }
  }

  const renderStars = (val: number | null) => {
    if (val == null || !Number.isFinite(val)) return <span className="text-muted">—</span>
    const filled = Math.max(0, Math.min(5, Math.round(val)))
    return (
      <span>
        {'★'.repeat(filled)}
        <span className="text-line">{'★'.repeat(5 - filled)}</span>
      </span>
    )
  }

  const selectedSafeUrl = sel ? sanitizeHttpUrl(sel.source_url ?? sel.source?.source_url) : null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>
            <Badge tone={aiStatus.geminiConfigured ? 'positive' : 'default'}>
              {aiStatus.geminiConfigured
                ? `Gemini active · ${aiStatus.model}${aiStatus.keyCount > 1 ? ` (${aiStatus.keyCount} keys failover)` : ''}`
                : 'Local AI fallback'}
            </Badge>
          </div>
          <p className="text-sm text-muted">
            {rows.length} of {reviewsList.length} reviews · {unanalyzedCount} pending AI analysis
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {unanalyzedCount > 0 && (
            <button
              type="button"
              onClick={analyzeAllPending}
              disabled={batchAnalyzing}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-60"
            >
              <Sparkles size={14} />
              {batchAnalyzing ? 'Analyzing…' : `Analyze ${unanalyzedCount} pending`}
            </button>
          )}
          <Link
            to="/import"
            className="inline-flex h-9 items-center rounded-xl border border-line bg-surface px-3.5 text-sm hover:bg-canvas"
          >
            Import CSV
          </Link>
        </div>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={q}
            onChange={(e) => {
              const val = e.target.value
              if (val) setSearchParams({ q: val }, { replace: true })
              else setSearchParams({}, { replace: true })
            }}
            placeholder="Search review text or external ID"
            className={`${selectCls} w-full pl-9`}
          />
        </div>
        <select
          value={competitor}
          onChange={(e) => setCompetitor(e.target.value)}
          className={selectCls}
          aria-label="Competitor filter"
        >
          <option value="all">All competitors</option>
          {competitors.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={sentiment}
          onChange={(e) => setSentiment(e.target.value as Sentiment | 'all')}
          className={selectCls}
          aria-label="Sentiment filter"
        >
          <option value="all">All sentiment</option>
          <option value="positive">Positive</option>
          <option value="neutral">Neutral</option>
          <option value="negative">Negative</option>
        </select>
        <select
          value={rating}
          onChange={(e) => setRating(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          className={selectCls}
          aria-label="Rating filter"
        >
          <option value="all">All ratings</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? 'star' : 'stars'}
            </option>
          ))}
        </select>
        {(q || sentiment !== 'all' || rating !== 'all' || competitor !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSentiment('all')
              setRating('all')
              setCompetitor('all')
              setSearchParams({}, { replace: true })
            }}
            className="h-9 px-2 text-sm text-muted hover:text-ink"
          >
            Clear
          </button>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card className="overflow-hidden">
          {loading ? (
            <div className="p-12 text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
              <p className="mt-3 text-sm text-muted">Loading reviews…</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="p-12 text-center">
              <p className="font-medium">No reviews match these filters</p>
              <p className="mt-1 text-sm text-muted">
                {reviewsList.length === 0
                  ? 'Import a CSV file or load the sample dataset in Review Collection.'
                  : 'Adjust or clear the filters to see more reviews.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Review</th>
                    <th className="px-4 py-3 font-medium">Competitor</th>
                    <th className="px-4 py-3 font-medium">Rating</th>
                    <th className="px-4 py-3 font-medium">Sentiment</th>
                    <th className="px-4 py-3 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelected(r.id)}
                      className={`cursor-pointer hover:bg-canvas ${selected === r.id ? 'bg-lavender-soft/60' : ''}`}
                    >
                      <td className="max-w-xs px-4 py-3">
                        <p className="truncate font-medium">
                          {r.review_text ?? r.external_review_id ?? r.id}
                        </p>
                        <p className="truncate text-xs text-muted">{r.review_date ?? 'Undated'}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{compName(r.competitor_id)}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                        {renderStars(r.rating)}
                      </td>
                      <td className="px-4 py-3">
                        {r.analysis?.sentiment ? (
                          <Badge tone={r.analysis.sentiment}>{r.analysis.sentiment}</Badge>
                        ) : (
                          <Badge tone="neutral">pending</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted">{sourceName(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="h-fit p-5 xl:sticky xl:top-24">
          {sel ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <Badge tone={(sel.analysis?.sentiment ?? 'neutral') as Sentiment}>
                  {sel.analysis?.sentiment ?? 'pending'}
                  {sel.analysis?.sentiment_score != null
                    ? ` · ${sel.analysis.sentiment_score.toFixed(2)}`
                    : ''}
                </Badge>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => analyzeReview(sel.id)}
                    disabled={analyzingId === sel.id}
                    className="h-7 px-2 text-xs font-medium text-lavender hover:underline disabled:opacity-50"
                  >
                    {analyzingId === sel.id
                      ? 'Analyzing…'
                      : sel.analysis
                        ? 'Re-analyze'
                        : 'Analyze with AI'}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeReview(sel.id)}
                    className="h-7 text-xs text-muted hover:text-rose-600"
                  >
                    Remove
                  </button>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-ink">
                {sel.review_text ?? 'No review text.'}
              </p>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-muted">Competitor</dt>
                  <dd className="font-medium">{compName(sel.competitor_id)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Rating</dt>
                  <dd className="font-medium">{sel.rating ?? '—'} / 5</dd>
                </div>
                <div>
                  <dt className="text-muted">Source</dt>
                  <dd className="font-medium">{sourceName(sel)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Date</dt>
                  <dd className="font-medium">{sel.review_date ?? '—'}</dd>
                </div>
                {sel.analysis?.model_name && (
                  <div className="col-span-2">
                    <dt className="text-muted">AI model</dt>
                    <dd className="font-medium">{sel.analysis.model_name}</dd>
                  </div>
                )}
              </dl>
              {sel.analysis && (
                <div className="space-y-2">
                  {extractBucketEntries(sel.analysis.strengths).length > 0 && (
                    <div className="rounded-xl bg-emerald-50 p-3 text-xs">
                      <span className="font-semibold text-emerald-800">Strengths: </span>
                      <span className="text-emerald-900">
                        {extractBucketEntries(sel.analysis.strengths)
                          .map((e) => (e.evidence ? `${e.name} (“${e.evidence}”)` : e.name))
                          .join(' · ')}
                      </span>
                    </div>
                  )}
                  {extractBucketEntries(sel.analysis.complaints).length > 0 && (
                    <div className="rounded-xl bg-rose-50 p-3 text-xs">
                      <span className="font-semibold text-rose-800">Complaints: </span>
                      <span className="text-rose-900">
                        {extractBucketEntries(sel.analysis.complaints)
                          .map((e) => (e.evidence ? `${e.name} (“${e.evidence}”)` : e.name))
                          .join(' · ')}
                      </span>
                    </div>
                  )}
                  {extractBucketEntries(sel.analysis.feature_requests).length > 0 && (
                    <div className="rounded-xl bg-blue-50 p-3 text-xs">
                      <span className="font-semibold text-blue-800">Feature requests: </span>
                      <span className="text-blue-900">
                        {extractBucketEntries(sel.analysis.feature_requests)
                          .map((e) => (e.evidence ? `${e.name} (“${e.evidence}”)` : e.name))
                          .join(' · ')}
                      </span>
                    </div>
                  )}
                </div>
              )}
              {selectedSafeUrl && (
                <a
                  href={selectedSafeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-medium hover:bg-canvas"
                >
                  View on {sourceName(sel)} <ExternalLink size={13} />
                </a>
              )}
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-muted">
              Select a review to see its details, AI extraction, and source.
            </p>
          )}
        </Card>
      </div>
    </div>
  )
}
