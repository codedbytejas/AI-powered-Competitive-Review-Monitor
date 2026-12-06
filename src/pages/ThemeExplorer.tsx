import { useState, useEffect, useMemo } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Search, RefreshCw, Filter, Tag, Loader2, Calendar, Globe, ArrowRight } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import {
  getThemeClusters,
  getThemeClusterHistory,
  getThemeCluster,
  getCompetitors,
  getReviews,
} from '@/lib/api'
import { groupThemesFromReviews } from '@/lib/ai'
import { ThemeClusterRecord, ThemeClusterHistoryRecord, CompetitorRecord } from '@/lib/api'
import { ThemeTimeSeries, SentimentBreakBar } from '@/components/charts/ThemesChart'
import { Timeline } from '@/components/ui/timeline'
import type { Sentiment } from '@/types'

function buildDerivedClusters(
  reviewsData: Awaited<ReturnType<typeof getReviews>>,
  userId: string,
): ThemeClusterRecord[] {
  const derived = groupThemesFromReviews(reviewsData)
  return derived.map((d, idx) => ({
    id: `derived-${idx}-${d.themeName.toLowerCase().replace(/\s+/g, '-')}`,
    user_id: userId,
    competitor_id: d.competitorIds.length === 1 ? d.competitorIds[0] : null,
    theme_name: d.themeName,
    description: `Derived from ${d.frequency} analyzed review(s)`,
    category: d.category,
    origin: 'ai',
    sentiment_score: d.avgSentimentScore,
    created_at: new Date().toISOString(),
    frequency: d.frequency,
    first_observed_at:
      d.quotes
        .map((q) => q.date)
        .filter(Boolean)
        .sort()[0] ?? new Date().toISOString(),
    latest_observed_at:
      d.quotes
        .map((q) => q.date)
        .filter(Boolean)
        .sort()
        .at(-1) ?? new Date().toISOString(),
    sentiment_breakdown: d.sentimentBreakdown,
    quotes: d.quotes.map((q) => ({
      text: q.text,
      review_id: q.reviewId,
      competitor_id: q.competitorId,
      date: q.date,
      sentiment: q.sentiment,
    })),
  }))
}

export function ThemeExplorer() {
  const { id: routeThemeId } = useParams<{ id?: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [clusters, setClusters] = useState<ThemeClusterRecord[]>([])
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([])
  const [competitorNames, setCompetitorNames] = useState<Map<string, string>>(new Map())
  const [refreshLoading, setRefreshLoading] = useState(false)

  const [kind, setKind] = useState<'all' | 'complaint' | 'strength' | 'feature_request'>('all')
  const [selectedCompetitor, setSelectedCompetitor] = useState<'all' | string>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [selectedCluster, setSelectedCluster] = useState<ThemeClusterRecord | null>(null)
  const [history, setHistory] = useState<ThemeClusterHistoryRecord[]>([])
  const [quotes, setQuotes] = useState<
    { text: string; review_id: string; competitor_id: string; date: string; sentiment: string }[]
  >([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null)

  const [filterCount, setFilterCount] = useState(0)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    const fetchData = async () => {
      try {
        const [clustersData, competitorsData, reviewsData] = await Promise.all([
          getThemeClusters().catch(() => [] as ThemeClusterRecord[]),
          getCompetitors(),
          getReviews(undefined, 1000).catch(() => []),
        ])
        if (cancelled) return
        const effectiveClusters =
          clustersData.length > 0 || reviewsData.length === 0
            ? clustersData
            : buildDerivedClusters(reviewsData, user.id)
        setClusters(effectiveClusters)
        const names = new Map<string, string>()
        const uniqueCompetitors = new Map<string, CompetitorRecord>()
        effectiveClusters.forEach((cluster) => {
          if (cluster.competitor_id && !names.has(cluster.competitor_id)) {
            names.set(cluster.competitor_id, cluster.competitor_id)
            uniqueCompetitors.set(cluster.competitor_id, {
              id: cluster.competitor_id,
              user_id: '',
              name: cluster.competitor_id,
              product_name: null,
              website_url: null,
              description: null,
              created_at: '',
              updated_at: '',
            })
          }
        })
        competitorsData.forEach((comp) => {
          names.set(comp.id, comp.name)
          uniqueCompetitors.set(comp.id, comp)
        })
        setCompetitorNames(names)
        setCompetitors(Array.from(uniqueCompetitors.values()))
        setFilterCount(effectiveClusters.length)
        if (routeThemeId) {
          const match = effectiveClusters.find((c) => c.id === routeThemeId)
          if (match) setSelectedCluster(match)
        }
        setLoading(false)
      } catch {
        setLoading(false)
      }
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [user, routeThemeId])

  const refreshData = async () => {
    if (!user) return
    setRefreshLoading(true)
    try {
      const [clustersData, reviewsData] = await Promise.all([
        getThemeClusters().catch(() => [] as ThemeClusterRecord[]),
        getReviews(undefined, 1000).catch(() => []),
      ])
      const effectiveClusters =
        clustersData.length > 0 || reviewsData.length === 0
          ? clustersData
          : buildDerivedClusters(reviewsData, user.id)
      setClusters(effectiveClusters)
      setFilterCount(effectiveClusters.length)
    } catch {
      // handled cleanly in UI state
    } finally {
      setRefreshLoading(false)
    }
  }

  useEffect(() => {
    if (!selectedCluster) return
    let cancelled = false
    const loadDetail = async () => {
      if (selectedCluster.id.startsWith('derived-')) {
        setHistory([])
        setQuotes((selectedCluster.quotes ?? []).slice(0, 12))
        setLoadingHistory(false)
        return
      }
      try {
        setLoadingHistory(true)
        const [historyData, detail] = await Promise.all([
          getThemeClusterHistory(selectedCluster.id),
          getThemeCluster(selectedCluster.id),
        ])
        if (cancelled) return
        setHistory(historyData)
        setQuotes((detail.quotes ?? []).slice(0, 12))
        setLoadingHistory(false)
      } catch {
        if (cancelled) return
        setLoadingHistory(false)
      }
    }
    loadDetail()
    return () => {
      cancelled = true
    }
  }, [selectedCluster])

  const filteredClusters = useMemo(() => {
    return clusters
      .filter((cluster) => {
        if (kind !== 'all') {
          const match =
            kind === 'complaint'
              ? cluster.category === 'complaint'
              : kind === 'strength'
                ? cluster.category === 'strength'
                : cluster.category === 'feature_request'
          if (!match) return false
        }
        if (selectedCompetitor !== 'all' && cluster.competitor_id !== selectedCompetitor)
          return false
        if (searchQuery) {
          const query = searchQuery.toLowerCase()
          const matchesName = cluster.theme_name.toLowerCase().includes(query)
          const matchesDescription = cluster.description?.toLowerCase().includes(query)
          if (!matchesName && !matchesDescription) return false
        }
        return true
      })
      .sort((a, b) => {
        const fa = a.frequency ?? 0
        const fb = b.frequency ?? 0
        if (fb !== fa) return fb - fa
        return (b.sentiment_score ?? 0) - (a.sentiment_score ?? 0)
      })
  }, [clusters, kind, selectedCompetitor, searchQuery])

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Theme Explorer</h1>
          <p className="text-sm text-muted">Explore recurring feedback themes across competitors</p>
        </div>
        <Card className="grid place-items-center p-16 text-centered">
          <Loader2 size={32} className="animate-spin text-lavender" />
          <p className="mt-3 text-sm text-muted">Loading themes…</p>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Theme Explorer</h1>
            <Badge>{filterCount} themes</Badge>
          </div>
          <p className="text-sm text-muted">Explore recurring feedback themes across competitors</p>
        </div>
        <button
          onClick={refreshData}
          disabled={refreshLoading}
          className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
        >
          {refreshLoading ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              Refreshing
            </>
          ) : (
            <>
              <RefreshCw size={14} /> Refresh
            </>
          )}
        </button>
      </div>

      <Card className="p-5">
        <CardHeader
          title="Filter Themes"
          subtitle="Narrow down themes by category, competitor, and search"
        />
        <div className="mt-4 flex flex-wrap gap-4">
          <div className="flex gap-2">
            {(['all', 'complaint', 'strength', 'feature_request'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${kind === k ? 'bg-ink text-white border-ink' : 'bg-surface text-muted border-line hover:text-ink'}`}
              >
                {k === 'all'
                  ? 'All'
                  : k === 'complaint'
                    ? 'Complaints'
                    : k === 'strength'
                      ? 'Strengths'
                      : 'Requests'}
              </button>
            ))}
          </div>
          <select
            value={selectedCompetitor}
            onChange={(e) => setSelectedCompetitor(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface"
          >
            <option value="all">All Competitors</option>
            {competitors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
            <input
              type="text"
              placeholder="Search themes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 w-64 px-3 text-sm rounded-lg border border-line bg-surface"
            />
          </div>
        </div>
      </Card>

      {filteredClusters.length === 0 ? (
        <Card className="grid place-items-center p-16 text-centered">
          <Tag className="h-12 w-12 text-muted" />
          <p className="mt-4 font-medium">No themes match your filters</p>
          <p className="mt-1 text-sm text-muted">Try adjusting your filter criteria</p>
          {(kind !== 'all' || selectedCompetitor !== 'all' || searchQuery) && (
            <button
              className="mt-4 px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
              onClick={() => {
                setKind('all')
                setSelectedCompetitor('all')
                setSearchQuery('')
              }}
            >
              Clear Filters
            </button>
          )}
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {filteredClusters.map((cluster) => (
            <Card
              key={cluster.id}
              className="p-5 hover:border-lavender transition-colors cursor-pointer"
              onClick={() => setSelectedCluster(cluster)}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold truncate">{cluster.theme_name}</h3>
                      {cluster.origin === 'ai' && <Badge>AI</Badge>}
                      {cluster.origin === 'manual' && <Badge>Manual</Badge>}
                    </div>
                    {cluster.description && (
                      <p className="mt-1 text-sm text-muted line-clamp-2">{cluster.description}</p>
                    )}
                  </div>
                  <Badge
                    tone={
                      cluster.category === 'strength'
                        ? 'positive'
                        : cluster.category === 'feature_request'
                          ? 'blue'
                          : 'negative'
                    }
                  >
                    {cluster.category === 'strength'
                      ? 'Strength'
                      : cluster.category === 'feature_request'
                        ? 'Request'
                        : 'Complaint'}
                  </Badge>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted">
                    <span>Reviews</span>
                    <span className="tabular-nums font-medium">{cluster.frequency ?? 0}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-lavender"
                      style={{
                        width: `${cluster.frequency ? Math.min((cluster.frequency / 20) * 100, 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted">
                    <span>Sentiment</span>
                    <span className="tabular-nums font-medium">
                      {cluster.sentiment_score !== null && cluster.sentiment_score !== undefined
                        ? cluster.sentiment_score.toFixed(2)
                        : '—'}
                    </span>
                  </div>
                  <SentimentBreakBar
                    breakdown={
                      cluster.sentiment_breakdown ?? { positive: 0, neutral: 0, negative: 0 }
                    }
                  />
                </div>

                {cluster.competitor_id && (
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <Globe size={12} />
                    <Link to={`/competitors/${cluster.competitor_id}`} className="hover:text-ink">
                      {competitorNames.get(cluster.competitor_id) ?? 'Competitor'}
                    </Link>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
                    onClick={(e) => {
                      e.stopPropagation()
                      navigate(`/theme/${cluster.id}`)
                    }}
                  >
                    View Details <ArrowRight size={12} className="inline ml-1" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {selectedCluster && (
        <Card className="p-6">
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-semibold">{selectedCluster.theme_name}</h2>
                  <Badge
                    tone={
                      selectedCluster.category === 'strength'
                        ? 'positive'
                        : selectedCluster.category === 'feature_request'
                          ? 'blue'
                          : 'negative'
                    }
                  >
                    {selectedCluster.category === 'strength'
                      ? 'Strength'
                      : selectedCluster.category === 'feature_request'
                        ? 'Request'
                        : 'Complaint'}
                  </Badge>
                  {selectedCluster.origin === 'ai' && <Badge>AI-generated</Badge>}
                  {selectedCluster.origin === 'manual' && <Badge>Manual</Badge>}
                  {selectedCluster.competitor_id && (
                    <Link to={`/competitors/${selectedCluster.competitor_id}`}>
                      <Badge>
                        {competitorNames.get(selectedCluster.competitor_id) ?? 'Competitor'}
                      </Badge>
                    </Link>
                  )}
                </div>
                {selectedCluster.description && (
                  <p className="mt-2 text-muted">{selectedCluster.description}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted">
                  <span className="flex items-center gap-2">
                    <Calendar size={14} />
                    First observed{' '}
                    {selectedCluster.first_observed_at
                      ? new Date(selectedCluster.first_observed_at).toLocaleDateString()
                      : '—'}
                  </span>
                  <span className="flex items-center gap-2">
                    <Calendar size={14} />
                    Latest observed{' '}
                    {selectedCluster.latest_observed_at
                      ? new Date(selectedCluster.latest_observed_at).toLocaleDateString()
                      : '—'}
                  </span>
                  <span className="flex items-center gap-2">
                    <Tag size={14} />
                    Reviews {selectedCluster.frequency ?? 0}
                  </span>
                  <span className="flex items-center gap-2">
                    <Tag size={14} />
                    Sentiment{' '}
                    {selectedCluster.sentiment_score !== null &&
                    selectedCluster.sentiment_score !== undefined
                      ? selectedCluster.sentiment_score.toFixed(2)
                      : '—'}
                  </span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                {history.length > 1 && (
                  <Link
                    to={`/theme-time-series?id=${selectedCluster.id}`}
                    className="text-sm text-lavender hover:underline"
                  >
                    Open time series
                  </Link>
                )}
                <button
                  className="text-sm text-muted hover:text-ink"
                  onClick={() => setSelectedCluster(null)}
                >
                  Back to themes
                </button>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-4">
                <Card className="p-5">
                  <CardHeader
                    title="Sentiment Distribution"
                    subtitle="Positive / neutral / negative across linked reviews"
                  />
                  <div className="mt-4 space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted">Positive</span>
                      <span className="font-medium text-emerald-600 tabular-nums">
                        {selectedCluster.sentiment_breakdown?.positive ?? 0}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted">Neutral</span>
                      <span className="font-medium tabular-nums">
                        {selectedCluster.sentiment_breakdown?.neutral ?? 0}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted">Negative</span>
                      <span className="font-medium text-rose-600 tabular-nums">
                        {selectedCluster.sentiment_breakdown?.negative ?? 0}
                      </span>
                    </div>
                    <SentimentBreakBar
                      breakdown={
                        selectedCluster.sentiment_breakdown ?? {
                          positive: 0,
                          neutral: 0,
                          negative: 0,
                        }
                      }
                    />
                  </div>
                </Card>

                {history.length > 0 && (
                  <Card className="p-5">
                    <CardHeader
                      title="Theme Changes"
                      subtitle="Frequency and sentiment across periods"
                    />
                    <div className="mt-4">
                      <ThemeTimeSeries
                        changes={history.map((entry) => ({
                          themeId: selectedCluster.id,
                          themeName: selectedCluster.theme_name,
                          period: entry.period,
                          frequency: entry.frequency,
                          sentimentScore: entry.sentiment_score ?? 0,
                          sentimentBreakdown: entry.sentiment_breakdown ?? {
                            positive: 0,
                            neutral: 0,
                            negative: 0,
                          },
                        }))}
                      />
                    </div>
                  </Card>
                )}
              </div>

              <div className="space-y-4">
                <Card className="p-5">
                  <CardHeader
                    title="Affected Competitors"
                    subtitle="Competitors appearing in linked reviews"
                  />
                  <div className="mt-4 space-y-2">
                    {quotes.length === 0 ? (
                      <p className="text-sm text-muted">No evidence quotations yet.</p>
                    ) : (
                      <ul className="space-y-2">
                        {[
                          ...new Set(
                            quotes.map((q) => q.competitor_id).filter(Boolean) as string[],
                          ),
                        ].map((compId) => {
                          const count = quotes.filter((q) => q.competitor_id === compId).length
                          return (
                            <li key={compId} className="flex items-center justify-between text-sm">
                              <Link
                                to={`/competitors/${compId}`}
                                className="hover:text-ink truncate"
                              >
                                {competitorNames.get(compId) ?? 'Competitor'}
                              </Link>
                              <span className="tabular-nums text-muted">{count}</span>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                </Card>

                <Card className="p-5">
                  <CardHeader
                    title="Supporting Evidence"
                    subtitle={`${quotes.length} quotations`}
                  />
                  <div className="mt-3">
                    {loadingHistory ? (
                      <div className="flex items-center gap-2 text-sm text-muted">
                        <Loader2 size={14} className="animate-spin" />
                        Loading evidence…
                      </div>
                    ) : (
                      <Timeline
                        events={quotes.map((q) => ({
                          date: q.date,
                          sentiment: q.sentiment as Sentiment,
                          text: q.text,
                          reviewId: q.review_id,
                          competitorName: competitorNames.get(q.competitor_id) ?? 'Competitor',
                        }))}
                      />
                    )}
                  </div>
                </Card>
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
