import type { CompetitorRecord, ReviewRecord, ThemeRecord } from './api'
import { extractBucketEntries, groupThemesFromReviews } from './ai'
import { sanitizeHttpUrl } from './utils'

export type ReportKind = 'weekly' | 'monthly' | 'custom'

export interface ReportCompetitorRow {
  competitorId: string
  competitorName: string
  reviewCount: number
  analyzedCount: number
  avgRating: number | null
  positiveCount: number
  neutralCount: number
  negativeCount: number
  positivePct: number
  negativePct: number
  topStrength: string | null
  topComplaint: string | null
}

export interface ReportInsightItem {
  name: string
  mentions: number
  competitors: string[]
  evidenceQuotes: {
    reviewId: string
    competitorName: string
    quote: string
    date: string | null
    sourceName: string
    sourceUrl: string | null
  }[]
}

export interface ReportQuoteItem {
  reviewId: string
  competitorName: string
  sentiment: string
  rating: number | null
  date: string | null
  quote: string
  sourceName: string
  sourceUrl: string | null
}

export interface ReportSourceLink {
  sourceName: string
  sourceUrl: string
  reviewCount: number
}

export interface GeneratedReportContent {
  version: 2
  reportType: ReportKind
  generatedAt: string
  collectionPeriod: {
    dateFrom: string
    dateTo: string
  }
  sampleSize: {
    totalReviews: number
    analyzedReviews: number
    unanalyzedReviews: number
    competitorsMonitored: number
    sourcesRepresented: number
  }
  executiveSummary: string
  competitorsMonitored: { id: string; name: string; productName: string | null }[]
  sentimentDistribution: {
    positive: number
    neutral: number
    negative: number
    positivePct: number
    neutralPct: number
    negativePct: number
    avgRating: number | null
  }
  majorStrengths: ReportInsightItem[]
  majorComplaints: ReportInsightItem[]
  emergingFeatureRequests: ReportInsightItem[]
  recurringThemes: {
    themeName: string
    category: 'strength' | 'complaint' | 'feature_request'
    frequency: number
    avgSentimentScore: number
    competitors: string[]
  }[]
  competitorComparison: ReportCompetitorRow[]
  supportingQuotations: ReportQuoteItem[]
  originalSourceLinks: ReportSourceLink[]
  dataLimitations: string[]
  aiRecommendations: {
    label: string
    recommendation: string
    evidenceCount: number
    confidenceNote: string
  }[]
}

export function getDefaultDateRange(
  kind: ReportKind,
  referenceDate = new Date(),
): { dateFrom: string; dateTo: string } {
  const end = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
    ),
  )
  const days = kind === 'weekly' ? 6 : 29
  const start = new Date(end.getTime() - days * 86400000)
  return {
    dateFrom: start.toISOString().slice(0, 10),
    dateTo: end.toISOString().slice(0, 10),
  }
}

export function filterReviewsForReport(
  reviews: ReviewRecord[],
  dateFrom?: string | null,
  dateTo?: string | null,
  competitorIds?: string[],
): ReviewRecord[] {
  const compSet = competitorIds && competitorIds.length > 0 ? new Set(competitorIds) : null
  return reviews.filter((r) => {
    if (compSet && !compSet.has(r.competitor_id)) return false
    const effectiveDate = r.review_date ?? r.collected_at?.slice(0, 10) ?? null
    if (dateFrom && effectiveDate && effectiveDate < dateFrom) return false
    if (dateTo && effectiveDate && effectiveDate > dateTo) return false
    if ((dateFrom || dateTo) && !effectiveDate) return false
    return true
  })
}

export function buildEvidenceBackedReport(params: {
  reportType: ReportKind
  dateFrom: string
  dateTo: string
  competitors: CompetitorRecord[]
  reviews: ReviewRecord[]
  themes?: ThemeRecord[]
  selectedCompetitorIds?: string[]
  generatedAt?: string
}): GeneratedReportContent {
  const generatedAt = params.generatedAt ?? new Date().toISOString()
  const activeCompetitors =
    params.selectedCompetitorIds && params.selectedCompetitorIds.length > 0
      ? params.competitors.filter((c) => params.selectedCompetitorIds!.includes(c.id))
      : params.competitors

  const compById = new Map(activeCompetitors.map((c) => [c.id, c]))
  const filteredReviews = filterReviewsForReport(
    params.reviews,
    params.dateFrom,
    params.dateTo,
    activeCompetitors.map((c) => c.id),
  )

  const analyzedReviews = filteredReviews.filter((r) => r.analysis != null)
  const unanalyzedCount = filteredReviews.length - analyzedReviews.length

  const positive = analyzedReviews.filter((r) => r.analysis?.sentiment === 'positive').length
  const neutral = analyzedReviews.filter((r) => r.analysis?.sentiment === 'neutral').length
  const negative = analyzedReviews.filter((r) => r.analysis?.sentiment === 'negative').length
  const analyzedTotal = analyzedReviews.length

  const rated = filteredReviews.filter(
    (r) => typeof r.rating === 'number' && Number.isFinite(r.rating),
  )
  const avgRating = rated.length
    ? Math.round((rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length) * 100) / 100
    : null

  const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0)

  // Collect strengths, complaints, and feature requests strictly from analyzed review records
  const collectInsights = (
    kind: 'strengths' | 'complaints' | 'feature_requests',
  ): ReportInsightItem[] => {
    const map = new Map<
      string,
      {
        name: string
        mentions: number
        competitors: Set<string>
        evidenceQuotes: ReportInsightItem['evidenceQuotes']
      }
    >()

    for (const r of analyzedReviews) {
      const compName = compById.get(r.competitor_id)?.name ?? 'Unknown competitor'
      const bucket = r.analysis?.[kind]
      for (const entry of extractBucketEntries(bucket)) {
        const key = entry.name.toLowerCase()
        const existing = map.get(key) ?? {
          name: entry.name,
          mentions: 0,
          competitors: new Set<string>(),
          evidenceQuotes: [],
        }
        existing.mentions += 1
        existing.competitors.add(compName)
        const quoteText = entry.evidence ?? r.review_text ?? ''
        if (quoteText && existing.evidenceQuotes.length < 5) {
          existing.evidenceQuotes.push({
            reviewId: r.id,
            competitorName: compName,
            quote: quoteText,
            date: r.review_date,
            sourceName: r.source?.source_name ?? 'Direct import',
            sourceUrl: sanitizeHttpUrl(r.source_url ?? r.source?.source_url),
          })
        }
        map.set(key, existing)
      }
    }

    return Array.from(map.values())
      .map((item) => ({
        name: item.name,
        mentions: item.mentions,
        competitors: Array.from(item.competitors),
        evidenceQuotes: item.evidenceQuotes,
      }))
      .sort((a, b) => b.mentions - a.mentions)
  }

  const majorStrengths = collectInsights('strengths')
  const majorComplaints = collectInsights('complaints')
  const emergingFeatureRequests = collectInsights('feature_requests')

  // Recurring themes grouped across reviews (plus manually tagged themes if present)
  const groupedThemes = groupThemesFromReviews(analyzedReviews).map((t) => ({
    themeName: t.themeName,
    category: t.category,
    frequency: t.frequency,
    avgSentimentScore: t.avgSentimentScore,
    competitors: t.competitorIds.map((cid) => compById.get(cid)?.name ?? cid),
  }))

  // Competitor comparison table
  const competitorComparison: ReportCompetitorRow[] = activeCompetitors
    .map((c) => {
      const cReviews = filteredReviews.filter((r) => r.competitor_id === c.id)
      const cAnalyzed = cReviews.filter((r) => r.analysis != null)
      const cRated = cReviews.filter(
        (r) => typeof r.rating === 'number' && Number.isFinite(r.rating),
      )
      const cAvgRating = cRated.length
        ? Math.round((cRated.reduce((s, r) => s + Number(r.rating), 0) / cRated.length) * 100) / 100
        : null
      const pos = cAnalyzed.filter((r) => r.analysis?.sentiment === 'positive').length
      const neu = cAnalyzed.filter((r) => r.analysis?.sentiment === 'neutral').length
      const neg = cAnalyzed.filter((r) => r.analysis?.sentiment === 'negative').length

      const topBucket = (kind: 'strengths' | 'complaints'): string | null => {
        const counts = new Map<string, number>()
        for (const r of cAnalyzed) {
          for (const e of extractBucketEntries(r.analysis?.[kind])) {
            counts.set(e.name, (counts.get(e.name) ?? 0) + 1)
          }
        }
        const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]
        return top ? `${top[0]} (${top[1]})` : null
      }

      return {
        competitorId: c.id,
        competitorName: c.name,
        reviewCount: cReviews.length,
        analyzedCount: cAnalyzed.length,
        avgRating: cAvgRating,
        positiveCount: pos,
        neutralCount: neu,
        negativeCount: neg,
        positivePct: pct(pos, cAnalyzed.length),
        negativePct: pct(neg, cAnalyzed.length),
        topStrength: topBucket('strengths'),
        topComplaint: topBucket('complaints'),
      }
    })
    .sort((a, b) => b.reviewCount - a.reviewCount)

  // Supporting quotations with provenance
  const supportingQuotations: ReportQuoteItem[] = filteredReviews
    .filter((r) => r.review_text && r.review_text.trim().length > 0)
    .slice(0, 12)
    .map((r) => ({
      reviewId: r.id,
      competitorName: compById.get(r.competitor_id)?.name ?? 'Unknown competitor',
      sentiment: r.analysis?.sentiment ?? 'unanalyzed',
      rating: r.rating,
      date: r.review_date,
      quote: r.review_text ?? '',
      sourceName: r.source?.source_name ?? 'Direct import',
      sourceUrl: sanitizeHttpUrl(r.source_url ?? r.source?.source_url),
    }))

  // Deduplicated original source links
  const sourceLinkMap = new Map<string, ReportSourceLink>()
  for (const r of filteredReviews) {
    const cleanUrl = sanitizeHttpUrl(r.source_url ?? r.source?.source_url)
    if (!cleanUrl) continue
    const sourceName = r.source?.source_name ?? 'Source link'
    const existing = sourceLinkMap.get(cleanUrl)
    if (existing) existing.reviewCount += 1
    else sourceLinkMap.set(cleanUrl, { sourceName, sourceUrl: cleanUrl, reviewCount: 1 })
  }
  const originalSourceLinks = Array.from(sourceLinkMap.values()).sort(
    (a, b) => b.reviewCount - a.reviewCount,
  )

  // Honest, evidence-grounded executive summary
  const periodLabel = `${params.dateFrom} to ${params.dateTo}`
  let executiveSummary: string
  if (filteredReviews.length === 0) {
    executiveSummary = `No stored reviews matched the period ${periodLabel} across ${activeCompetitors.length} monitored competitor(s). No performance or sentiment conclusions can be drawn from an empty sample.`
  } else if (analyzedTotal === 0) {
    executiveSummary = `Collected ${filteredReviews.length} review(s) across ${activeCompetitors.length} competitor(s) between ${periodLabel}, but 0 reviews have completed AI analysis yet. Run review analysis before relying on sentiment or theme breakdowns.`
  } else {
    const topStrengthText = majorStrengths[0]
      ? `Most cited strength: ${majorStrengths[0].name} (${majorStrengths[0].mentions} mention${majorStrengths[0].mentions === 1 ? '' : 's'}).`
      : 'No recurring strengths exceeded 1 mention.'
    const topComplaintText = majorComplaints[0]
      ? `Most cited complaint: ${majorComplaints[0].name} (${majorComplaints[0].mentions} mention${majorComplaints[0].mentions === 1 ? '' : 's'}).`
      : 'No recurring complaints were extracted.'
    executiveSummary = `Analyzed ${analyzedTotal} of ${filteredReviews.length} stored review(s) across ${activeCompetitors.length} competitor(s) for ${periodLabel}. Observed sentiment: ${pct(positive, analyzedTotal)}% positive (${positive}), ${pct(neutral, analyzedTotal)}% neutral (${neutral}), and ${pct(negative, analyzedTotal)}% negative (${negative})${avgRating != null ? ` with an average star rating of ${avgRating}/5` : ''}. ${topStrengthText} ${topComplaintText}`
  }

  // Honest data limitations and potential biases
  const dataLimitations: string[] = []
  if (filteredReviews.length < 30) {
    dataLimitations.push(
      `Small sample size (${filteredReviews.length} review${filteredReviews.length === 1 ? '' : 's'}): findings may not generalize to the broader user base.`,
    )
  }
  if (unanalyzedCount > 0) {
    dataLimitations.push(
      `${unanalyzedCount} of ${filteredReviews.length} review(s) in this period have not yet been analyzed and are excluded from sentiment/theme counts.`,
    )
  }
  if (originalSourceLinks.length <= 1) {
    dataLimitations.push(
      'Limited source diversity: reviews come from zero or one external URL domain, which may introduce platform selection bias.',
    )
  }
  if (filteredReviews.length >= 3) {
    const sourceCounts = new Map<string, number>()
    for (const r of filteredReviews) {
      const sName = r.source?.source_name ?? 'Direct import'
      sourceCounts.set(sName, (sourceCounts.get(sName) ?? 0) + 1)
    }
    const topSource = Array.from(sourceCounts.entries()).sort((a, b) => b[1] - a[1])[0]
    if (topSource && topSource[1] / filteredReviews.length > 0.7) {
      const share = Math.round((topSource[1] / filteredReviews.length) * 100)
      dataLimitations.push(
        `Single-source skew: ${share}% of reviews (${topSource[1]}/${filteredReviews.length}) originate from "${topSource[0]}", which may bias theme frequencies toward that platform's audience.`,
      )
    }
  }
  const zeroReviewCompetitors = competitorComparison.filter((c) => c.reviewCount === 0)
  if (zeroReviewCompetitors.length > 0) {
    dataLimitations.push(
      `${zeroReviewCompetitors.length} monitored competitor(s) (${zeroReviewCompetitors.map((c) => c.competitorName).join(', ')}) have 0 reviews in this date range.`,
    )
  }
  dataLimitations.push(
    'Public/user-supplied review samples skew toward users with strongly positive or strongly negative experiences (self-selection bias).',
  )
  dataLimitations.push(
    'Sentiment and theme labels are automated extractions and should be verified against the linked source quotations.',
  )

  // Clearly labeled AI-generated PM recommendations grounded strictly in observed counts
  const aiRecommendations: GeneratedReportContent['aiRecommendations'] = []
  if (majorComplaints[0]) {
    const top = majorComplaints[0]
    aiRecommendations.push({
      label: 'AI-Generated Recommendation · Address top friction point',
      recommendation: `Investigate "${top.name}" across ${top.competitors.join(', ')} (${top.mentions} supporting review${top.mentions === 1 ? '' : 's'}): audit whether your product shares this failure mode and review linked customer quotes.`,
      evidenceCount: top.mentions,
      confidenceNote:
        top.mentions >= 5
          ? 'Supported by multiple independent reviews; validate severity via internal telemetry.'
          : `Preliminary signal (${top.mentions} mention${top.mentions === 1 ? '' : 's'}); treat as directional until corroborated.`,
    })
  }
  if (emergingFeatureRequests[0]) {
    const req = emergingFeatureRequests[0]
    aiRecommendations.push({
      label: 'AI-Generated Recommendation · Validate emerging demand',
      recommendation: `Assess customer demand for "${req.name}" (${req.mentions} request${req.mentions === 1 ? '' : 's'} observed for ${req.competitors.join(', ')}) against upcoming roadmap priorities.`,
      evidenceCount: req.mentions,
      confidenceNote: `Observed in ${req.mentions} review(s); verify demand volume with sales/support logs before scoping.`,
    })
  }
  if (majorStrengths[0]) {
    const str = majorStrengths[0]
    aiRecommendations.push({
      label: 'AI-Generated Recommendation · Benchmark competitive strength',
      recommendation: `Benchmark against "${str.name}" where ${str.competitors.join(', ')} received ${str.mentions} positive mention${str.mentions === 1 ? '' : 's'}, to ensure competitive parity in messaging and UX.`,
      evidenceCount: str.mentions,
      confidenceNote: `Grounded in ${str.mentions} analyzed review(s).`,
    })
  }
  if (aiRecommendations.length === 0) {
    aiRecommendations.push({
      label: 'AI-Generated Recommendation · Expand analyzed evidence base',
      recommendation:
        'Insufficient analyzed review themes in this period to propose product changes. Import additional permitted reviews and run AI analysis before prioritizing roadmap actions.',
      evidenceCount: 0,
      confidenceNote: 'No unsupported recommendations generated.',
    })
  }

  return {
    version: 2,
    reportType: params.reportType,
    generatedAt,
    collectionPeriod: { dateFrom: params.dateFrom, dateTo: params.dateTo },
    sampleSize: {
      totalReviews: filteredReviews.length,
      analyzedReviews: analyzedTotal,
      unanalyzedReviews: unanalyzedCount,
      competitorsMonitored: activeCompetitors.length,
      sourcesRepresented: originalSourceLinks.length,
    },
    executiveSummary,
    competitorsMonitored: activeCompetitors.map((c) => ({
      id: c.id,
      name: c.name,
      productName: c.product_name,
    })),
    sentimentDistribution: {
      positive,
      neutral,
      negative,
      positivePct: pct(positive, analyzedTotal),
      neutralPct: pct(neutral, analyzedTotal),
      negativePct: pct(negative, analyzedTotal),
      avgRating,
    },
    majorStrengths,
    majorComplaints,
    emergingFeatureRequests,
    recurringThemes: groupedThemes,
    competitorComparison,
    supportingQuotations,
    originalSourceLinks,
    dataLimitations,
    aiRecommendations,
  }
}

export function formatReportAsMarkdown(title: string, report: GeneratedReportContent): string {
  const lines: string[] = [
    `# ${title}`,
    `**Period:** ${report.collectionPeriod.dateFrom} to ${report.collectionPeriod.dateTo} | **Generated:** ${new Date(report.generatedAt).toLocaleDateString()}`,
    `**Sample Size:** ${report.sampleSize.totalReviews} stored reviews (${report.sampleSize.analyzedReviews} analyzed) across ${report.sampleSize.competitorsMonitored} competitor(s)`,
    '',
    '## Executive Summary',
    report.executiveSummary,
    '',
    '## Sentiment Distribution',
    `- Positive: ${report.sentimentDistribution.positivePct}% (${report.sentimentDistribution.positive})`,
    `- Neutral: ${report.sentimentDistribution.neutralPct}% (${report.sentimentDistribution.neutral})`,
    `- Negative: ${report.sentimentDistribution.negativePct}% (${report.sentimentDistribution.negative})`,
    '',
    '## Major Strengths',
    ...(report.majorStrengths.length
      ? report.majorStrengths
          .slice(0, 5)
          .map((s) => `- **${s.name}** (${s.mentions} mentions · ${s.competitors.join(', ')})`)
      : ['- None identified in this period.']),
    '',
    '## Major Complaints',
    ...(report.majorComplaints.length
      ? report.majorComplaints
          .slice(0, 5)
          .map((c) => `- **${c.name}** (${c.mentions} mentions · ${c.competitors.join(', ')})`)
      : ['- None identified in this period.']),
    '',
    '## Emerging Feature Requests',
    ...(report.emergingFeatureRequests.length
      ? report.emergingFeatureRequests
          .slice(0, 5)
          .map((f) => `- **${f.name}** (${f.mentions} requests · ${f.competitors.join(', ')})`)
      : ['- None identified in this period.']),
    '',
    '## Supporting Quotations',
    ...(report.supportingQuotations.length
      ? report.supportingQuotations
          .slice(0, 6)
          .map(
            (q) =>
              `- [${q.competitorName} · ${q.sourceName}${q.date ? ` · ${q.date}` : ''}] "${q.quote}"${q.sourceUrl ? ` (${q.sourceUrl})` : ''}`,
          )
      : ['- No quotations available.']),
    '',
    '## Data Limitations & Potential Biases',
    ...report.dataLimitations.map((l) => `- ${l}`),
    '',
    '## Suggested PM Investigation *(AI-Generated Recommendations)*',
    ...report.aiRecommendations.map(
      (r) => `- **${r.label}**: ${r.recommendation} _(${r.confidenceNote})_`,
    ),
  ]
  return lines.join('\n')
}
