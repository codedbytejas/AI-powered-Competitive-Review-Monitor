import { useState, useEffect, useMemo, useCallback } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { getCompetitors, getReviews, getThemes, getReviewThemes } from '@/lib/api'
import type { CompetitorRecord, ReviewRecord, ThemeRecord, ReviewThemeRecord } from '@/lib/api'
import { extractBucketEntries } from '@/lib/ai'
import { History, GitCompare, RotateCcw, AlertCircle, TrendingUp } from 'lucide-react'
import * as Recharts from 'recharts'

import { CompetitorComparisonClipboard } from './CompetitorComparisonClipboard'
import type { CompetitorSummary, TrendPeriod } from './CompetitorSummary'

type CompetitorStatus = 'ok' | 'warn' | 'weak'
type SentimentFilter = 'all' | 'positive' | 'neutral' | 'negative'
type CategoryFilter = 'all' | 'strength' | 'feature_request' | 'complaint'

const STATUS = { ok: 'ok' as const, warn: 'warn' as const, weak: 'weak' as const }
const MIN_ANALYZED_FOR_COMPARISON = 10
const MIN_ANALYZED_FOR_TREND = 8

const ranges = {
  '7': 'Last 7 days',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
  all: 'All time',
} as const

const CATEGORY_LABEL: Record<CategoryFilter, string> = {
  all: 'All categories',
  strength: 'Strength',
  feature_request: 'Request',
  complaint: 'Complaint',
}

const COMPETITOR_PALETTE = ['#6D5BD0', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6']

const SENTIMENT_COLOR: Record<string, string> = {
  positive: '#16a34a',
  neutral: '#94a3b8',
  negative: '#e11d48',
}

export function Comparison() {
  const [mountNow] = useState(() => Date.now())
  const [range, setRange] = useState<keyof typeof ranges>('30')
  const [selected, setSelected] = useState<string[]>([])
  const [sentimentFilter, setSentimentFilter] = useState<SentimentFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [competitorsList, setCompetitorsList] = useState<CompetitorRecord[]>([])
  const [reviewsList, setReviewsList] = useState<ReviewRecord[]>([])
  const [themesList, setThemesList] = useState<ThemeRecord[]>([])
  const [themeReviewLinkages, setThemeReviewLinkages] = useState<Map<string, string[]>>(new Map())
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const fetchData = async () => {
      try {
        const [comps, reviews, themes, rt] = await Promise.all([
          getCompetitors(),
          getReviews(),
          getThemes(),
          getReviewThemes(),
        ])
        if (!cancelled) {
          setCompetitorsList(comps)
          setReviewsList(reviews)
          setThemesList(themes)
          const linkage = new Map<string, string[]>()
          rt.forEach((row: ReviewThemeRecord) => {
            const list = linkage.get(row.theme_id) ?? []
            list.push(row.review_id)
            linkage.set(row.theme_id, list)
          })
          setThemeReviewLinkages(linkage)
          if (comps.length) setSelected(comps.slice(0, 3).map((c) => c.id))
        }
      } catch (err: any) {
        if (!cancelled) toast(err?.message ?? 'Failed to load comparison data.', 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [])

  const competitorNameById = useMemo(() => {
    const map = new Map<string, string>()
    competitorsList.forEach((c) => map.set(c.id, c.name))
    return map
  }, [competitorsList])

  const themeNamesById = useMemo(() => {
    const map = new Map<string, string>()
    themesList.forEach((t: ThemeRecord) => map.set(t.id, t.theme_name))
    return map
  }, [themesList])

  const themeCategoryById = useMemo(() => {
    const map = new Map<string, string | null>()
    themesList.forEach((t: ThemeRecord) => map.set(t.id, t.category))
    return map
  }, [themesList])

  const reviewCompetitorById = useMemo(() => {
    const map = new Map<string, string | null>()
    reviewsList.forEach((r) => map.set(r.id, r.competitor_id))
    return map
  }, [reviewsList])

  const rangeCutoff = useMemo(() => {
    if (range === 'all') return new Date(0)
    return new Date(mountNow - Number(range) * 86400000)
  }, [range, mountNow])

  const sentimentFilteredForReview = useCallback(
    (review: ReviewRecord): boolean => {
      if (sentimentFilter === 'all') return true
      return review.analysis?.sentiment === sentimentFilter
    },
    [sentimentFilter],
  )

  const filteredReviewsForCompetitor = useCallback(
    (competitorId: string) => {
      return reviewsList.filter((r) => {
        if (r.competitor_id !== competitorId) return false
        if (!r.review_date) return sentimentFilteredForReview(r)
        const d = new Date(r.review_date)
        if (!Number.isFinite(d.getTime()) || d < rangeCutoff) return false
        return sentimentFilteredForReview(r)
      })
    },
    [reviewsList, rangeCutoff, sentimentFilteredForReview],
  )

  const filteredReviewsForCompetitorRaw = useCallback(
    (competitorId: string) => {
      // Date + competitor filter only; used for trend computation so trends
      // always reflect the chosen time window independent of the sentiment filter.
      return reviewsList.filter((r) => {
        if (r.competitor_id !== competitorId) return false
        if (!r.review_date) return true
        const d = new Date(r.review_date)
        return Number.isFinite(d.getTime()) && d >= rangeCutoff
      })
    },
    [reviewsList, rangeCutoff],
  )

  const periodsForCutoffs = useMemo(() => {
    return [
      { key: '7', label: 'Last 7 days', cutoff: new Date(mountNow - 7 * 86400000) },
      { key: '30', label: 'Last 30 days', cutoff: new Date(mountNow - 30 * 86400000) },
      { key: '90', label: 'Last 90 days', cutoff: new Date(mountNow - 90 * 86400000) },
      { key: 'all', label: 'All time', cutoff: new Date(0) },
    ] as const
  }, [mountNow])

  const categoryMatches = useCallback(
    (theme: ThemeRecord): boolean => {
      if (categoryFilter === 'all') return true
      return theme.category === categoryFilter
    },
    [categoryFilter],
  )

  const competitorSummaries = useMemo<CompetitorSummary[]>(() => {
    const themesById = new Map<string, ThemeRecord>()
    themesList.forEach((t: ThemeRecord) => themesById.set(t.id, t))

    const rows = selected.map((id) => {
      const reviews = filteredReviewsForCompetitor(id)
      const analyzed = reviews.filter((r) => r.analysis)

      const total = reviews.length
      const analyzedCount = analyzed.length

      const ratingSum = reviews.reduce((s, r) => s + (r.rating ?? 0), 0)
      const avgRating = total ? ratingSum / total : 0

      const positive = analyzed.filter((r) => r.analysis?.sentiment === 'positive').length
      const neutral = analyzed.filter((r) => r.analysis?.sentiment === 'neutral').length
      const negative = analyzed.filter((r) => r.analysis?.sentiment === 'negative').length
      const analyzedTotal = positive + neutral + negative

      const positivePct = analyzedTotal ? Math.round((positive / analyzedTotal) * 100) : 0
      const neutralPct = analyzedTotal ? Math.round((neutral / analyzedTotal) * 100) : 0
      const negativePct = analyzedTotal ? Math.round((negative / analyzedTotal) * 100) : 0

      // Theme frequency is computed from stored themes for this competitor,
      // or derived from AI-analyzed review buckets when legacy themes are empty.
      const themeFrequency = new Map<string, number>()
      const strengthFrequency = new Map<string, number>()
      for (const t of themesById.values()) {
        if (t.competitor_id === id && categoryMatches(t)) {
          const current = themeFrequency.get(t.theme_name) ?? 0
          themeFrequency.set(t.theme_name, current + 1)
          if (t.category === 'strength') {
            strengthFrequency.set(t.theme_name, (strengthFrequency.get(t.theme_name) ?? 0) + 1)
          }
        }
      }
      if (themeFrequency.size === 0) {
        for (const r of analyzed) {
          const pairs: Array<[CategoryFilter, Record<string, unknown> | null | undefined]> = [
            ['strength', r.analysis?.strengths],
            ['complaint', r.analysis?.complaints],
            ['feature_request', r.analysis?.feature_requests],
          ]
          for (const [cat, bucket] of pairs) {
            if (categoryFilter !== 'all' && categoryFilter !== cat) continue
            for (const entry of extractBucketEntries(bucket)) {
              themeFrequency.set(entry.name, (themeFrequency.get(entry.name) ?? 0) + 1)
              if (cat === 'strength') {
                strengthFrequency.set(entry.name, (strengthFrequency.get(entry.name) ?? 0) + 1)
              }
            }
          }
        }
      }

      const positiveThemes: string[] = []
      ;[...strengthFrequency.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .forEach(([name]) => positiveThemes.push(name))

      const sampleNote =
        total === 0
          ? 'No stored reviews for this competitor in the selected range.'
          : analyzedCount === 0
            ? `No analyzed reviews in the selected range (${total} stored, unfiltered).`
            : `Based on ${analyzedCount} analyzed review${analyzedCount === 1 ? '' : 's'} of ${total} stored${range !== 'all' ? ` (${ranges[range]})` : ''}.`

      const status: CompetitorStatus =
        total === 0 ? 'weak' : analyzedTotal < MIN_ANALYZED_FOR_COMPARISON ? 'warn' : 'ok'

      // Trend periods computed from date-filtered reviews for this competitor
      // (independent of the sentiment filter) so trends reflect the chosen time
      // window per period rather than a single filtered snapshot.
      const trendPeriods = computeTrendPeriods(
        filteredReviewsForCompetitorRaw(id),
        filteredReviewsForCompetitorRaw(id).filter((r) => r.analysis),
      )

      return {
        id,
        name: competitorNameById.get(id) ?? id,
        totalReviews: total,
        analyzedReviews: analyzedCount,
        avgRating,
        positivePct,
        neutralPct,
        negativePct,
        positiveCount: positive,
        neutralCount: neutral,
        negativeCount: negative,
        positiveThemes,
        themeFrequency,
        status,
        sampleNote,
        trendPeriods,
      }
    })

    // Sort by total stored reviews so the largest datasets appear first.
    rows.sort((a, b) => b.totalReviews - a.totalReviews)
    return rows
  }, [
    selected,
    filteredReviewsForCompetitor,
    filteredReviewsForCompetitorRaw,
    competitorNameById,
    themesList,
    categoryFilter,
    sentimentFilter,
    range,
  ])

  function computeTrendPeriods(reviews: ReviewRecord[], analyzed: ReviewRecord[]): TrendPeriod[] {
    return periodsForCutoffs.map(({ label, cutoff }) => {
      const inPeriod = reviews.filter((r) => {
        if (!r.review_date) return true
        const d = new Date(r.review_date)
        return Number.isFinite(d.getTime()) && d >= cutoff
      })
      const inPeriodAnalyzed = analyzed.filter((r) => {
        if (!r.review_date) return true
        const d = new Date(r.review_date)
        return Number.isFinite(d.getTime()) && d >= cutoff
      })

      const total = inPeriod.length
      const analyzedTotal = inPeriodAnalyzed.length
      const positive = inPeriodAnalyzed.filter((r) => r.analysis?.sentiment === 'positive').length
      const neutral = inPeriodAnalyzed.filter((r) => r.analysis?.sentiment === 'neutral').length
      const negative = inPeriodAnalyzed.filter((r) => r.analysis?.sentiment === 'negative').length
      const sum = positive + neutral + negative

      return {
        label,
        analyzed: analyzedTotal,
        positivePct: sum ? Math.round((positive / sum) * 100) : 0,
        neutralPct: sum ? Math.round((neutral / sum) * 100) : 0,
        negativePct: sum ? Math.round((negative / sum) * 100) : 0,
      }
    })
  }

  const productTrendsForCompetitor = useMemo(() => {
    const byPeriod = new Map<string, { name: string; [key: string]: string | number }>()
    competitorSummaries
      .filter((c) => c.status === STATUS.ok && c.trendPeriods && c.trendPeriods.length)
      .forEach((c) => {
        c.trendPeriods?.forEach((p) => {
          const existing = byPeriod.get(p.label) ?? { name: p.label }
          existing[c.id] = p.positivePct
          byPeriod.set(p.label, existing)
        })
      })
    return Array.from(byPeriod.values())
  }, [competitorSummaries])

  const trendChartData = useMemo(() => {
    return productTrendsForCompetitor.length ? productTrendsForCompetitor : null
  }, [productTrendsForCompetitor])

  const sentimentChartData = useMemo(() => {
    return competitorSummaries.map((c) => ({
      name: c.name,
      positive: c.positivePct,
      neutral: c.neutralPct,
      negative: c.negativePct,
      total: c.analyzedReviews,
      status: c.status,
    }))
  }, [competitorSummaries])

  const reviewVolumeChartData = useMemo(() => {
    const byDay = new Map<
      string,
      { name: string; positive: number; neutral: number; negative: number; total: number }
    >()
    competitorSummaries.forEach((c) => {
      const reviews = filteredReviewsForCompetitor(c.id)
      reviews.forEach((r) => {
        const day = r.review_date?.slice(0, 10) ?? 'unknown'
        const entry = byDay.get(day) ?? {
          name: day,
          positive: 0,
          neutral: 0,
          negative: 0,
          total: 0,
        }
        entry.total++
        if (r.analysis?.sentiment === 'positive') entry.positive++
        else if (r.analysis?.sentiment === 'neutral') entry.neutral++
        else if (r.analysis?.sentiment === 'negative') entry.negative++
        byDay.set(day, entry)
      })
    })
    return Array.from(byDay.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [competitorSummaries, filteredReviewsForCompetitor])

  // Theme frequency chart is now driven by competitorSummaries.themeFrequency, which
  // is already filtered by categoryFilter and by competitor. The chart therefore shows
  // the themes that actually belong to each competitor under the active filters.
  const themeFrequencyChartData = useMemo(() => {
    const rows: { theme: string; [key: string]: string | number }[] = []
    const themeSet = new Set<string>()
    competitorSummaries.forEach((c) => {
      c.themeFrequency.forEach((_, theme) => themeSet.add(theme))
    })
    const themeList = Array.from(themeSet).sort()
    themeList.forEach((theme) => {
      const row: { theme: string; [key: string]: string | number } = { theme }
      competitorSummaries.forEach((c) => {
        row[c.id] = c.themeFrequency.get(theme) ?? 0
      })
      rows.push(row)
    })
    return rows
  }, [competitorSummaries])

  // Complaints and feature requests are computed from stored themes that are linked
  // to reviews of the selected competitors, filtered by the active category.
  const themeMentionRankings = useMemo(() => {
    const counts = new Map<string, number>()
    const categories = new Map<string, string | null>()

    competitorSummaries.forEach((c) => {
      c.themeFrequency.forEach((freq, themeName) => {
        const existing = counts.get(themeName) ?? 0
        counts.set(themeName, existing + freq)
      })
    })

    themesList.forEach((t: ThemeRecord) => {
      categories.set(t.theme_name, t.category)
    })
    if (categories.size === 0) {
      reviewsList.forEach((r) => {
        extractBucketEntries(r.analysis?.strengths).forEach((e) =>
          categories.set(e.name, 'strength'),
        )
        extractBucketEntries(r.analysis?.complaints).forEach((e) =>
          categories.set(e.name, 'complaint'),
        )
        extractBucketEntries(r.analysis?.feature_requests).forEach((e) =>
          categories.set(e.name, 'feature_request'),
        )
      })
    }

    return Array.from(counts.entries())
      .map(([themeName, mentions]) => ({
        themeName,
        mentions,
        category: categories.get(themeName) ?? null,
      }))
      .sort((a, b) => b.mentions - a.mentions)
  }, [competitorSummaries, themesList])

  const complaintRankings = useMemo(() => {
    return themeMentionRankings.filter((t) => t.category === 'complaint')
  }, [themeMentionRankings])

  const featureRequestRankings = useMemo(() => {
    return themeMentionRankings.filter((t) => t.category === 'feature_request')
  }, [themeMentionRankings])

  const canCompare =
    competitorSummaries.some((c) => c.status === STATUS.ok) && competitorSummaries.length >= 2
  const weakCount = competitorSummaries.filter((c) => c.status === STATUS.weak).length
  const warnCount = competitorSummaries.filter((c) => c.status === STATUS.warn).length
  const okCount = competitorSummaries.filter((c) => c.status === STATUS.ok).length

  const totalAnalyzed = competitorSummaries.reduce((s, c) => s + c.analyzedReviews, 0)
  const totalStored = competitorSummaries.reduce((s, c) => s + c.totalReviews, 0)

  const canExport =
    competitorSummaries.length >= 2 && competitorSummaries.every((c) => c.status === STATUS.ok)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Competitor Comparison</h1>
        <p className="text-sm text-muted">
          Compare review volume, sentiment, themes, and trends across competitors
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-muted">
              Review volume
            </span>
            <History size={16} className="text-lavender" />
          </div>
          <div className="mt-3 text-2xl font-semibold">{totalStored.toLocaleString()}</div>
          <div className="mt-1 text-xs text-muted">
            {totalAnalyzed.toLocaleString()} analyzed · {competitorSummaries.length} selected
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-muted">
              Comparators ready
            </span>
            <GitCompare size={16} className="text-lavender" />
          </div>
          <div className="mt-3 text-2xl font-semibold">{okCount}</div>
          <div className="mt-1 text-xs text-muted">
            {okCount >= 2
              ? 'Enough analyzed data to compare'
              : okCount === 1
                ? 'One comparator ready'
                : 'Select competitors with analyzed reviews'}
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-muted">
              Data quality
            </span>
            <AlertCircle size={16} className="text-lavender" />
          </div>
          <div className="mt-3 text-2xl font-semibold">
            {weakCount === 0 ? 'OK' : `${weakCount} weak`}
          </div>
          <div className="mt-1 text-xs text-muted">
            {warnCount > 0 ? `${warnCount} with limited data` : 'No small-sample warnings'}
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <CardHeader
          title="Filters"
          subtitle="Narrow the comparison by date, competitor, sentiment, and theme category"
          action={<RotateCcw size={14} className="text-muted" />}
        />
        <div className="mt-4 flex flex-wrap gap-3">
          <div className="min-w-[160px]">
            <div className="text-xs text-muted mb-1.5">Date range</div>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as keyof typeof ranges)}
              className="h-9 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
            >
              {Object.entries(ranges).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <div className="text-xs text-muted mb-1.5">Competitor selection</div>
            <div className="flex flex-wrap gap-2">
              {loading
                ? Array.from({ length: Math.min(4, competitorsList.length || 3) }).map((_, i) => (
                    <div key={i} className="h-9 w-24 animate-pulse rounded-xl bg-canvas" />
                  ))
                : competitorsList.map((c) => {
                    const on = selected.includes(c.id)
                    const used = competitorSummaries.find((s) => s.id === c.id)
                    const small = used && used.status !== STATUS.ok
                    return (
                      <button
                        key={c.id}
                        onClick={() => {
                          setSelected((prev) => {
                            if (prev.includes(c.id)) {
                              return prev.length > 1 ? prev.filter((x) => x !== c.id) : prev
                            }
                            return [...prev, c.id]
                          })
                        }}
                        className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-sm ${on ? 'border-lavender bg-lavender-soft text-lavender' : 'border-line bg-surface text-muted'}`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ background: '#6D5BD0' }}
                        />
                        {c.name}
                        {small && <Badge tone="default">limited</Badge>}
                      </button>
                    )
                  })}
            </div>
          </div>
          <div className="min-w-[140px]">
            <div className="text-xs text-muted mb-1.5">Sentiment filter</div>
            <select
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value as SentimentFilter)}
              className="h-9 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
            >
              <option value="all">All sentiments</option>
              <option value="positive">Positive</option>
              <option value="neutral">Neutral</option>
              <option value="negative">Negative</option>
            </select>
          </div>
          <div className="min-w-[160px]">
            <div className="text-xs text-muted mb-1.5">Theme category</div>
            <div className="flex gap-1">
              {(['all', 'strength', 'feature_request', 'complaint'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setCategoryFilter(k)}
                  className={`h-8 rounded-lg border px-2.5 text-xs capitalize ${k === categoryFilter ? 'border-lavender bg-lavender-soft text-lavender' : 'border-line bg-surface text-muted'}`}
                >
                  {CATEGORY_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-3 text-xs text-muted">
          Active filters: {ranges[range]} · {competitorSummaries.length} competitor
          {competitorSummaries.length === 1 ? '' : 's'} ·
          {sentimentFilter === 'all' ? 'all sentiments' : sentimentFilter} ·
          {CATEGORY_LABEL[categoryFilter]}. All metrics below are computed from actual stored review
          records, themes, and review-theme linkages.
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Sentiment comparison"
          subtitle="Share of analyzed reviews by sentiment"
        />
        <div className="h-72 p-5">
          {sentimentChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted">
              Select competitors to compare sentiment.
            </div>
          ) : (
            <Recharts.ResponsiveContainer height={260}>
              <Recharts.BarChart
                data={sentimentChartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <Recharts.CartesianGrid stroke="#ebe8f2" vertical={false} />
                <Recharts.XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Recharts.YAxis
                  tick={{ fontSize: 12, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                  unit="%"
                />
                <Recharts.Tooltip
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                  formatter={(value: number, name: string) =>
                    [`${value}%`, name] as [string | number, string]
                  }
                  labelFormatter={(label) => {
                    const d = sentimentChartData.find((x) => x.name === label)
                    return `${label} · ${d?.total ?? 0} analyzed`
                  }}
                />
                <Recharts.Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Recharts.Bar
                  dataKey="positive"
                  stackId="s"
                  fill={SENTIMENT_COLOR.positive}
                  name="Positive"
                />
                <Recharts.Bar
                  dataKey="neutral"
                  stackId="s"
                  fill={SENTIMENT_COLOR.neutral}
                  name="Neutral"
                />
                <Recharts.Bar
                  dataKey="negative"
                  stackId="s"
                  fill={SENTIMENT_COLOR.negative}
                  name="Negative"
                  radius={[6, 6, 0, 0]}
                />
              </Recharts.BarChart>
            </Recharts.ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Review volume over time"
          subtitle="Daily review volume for selected competitors"
        />
        <div className="h-72 p-5">
          {reviewVolumeChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted">
              No review volume to chart for the selected range and sentiment filter.
            </div>
          ) : (
            <Recharts.ResponsiveContainer height={260}>
              <Recharts.LineChart
                data={reviewVolumeChartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <Recharts.CartesianGrid stroke="#ebe8f2" vertical={false} />
                <Recharts.XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Recharts.YAxis
                  tick={{ fontSize: 12, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Recharts.Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Recharts.Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Recharts.Line
                  type="monotone"
                  dataKey="total"
                  stroke={SENTIMENT_COLOR.positive}
                  strokeWidth={2}
                  dot={false}
                  name="Total reviews"
                />
                <Recharts.Line
                  type="monotone"
                  dataKey="positive"
                  stroke={SENTIMENT_COLOR.positive}
                  strokeWidth={2}
                  dot={false}
                  name="Positive"
                />
                <Recharts.Line
                  type="monotone"
                  dataKey="neutral"
                  stroke={SENTIMENT_COLOR.neutral}
                  strokeWidth={2}
                  dot={false}
                  name="Neutral"
                />
                <Recharts.Line
                  type="monotone"
                  dataKey="negative"
                  stroke={SENTIMENT_COLOR.negative}
                  strokeWidth={2}
                  dot={false}
                  name="Negative"
                />
              </Recharts.LineChart>
            </Recharts.ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Theme frequency by competitor"
          subtitle="How often each theme appears for each selected competitor"
        />
        <div className="h-72 p-5">
          {themeFrequencyChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted">
              {categoryFilter === 'all'
                ? 'No theme data to compare for the selected competitors.'
                : `No ${CATEGORY_LABEL[categoryFilter].toLowerCase()} themes for the selected competitors.`}
            </div>
          ) : (
            <Recharts.ResponsiveContainer height={260}>
              <Recharts.BarChart
                data={themeFrequencyChartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <Recharts.CartesianGrid stroke="#ebe8f2" vertical={false} />
                <Recharts.XAxis
                  dataKey="theme"
                  tick={{ fontSize: 11, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Recharts.YAxis
                  tick={{ fontSize: 12, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Recharts.Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Recharts.Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {competitorSummaries.map((c) => (
                  <Recharts.Bar key={c.id} dataKey={c.id} fill="#6D5BD0" name={c.name} />
                ))}
              </Recharts.BarChart>
            </Recharts.ResponsiveContainer>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Comparison table"
            subtitle="Side-by-side metrics across selected competitors"
          />
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Competitor</th>
                  <th className="px-4 py-3 font-medium">Total reviews</th>
                  <th className="px-4 py-3 font-medium">Analyzed</th>
                  <th className="px-4 py-3 font-medium">Avg rating</th>
                  <th className="px-4 py-3 font-medium">Positive</th>
                  <th className="px-4 py-3 font-medium">Neutral</th>
                  <th className="px-4 py-3 font-medium">Negative</th>
                  <th className="px-4 py-3 font-medium">Top positive themes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {competitorSummaries.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ background: '#6D5BD0' }} />
                        <span className="font-medium">{c.name}</span>
                        {c.status === STATUS.weak && <Badge tone="negative">no reviews</Badge>}
                        {c.status === STATUS.warn && <Badge tone="default">limited</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{c.totalReviews}</td>
                    <td className="px-4 py-3 tabular-nums">{c.analyzedReviews}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {c.avgRating ? c.avgRating.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3 text-emerald-600 tabular-nums">
                      {c.positivePct}% ({c.positiveCount})
                    </td>
                    <td className="px-4 py-3 text-muted tabular-nums">
                      {c.neutralPct}% ({c.neutralCount})
                    </td>
                    <td className="px-4 py-3 text-rose-600 tabular-nums">
                      {c.negativePct}% ({c.negativeCount})
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {c.positiveThemes.length ? c.positiveThemes.join(', ') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {competitorSummaries.length === 0 && (
            <div className="mt-4 p-4 text-center text-sm text-muted">
              Select competitors to populate the comparison table.
            </div>
          )}
          {competitorSummaries.some((c) => c.status !== STATUS.ok) && (
            <div className="mt-3 text-xs text-muted">
              {warnCount > 0 &&
                `${warnCount} comparator${warnCount === 1 ? '' : 's'} shown with limited data (fewer than ${MIN_ANALYZED_FOR_COMPARISON} analyzed reviews). Their sentiment and theme comparisons are unreliable.`}
              {weakCount > 0 &&
                weakCount === competitorSummaries.length &&
                'No selected competitor has stored reviews in the current range.'}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Most common positive themes"
            subtitle="Ranked across selected competitors"
            action={<TrendingUp size={14} className="text-muted" />}
          />
          <div className="mt-4 space-y-2">
            {competitorSummaries.some((c) => c.positiveThemes.length > 0) ? (
              competitorSummaries
                .flatMap((c) =>
                  c.positiveThemes.map((t) => ({
                    competitor: c.name,
                    theme: t,
                    analyzed: c.analyzedReviews,
                  })),
                )
                .filter((x) => x.theme)
                .sort(
                  (a, b) =>
                    a.theme.localeCompare(b.theme) || a.competitor.localeCompare(b.competitor),
                )
                .map((x, i) => (
                  <div
                    key={`${x.competitor}-${x.theme}-${i}`}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border border-line bg-surface"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 shrink-0 rounded-full bg-lavender-soft text-lavender text-[10px] font-semibold">
                        {i + 1}
                      </span>
                      <span className="truncate font-medium">{x.theme}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-muted">{x.competitor}</span>
                      <span className="text-xs text-muted">{x.analyzed} analyzed</span>
                    </div>
                  </div>
                ))
            ) : (
              <div className="p-4 text-center text-sm text-muted">
                {competitorSummaries.some((c) => c.status === STATUS.ok)
                  ? 'No positive theme data ranked across competitors under the current filters.'
                  : 'Not enough theme data to rank positive themes across competitors.'}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4">
        <Card>
          <CardHeader
            title="Most common complaints"
            subtitle="Complaint themes ranked by mention count across selected competitors"
          />
          <div className="mt-4 space-y-2">
            {complaintRankings.length > 0 ? (
              complaintRankings.slice(0, 6).map((t, i) => (
                <div
                  key={t.themeName}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-line bg-surface"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 shrink-0 rounded-full bg-rose-50 text-rose-700 text-[10px] font-semibold">
                      {i + 1}
                    </span>
                    <span className="truncate font-medium">{t.themeName}</span>
                    <span className="text-xs text-muted">{t.category}</span>
                  </div>
                  <Badge tone="negative">
                    {t.mentions} mention{t.mentions === 1 ? '' : 's'}
                  </Badge>
                </div>
              ))
            ) : (
              <div className="p-4 text-center text-sm text-muted">
                {competitorSummaries.some((c) => c.themeFrequency.size > 0)
                  ? 'No complaint themes found for the selected competitors under the current filters.'
                  : 'No complaint themes available for the selected competitors.'}
              </div>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Most requested features"
            subtitle="Feature request themes ranked by mention count across selected competitors"
          />
          <div className="mt-4 space-y-2">
            {featureRequestRankings.length > 0 ? (
              featureRequestRankings.slice(0, 6).map((t, i) => (
                <div
                  key={t.themeName}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-line bg-surface"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 shrink-0 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold">
                      {i + 1}
                    </span>
                    <span className="truncate font-medium">{t.themeName}</span>
                    <span className="text-xs text-muted">{t.category}</span>
                  </div>
                  <Badge tone="blue">
                    {t.mentions} request{t.mentions === 1 ? '' : 's'}
                  </Badge>
                </div>
              ))
            ) : (
              <div className="p-4 text-center text-sm text-muted">
                {competitorSummaries.some((c) => c.themeFrequency.size > 0)
                  ? 'No feature request themes found for the selected competitors under the current filters.'
                  : 'No feature requests available for the selected competitors.'}
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Customer satisfaction trends"
          subtitle="How sentiment shifts across selected time periods, per competitor"
        />
        <div className="mt-4 flex flex-wrap gap-3">
          {trendChartData ? (
            <Recharts.ResponsiveContainer height={220}>
              <Recharts.LineChart
                data={trendChartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <Recharts.CartesianGrid stroke="#ebe8f2" vertical={false} />
                <Recharts.XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Recharts.YAxis
                  tick={{ fontSize: 12, fill: '#6b6878' }}
                  axisLine={false}
                  tickLine={false}
                  unit="%"
                />
                <Recharts.Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Recharts.Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {competitorSummaries
                  .filter((c) => c.status === STATUS.ok && c.trendPeriods && c.trendPeriods.length)
                  .map((c, idx) => (
                    <Recharts.Line
                      key={c.id}
                      type="monotone"
                      dataKey={c.id}
                      stroke={COMPETITOR_PALETTE[idx % COMPETITOR_PALETTE.length]}
                      strokeWidth={2}
                      dot={true}
                      connectNulls
                      name={c.name}
                    />
                  ))}
              </Recharts.LineChart>
            </Recharts.ResponsiveContainer>
          ) : (
            <div className="h-[180px] flex items-center justify-center text-sm text-muted">
              {competitorSummaries.length === 0
                ? 'Select competitors to see satisfaction trends.'
                : competitorSummaries.every((c) => c.status !== STATUS.ok)
                  ? 'Not enough analyzed reviews across selected competitors to draw trends.'
                  : 'Add at least two competitors with sufficient review data.'}
            </div>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {competitorSummaries.length === 0 ? (
            <div className="p-4 text-center text-sm text-muted">
              Select competitors to see satisfaction trends.
            </div>
          ) : competitorSummaries.every((c) => c.status !== STATUS.ok) ? (
            <div className="p-4 text-center text-sm text-muted">
              {weakCount === competitorSummaries.length
                ? 'No selected competitor has stored reviews in the current range, so trends are not shown.'
                : `Only ${okCount} comparator${okCount === 1 ? '' : 's'} ${okCount === 1 ? 'has' : 'have'} ${MIN_ANALYZED_FOR_TREND}+ analyzed reviews. Add more analyzed reviews to compare trends.`}
            </div>
          ) : competitorSummaries.some((c) => c.status === STATUS.ok) ? (
            competitorSummaries
              .filter((c) => c.status === STATUS.ok)
              .map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl border border-line bg-surface min-w-[200px] flex-1"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium">{c.name}</span>
                    <Badge
                      tone={
                        c.positivePct >= 50
                          ? 'positive'
                          : c.negativePct >= 50
                            ? 'negative'
                            : 'neutral'
                      }
                    >
                      {c.positivePct}% positive
                    </Badge>
                  </div>
                  <div className="space-y-1.5 text-muted">
                    {c.trendPeriods?.map((p) => (
                      <div key={p.label} className="flex justify-between text-xs">
                        <span>{p.label}</span>
                        <span className="tabular-nums">
                          {p.analyzed > 0 ? `${p.positivePct}% positive` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-canvas overflow-hidden">
                    <div className="h-full bg-emerald-400" style={{ width: `${c.positivePct}%` }} />
                  </div>
                  <div className="mt-1 text-[11px] text-muted">{c.sampleNote}</div>
                </div>
              ))
          ) : (
            <div className="p-4 text-center text-sm text-muted">
              Add at least two competitors with sufficient review data to compare satisfaction
              trends.
            </div>
          )}
        </div>
        {competitorSummaries.some(
          (c) => c.status === STATUS.ok && c.trendPeriods && c.trendPeriods.length > 1,
        ) && (
          <div className="mt-3 text-xs text-muted">
            Trend percentages above are computed from actual filtered reviews for each period
            (7/30/90 days and all time) for each competitor, not from a single snapshot.
          </div>
        )}
      </Card>

      {(weakCount > 0 || warnCount > 0) && (
        <Card className="border-amber-200 bg-amber-50/30 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <div className="space-y-1 text-sm">
              <p className="font-medium">
                {weakCount > 0
                  ? `Insufficient review data for ${weakCount} competitor${weakCount > 1 ? 's' : ''}.`
                  : `Small-sample caution for ${warnCount} competitor${warnCount > 1 ? 's' : ''}.`}
              </p>
              <p className="text-muted">
                {warnCount > 0
                  ? `${warnCount} competitor${warnCount > 1 ? 's' : ''} has fewer than ${MIN_ANALYZED_FOR_COMPARISON} analyzed reviews, so its sentiment and theme comparisons are unreliable.`
                  : 'Some selected competitors have no reviews yet.'}
                Comparisons are based on actual stored review records. Add more reviews or select
                competitors with larger datasets to get reliable comparisons.
              </p>
            </div>
          </div>
        </Card>
      )}

      {canExport && (
        <CompetitorComparisonClipboard
          summaries={competitorSummaries.filter((c) => c.status === STATUS.ok)}
          selector={(name) => competitorNameById.get(name) ?? name}
        />
      )}
    </div>
  )
}
