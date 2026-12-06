import type {
  CompetitorRecord,
  ReviewSourceRecord,
  ReviewRecord,
  AiAnalysisRecord,
  ThemeRecord,
  ReviewThemeRecord,
  ImportRunRecord,
  ImportRunErrorRecord,
  SourceRecord,
  ThemeClusterRecord,
  ThemeClusterHistoryRecord,
  ReportRecord,
} from './api'

const STORAGE_KEY = 'reviewradar_sandbox_db_v1'

export interface SandboxDb {
  competitors: CompetitorRecord[]
  review_sources: ReviewSourceRecord[]
  reviews: ReviewRecord[]
  ai_analyses: AiAnalysisRecord[]
  themes: ThemeRecord[]
  review_themes: ReviewThemeRecord[]
  import_runs: ImportRunRecord[]
  import_run_errors: ImportRunErrorRecord[]
  sources: SourceRecord[]
  theme_clusters: ThemeClusterRecord[]
  theme_cluster_history: ThemeClusterHistoryRecord[]
  reports: ReportRecord[]
}

const memoryFallback: SandboxDb = createEmptyDb()

function createEmptyDb(): SandboxDb {
  return {
    competitors: [],
    review_sources: [],
    reviews: [],
    ai_analyses: [],
    themes: [],
    review_themes: [],
    import_runs: [],
    import_run_errors: [],
    sources: [],
    theme_clusters: [],
    theme_cluster_history: [],
    reports: [],
  }
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function loadSandboxDb(): SandboxDb {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return memoryFallback
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      const seeded = createSeededSandboxDb()
      saveSandboxDb(seeded)
      return seeded
    }
    const parsed = JSON.parse(raw) as Partial<SandboxDb>
    return { ...createEmptyDb(), ...parsed }
  } catch {
    return memoryFallback
  }
}

export function saveSandboxDb(db: SandboxDb): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    Object.assign(memoryFallback, db)
    return
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch {
    // ignore quota errors
  }
}

export function resetSandboxDb(seed = false): SandboxDb {
  const db = seed ? createSeededSandboxDb() : createEmptyDb()
  saveSandboxDb(db)
  return db
}

function createSeededSandboxDb(): SandboxDb {
  const now = new Date()
  const isoDay = (daysAgo: number) => {
    const d = new Date(now.getTime() - daysAgo * 86400000)
    return d.toISOString().slice(0, 10)
  }
  const nowIso = now.toISOString()
  const userId = 'demo-user-1'

  const comps: CompetitorRecord[] = [
    {
      id: 'comp-1',
      user_id: userId,
      name: 'Notion-like Docs',
      product_name: 'Knowledge base',
      website_url: 'https://example-docs.test',
      description: 'Collaborative wiki and docs platform',
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 'comp-2',
      user_id: userId,
      name: 'Flowboard',
      product_name: 'Project management',
      website_url: 'https://flowboard.example.test',
      description: 'Workflow automation and sprint boards',
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 'comp-3',
      user_id: userId,
      name: 'TaskHive',
      product_name: 'Task tracking',
      website_url: 'https://taskhive.example.test',
      description: 'Lightweight team task tracker',
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 'comp-4',
      user_id: userId,
      name: 'Canvasly',
      product_name: 'Whiteboarding',
      website_url: 'https://canvasly.example.test',
      description: 'Infinite canvas visual collaboration',
      created_at: nowIso,
      updated_at: nowIso,
    },
  ]

  const reviewSources: ReviewSourceRecord[] = [
    {
      id: 'rsrc-1',
      competitor_id: 'comp-1',
      source_name: 'G2',
      source_url: 'https://reviews.example.test/g2',
      source_type: 'user_dataset',
      access_method: 'csv_import',
      permission_status: 'user_provided',
      created_at: nowIso,
    },
    {
      id: 'rsrc-2',
      competitor_id: 'comp-2',
      source_name: 'App Store',
      source_url: 'https://reviews.example.test/app-store',
      source_type: 'public_feed',
      access_method: 'rss_feed',
      permission_status: 'public_feed',
      created_at: nowIso,
    },
    {
      id: 'rsrc-3',
      competitor_id: 'comp-3',
      source_name: 'Trustpilot',
      source_url: 'https://reviews.example.test/trustpilot',
      source_type: 'api_integration',
      access_method: 'official_api',
      permission_status: 'approved',
      created_at: nowIso,
    },
    {
      id: 'rsrc-4',
      competitor_id: 'comp-4',
      source_name: 'Capterra',
      source_url: 'https://reviews.example.test/capterra',
      source_type: 'manual_csv',
      access_method: 'csv_import',
      permission_status: 'user_provided',
      created_at: nowIso,
    },
  ]

  const sources: SourceRecord[] = [
    {
      id: 'src-1',
      user_id: userId,
      source_name: 'Sample G2 Export Dataset',
      source_type: 'user_dataset',
      source_url: 'https://reviews.example.test/g2',
      access_method: 'Manual CSV upload',
      permission_status: 'user_provided',
      permission_notes: 'Customer-exported CSV dataset provided for competitive review analysis.',
      tos_verified: true,
      robots_compliant: true,
      rate_limit_rpm: null,
      auth_requirement: 'None (user-supplied CSV)',
      copyright_notes: 'Retain aggregated insights for internal product research only.',
      last_successful_collection_at: nowIso,
      last_collection_status: 'success',
      last_collection_error: null,
      scheduled_collection_enabled: false,
      scheduled_collection_cron: null,
      data_retention_days: 90,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 'src-2',
      user_id: userId,
      source_name: 'App Store Public RSS Feed',
      source_type: 'public_feed',
      source_url: 'https://itunes.apple.com/rss/customerreviews',
      access_method: 'Official public RSS/JSON feed',
      permission_status: 'public_feed',
      permission_notes: 'Permitted public feed with polite polling interval (once daily).',
      tos_verified: true,
      robots_compliant: true,
      rate_limit_rpm: 10,
      auth_requirement: 'None (public feed)',
      copyright_notes: 'Store review quotes with original source URLs.',
      last_successful_collection_at: nowIso,
      last_collection_status: 'success',
      last_collection_error: null,
      scheduled_collection_enabled: true,
      scheduled_collection_cron: '0 6 * * *',
      data_retention_days: 180,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 'src-3',
      user_id: userId,
      source_name: 'Restricted Web Portal (Blocked)',
      source_type: 'api_integration',
      source_url: 'https://restricted.example.test/reviews',
      access_method: 'Partner API (pending approval)',
      permission_status: 'restricted',
      permission_notes: 'Terms prohibit automated scraping; awaiting signed partner API agreement.',
      tos_verified: false,
      robots_compliant: false,
      rate_limit_rpm: 0,
      auth_requirement: 'Partner OAuth token required',
      copyright_notes: 'Collection blocked until explicit API license is granted.',
      last_successful_collection_at: null,
      last_collection_status: 'skipped',
      last_collection_error: 'Access restricted by Terms of Service.',
      scheduled_collection_enabled: false,
      scheduled_collection_cron: null,
      data_retention_days: 30,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ]

  const seedReviews: Array<{
    id: string
    competitor_id: string
    source_id: string
    external_review_id: string
    text: string
    rating: number
    daysAgo: number
    source_url: string
    sentiment: 'positive' | 'neutral' | 'negative'
    score: number
    strengths: Record<string, { count: number; evidence?: string }>
    complaints: Record<string, { count: number; evidence?: string }>
    requests: Record<string, { count: number; evidence?: string }>
  }> = [
    {
      id: 'rev-1',
      competitor_id: 'comp-1',
      source_id: 'rsrc-1',
      external_review_id: 'demo-r1',
      text: 'Great offline sync on flaky trains, but search performance is slow on large workspaces.',
      rating: 4,
      daysAgo: 2,
      source_url: 'https://reviews.example.test/g2/1',
      sentiment: 'positive',
      score: 0.35,
      strengths: {
        'Sync reliability': { count: 1, evidence: 'Great offline sync on flaky trains' },
      },
      complaints: {
        'Search performance': {
          count: 1,
          evidence: 'search performance is slow on large workspaces.',
        },
      },
      requests: {},
    },
    {
      id: 'rev-2',
      competitor_id: 'comp-1',
      source_id: 'rsrc-1',
      external_review_id: 'demo-r2',
      text: 'Pricing jumped 40% at renewal with no notice and support was unhelpful.',
      rating: 2,
      daysAgo: 4,
      source_url: 'https://reviews.example.test/g2/2',
      sentiment: 'negative',
      score: -0.82,
      strengths: {},
      complaints: {
        'Pricing & billing': { count: 1, evidence: 'Pricing jumped 40% at renewal with no notice' },
        'Support responsiveness': { count: 1, evidence: 'support was unhelpful.' },
      },
      requests: {},
    },
    {
      id: 'rev-3',
      competitor_id: 'comp-1',
      source_id: 'rsrc-1',
      external_review_id: 'demo-r3',
      text: 'Works fine in the browser, would love a native desktop build for Linux.',
      rating: 3,
      daysAgo: 9,
      source_url: 'https://reviews.example.test/g2/3',
      sentiment: 'neutral',
      score: 0.05,
      strengths: {},
      complaints: {},
      requests: {
        'Linux desktop client': {
          count: 1,
          evidence: 'would love a native desktop build for Linux.',
        },
      },
    },
    {
      id: 'rev-4',
      competitor_id: 'comp-2',
      source_id: 'rsrc-2',
      external_review_id: 'demo-r4',
      text: 'Mobile app crashes every time we upload photo attachments.',
      rating: 1,
      daysAgo: 1,
      source_url: 'https://reviews.example.test/app-store/4',
      sentiment: 'negative',
      score: -0.9,
      strengths: {},
      complaints: {
        'Mobile stability': {
          count: 1,
          evidence: 'Mobile app crashes every time we upload photo attachments.',
        },
      },
      requests: {},
    },
    {
      id: 'rev-5',
      competitor_id: 'comp-2',
      source_id: 'rsrc-2',
      external_review_id: 'demo-r5',
      text: 'Recurring automations are powerful and saved our team three hours every week.',
      rating: 5,
      daysAgo: 5,
      source_url: 'https://reviews.example.test/app-store/5',
      sentiment: 'positive',
      score: 0.88,
      strengths: {
        Automation: {
          count: 1,
          evidence: 'Recurring automations are powerful and saved our team three hours every week.',
        },
      },
      complaints: {},
      requests: {},
    },
    {
      id: 'rev-6',
      competitor_id: 'comp-3',
      source_id: 'rsrc-3',
      external_review_id: 'demo-r6',
      text: 'Setup took ten minutes and onboarding is easy for small teams.',
      rating: 4,
      daysAgo: 6,
      source_url: 'https://reviews.example.test/trustpilot/6',
      sentiment: 'positive',
      score: 0.72,
      strengths: {
        'Ease of use': {
          count: 1,
          evidence: 'Setup took ten minutes and onboarding is easy for small teams.',
        },
      },
      complaints: {},
      requests: {},
    },
    {
      id: 'rev-7',
      competitor_id: 'comp-3',
      source_id: 'rsrc-3',
      external_review_id: 'demo-r7',
      text: 'Guest permissions are confusing and notification noise forced us to mute the workspace.',
      rating: 2,
      daysAgo: 12,
      source_url: 'https://reviews.example.test/trustpilot/7',
      sentiment: 'negative',
      score: -0.75,
      strengths: {},
      complaints: {
        'Permissions & access': { count: 1, evidence: 'Guest permissions are confusing' },
        'Notification noise': {
          count: 1,
          evidence: 'notification noise forced us to mute the workspace.',
        },
      },
      requests: {},
    },
    {
      id: 'rev-8',
      competitor_id: 'comp-4',
      source_id: 'rsrc-4',
      external_review_id: 'demo-r8',
      text: 'Best whiteboard performance even with thousands of sticky notes, though export to PDF drops formatting.',
      rating: 4,
      daysAgo: 3,
      source_url: 'https://reviews.example.test/capterra/8',
      sentiment: 'positive',
      score: 0.4,
      strengths: {
        Performance: {
          count: 1,
          evidence: 'Best whiteboard performance even with thousands of sticky notes',
        },
      },
      complaints: {
        'Export formatting': { count: 1, evidence: 'export to PDF drops formatting.' },
      },
      requests: {},
    },
  ]

  const reviews: ReviewRecord[] = seedReviews.map((item) => ({
    id: item.id,
    competitor_id: item.competitor_id,
    source_id: item.source_id,
    external_review_id: item.external_review_id,
    reviewer_label: 'Verified sample user',
    review_text: item.text,
    rating: item.rating,
    review_date: isoDay(item.daysAgo),
    collected_at: nowIso,
    source_url: item.source_url,
    created_at: nowIso,
  }))

  const ai_analyses: AiAnalysisRecord[] = seedReviews.map((item) => ({
    id: `ai-${item.id}`,
    review_id: item.id,
    sentiment: item.sentiment,
    sentiment_score: item.score,
    confidence_score: 0.84,
    strengths: item.strengths,
    complaints: item.complaints,
    feature_requests: item.requests,
    model_name: 'reviewradar-local-v2',
    analyzed_at: nowIso,
  }))

  return {
    competitors: comps,
    review_sources: reviewSources,
    reviews,
    ai_analyses,
    themes: [],
    review_themes: [],
    import_runs: [],
    import_run_errors: [],
    sources,
    theme_clusters: [],
    theme_cluster_history: [],
    reports: [],
  }
}
