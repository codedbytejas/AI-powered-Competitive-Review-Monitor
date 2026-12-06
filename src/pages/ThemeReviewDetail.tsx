import { useState, useEffect, useMemo } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { toast } from '@/components/ui/toast'
import { getThemes, getReviews, getReviewThemes, getCompetitors } from '@/lib/api'
import { ThemeRecord, ReviewRecord, ReviewThemeRecord } from '@/lib/api'
import { sanitizeHttpUrl } from '@/lib/utils'

export function ThemeReviewDetail() {
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null)
  const [themes, setThemes] = useState<ThemeRecord[]>([])
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [reviewThemes, setReviewThemes] = useState<ReviewThemeRecord[]>([])
  const [competitorNames, setCompetitorNames] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const fetchData = async () => {
      try {
        const [themesData, reviewsData, rtData, compsData] = await Promise.all([
          getThemes(),
          getReviews(),
          getReviewThemes(),
          getCompetitors(),
        ])
        if (!cancelled) {
          setThemes(themesData)
          setReviews(reviewsData)
          setReviewThemes(rtData)
          setCompetitorNames(Object.fromEntries(compsData.map((c) => [c.id, c.name])))
        }
      } catch (err: any) {
        toast(err?.message ?? 'Failed to load theme review detail.', 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [])

  const linkedThemes = useMemo(() => {
    if (!selectedReviewId) return []
    return reviewThemes
      .filter((rt) => rt.review_id === selectedReviewId)
      .map((rt) => themes.find((t) => t.id === rt.theme_id))
      .filter(Boolean) as ThemeRecord[]
  }, [selectedReviewId, reviewThemes, themes])

  const selectedReview = useMemo(() => {
    if (!selectedReviewId) return null
    return reviews.find((r) => r.id === selectedReviewId) ?? null
  }, [selectedReviewId, reviews])

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Theme Review Detail</h1>
          <p className="text-sm text-muted">Reviews linked to themes</p>
        </div>
        <Card className="grid place-items-center p-12 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
          <p className="mt-3 text-sm text-muted">Loading theme review detail…</p>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Link
        to="/theme-explorer"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={14} className="inline mr-1.5" /> Theme Explorer
      </Link>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Theme Review Detail</h1>
        <p className="text-sm text-muted">Reviews linked to themes</p>
      </div>

      <Card className="p-5">
        <CardHeader title="Select Review" subtitle="Choose a review to see all linked themes" />
        <div className="mt-4 space-y-2">
          {reviews.map((review) => (
            <button
              key={review.id}
              onClick={() => setSelectedReviewId(review.id)}
              className={`w-full rounded-xl border p-4 text-left ${selectedReviewId === review.id ? 'border-lavender bg-lavender-soft' : 'border-line bg-surface hover:bg-canvas'}`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold truncate">
                    {review.review_text ?? review.external_review_id ?? review.id}
                  </div>
                  <div className="text-sm text-muted">
                    {review.competitor_id ? (
                      <span className="font-medium">
                        {competitorNames[review.competitor_id] ?? 'Competitor'}
                      </span>
                    ) : (
                      <span className="text-muted">Unknown competitor</span>
                    )}
                    {' · '}
                    {review.source?.source_name ?? 'Direct import'}
                    {review.review_date && ` · ${review.review_date}`}
                  </div>
                </div>
                <Badge
                  tone={
                    (review.analysis?.sentiment ?? 'neutral') === 'positive'
                      ? 'positive'
                      : (review.analysis?.sentiment ?? 'neutral') === 'negative'
                        ? 'negative'
                        : 'neutral'
                  }
                >
                  {review.analysis?.sentiment ?? 'neutral'}
                </Badge>
              </div>
            </button>
          ))}
        </div>
      </Card>

      {selectedReview && (
        <Card className="p-5">
          <CardHeader title="Review Detail" subtitle="Full review with all linked themes" />
          <div className="mt-4">
            <div className="p-4 rounded-xl border border-line bg-surface">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-lg">
                      {selectedReview.review_text ?? 'No review text'}
                    </span>
                    <Badge
                      tone={
                        (selectedReview.analysis?.sentiment ?? 'neutral') === 'positive'
                          ? 'positive'
                          : (selectedReview.analysis?.sentiment ?? 'neutral') === 'negative'
                            ? 'negative'
                            : 'neutral'
                      }
                    >
                      {selectedReview.analysis?.sentiment ?? 'neutral'}
                    </Badge>
                  </div>
                  <div className="mt-2 flex gap-4 text-sm text-muted">
                    {selectedReview.competitor_id ? (
                      <span className="font-medium">
                        {competitorNames[selectedReview.competitor_id] ?? 'Competitor'}
                      </span>
                    ) : (
                      <span className="text-muted">Unknown competitor</span>
                    )}
                    <span>{selectedReview.source?.source_name ?? 'Direct import'}</span>
                    {selectedReview.review_date && <span>{selectedReview.review_date}</span>}
                  </div>
                  {selectedReview.rating !== null && (
                    <div className="mt-2 text-sm">
                      <span className="text-muted">Rating: </span>
                      <span className="font-semibold">
                        {'★'.repeat(Math.max(0, Math.min(5, Math.round(selectedReview.rating))))}
                      </span>
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted">Review ID</div>
                  <div className="text-sm font-mono text-muted">{selectedReview.id}</div>
                </div>
              </div>
              {sanitizeHttpUrl(selectedReview.source?.source_url) && (
                <a
                  href={sanitizeHttpUrl(selectedReview.source?.source_url)!}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center text-sm text-lavender hover:underline"
                >
                  View on {selectedReview.source?.source_name} ↗
                </a>
              )}
            </div>

            <div className="mt-4">
              <div className="text-sm font-medium">Linked Themes ({linkedThemes.length})</div>
              {linkedThemes.length === 0 ? (
                <div className="mt-2 p-4 text-center text-sm text-muted border border-line rounded-xl bg-surface">
                  No themes linked to this review yet.
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  {linkedThemes.map((theme) => (
                    <div
                      key={theme.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-line bg-surface"
                    >
                      <div className="flex-1">
                        <div className="font-semibold">{theme.theme_name}</div>
                        <div className="text-sm text-muted">
                          {theme.description ?? 'No description'}
                        </div>
                        {theme.origin && (
                          <Badge tone="default" className="mt-1">
                            {theme.origin}
                          </Badge>
                        )}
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
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {!selectedReview && (
        <Card className="grid place-items-center p-12 text-center">
          <p className="font-medium">Select a review to see its themes</p>
          <p className="mt-1 text-sm text-muted">
            Choose a review from the list above to view all themes linked to it.
          </p>
        </Card>
      )}
    </div>
  )
}
