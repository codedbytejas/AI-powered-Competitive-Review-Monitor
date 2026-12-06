import { useState, useEffect, useMemo } from 'react'
import { Card, CardHeader, StatCard } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Link, useNavigate } from 'react-router-dom'
import { TrendingUp, TrendingDown, Minus, BarChart3, RefreshCw, Loader2 } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { getReviews, getCompetitors } from '@/lib/api'
import { ReviewRecord, CompetitorRecord } from '@/lib/api'

export function SentimentDistribution() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([])
  const [searching, setSearching] = useState(false)

  // Filter state
  const [selectedCompetitor, setSelectedCompetitor] = useState<'all' | string>('all')
  const [selectedSentiment, setSelectedSentiment] = useState<
    'all' | 'positive' | 'neutral' | 'negative'
  >('all')

  // Fetch reviews and competitors
  useEffect(() => {
    if (!user) return
    let cancelled = false
    const fetchData = async () => {
      try {
        const [revs, comps] = await Promise.all([getReviews(), getCompetitors()])
        if (!cancelled) {
          setReviews(revs)
          setCompetitors(comps)
        }
      } catch {
        // empty state rendered cleanly when unavailable
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [user])

  // Refresh data
  const refreshData = async () => {
    if (!user) return
    setSearching(true)
    try {
      const [revs, comps] = await Promise.all([getReviews(), getCompetitors()])
      setReviews(revs)
      setCompetitors(comps)
    } catch {
      // handled cleanly by UI state
    } finally {
      setSearching(false)
    }
  }

  // Get sentiment from review
  function getSentiment(review: ReviewRecord): 'positive' | 'neutral' | 'negative' {
    const analysis = review.analysis
    if (analysis?.sentiment) {
      return analysis.sentiment as 'positive' | 'neutral' | 'negative'
    }
    return 'neutral'
  }

  // Filter reviews based on current filters
  const filteredReviews = reviews.filter((review) => {
    if (selectedCompetitor !== 'all' && review.competitor_id !== selectedCompetitor) {
      return false
    }
    if (selectedSentiment !== 'all' && getSentiment(review) !== selectedSentiment) {
      return false
    }
    return true
  })

  // Calculate sentiment counts
  const sentimentCounts = {
    positive: filteredReviews.filter((r) => getSentiment(r) === 'positive').length,
    neutral: filteredReviews.filter((r) => getSentiment(r) === 'neutral').length,
    negative: filteredReviews.filter((r) => getSentiment(r) === 'negative').length,
  }

  const totalCount = sentimentCounts.positive + sentimentCounts.neutral + sentimentCounts.negative

  // Calculate competitor sentiment breakdown
  const competitorSentiment = competitors
    .map((competitor) => {
      const compReviews = filteredReviews.filter((r) => r.competitor_id === competitor.id)
      return {
        competitor,
        positive: compReviews.filter((r) => getSentiment(r) === 'positive').length,
        neutral: compReviews.filter((r) => getSentiment(r) === 'neutral').length,
        negative: compReviews.filter((r) => getSentiment(r) === 'negative').length,
        total: compReviews.length,
      }
    })
    .filter((c) => c.total > 0)

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Sentiment Distribution</h1>
          <p className="text-sm text-muted">Analyze sentiment breakdown across reviews</p>
        </div>
        <Card className="grid place-items-center p-16 text-centered">
          <Loader2 size={32} className="animate-spin text-lavender" />
          <p className="mt-3 text-sm text-muted">Loading sentiment data…</p>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Sentiment Distribution</h1>
            <Badge tone="default">{totalCount} reviews</Badge>
          </div>
          <p className="text-sm text-muted">Analyze sentiment breakdown across reviews</p>
        </div>
        <button
          onClick={refreshData}
          disabled={searching}
          className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
        >
          {searching ? (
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

      {/* Stats cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Positive"
          value={String(sentimentCounts.positive)}
          hint={`${totalCount > 0 ? Math.round((sentimentCounts.positive / totalCount) * 100) : 0}% of reviews`}
          icon={<TrendingUp size={18} className="text-emerald-500" />}
        />
        <StatCard
          label="Neutral"
          value={String(sentimentCounts.neutral)}
          hint={`${totalCount > 0 ? Math.round((sentimentCounts.neutral / totalCount) * 100) : 0}% of reviews`}
          icon={<Minus size={18} />}
        />
        <StatCard
          label="Negative"
          value={String(sentimentCounts.negative)}
          hint={`${totalCount > 0 ? Math.round((sentimentCounts.negative / totalCount) * 100) : 0}% of reviews`}
          icon={<TrendingDown size={18} className="text-rose-500" />}
        />
        <StatCard
          label="Total Reviews"
          value={String(totalCount)}
          hint={`${competitors.length} competitors tracked`}
          icon={<BarChart3 size={18} />}
        />
      </div>

      {/* Overall sentiment bar */}
      <Card className="p-5">
        <CardHeader title="Sentiment Overview" subtitle="Distribution across all reviews" />
        <div className="mt-4 h-4 overflow-hidden rounded-full bg-canvas">
          <div
            className="h-full rounded-full bg-emerald-400"
            style={{
              width: `${totalCount > 0 ? (sentimentCounts.positive / totalCount) * 100 : 0}%`,
            }}
          />
          <div
            className="h-full rounded-full bg-slate-400"
            style={{
              width: `${totalCount > 0 ? (sentimentCounts.neutral / totalCount) * 100 : 0}%`,
            }}
          />
          <div
            className="h-full rounded-full bg-rose-400"
            style={{
              width: `${totalCount > 0 ? (sentimentCounts.negative / totalCount) * 100 : 0}%`,
            }}
          />
        </div>
        <div className="mt-4 flex justify-between text-sm">
          <span className="text-muted">Positive</span>
          <span className="font-medium tabular-nums text-emerald-600">
            {sentimentCounts.positive}
          </span>
        </div>
        <div className="mt-2 flex justify-between text-sm">
          <span className="text-muted">Neutral</span>
          <span className="font-medium tabular-nums">{sentimentCounts.neutral}</span>
        </div>
        <div className="mt-2 flex justify-between text-sm">
          <span className="text-muted">Negative</span>
          <span className="font-medium tabular-nums text-rose-600">{sentimentCounts.negative}</span>
        </div>
      </Card>

      {/* By competitor breakdown */}
      <Card className="p-5">
        <CardHeader title="By Competitor" subtitle="Sentiment breakdown per competitor" />
        <div className="mt-4 space-y-4">
          {competitorSentiment.map((item) => (
            <div key={item.competitor.id} className="p-4 border-b border-line last:border-0">
              <div className="flex justify-between items-start mb-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{item.competitor.name}</span>
                  <Badge tone="default">{item.total} reviews</Badge>
                </div>
                <div className="flex gap-3 text-xs">
                  <span className="tabular-nums text-emerald-600">{item.positive} positive</span>
                  <span className="tabular-nums">{item.neutral} neutral</span>
                  <span className="tabular-nums text-rose-600">{item.negative} negative</span>
                </div>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-canvas">
                <div
                  className="h-full rounded-full bg-emerald-400"
                  style={{ width: `${item.total > 0 ? (item.positive / item.total) * 100 : 0}%` }}
                />
                <div
                  className="h-full rounded-full bg-slate-400"
                  style={{ width: `${item.total > 0 ? (item.neutral / item.total) * 100 : 0}%` }}
                />
                <div
                  className="h-full rounded-full bg-rose-400"
                  style={{ width: `${item.total > 0 ? (item.negative / item.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          ))}
          {competitorSentiment.length === 0 && (
            <p className="text-sm text-muted">No competitor sentiment data available.</p>
          )}
        </div>
      </Card>

      {/* Filters */}
      <Card className="p-5">
        <CardHeader title="Filters" subtitle="Narrow down the sentiment analysis" />
        <div className="mt-4 flex flex-wrap gap-4">
          {/* Competitor filter */}{' '}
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
          {/* Sentiment filter */}
          <select
            value={selectedSentiment}
            onChange={(e) =>
              setSelectedSentiment(e.target.value as 'all' | 'positive' | 'neutral' | 'negative')
            }
            className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface"
          >
            <option value="all">All Sentiments</option>
            <option value="positive">Positive</option>
            <option value="neutral">Neutral</option>
            <option value="negative">Negative</option>
          </select>
          {/* Clear filters */}
          <button
            onClick={() => {
              setSelectedCompetitor('all')
              setSelectedSentiment('all')
            }}
            className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
          >
            Clear Filters
          </button>
        </div>
      </Card>
    </div>
  )
}
