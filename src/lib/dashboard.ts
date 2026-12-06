import type { CompetitorRecord, ReviewRecord } from './api'
import { extractBucketEntries } from './ai'

export type DashboardDateRange = 'Last 7 days' | 'Last 30 days' | 'Last 90 days' | 'All time'

export interface SentimentTrendPoint {
  week: string
  positive: number
  neutral: number
  negative: number
}

export interface DashboardMetrics {
  filteredReviews: ReviewRecord[]
  totalReviews: number
  analyzedReviews: number
  positiveCount: number
  neutralCount: number
  negativeCount: number
  positivePct: number
  neutralPct: number
  negativePct: number
  avgRating: number | null
  sentimentTrend: SentimentTrendPoint[]
  complaints: { id: string; name: string; count: number; pct: number }[]
  requestsAndStrengths: {
    id: string
    name: string
    description: string
    count: number
    kind: 'strength' | 'request'
  }[]
  activity: { id: string; text: string; time: string }[]
}

export function getCutoffForRange(range: DashboardDateRange, now = new Date()): Date | null {
  if (range === 'All time') return null
  const days = range === 'Last 7 days' ? 7 : range === 'Last 30 days' ? 30 : 90
  return new Date(now.getTime() - days * 86400000)
}

function getIsoWeekLabel(dateStr: string): string {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(d.getTime())) return 'Unknown'
  // Monday of that ISO week
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() - day + 1)
  return d.toISOString().slice(5, 10) // MM-DD
}

export function computeDashboardMetrics(
  competitors: CompetitorRecord[],
  reviews: ReviewRecord[],
  range: DashboardDateRange,
  competitorId: string = 'all',
  now = new Date(),
): DashboardMetrics {
  const cutoff = getCutoffForRange(range, now)
  const compById = new Map(competitors.map((c) => [c.id, c.name]))

  const filteredReviews = reviews.filter((r) => {
    if (competitorId !== 'all' && r.competitor_id !== competitorId) return false
    if (!cutoff) return true
    const dateVal = r.review_date ?? r.collected_at?.slice(0, 10)
    if (!dateVal) return false
    const d = new Date(dateVal)
    return Number.isFinite(d.getTime()) && d >= cutoff
  })

  const analyzed = filteredReviews.filter((r) => r.analysis != null)
  const positiveCount = analyzed.filter((r) => r.analysis?.sentiment === 'positive').length
  const neutralCount = analyzed.filter((r) => r.analysis?.sentiment === 'neutral').length
  const negativeCount = analyzed.filter((r) => r.analysis?.sentiment === 'negative').length
  const analyzedTotal = analyzed.length

  const pct = (n: number) => (analyzedTotal > 0 ? Math.round((n / analyzedTotal) * 100) : 0)

  const rated = filteredReviews.filter(
    (r) => typeof r.rating === 'number' && Number.isFinite(r.rating),
  )
  const avgRating = rated.length
    ? Math.round((rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length) * 10) / 10
    : null

  // Weekly sentiment trend from analyzed reviews
  const byWeek = new Map<string, { pos: number; neu: number; neg: number; total: number }>()
  for (const r of analyzed) {
    const dateStr = r.review_date ?? r.collected_at?.slice(0, 10)
    if (!dateStr) continue
    const wk = getIsoWeekLabel(dateStr)
    const entry = byWeek.get(wk) ?? { pos: 0, neu: 0, neg: 0, total: 0 }
    entry.total += 1
    if (r.analysis?.sentiment === 'positive') entry.pos += 1
    else if (r.analysis?.sentiment === 'negative') entry.neg += 1
    else entry.neu += 1
    byWeek.set(wk, entry)
  }

  const sentimentTrend: SentimentTrendPoint[] = Array.from(byWeek.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([week, v]) => ({
      week,
      positive: Math.round((v.pos / v.total) * 100),
      neutral: Math.round((v.neu / v.total) * 100),
      negative: Math.round((v.neg / v.total) * 100),
    }))

  // Ranked complaints
  const complaintMap = new Map<string, number>()
  const strengthMap = new Map<string, { count: number; competitors: Set<string> }>()
  const requestMap = new Map<string, { count: number; competitors: Set<string> }>()

  for (const r of analyzed) {
    const cName = compById.get(r.competitor_id) ?? 'Competitor'
    for (const c of extractBucketEntries(r.analysis?.complaints)) {
      complaintMap.set(c.name, (complaintMap.get(c.name) ?? 0) + 1)
    }
    for (const s of extractBucketEntries(r.analysis?.strengths)) {
      const cur = strengthMap.get(s.name) ?? { count: 0, competitors: new Set<string>() }
      cur.count += 1
      cur.competitors.add(cName)
      strengthMap.set(s.name, cur)
    }
    for (const req of extractBucketEntries(r.analysis?.feature_requests)) {
      const cur = requestMap.get(req.name) ?? { count: 0, competitors: new Set<string>() }
      cur.count += 1
      cur.competitors.add(cName)
      requestMap.set(req.name, cur)
    }
  }

  const maxComplaint = Math.max(1, ...Array.from(complaintMap.values()))
  const complaints = Array.from(complaintMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({
      id: `cmp-${name}`,
      name,
      count,
      pct: Math.round((count / maxComplaint) * 100),
    }))

  const requestsAndStrengths = [
    ...Array.from(strengthMap.entries()).map(([name, v]) => ({
      id: `str-${name}`,
      name,
      description: `${v.count} mention${v.count === 1 ? '' : 's'} · ${Array.from(v.competitors).join(', ')}`,
      count: v.count,
      kind: 'strength' as const,
    })),
    ...Array.from(requestMap.entries()).map(([name, v]) => ({
      id: `req-${name}`,
      name,
      description: `${v.count} request${v.count === 1 ? '' : 's'} · ${Array.from(v.competitors).join(', ')}`,
      count: v.count,
      kind: 'request' as const,
    })),
  ]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  const activity = [...filteredReviews]
    .sort((a, b) => (b.collected_at ?? b.created_at).localeCompare(a.collected_at ?? a.created_at))
    .slice(0, 5)
    .map((r) => {
      const cName = compById.get(r.competitor_id) ?? 'Competitor'
      const statusText = r.analysis ? `Analyzed (${r.analysis.sentiment})` : 'Collected'
      const snippet = (r.review_text ?? r.external_review_id ?? 'Review').slice(0, 56)
      return {
        id: r.id,
        text: `${statusText} ${cName}: “${snippet}${(r.review_text?.length ?? 0) > 56 ? '…' : ''}”`,
        time: r.review_date ?? r.created_at.slice(0, 10),
      }
    })

  return {
    filteredReviews,
    totalReviews: filteredReviews.length,
    analyzedReviews: analyzedTotal,
    positiveCount,
    neutralCount,
    negativeCount,
    positivePct: pct(positiveCount),
    neutralPct: pct(neutralCount),
    negativePct: pct(negativeCount),
    avgRating,
    sentimentTrend,
    complaints,
    requestsAndStrengths,
    activity,
  }
}
