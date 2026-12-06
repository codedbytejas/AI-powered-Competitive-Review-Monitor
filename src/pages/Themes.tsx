import { getThemeClusters } from '@/lib/api'
import { ThemeClusterRecord } from '@/lib/api'
import { useState, useEffect, useMemo } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { SentimentBreakBar } from '@/components/charts/ThemesChart'
import { Link } from 'react-router-dom'
import { Calendar, Globe, Quote, Loader2 } from 'lucide-react'

export function Themes() {
  const clustersPromise = useMemo(() => getThemeClusters(), [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Theme Explorer</h1>
        <p className="text-sm text-muted">
          Explore evidence-based feedback themes across competitors
        </p>
      </div>
      <ClusterGrid clusters={clustersPromise} />
    </div>
  )
}

function ClusterGrid({ clusters }: { clusters: Promise<ThemeClusterRecord[]> }) {
  const [data, setData] = useState<ThemeClusterRecord[]>([])
  const [competitorNames, setCompetitorNames] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    clusters
      .then((rows) => {
        if (cancelled) return
        setData(rows)
        const names = new Map<string, string>()
        rows.forEach((cluster) => {
          if (cluster.competitor_id && !names.has(cluster.competitor_id)) {
            names.set(cluster.competitor_id, cluster.competitor_id)
          }
        })
        if (cancelled) return
        setCompetitorNames(names)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(String(err))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [clusters])

  if (loading) {
    return (
      <Card className="grid place-items-center p-16 text-centered">
        <Loader2 size={32} className="animate-spin text-lavender" />
        <p className="mt-3 text-sm text-muted">Loading themes…</p>
      </Card>
    )
  }

  if (error) {
    return (
      <Card className="grid place-items-center p-16 text-centered">
        <p className="font-medium text-neg">Failed to load themes</p>
        <p className="mt-1 text-sm text-muted">{error}</p>
      </Card>
    )
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
      {data.map((cluster) => (
        <Card
          key={cluster.id}
          className="p-5 hover:border-lavender transition-colors cursor-pointer"
        >
          <div className="space-y-4">
            {/* Header */}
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

            {/* Metrics */}
            <div className="grid gap-2 text-sm">
              <div className="flex justify-between text-muted">
                <span>Supporting reviews</span>
                <span className="font-medium tabular-nums">{cluster.frequency ?? 0}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Sentiment score</span>
                <span className="font-medium tabular-nums">
                  {cluster.sentiment_score !== null && cluster.sentiment_score !== undefined
                    ? cluster.sentiment_score.toFixed(2)
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between text-muted">
                <span>First observed</span>
                <span className="tabular-nums">
                  {cluster.first_observed_at
                    ? new Date(cluster.first_observed_at).toLocaleDateString()
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Latest observed</span>
                <span className="tabular-nums">
                  {cluster.latest_observed_at
                    ? new Date(cluster.latest_observed_at).toLocaleDateString()
                    : '—'}
                </span>
              </div>
            </div>

            {/* Sentiment distribution */}
            <div>
              <div className="flex justify-between text-xs text-muted mb-1">
                <span>Sentiment distribution</span>
                <span className="tabular-nums">
                  {cluster.sentiment_breakdown ? (
                    <>
                      <span className="text-emerald-600">
                        {cluster.sentiment_breakdown.positive ?? 0}
                      </span>
                      {' / '}
                      <span className="text-slate-600">
                        {cluster.sentiment_breakdown.neutral ?? 0}
                      </span>
                      {' / '}
                      <span className="text-rose-600">
                        {cluster.sentiment_breakdown.negative ?? 0}
                      </span>
                    </>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
              <SentimentBreakBar
                breakdown={cluster.sentiment_breakdown ?? { positive: 0, neutral: 0, negative: 0 }}
              />
            </div>

            {/* Competitor */}
            {cluster.competitor_id && (
              <div className="flex items-center gap-2 text-xs text-muted">
                <Globe size={12} />
                <Link to={`/competitors/${cluster.competitor_id}`} className="hover:text-ink">
                  {competitorNames.get(cluster.competitor_id) ?? 'Competitor'}
                </Link>
              </div>
            )}
          </div>
        </Card>
      ))}
      {data.length === 0 && (
        <Card className="grid place-items-center p-16 text-centered col-span-full">
          <Quote size={24} className="text-muted" />
          <p className="mt-4 font-medium">No evidence-based themes yet</p>
          <p className="mt-1 text-sm text-muted">
            Themes will appear here after review analysis runs.
          </p>
        </Card>
      )}
    </div>
  )
}
