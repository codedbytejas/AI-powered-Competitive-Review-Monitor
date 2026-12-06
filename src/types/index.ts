export type Sentiment = 'positive' | 'neutral' | 'negative'
export type Source = 'G2' | 'Capterra' | 'App Store' | 'Google Play' | 'Trustpilot'

export type ThemeOrigin = 'ai' | 'manual'

export interface Competitor {
  id: string
  name: string
  category: string
  website: string
  color: string
  addedAt: string
}

export interface Review {
  id: string
  competitorId: string
  source: Source
  rating: number
  title: string
  body: string
  author: string
  date: string // ISO yyyy-mm-dd
  sourceUrl: string
  sentiment: Sentiment
  sentimentScore: number // -1..1
  themes: string[]
}

// Evidence-based theme cluster emerging from review analysis.
export interface Theme {
  id: string
  name: string
  kind: 'complaint' | 'strength' | 'feature_request'
  description: string
  origin: ThemeOrigin
  frequency: number
  sentimentScore: number // aggregate sentiment signal (-1..1)
  competitorIds: string[]
  firstObservedAt: string // ISO yyyy-mm-dd
  latestObservedAt: string // ISO yyyy-mm-dd
  sentimentBreakdown: Record<Sentiment, number>
  quotes: {
    text: string
    reviewId: string
    competitorId: string
    date: string
    sentiment: Sentiment
  }[]
}

export interface ThemeChange {
  themeId: string
  themeName: string
  period: string
  frequency: number
  sentimentScore: number
  sentimentBreakdown: Record<Sentiment, number>
}

export interface Insight {
  id: string
  type: 'strength' | 'complaint' | 'feature_request'
  competitorId: string
  statement: string
  confidence: number // 0..1
  evidenceReviewIds: string[]
}

export interface Report {
  id: string
  kind: 'weekly' | 'monthly'
  title: string
  period: string
  generatedAt: string
  findings: string[]
  limitations: string[]
}
