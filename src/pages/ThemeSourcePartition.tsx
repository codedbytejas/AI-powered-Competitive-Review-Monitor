import { useState, useEffect, useMemo } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { getThemes, getReviews } from '@/lib/api'
import { ThemeRecord, ReviewRecord } from '@/lib/api'

type SentimentFilter = 'all' | 'positive' | 'neutral' | 'negative'
type CategoryFilter = 'all' | 'complaint' | 'strength' | 'feature_request'

export function ThemeSourcePartition() {
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null)
  const [sentimentFilter, setSentimentFilter] = useState<SentimentFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [themes, setThemes] = useState<ThemeRecord[]>([])
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const fetchData = async () => {
      try {
        const [themesData, reviewsData] = await Promise.all([getThemes(), getReviews()])
        if (!cancelled) {
          setThemes(themesData)
          setReviews(reviewsData)
        }
      } catch (err: any) {
        toast(err?.message ?? 'Failed to load theme source partition.', 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [])

  const filteredThemes = useMemo(() => {
    return themes.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false
      return true
    })
  }, [themes, categoryFilter])

  const partition = useMemo(() => {
    if (!selectedThemeId) return []
    const linkedReviews = reviews.filter((r) => r.analysis)
    const sourceMap = new Map<
      string,
      {
        source: string
        count: number
        positive: number
        negative: number
        neutral: number
        avgSentiment: number
      }
    >()
    linkedReviews.forEach((review) => {
      const sourceName = review.source?.source_name ?? 'Direct import'
      const existing = sourceMap.get(sourceName)
      const sentiment = review.analysis?.sentiment ?? 'neutral'
      const sentimentScore = review.analysis?.sentiment_score ?? 0
      if (existing) {
        existing.count++
        if (sentiment === 'positive') existing.positive++
        else if (sentiment === 'negative') existing.negative++
        else if (sentiment === 'neutral') existing.neutral++
        existing.avgSentiment =
          (existing.avgSentiment * (existing.count - 1) + sentimentScore) / existing.count
      } else {
        sourceMap.set(sourceName, {
          source: sourceName,
          count: 1,
          positive: sentiment === 'positive' ? 1 : 0,
          negative: sentiment === 'negative' ? 1 : 0,
          neutral: sentiment === 'neutral' ? 1 : 0,
          avgSentiment: sentimentScore,
        })
      }
    })
    return Array.from(sourceMap.values()).sort((a, b) => b.count - a.count)
  }, [selectedThemeId, reviews])

  const getFilteredPartition = () => {
    if (!selectedThemeId) return []
    if (sentimentFilter === 'all') return partition
    return partition
      .map((source) => ({
        ...source,
        count:
          sentimentFilter === 'positive'
            ? source.positive
            : sentimentFilter === 'negative'
              ? source.negative
              : source.neutral,
      }))
      .filter((source) => source.count > 0)
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Theme Source Partition</h1>
          <p className="text-sm text-muted">Review sources contributing to themes</p>
        </div>
        <Card className="grid place-items-center p-12 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
          <p className="mt-3 text-sm text-muted">Loading theme source partition…</p>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Theme Source Partition</h1>
        <p className="text-sm text-muted">Review sources contributing to themes</p>
      </div>

      <Card className="p-5">
        <CardHeader title="Filters" subtitle="Refine the theme source partition view" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">Theme Category</label>
            <div className="flex gap-2">
              {(['all', 'complaint', 'strength', 'feature_request'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setCategoryFilter(k)}
                  className={`h-9 rounded-xl px-3.5 text-sm capitalize ${categoryFilter === k ? 'bg-ink text-white' : 'border border-line bg-surface text-muted hover:text-ink'}`}
                >
                  {k.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">Sentiment</label>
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
        </div>
      </Card>

      <Card className="p-5">
        <CardHeader title="Select Theme" subtitle="Choose a theme to see its source partition" />
        <div className="mt-4 space-y-2">
          {filteredThemes.map((theme) => (
            <button
              key={theme.id}
              onClick={() => setSelectedThemeId(theme.id)}
              className={`w-full rounded-xl border p-4 text-left ${selectedThemeId === theme.id ? 'border-lavender bg-lavender-soft' : 'border-line bg-surface hover:bg-canvas'}`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold">{theme.theme_name}</div>
                  <div className="text-sm text-muted">{theme.description ?? 'No description'}</div>
                </div>
                <Badge
                  tone={
                    theme.category === 'strength'
                      ? 'positive'
                      : theme.category === 'feature_request'
                        ? 'blue'
                        : 'negative'
                  }
                >
                  {theme.category ?? 'complaint'}
                </Badge>
                {theme.origin && <Badge tone="default">{theme.origin}</Badge>}
              </div>
            </button>
          ))}
        </div>
      </Card>

      {selectedThemeId && (
        <Card className="p-5">
          <CardHeader
            title="Source Partition"
            subtitle={`Review sources for "${themes.find((t) => t.id === selectedThemeId)?.theme_name}"`}
          />
          <div className="mt-4 space-y-4">
            {getFilteredPartition().map((source) => {
              const total = source.count
              const positiveWidth = total > 0 ? (source.positive / total) * 100 : 0
              const negativeWidth = total > 0 ? (source.negative / total) * 100 : 0
              const neutralWidth = total > 0 ? (source.neutral / total) * 100 : 0
              return (
                <div key={source.source} className="p-4 rounded-xl border border-line bg-surface">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-lg font-semibold">{source.source}</span>
                      <span className="text-sm text-muted">{source.count} reviews</span>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-muted">Avg sentiment</div>
                      <div className="text-sm font-semibold tabular-nums">
                        {source.avgSentiment.toFixed(2)}
                      </div>
                      <div className="text-xs text-muted mt-1">
                        {source.positive} pos · {source.negative} neg · {source.neutral} neu
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-emerald-400"
                      style={{ width: `${positiveWidth}%` }}
                    />
                    <div
                      className="h-full rounded-full bg-slate-400"
                      style={{ width: `${neutralWidth}%` }}
                    />
                    <div
                      className="h-full rounded-full bg-rose-400"
                      style={{ width: `${negativeWidth}%` }}
                    />
                  </div>
                  <div className="mt-2 flex justify-between text-xs text-muted">
                    <span>{positiveWidth.toFixed(0)}% positive</span>
                    <span>{neutralWidth.toFixed(0)}% neutral</span>
                    <span>{negativeWidth.toFixed(0)}% negative</span>
                  </div>
                </div>
              )
            })}
          </div>
          {getFilteredPartition().length === 0 && (
            <div className="mt-4 p-4 text-center text-sm text-muted">
              No sources found matching your filters.
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
