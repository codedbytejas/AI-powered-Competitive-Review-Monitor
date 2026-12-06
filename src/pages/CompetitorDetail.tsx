import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Card, CardHeader, StatCard } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { getCompetitor, getReviews } from '@/lib/api'
import { CompetitorRecord, ReviewRecord } from '@/lib/api'
import { useAuth } from '@/lib/auth'

type Sentiment = 'positive' | 'neutral' | 'negative'

interface CompetitorUI {
  id: string
  name: string
  category: string
  website: string
  color: string
  addedAt: string
}

function mapCompetitor(c: CompetitorRecord, color: string): CompetitorUI {
  return {
    id: c.id,
    name: c.name,
    category: c.product_name ?? c.description ?? 'General',
    website: c.website_url ?? '',
    color,
    addedAt: new Date(c.created_at).toISOString().slice(0, 10),
  }
}

export function CompetitorDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const [competitor, setCompetitor] = useState<CompetitorUI | null>(null)
  const [loading, setLoading] = useState(Boolean(id))
  const [reviewsList, setReviewsList] = useState<ReviewRecord[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    Promise.all([getCompetitor(id), getReviews(id).catch(() => [] as ReviewRecord[])])
      .then(([record, reviews]) => {
        if (!cancelled) {
          setCompetitor(mapCompetitor(record, '#6D5BD0'))
          setReviewsList(reviews)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Competitor not found')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) {
    return (
      <div className="space-y-6">
        <Link
          to="/competitors"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft size={14} /> Competitors
        </Link>
        <Card className="grid place-items-center p-12 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
          <p className="mt-3 text-sm text-muted">Loading competitor…</p>
        </Card>
      </div>
    )
  }

  if (error || !competitor) {
    return (
      <div className="space-y-6">
        <Link
          to="/competitors"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft size={14} /> Competitors
        </Link>
        <Card className="grid place-items-center p-12 text-center">
          <p className="font-medium">{error ?? 'Competitor not found'}</p>
          <Link to="/" className="mt-3 text-sm text-lavender hover:underline">
            Back to dashboard
          </Link>
        </Card>
      </div>
    )
  }

  const pct = (s: Sentiment) => {
    if (!reviewsList.length) return 0
    const count = reviewsList.filter((r) => {
      const analysis = r.analysis
      if (!analysis) return false
      if (s === 'positive') return analysis.sentiment === 'positive'
      if (s === 'negative') return analysis.sentiment === 'negative'
      return analysis.sentiment === 'neutral' || !analysis.sentiment
    }).length
    return Math.round((count / reviewsList.length) * 100)
  }

  return (
    <div className="space-y-6">
      <Link
        to="/competitors"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={14} /> Competitors
      </Link>
      <div className="flex items-center gap-3">
        <span
          className="grid h-12 w-12 place-items-center rounded-xl text-white font-semibold"
          style={{ background: competitor.color }}
        >
          {competitor.name.slice(0, 2).toUpperCase()}
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{competitor.name}</h1>
          <p className="text-sm text-muted">
            {competitor.category} · {competitor.website} · added {competitor.addedAt}
          </p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Reviews" value={String(reviewsList.length)} />
        <StatCard label="Positive" value={`${pct('positive')}%`} />
        <StatCard label="Neutral" value={`${pct('neutral')}%`} />
        <StatCard label="Negative" value={`${pct('negative')}%`} />
      </div>
      <Card>
        <CardHeader title="Recent reviews" subtitle="From connected review sources" />
        <ul className="divide-y divide-line">
          {reviewsList.slice(0, 20).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <span className="truncate">{r.review_text ?? r.external_review_id ?? r.id}</span>
              {r.analysis ? (
                <Badge tone={r.analysis.sentiment ?? 'default'}>
                  {r.analysis.sentiment ?? 'pending'}
                </Badge>
              ) : (
                <Badge tone="default">pending</Badge>
              )}
            </li>
          ))}
          {reviewsList.length === 0 && (
            <li className="px-5 py-4 text-sm text-muted">
              No reviews yet. Import or connect a review source to start collecting feedback.
            </li>
          )}
        </ul>
      </Card>
    </div>
  )
}

export function NotFoundBlock({ label }: { label: string }) {
  return (
    <Card className="grid place-items-center p-12 text-center">
      <p className="font-medium">{label}</p>
      <Link to="/" className="mt-3 text-sm text-lavender hover:underline">
        Back to dashboard
      </Link>
    </Card>
  )
}
