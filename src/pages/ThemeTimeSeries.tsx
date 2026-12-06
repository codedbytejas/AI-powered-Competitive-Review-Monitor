import { useState, useEffect, useMemo } from 'react'
import { Card, CardHeader, StatCard } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { getThemes, getReviews, getReviewThemes } from '@/lib/api'
import { ThemeRecord, ReviewRecord, ReviewThemeRecord } from '@/lib/api'

type DateRange = '7d' | '30d' | '90d' | 'all'
type CategoryFilter = 'all' | 'complaint' | 'strength' | 'feature_request'

export function ThemeTimeSeries() {
  const [dateRange, setDateRange] = useState<DateRange>('30d')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null)
  const [themes, setThemes] = useState<ThemeRecord[]>([])
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [reviewThemes, setReviewThemes] = useState<ReviewThemeRecord[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const fetchData = async () => {
      try {
        const [themesData, reviewsData, rtData] = await Promise.all([
          getThemes(),
          getReviews(),
          getReviewThemes(),
        ])
        if (!cancelled) {
          setThemes(themesData)
          setReviews(reviewsData)
          setReviewThemes(rtData)
        }
      } catch (err: any) {
        toast(err?.message ?? 'Failed to load theme time series.', 'error')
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

  const filteredReviews = useMemo(() => {
    const now = new Date()
    const cutoff = new Date()
    switch (dateRange) {
      case '7d':
        cutoff.setDate(now.getDate() - 7)
        break
      case '30d':
        cutoff.setDate(now.getDate() - 30)
        break
      case '90d':
        cutoff.setDate(now.getDate() - 90)
        break
      case 'all':
      default:
        return reviews.filter((r) => r.analysis)
    }
    return reviews.filter((r) => {
      if (!r.review_date || !r.analysis) return false
      const reviewDate = new Date(r.review_date)
      return reviewDate >= cutoff
    })
  }, [reviews, dateRange])

  const themeTimeSeries = useMemo(() => {
    if (!selectedThemeId) return []
    const linkedReviewIds = reviewThemes
      .filter((rt) => rt.theme_id === selectedThemeId)
      .map((rt) => rt.review_id)
    const linkedReviews = filteredReviews.filter((r) => linkedReviewIds.includes(r.id))
    const groupedByDate = new Map<
      string,
      { date: string; positive: number; neutral: number; negative: number; total: number }
    >()
    linkedReviews.forEach((review) => {
      const date = review.review_date ?? 'unknown'
      const existing = groupedByDate.get(date)
      const sentiment = review.analysis?.sentiment ?? 'neutral'
      if (existing) {
        existing.total++
        if (sentiment === 'positive') existing.positive++
        else if (sentiment === 'neutral') existing.neutral++
        else if (sentiment === 'negative') existing.negative++
      } else {
        groupedByDate.set(date, {
          date,
          positive: sentiment === 'positive' ? 1 : 0,
          neutral: sentiment === 'neutral' ? 1 : 0,
          negative: sentiment === 'negative' ? 1 : 0,
          total: 1,
        })
      }
    })
    return Array.from(groupedByDate.values()).sort((a, b) => a.date.localeCompare(b.date))
  }, [selectedThemeId, filteredReviews, reviewThemes])

  const themeTrend = useMemo(() => {
    if (!selectedThemeId) return { increasing: false, decreasing: false, change: 0 }
    const linkedReviewIds = reviewThemes
      .filter((rt) => rt.theme_id === selectedThemeId)
      .map((rt) => rt.review_id)
    const linkedReviews = filteredReviews.filter((r) => linkedReviewIds.includes(r.id))
    if (linkedReviews.length < 2) return { increasing: false, decreasing: false, change: 0 }
    const sortedReviews = linkedReviews.sort((a, b) =>
      (a.review_date ?? '').localeCompare(b.review_date ?? ''),
    )
    const midpointIndex = Math.floor(sortedReviews.length / 2)
    const firstHalf = midpointIndex
    const secondHalf = linkedReviews.length - midpointIndex
    const change = secondHalf - firstHalf
    return {
      increasing: change > 0,
      decreasing: change < 0,
      change,
    }
  }, [selectedThemeId, filteredReviews, reviewThemes])

  const getThemeOverallSentiment = (themeId: string) => {
    const linkedReviewIds = reviewThemes
      .filter((rt) => rt.theme_id === themeId)
      .map((rt) => rt.review_id)
    const linkedReviews = reviews.filter((r) => linkedReviewIds.includes(r.id) && r.analysis)
    if (linkedReviews.length === 0) return { positive: 0, neutral: 0, negative: 0, total: 0 }
    const positive = linkedReviews.filter((r) => r.analysis?.sentiment === 'positive').length
    const neutral = linkedReviews.filter((r) => r.analysis?.sentiment === 'neutral').length
    const negative = linkedReviews.filter((r) => r.analysis?.sentiment === 'negative').length
    return { positive, neutral, negative, total: linkedReviews.length }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Theme Time Series</h1>
          <p className="text-sm text-muted">Theme trends over time</p>
        </div>
        <Card className="grid place-items-center p-12 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
          <p className="mt-3 text-sm text-muted">Loading theme time series…</p>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Theme Time Series</h1>
        <p className="text-sm text-muted">Theme trends over time</p>
      </div>

      <Card className="p-5">
        <CardHeader title="Date Range" subtitle="Select the time period to analyze" />
        <div className="mt-4">
          <div className="flex gap-2">
            {(['7d', '30d', '90d', 'all'] as const).map((range) => (
              <button
                key={range}
                onClick={() => setDateRange(range)}
                className={`h-9 rounded-xl px-3.5 text-sm capitalize ${dateRange === range ? 'bg-ink text-white' : 'border border-line bg-surface text-muted hover:text-ink'}`}
              >
                {range === 'all' ? 'All time' : `Last ${range}`}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <CardHeader title="Filters" subtitle="Refine the theme time series view" />
        <div className="mt-4">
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
      </Card>

      <Card className="p-5">
        <CardHeader title="Select Theme" subtitle="Choose a theme to see its time series" />
        <div className="mt-4 space-y-2">
          {filteredThemes.map((theme) => {
            const overall = getThemeOverallSentiment(theme.id)
            return (
              <button
                key={theme.id}
                onClick={() => setSelectedThemeId(theme.id)}
                className={`w-full rounded-xl border p-4 text-left ${selectedThemeId === theme.id ? 'border-lavender bg-lavender-soft' : 'border-line bg-surface hover:bg-canvas'}`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{theme.theme_name}</div>
                    <div className="text-sm text-muted">
                      {theme.description ?? 'No description'}
                      {overall.total > 0 && (
                        <span className="ml-2 text-xs">
                          ({overall.positive} pos · {overall.neutral} neu · {overall.negative} neg)
                        </span>
                      )}
                    </div>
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
            )
          })}
        </div>
      </Card>

      {selectedThemeId && (
        <Card className="p-5">
          <CardHeader
            title="Theme Time Series"
            subtitle={`Trends for "${themes.find((t) => t.id === selectedThemeId)?.theme_name}"`}
          />
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Theme Trend</div>
                <div className="text-xs text-muted">
                  {themeTrend.increasing
                    ? 'Increasing'
                    : themeTrend.decreasing
                      ? 'Decreasing'
                      : 'Stable'}
                  ({themeTrend.change > 0 ? '+' : ''}
                  {themeTrend.change} reviews)
                  {themeTrend.change === 0 && 'Insufficient data for trend analysis'}
                </div>
              </div>
              <StatCard
                label="Total Reviews"
                value={String(themeTimeSeries.reduce((sum, d) => sum + d.total, 0))}
                hint={`${dateRange === 'all' ? 'All time' : `Last ${dateRange}`}`}
              />
            </div>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Positive</th>
                    <th className="px-4 py-3 font-medium">Neutral</th>
                    <th className="px-4 py-3 font-medium">Negative</th>
                    <th className="px-4 py-3 font-medium">Total</th>
                    <th className="px-4 py-3 font-medium">Trend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {themeTimeSeries.map((day) => {
                    const prevDay = themeTimeSeries.find((d) => d.date < day.date)
                    const trend = prevDay
                      ? day.total > prevDay.total
                        ? '↑'
                        : day.total < prevDay.total
                          ? '↓'
                          : '→'
                      : '—'
                    const trendColor =
                      trend === '↑'
                        ? 'text-pos'
                        : trend === '↓'
                          ? 'text-neg'
                          : trend === '→'
                            ? 'text-muted'
                            : 'text-muted'
                    return (
                      <tr key={day.date}>
                        <td className="px-4 py-3 font-medium">{day.date}</td>
                        <td className="px-4 py-3 text-pos tabular-nums">{day.positive}</td>
                        <td className="px-4 py-3 text-muted tabular-nums">{day.neutral}</td>
                        <td className="px-4 py-3 text-neg tabular-nums">{day.negative}</td>
                        <td className="px-4 py-3 tabular-nums">{day.total}</td>
                        <td className={`px-4 py-3 text-sm ${trendColor}`}>{trend}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {themeTimeSeries.length === 0 && (
              <div className="mt-4 p-4 text-center text-sm text-muted">
                No data available for this theme in the selected date range.
              </div>
            )}
          </div>
        </Card>
      )}

      {!selectedThemeId && (
        <Card className="grid place-items-center p-12 text-center">
          <p className="font-medium">Select a theme to see its time series</p>
          <p className="mt-1 text-sm text-muted">
            Choose a theme from the list above to view its frequency and sentiment trends over time.
          </p>
        </Card>
      )}
    </div>
  )
}
