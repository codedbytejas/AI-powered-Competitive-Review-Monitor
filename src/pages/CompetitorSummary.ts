export interface CompetitorSummary {
  readonly id: string
  readonly name: string
  readonly totalReviews: number
  readonly analyzedReviews: number
  readonly avgRating: number
  readonly positivePct: number
  readonly neutralPct: number
  readonly negativePct: number
  readonly positiveCount: number
  readonly neutralCount: number
  readonly negativeCount: number
  readonly positiveThemes: readonly string[]
  readonly themeFrequency: ReadonlyMap<string, number>
  readonly status: 'ok' | 'warn' | 'weak'
  readonly sampleNote?: string
  readonly trendPeriods?: readonly TrendPeriod[]
}

export interface TrendPeriod {
  readonly label: string
  readonly positivePct: number
  readonly neutralPct: number
  readonly negativePct: number
  readonly analyzed: number
}
