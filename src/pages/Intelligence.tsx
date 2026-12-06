import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { getCompetitors, getReviews, type ReviewRecord } from '@/lib/api'
import { extractBucketEntries } from '@/lib/ai'
import { sanitizeHttpUrl } from '@/lib/utils'

const types = [
  { key: 'all', label: 'All' },
  { key: 'strength', label: 'Strengths' },
  { key: 'complaint', label: 'Complaints' },
  { key: 'feature_request', label: 'Feature requests' },
] as const

interface EvidenceQuote {
  reviewId: string
  quote: string
  date: string | null
  sourceUrl: string | null
}

interface Insight {
  id: string
  type: 'strength' | 'complaint' | 'feature_request'
  competitorId: string
  competitorName: string
  themeName: string
  statement: string
  confidence: number
  evidence: EvidenceQuote[]
}

export function Intelligence() {
  const [type, setType] = useState<(typeof types)[number]['key']>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [insights, setInsights] = useState<Insight[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const build = async () => {
      try {
        const [comps, reviews] = await Promise.all([getCompetitors(), getReviews(undefined, 2000)])
        const compNames = new Map(comps.map((c) => [c.id, c.name]))
        const grouped = new Map<
          string,
          {
            type: Insight['type']
            competitorId: string
            themeName: string
            confidences: number[]
            evidence: EvidenceQuote[]
          }
        >()

        for (const r of reviews) {
          const analysis = r.analysis
          if (!analysis) continue
          const pairs: Array<[Insight['type'], Record<string, unknown> | null | undefined]> = [
            ['strength', analysis.strengths],
            ['complaint', analysis.complaints],
            ['feature_request', analysis.feature_requests],
          ]
          for (const [kind, bucket] of pairs) {
            for (const entry of extractBucketEntries(bucket)) {
              const key = `${r.competitor_id}::${kind}::${entry.name.toLowerCase()}`
              const existing = grouped.get(key) ?? {
                type: kind,
                competitorId: r.competitor_id,
                themeName: entry.name,
                confidences: [],
                evidence: [],
              }
              existing.confidences.push(analysis.confidence_score ?? 0.6)
              existing.evidence.push({
                reviewId: r.id,
                quote: entry.evidence ?? r.review_text ?? '',
                date: r.review_date,
                sourceUrl: sanitizeHttpUrl(r.source_url ?? r.source?.source_url),
              })
              grouped.set(key, existing)
            }
          }
        }

        const derived: Insight[] = Array.from(grouped.entries()).map(([key, g]) => {
          const compName = compNames.get(g.competitorId) ?? 'Competitor'
          const avgConf = g.confidences.reduce((s, v) => s + v, 0) / g.confidences.length
          const supportBoost = Math.min(0.15, (g.evidence.length - 1) * 0.05)
          const confidence = Math.min(0.98, Math.round((avgConf + supportBoost) * 100) / 100)
          const count = g.evidence.length
          const statement =
            g.type === 'strength'
              ? `${compName}: "${g.themeName}" cited as a strength across ${count} review${count === 1 ? '' : 's'}.`
              : g.type === 'complaint'
                ? `${compName}: "${g.themeName}" reported as a complaint across ${count} review${count === 1 ? '' : 's'}.`
                : `${compName}: Users requested "${g.themeName}" in ${count} review${count === 1 ? '' : 's'}.`
          return {
            id: key,
            type: g.type,
            competitorId: g.competitorId,
            competitorName: compName,
            themeName: g.themeName,
            statement,
            confidence,
            evidence: g.evidence,
          }
        })

        derived.sort((a, b) => b.evidence.length - a.evidence.length || b.confidence - a.confidence)
        if (!cancelled) setInsights(derived)
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    build()
    return () => {
      cancelled = true
    }
  }, [])

  const list = insights.filter((i) => type === 'all' || i.type === type)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">AI Intelligence</h1>
        <p className="text-sm text-muted">
          Evidence-backed strengths, complaints, and feature requests traced directly to analyzed
          reviews
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {types.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className={`h-9 rounded-xl px-3.5 text-sm transition-colors ${
              type === t.key
                ? 'bg-ink text-white'
                : 'border border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="grid place-items-center p-12 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
            <p className="mt-3 text-sm text-muted">Loading AI insights…</p>
          </Card>
        </div>
      ) : list.length === 0 ? (
        <Card className="grid place-items-center p-12 text-center">
          <p className="font-medium">No AI insights yet</p>
          <p className="mt-1 text-sm text-muted">
            Analyze reviews on the Reviews page to generate evidence-backed insights.
          </p>
          <Link to="/reviews" className="mt-4 text-sm font-medium text-lavender hover:underline">
            Go to Reviews
          </Link>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {list.map((i) => {
            const isOpen = open === i.id
            return (
              <Card key={i.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        i.type === 'strength'
                          ? 'positive'
                          : i.type === 'complaint'
                            ? 'negative'
                            : 'blue'
                      }
                    >
                      {i.type.replace('_', ' ')}
                    </Badge>
                    <Badge tone="default">{i.competitorName}</Badge>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted">Confidence</div>
                    <div className="text-sm font-semibold tabular-nums">
                      {Math.round(i.confidence * 100)}%
                    </div>
                  </div>
                </div>
                <p className="mt-3 font-medium">{i.statement}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-canvas">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-lavender to-blue"
                    style={{ width: `${i.confidence * 100}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : i.id)}
                  className="mt-4 text-sm font-medium text-lavender hover:underline"
                >
                  {isOpen ? 'Hide' : 'Show'} supporting evidence ({i.evidence.length})
                </button>
                {isOpen && (
                  <ul className="mt-3 space-y-2">
                    {i.evidence.slice(0, 5).map((ev) => (
                      <li
                        key={ev.reviewId}
                        className="rounded-xl bg-canvas px-3.5 py-2.5 text-sm text-ink/85"
                      >
                        <p>“{ev.quote}”</p>
                        <div className="mt-1 flex items-center gap-3 text-xs text-muted">
                          <span>{ev.date ?? 'Undated'}</span>
                          <span>ID: {ev.reviewId.slice(0, 8)}</span>
                          {ev.sourceUrl && (
                            <a
                              href={ev.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-lavender hover:underline"
                            >
                              Source <ExternalLink size={10} />
                            </a>
                          )}
                        </div>
                      </li>
                    ))}
                    {i.evidence.length > 5 && (
                      <li className="px-3 text-xs text-muted">
                        +{i.evidence.length - 5} more supporting reviews
                      </li>
                    )}
                  </ul>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <Card>
        <CardHeader title="Confidence guide" subtitle="How to interpret AI-extracted signals" />
        <p className="px-5 py-4 text-sm text-muted">
          Above 80% means the pattern recurs across multiple independent reviews with clear
          sentiment signals. 60–80% indicates a directional pattern with limited evidence. Below 60%
          should be verified directly via linked quotes before influencing roadmap decisions.
        </p>
      </Card>
    </div>
  )
}
