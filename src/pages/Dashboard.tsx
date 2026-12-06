import { useEffect, useState, useMemo } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Card, CardHeader, StatCard } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { SentimentTrendChart, CompetitorComparisonChart } from '@/components/charts/Charts'
import { getCompetitors, getReviews, type CompetitorRecord, type ReviewRecord } from '@/lib/api'
import { computeDashboardMetrics, type DashboardDateRange } from '@/lib/dashboard'
import { useAuth } from '@/lib/auth'
import { seedShowcaseWorkspace } from '@/lib/showcase'
import { getErrorMessage } from '@/lib/utils'
import {
  MessageSquareText,
  Building2,
  ThumbsUp,
  ThumbsDown,
  Minus,
  TrendingUp,
  Activity,
  Upload,
  Sparkles,
  AlertTriangle,
} from 'lucide-react'

export function Dashboard() {
  const { user } = useAuth()
  const outlet = useOutletContext<{ range?: DashboardDateRange } | undefined>()
  const range: DashboardDateRange = outlet?.range ?? 'Last 30 days'

  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([])
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [competitorFilter, setCompetitorFilter] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)

  const loadDashboard = async (isCancelled = () => false) => {
    setLoadError(null)
    try {
      const [comps, revs] = await Promise.all([getCompetitors(), getReviews(undefined, 2000)])
      if (!isCancelled()) {
        setCompetitors(comps)
        setReviews(revs)
      }
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to load dashboard data.')
      if (!isCancelled()) {
        setLoadError(msg)
        toast(msg, 'error')
      }
    } finally {
      if (!isCancelled()) setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([getCompetitors(), getReviews(undefined, 2000)])
      .then(([comps, revs]) => {
        if (!cancelled) {
          setCompetitors(comps)
          setReviews(revs)
          setLoadError(null)
        }
      })
      .catch((err: unknown) => {
        const msg = getErrorMessage(err, 'Failed to load dashboard data.')
        if (!cancelled) {
          setLoadError(msg)
          toast(msg, 'error')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleLoadShowcase = async () => {
    if (!user?.id) return
    setSeeding(true)
    try {
      const res = await seedShowcaseWorkspace(user.id)
      toast(
        `Showcase loaded: ${res.competitorsAdded} competitors, ${res.reviewsImported} reviews imported, ${res.reviewsAnalyzed} analyzed.`,
        'success',
      )
      await loadDashboard()
    } catch (err: unknown) {
      toast(getErrorMessage(err, 'Failed to seed showcase data.'), 'error')
    } finally {
      setSeeding(false)
    }
  }

  const metrics = useMemo(
    () => computeDashboardMetrics(competitors, reviews, range, competitorFilter),
    [competitors, reviews, range, competitorFilter],
  )

  const competitorsForChart = useMemo(() => {
    const active =
      competitorFilter === 'all'
        ? competitors
        : competitors.filter((c) => c.id === competitorFilter)
    return active.map((c) => ({ id: c.id, name: c.name, color: '#7c6cd9' }))
  }, [competitors, competitorFilter])

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted">Loading competitor feedback overview…</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted">Competitive feedback overview · {range}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={competitorFilter}
            onChange={(e) => setCompetitorFilter(e.target.value)}
            aria-label="Filter dashboard by competitor"
            className="h-9 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
          >
            <option value="all">All competitors ({competitors.length})</option>
            {competitors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Link
            to="/import"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink/85"
          >
            <Upload size={14} /> Import CSV
          </Link>
        </div>
      </div>

      {loadError && (
        <Card className="border-amber-300 bg-amber-50/70 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-700" />
            <div className="space-y-1.5 text-sm text-amber-950">
              <p className="font-semibold">Database setup required ({loadError})</p>
              <p className="text-xs leading-relaxed text-amber-900">
                If you connected a new Supabase project, open{' '}
                <strong>Supabase Dashboard → SQL Editor</strong>, paste and run{' '}
                <code className="rounded bg-amber-100 px-1">supabase/schema.sql</code> to create all
                tables and RLS policies, then click Retry.
              </p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true)
                  loadDashboard()
                }}
                className="mt-1 inline-flex h-8 items-center rounded-lg bg-amber-900 px-3 text-xs font-medium text-white hover:bg-amber-800"
              >
                Retry connection
              </button>
            </div>
          </div>
        </Card>
      )}

      {competitors.length === 0 && reviews.length === 0 ? (
        <Card className="grid place-items-center p-12 text-center">
          <Building2 size={28} className="text-lavender" />
          <p className="mt-3 text-base font-semibold">No competitors or reviews yet</p>
          <p className="mt-1 max-w-md text-sm text-muted">
            Load the 32-review multi-week Case Study #170 showcase dataset in one click, or add
            competitors and import your own CSV.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handleLoadShowcase}
              disabled={seeding || Boolean(loadError)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lavender px-4 text-sm font-medium text-white hover:bg-lavender/90 disabled:opacity-50"
            >
              <Sparkles size={14} />
              {seeding ? 'Loading showcase…' : 'Load Showcase Dataset (32 reviews)'}
            </button>
            <Link
              to="/competitors"
              className="inline-flex h-9 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium hover:bg-canvas"
            >
              Add competitor
            </Link>
            <Link
              to="/import"
              className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85"
            >
              Import reviews (CSV)
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Reviews in window"
              value={metrics.totalReviews.toLocaleString()}
              hint={`${metrics.analyzedReviews} analyzed · ${metrics.avgRating != null ? `avg ${metrics.avgRating}/5★` : 'no ratings'}`}
              icon={<MessageSquareText size={18} />}
            />
            <StatCard
              label="Competitors monitored"
              value={String(competitorFilter === 'all' ? competitors.length : 1)}
              hint={`${competitors.length} total in workspace`}
              icon={<Building2 size={18} />}
            />
            <StatCard
              label="Positive"
              value={`${metrics.positivePct}%`}
              hint={`${metrics.positiveCount} of ${metrics.analyzedReviews} analyzed`}
              icon={<ThumbsUp size={18} />}
            />
            <StatCard
              label="Negative"
              value={`${metrics.negativePct}%`}
              hint={`${metrics.negativeCount} negative · ${metrics.neutralCount} neutral`}
              icon={<ThumbsDown size={18} />}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Review sentiment trend"
                subtitle="Share of analyzed reviews by sentiment, per week"
              />
              <div className="p-5">
                <SentimentTrendChart data={metrics.sentimentTrend} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Recent review activity" />
              <ul className="divide-y divide-line">
                {metrics.activity.length === 0 ? (
                  <li className="px-5 py-4 text-sm text-muted">
                    No reviews in this date range. Try expanding the range or importing reviews.
                  </li>
                ) : (
                  metrics.activity.map((a) => (
                    <li key={a.id} className="flex gap-3 px-5 py-3.5">
                      <Activity size={15} className="mt-0.5 shrink-0 text-lavender" />
                      <div className="min-w-0">
                        <p className="text-sm">{a.text}</p>
                        <p className="text-xs text-muted">{a.time}</p>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Competitor comparison"
              subtitle="Positive sentiment share and scaled average rating"
              action={
                <Link
                  to="/comparison"
                  className="text-sm font-medium text-lavender hover:underline"
                >
                  Open comparison
                </Link>
              }
            />
            <div className="p-5">
              <CompetitorComparisonChart
                competitors={competitorsForChart}
                reviews={metrics.filteredReviews}
              />
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Most common complaints" subtitle="Ranked by extracted mentions" />
              <ul className="divide-y divide-line">
                {metrics.complaints.length === 0 ? (
                  <li className="px-5 py-4 text-sm text-muted">
                    No complaints extracted yet. Analyze reviews on the Reviews page to surface
                    themes.
                  </li>
                ) : (
                  metrics.complaints.map((t, i) => (
                    <li key={t.id} className="flex items-center gap-4 px-5 py-3">
                      <span className="w-5 text-xs font-semibold text-muted">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{t.name}</p>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-canvas">
                          <div
                            className="h-full rounded-full bg-rose-400"
                            style={{ width: `${t.pct}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-sm tabular-nums text-muted">{t.count}</span>
                    </li>
                  ))
                )}
              </ul>
            </Card>
            <Card>
              <CardHeader
                title="Trending feature requests & strengths"
                subtitle="Ranked by extracted mentions"
              />
              <ul className="divide-y divide-line">
                {metrics.requestsAndStrengths.length === 0 ? (
                  <li className="px-5 py-4 text-sm text-muted">
                    No requests or strengths extracted yet.
                  </li>
                ) : (
                  metrics.requestsAndStrengths.map((t) => (
                    <li key={t.id} className="flex items-center gap-4 px-5 py-3">
                      {t.kind === 'strength' ? (
                        <TrendingUp size={16} className="shrink-0 text-pos" />
                      ) : (
                        <Minus size={16} className="shrink-0 text-blue" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{t.name}</p>
                        <p className="truncate text-xs text-muted">{t.description}</p>
                      </div>
                      <Badge tone={t.kind === 'strength' ? 'positive' : 'blue'}>
                        {t.kind === 'strength' ? 'strength' : 'request'}
                      </Badge>
                    </li>
                  ))
                )}
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
