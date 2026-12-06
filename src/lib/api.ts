import Papa from 'papaparse'
import { supabase, isSupabaseConfigured } from './supabase'
import { loadSandboxDb, saveSandboxDb, generateUuid } from './sandboxStore'
import { escapeCsvCell, sanitizeHttpUrl } from './utils'
import { safeParseAiResponse } from './ai'

// ============================================================================
// Competitors CRUD
// ============================================================================

export async function getCompetitors() {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return [...db.competitors].sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  const { data, error } = await supabase
    .from('competitors')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as CompetitorRecord[]
}

export async function getCompetitor(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const found = db.competitors.find((c) => c.id === id)
    if (!found) throw new Error('Competitor not found')
    return found
  }
  const { data, error } = await supabase.from('competitors').select('*').eq('id', id).single()
  if (error) throw error
  return data as CompetitorRecord
}

export async function createCompetitor(input: {
  name: string
  product_name?: string | null
  website_url?: string | null
  description?: string | null
  user_id?: string
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const now = new Date().toISOString()
    const record: CompetitorRecord = {
      id: generateUuid(),
      user_id: input.user_id ?? 'demo-user-1',
      name: input.name,
      product_name: input.product_name ?? null,
      website_url: input.website_url ?? null,
      description: input.description ?? null,
      created_at: now,
      updated_at: now,
    }
    db.competitors.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('competitors').insert(input).select().single()
  if (error) throw error
  return data as CompetitorRecord
}

export async function updateCompetitor(
  id: string,
  input: {
    name?: string
    product_name?: string | null
    website_url?: string | null
    description?: string | null
  },
) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.competitors.findIndex((c) => c.id === id)
    if (idx < 0) throw new Error('Competitor not found')
    const updated: CompetitorRecord = {
      ...db.competitors[idx],
      ...input,
      updated_at: new Date().toISOString(),
    }
    db.competitors[idx] = updated
    saveSandboxDb(db)
    return updated
  }
  const { data, error } = await supabase
    .from('competitors')
    .update(input)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as CompetitorRecord
}

export async function deleteCompetitor(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const removedReviewIds = new Set(
      db.reviews.filter((r) => r.competitor_id === id).map((r) => r.id),
    )
    db.competitors = db.competitors.filter((c) => c.id !== id)
    db.review_sources = db.review_sources.filter((s) => s.competitor_id !== id)
    db.reviews = db.reviews.filter((r) => r.competitor_id !== id)
    db.ai_analyses = db.ai_analyses.filter((a) => !removedReviewIds.has(a.review_id))
    db.themes = db.themes.filter((t) => t.competitor_id !== id)
    db.review_themes = db.review_themes.filter((rt) => !removedReviewIds.has(rt.review_id))
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('competitors').delete().eq('id', id)
  if (error) throw error
}

// ============================================================================
// Review Sources (per competitor)
// ============================================================================

export async function getReviewSources(competitorId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.review_sources
      .filter((s) => s.competitor_id === competitorId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  const { data, error } = await supabase
    .from('review_sources')
    .select('*')
    .eq('competitor_id', competitorId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ReviewSourceRecord[]
}

export async function getReviewSourcesForCompetitorIds(ids: string[]) {
  if (!ids.length) return []
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idSet = new Set(ids)
    return db.review_sources.filter((s) => idSet.has(s.competitor_id))
  }
  const { data, error } = await supabase.from('review_sources').select('*').in('competitor_id', ids)
  if (error) throw error
  return (data ?? []) as ReviewSourceRecord[]
}

export async function createReviewSource(input: {
  competitor_id: string
  source_name: string
  source_url?: string | null
  source_type?: string | null
  access_method?: string | null
  permission_status?: string | null
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const record: ReviewSourceRecord = {
      id: generateUuid(),
      competitor_id: input.competitor_id,
      source_name: input.source_name,
      source_url: input.source_url ?? null,
      source_type: input.source_type ?? null,
      access_method: input.access_method ?? null,
      permission_status: input.permission_status ?? 'user_provided',
      created_at: new Date().toISOString(),
    }
    db.review_sources.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('review_sources').insert(input).select().single()
  if (error) throw error
  return data as ReviewSourceRecord
}

export async function updateReviewSource(id: string, input: Partial<ReviewSourceRecord>) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.review_sources.findIndex((s) => s.id === id)
    if (idx < 0) throw new Error('Review source not found')
    db.review_sources[idx] = { ...db.review_sources[idx], ...input }
    saveSandboxDb(db)
    return db.review_sources[idx]
  }
  const { data, error } = await supabase
    .from('review_sources')
    .update(input)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as ReviewSourceRecord
}

export async function deleteReviewSource(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    db.review_sources = db.review_sources.filter((s) => s.id !== id)
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('review_sources').delete().eq('id', id)
  if (error) throw error
}

// ============================================================================
// Reviews & AI Analyses
// ============================================================================

function hydrateSandboxReviews(
  db: ReturnType<typeof loadSandboxDb>,
  list: ReviewRecord[],
): ReviewRecord[] {
  const sourceById = new Map(db.review_sources.map((s) => [s.id, s]))
  const analysisByReview = new Map(db.ai_analyses.map((a) => [a.review_id, a]))
  return list.map((r) => ({
    ...r,
    source: r.source_id ? (sourceById.get(r.source_id) ?? null) : null,
    analysis: analysisByReview.get(r.id) ?? null,
  }))
}

export async function getReviews(competitorId?: string, limit = 1000) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    let rows = competitorId
      ? db.reviews.filter((r) => r.competitor_id === competitorId)
      : [...db.reviews]
    rows.sort(
      (a, b) =>
        (b.review_date ?? '').localeCompare(a.review_date ?? '') ||
        b.created_at.localeCompare(a.created_at),
    )
    rows = rows.slice(0, limit)
    return hydrateSandboxReviews(db, rows)
  }
  let query = supabase
    .from('reviews')
    .select(
      '*, source:review_sources(id, source_name, source_url, source_type, permission_status), analysis:ai_analyses(*)',
    )
    .order('review_date', { ascending: false, nullsFirst: true })
    .limit(limit)
  if (competitorId) query = query.eq('competitor_id', competitorId)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []).map(
    (row: ReviewRecord & { analysis?: AiAnalysisRecord[] | AiAnalysisRecord | null }) => ({
      ...row,
      analysis: Array.isArray(row.analysis) ? (row.analysis[0] ?? null) : (row.analysis ?? null),
    }),
  ) as ReviewRecord[]
}

export async function getReview(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const found = db.reviews.find((r) => r.id === id)
    if (!found) throw new Error('Review not found')
    return hydrateSandboxReviews(db, [found])[0]
  }
  const { data, error } = await supabase
    .from('reviews')
    .select(
      '*, source:review_sources(id, source_name, source_url, source_type, permission_status), analysis:ai_analyses(*)',
    )
    .eq('id', id)
    .single()
  if (error) throw error
  const row = data as ReviewRecord & { analysis?: AiAnalysisRecord[] | AiAnalysisRecord | null }
  return {
    ...row,
    analysis: Array.isArray(row.analysis) ? (row.analysis[0] ?? null) : (row.analysis ?? null),
  } as ReviewRecord
}

export async function createReview(input: {
  competitor_id: string
  source_id?: string | null
  external_review_id?: string | null
  reviewer_label?: string | null
  review_text?: string | null
  rating?: number | null
  review_date?: string | null
  source_url?: string | null
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const now = new Date().toISOString()
    const record: ReviewRecord = {
      id: generateUuid(),
      competitor_id: input.competitor_id,
      source_id: input.source_id ?? null,
      external_review_id: input.external_review_id ?? null,
      reviewer_label: input.reviewer_label ?? null,
      review_text: input.review_text ?? null,
      rating: input.rating ?? null,
      review_date: input.review_date ?? null,
      collected_at: now,
      source_url: input.source_url ?? null,
      created_at: now,
    }
    db.reviews.unshift(record)
    saveSandboxDb(db)
    return hydrateSandboxReviews(db, [record])[0]
  }
  const { data, error } = await supabase.from('reviews').insert(input).select().single()
  if (error) throw error
  return data as ReviewRecord
}

export async function updateReview(id: string, input: Partial<ReviewRecord>) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.reviews.findIndex((r) => r.id === id)
    if (idx < 0) throw new Error('Review not found')
    db.reviews[idx] = { ...db.reviews[idx], ...input }
    saveSandboxDb(db)
    return hydrateSandboxReviews(db, [db.reviews[idx]])[0]
  }
  const { data, error } = await supabase
    .from('reviews')
    .update(input)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as ReviewRecord
}

export async function deleteReview(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    db.reviews = db.reviews.filter((r) => r.id !== id)
    db.ai_analyses = db.ai_analyses.filter((a) => a.review_id !== id)
    db.review_themes = db.review_themes.filter((rt) => rt.review_id !== id)
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('reviews').delete().eq('id', id)
  if (error) throw error
}

export async function saveAiAnalysis(input: {
  review_id: string
  sentiment?: string | null
  sentiment_score?: number | null
  confidence_score?: number | null
  strengths?: Record<string, unknown> | null
  complaints?: Record<string, unknown> | null
  feature_requests?: Record<string, unknown> | null
  model_name?: string | null
}) {
  const validated = safeParseAiResponse({
    sentiment: input.sentiment ?? 'neutral',
    sentiment_score: input.sentiment_score ?? 0,
    confidence_score: input.confidence_score ?? 0.5,
    strengths: input.strengths ?? {},
    complaints: input.complaints ?? {},
    feature_requests: input.feature_requests ?? {},
    model_name: input.model_name ?? 'reviewradar-local-v2',
  })
  if (!validated.ok) {
    throw new Error(validated.error)
  }

  const cleanPayload = {
    review_id: input.review_id,
    sentiment: validated.data.sentiment,
    sentiment_score: validated.data.sentiment_score,
    confidence_score: validated.data.confidence_score,
    strengths: validated.data.strengths,
    complaints: validated.data.complaints,
    feature_requests: validated.data.feature_requests,
    model_name: validated.data.model_name,
  }

  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const now = new Date().toISOString()
    const existingIdx = db.ai_analyses.findIndex((a) => a.review_id === input.review_id)
    const record: AiAnalysisRecord = {
      id: existingIdx >= 0 ? db.ai_analyses[existingIdx].id : generateUuid(),
      ...cleanPayload,
      analyzed_at: now,
    }
    if (existingIdx >= 0) db.ai_analyses[existingIdx] = record
    else db.ai_analyses.unshift(record)
    saveSandboxDb(db)
    return record
  }

  const { data, error } = await supabase
    .from('ai_analyses')
    .upsert(cleanPayload, { onConflict: 'review_id' })
    .select()
    .single()
  if (error) throw error
  return data as AiAnalysisRecord
}

export async function getAiAnalysis(reviewId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.ai_analyses.find((a) => a.review_id === reviewId) ?? null
  }
  const { data, error } = await supabase
    .from('ai_analyses')
    .select('*')
    .eq('review_id', reviewId)
    .maybeSingle()
  if (error) throw error
  return (data ?? null) as AiAnalysisRecord | null
}

// ============================================================================
// Themes & Review-Themes
// ============================================================================

export async function getThemes() {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return [...db.themes].sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  const { data, error } = await supabase
    .from('themes')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ThemeRecord[]
}

export async function getTheme(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const found = db.themes.find((t) => t.id === id)
    if (!found) throw new Error('Theme not found')
    return found
  }
  const { data, error } = await supabase.from('themes').select('*').eq('id', id).single()
  if (error) throw error
  return data as ThemeRecord
}

export async function getThemesForCompetitor(competitorId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.themes.filter((t) => t.competitor_id === competitorId)
  }
  const { data, error } = await supabase
    .from('themes')
    .select('*')
    .eq('competitor_id', competitorId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ThemeRecord[]
}

export async function createTheme(input: {
  theme_name: string
  description?: string | null
  category?: string | null
  competitor_id?: string | null
  origin?: string | null
  sentiment_score?: number | null
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const record: ThemeRecord = {
      id: generateUuid(),
      user_id: 'demo-user-1',
      competitor_id: input.competitor_id ?? null,
      theme_name: input.theme_name,
      description: input.description ?? null,
      category: input.category ?? null,
      origin: input.origin ?? 'manual',
      sentiment_score: input.sentiment_score ?? null,
      created_at: new Date().toISOString(),
    }
    db.themes.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('themes').insert(input).select().single()
  if (error) throw error
  return data as ThemeRecord
}

export async function updateTheme(id: string, input: Partial<ThemeRecord>) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.themes.findIndex((t) => t.id === id)
    if (idx < 0) throw new Error('Theme not found')
    db.themes[idx] = { ...db.themes[idx], ...input }
    saveSandboxDb(db)
    return db.themes[idx]
  }
  const { data, error } = await supabase.from('themes').update(input).eq('id', id).select().single()
  if (error) throw error
  return data as ThemeRecord
}

export async function deleteTheme(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    db.themes = db.themes.filter((t) => t.id !== id)
    db.review_themes = db.review_themes.filter((rt) => rt.theme_id !== id)
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('themes').delete().eq('id', id)
  if (error) throw error
}

export async function linkReviewTheme(reviewId: string, themeId: string, relevanceScore = 0.5) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const record: ReviewThemeRecord = {
      id: generateUuid(),
      review_id: reviewId,
      theme_id: themeId,
      relevance_score: relevanceScore,
      created_at: new Date().toISOString(),
    }
    db.review_themes.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase
    .from('review_themes')
    .insert({ review_id: reviewId, theme_id: themeId, relevance_score: relevanceScore })
    .select()
    .single()
  if (error) throw error
  return data as ReviewThemeRecord
}

export async function unlinkReviewTheme(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    db.review_themes = db.review_themes.filter((rt) => rt.id !== id)
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('review_themes').delete().eq('id', id)
  if (error) throw error
}

export async function getReviewThemes() {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return [...db.review_themes].sort((a, b) => b.relevance_score - a.relevance_score)
  }
  const { data, error } = await supabase
    .from('review_themes')
    .select('*')
    .order('relevance_score', { ascending: false })
  if (error) throw error
  return (data ?? []) as ReviewThemeRecord[]
}

export async function getReviewThemesForReview(reviewId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.review_themes.filter((rt) => rt.review_id === reviewId)
  }
  const { data, error } = await supabase.from('review_themes').select('*').eq('review_id', reviewId)
  if (error) throw error
  return (data ?? []) as ReviewThemeRecord[]
}

export async function getReviewThemesForTheme(themeId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.review_themes.filter((rt) => rt.theme_id === themeId)
  }
  const { data, error } = await supabase.from('review_themes').select('*').eq('theme_id', themeId)
  if (error) throw error
  return (data ?? []) as ReviewThemeRecord[]
}

export async function getReviewThemesForReviewWithDetails(reviewId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const links = db.review_themes.filter((rt) => rt.review_id === reviewId)
    return links.map((l) => {
      const theme = db.themes.find((t) => t.id === l.theme_id) ?? null
      const rev = db.reviews.find((r) => r.id === l.review_id)
      return {
        theme: theme
          ? {
              id: theme.id,
              theme_name: theme.theme_name,
              description: theme.description,
              category: theme.category,
            }
          : null,
        review: rev ? hydrateSandboxReviews(db, [rev])[0] : null,
      }
    })
  }
  const { data, error } = await supabase
    .from('review_themes')
    .select(
      '*, themes(id, theme_name, description, category), review:reviews(id, competitor_id, review_text, review_date, source_url, source:review_sources(id, source_name, source_url, source_type), analysis:ai_analyses(*))',
    )
    .eq('review_id', reviewId)
  if (error) throw error
  return (data ?? []).map(
    (row: { themes?: ThemeSummary | null; review?: ReviewRecord | null }) => ({
      theme: row.themes ?? null,
      review: row.review ?? null,
    }),
  ) as { theme: ThemeSummary | null; review: ReviewRecord | null }[]
}

// ============================================================================
// Import Runs & Errors
// ============================================================================

export async function getImportRuns(limit = 50) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return [...db.import_runs]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
  }
  const { data, error } = await supabase
    .from('import_runs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []) as ImportRunRecord[]
}

export async function getImportRun(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const found = db.import_runs.find((r) => r.id === id)
    if (!found) throw new Error('Import run not found')
    return found
  }
  const { data, error } = await supabase.from('import_runs').select('*').eq('id', id).single()
  if (error) throw error
  return data as ImportRunRecord
}

export async function getImportRunErrors(importRunId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.import_run_errors
      .filter((e) => e.import_run_id === importRunId)
      .sort((a, b) => a.row_index - b.row_index)
  }
  const { data, error } = await supabase
    .from('import_run_errors')
    .select('*')
    .eq('import_run_id', importRunId)
    .order('row_index', { ascending: true })
  if (error) throw error
  return (data ?? []) as ImportRunErrorRecord[]
}

export async function createImportRun(input: {
  user_id: string
  source_label: string
  source_type: string
  import_type: string
  file_name?: string | null
  total_rows: number
  success_count: number
  failure_count: number
  duplicate_count: number
  status: string
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const record: ImportRunRecord = {
      id: generateUuid(),
      user_id: input.user_id,
      source_label: input.source_label,
      source_type: input.source_type,
      import_type: input.import_type,
      file_name: input.file_name ?? null,
      total_rows: input.total_rows,
      success_count: input.success_count,
      failure_count: input.failure_count,
      duplicate_count: input.duplicate_count,
      status: input.status,
      created_at: new Date().toISOString(),
      completed_at: null,
    }
    db.import_runs.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('import_runs').insert(input).select().single()
  if (error) throw error
  return data as ImportRunRecord
}

export async function updateImportRun(id: string, input: Partial<ImportRunRecord>) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.import_runs.findIndex((r) => r.id === id)
    if (idx < 0) throw new Error('Import run not found')
    db.import_runs[idx] = { ...db.import_runs[idx], ...input }
    saveSandboxDb(db)
    return db.import_runs[idx]
  }
  const { data, error } = await supabase
    .from('import_runs')
    .update(input)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as ImportRunRecord
}

export async function deleteImportRun(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    db.import_runs = db.import_runs.filter((r) => r.id !== id)
    db.import_run_errors = db.import_run_errors.filter((e) => e.import_run_id !== id)
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('import_runs').delete().eq('id', id)
  if (error) throw error
}

export async function createImportRunError(input: {
  import_run_id: string
  row_index: number
  row_values?: Record<string, string | null> | null
  error_code: string
  error_message: string
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const record: ImportRunErrorRecord = {
      id: generateUuid(),
      import_run_id: input.import_run_id,
      row_index: input.row_index,
      row_values: input.row_values ?? null,
      error_code: input.error_code,
      error_message: input.error_message,
      reviewed: false,
      resolved_at: null,
      created_at: new Date().toISOString(),
    }
    db.import_run_errors.push(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('import_run_errors').insert(input).select().single()
  if (error) throw error
  return data as ImportRunErrorRecord
}

async function createImportRunErrorsBatch(
  inputs: Array<{
    import_run_id: string
    row_index: number
    row_values?: Record<string, string | null> | null
    error_code: string
    error_message: string
  }>,
): Promise<ImportRunErrorRecord[]> {
  if (!inputs.length) return []
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const now = new Date().toISOString()
    const records: ImportRunErrorRecord[] = inputs.map((input) => ({
      id: generateUuid(),
      import_run_id: input.import_run_id,
      row_index: input.row_index,
      row_values: input.row_values ?? null,
      error_code: input.error_code,
      error_message: input.error_message,
      reviewed: false,
      resolved_at: null,
      created_at: now,
    }))
    db.import_run_errors.push(...records)
    saveSandboxDb(db)
    return records
  }

  const out: ImportRunErrorRecord[] = []
  const chunkSize = 200
  for (let i = 0; i < inputs.length; i += chunkSize) {
    const chunk = inputs.slice(i, i + chunkSize)
    const { data, error } = await supabase.from('import_run_errors').insert(chunk).select()
    if (error) throw error
    if (data) out.push(...(data as ImportRunErrorRecord[]))
  }
  return out
}

export async function getImportRunErrorReport(importRunId: string): Promise<string> {
  const errors = await getImportRunErrors(importRunId)
  const extraCols = Array.from(
    new Set(errors.flatMap((e) => (e.row_values ? Object.keys(e.row_values) : []))),
  )
  const header = ['row_number', 'error_code', 'error_message', ...extraCols]
    .map(escapeCsvCell)
    .join(',')
  const lines = errors.map((e) => {
    const base = [String(e.row_index + 1), e.error_code, e.error_message]
    const vals = extraCols.map((col) => e.row_values?.[col] ?? '')
    return [...base, ...vals].map(escapeCsvCell).join(',')
  })
  return [header, ...lines].join('\n')
}

// ============================================================================
// Source Management (Permitted Sources & Compliance)
// ============================================================================

export const AUTOMATION_PERMITTED_STATUSES = new Set(['approved', 'public_feed'])

export function isAutomationPermitted(permissionStatus: string | null | undefined): boolean {
  return !!permissionStatus && AUTOMATION_PERMITTED_STATUSES.has(permissionStatus)
}

export async function getSources() {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return [...db.sources].sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  const { data, error } = await supabase
    .from('sources')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as SourceRecord[]
}

export async function getSource(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const found = db.sources.find((s) => s.id === id)
    if (!found) throw new Error('Source not found')
    return found
  }
  const { data, error } = await supabase.from('sources').select('*').eq('id', id).single()
  if (error) throw error
  return data as SourceRecord
}

export async function createSource(input: {
  user_id: string
  source_name: string
  source_type: string
  source_url?: string | null
  access_method?: string | null
  permission_status: string
  permission_notes?: string | null
  tos_verified?: boolean
  robots_compliant?: boolean
  rate_limit_rpm?: number | null
  auth_requirement?: string | null
  copyright_notes?: string | null
  scheduled_collection_enabled?: boolean
  scheduled_collection_cron?: string | null
  data_retention_days?: number | null
}) {
  if (input.source_url && !sanitizeHttpUrl(input.source_url)) {
    throw new Error('Source URL must start with http:// or https://.')
  }
  if (input.scheduled_collection_enabled && !isAutomationPermitted(input.permission_status)) {
    throw new Error(
      'Scheduled automated collection can only be enabled when permission status is Approved or Public feed.',
    )
  }
  if (input.scheduled_collection_enabled && !input.tos_verified) {
    throw new Error('Confirm Terms of Service compliance before enabling scheduled collection.')
  }

  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const now = new Date().toISOString()
    const record: SourceRecord = {
      id: generateUuid(),
      user_id: input.user_id,
      source_name: input.source_name,
      source_type: input.source_type,
      source_url: input.source_url ?? null,
      access_method: input.access_method ?? null,
      permission_status: input.permission_status,
      permission_notes: input.permission_notes ?? null,
      tos_verified: input.tos_verified ?? false,
      robots_compliant: input.robots_compliant ?? false,
      rate_limit_rpm: input.rate_limit_rpm ?? null,
      auth_requirement: input.auth_requirement ?? null,
      copyright_notes: input.copyright_notes ?? null,
      last_successful_collection_at: null,
      last_collection_status: null,
      last_collection_error: null,
      scheduled_collection_enabled: input.scheduled_collection_enabled ?? false,
      scheduled_collection_cron: input.scheduled_collection_cron ?? null,
      data_retention_days: input.data_retention_days ?? null,
      created_at: now,
      updated_at: now,
    }
    db.sources.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('sources').insert(input).select().single()
  if (error) throw error
  return data as SourceRecord
}

export async function updateSource(id: string, input: Partial<SourceRecord>) {
  if (input.source_url && !sanitizeHttpUrl(input.source_url)) {
    throw new Error('Source URL must start with http:// or https://.')
  }
  const effectiveStatus = input.permission_status
  if (
    input.scheduled_collection_enabled &&
    effectiveStatus &&
    !isAutomationPermitted(effectiveStatus)
  ) {
    throw new Error(
      'Scheduled automated collection can only be enabled when permission status is Approved or Public feed.',
    )
  }

  const sanitizedInput: Partial<SourceRecord> = {
    ...input,
    updated_at: new Date().toISOString(),
  }
  if (effectiveStatus && !isAutomationPermitted(effectiveStatus)) {
    sanitizedInput.scheduled_collection_enabled = false
  }

  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.sources.findIndex((s) => s.id === id)
    if (idx < 0) throw new Error('Source not found')
    const merged = { ...db.sources[idx], ...sanitizedInput }
    if (merged.scheduled_collection_enabled && !isAutomationPermitted(merged.permission_status)) {
      throw new Error(
        'Scheduled automated collection requires Approved or Public feed permission status.',
      )
    }
    db.sources[idx] = merged
    saveSandboxDb(db)
    return merged
  }
  const { data, error } = await supabase
    .from('sources')
    .update(sanitizedInput)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as SourceRecord
}

export async function deleteSource(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    db.sources = db.sources.filter((s) => s.id !== id)
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('sources').delete().eq('id', id)
  if (error) throw error
}

export async function recordSourceCollection(
  sourceId: string,
  status: 'success' | 'failure' | 'partial' | 'skipped',
  collectedAt?: string | null,
  errorReason?: string | null,
) {
  const source = await getSource(sourceId)
  if (source.permission_status === 'restricted' && status === 'success') {
    throw new Error('Cannot record a successful automated collection for a restricted source.')
  }

  const now = collectedAt ?? new Date().toISOString()
  const patch: Partial<SourceRecord> = {
    last_collection_status: status,
    last_collection_error:
      status === 'failure' || status === 'skipped' ? (errorReason ?? `Collection ${status}`) : null,
    updated_at: new Date().toISOString(),
  }
  if (status === 'success' || status === 'partial') {
    patch.last_successful_collection_at = now
  }

  return updateSource(sourceId, patch)
}

// ============================================================================
// CSV Parsing, Validation & Batched Ingestion
// ============================================================================

export async function parseCsvText(
  csvText: string,
): Promise<{ headers: string[]; rows: Record<string, string | null>[] }> {
  if (!csvText || !csvText.trim()) {
    throw new Error('CSV content is empty.')
  }
  return new Promise((resolve, reject) => {
    const parsed = Papa.parse<Record<string, string | null>>(csvText, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h: string | null): string => (h ?? '').trim(),
    })
    const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0)
    if (!headers.length) {
      reject(new Error('No valid CSV column headers found.'))
      return
    }
    const fatalError = parsed.errors.find((e) => e.type === 'Quotes' || e.type === 'Delimiter')
    if (fatalError && (!parsed.data || parsed.data.length === 0)) {
      reject(new Error(fatalError.message || 'CSV parsing failed.'))
      return
    }
    resolve({ headers, rows: parsed.data ?? [] })
  })
}

const CSV_REQUIRED_COLUMNS = ['competitorName', 'reviewText'] as const

const COLUMN_ALIASES: Record<keyof CsvImportColumnSummary, string[]> = {
  competitorName: ['competitorname', 'competitor_name', 'competitor name', 'competitor'],
  productName: ['productname', 'product_name', 'product name', 'product'],
  reviewText: ['reviewtext', 'review_text', 'review text', 'review', 'text', 'body', 'comment'],
  rating: ['rating', 'stars', 'score', 'review_rating'],
  reviewDate: ['reviewdate', 'review_date', 'review date', 'date', 'published_at'],
  sourceName: ['sourcename', 'source_name', 'source name', 'source', 'platform'],
  sourceUrl: ['sourceurl', 'source_url', 'source url', 'url', 'link'],
  externalReviewId: [
    'externalreviewid',
    'external_review_id',
    'external review id',
    'external_id',
    'review_id',
    'id',
  ],
}

export type CsvRatingValue = number | string | null | undefined

export function normalizeRating(value: CsvRatingValue): number | null {
  if (value == null) return null
  const str = typeof value === 'string' ? value.trim() : String(value)
  if (str === '') return null
  const n = Number(str)
  if (!Number.isFinite(n)) return null
  if (n < 1 || n > 5) return null
  return Math.round(n * 10) / 10
}

export function normalizeDate(value: string | null | undefined): string | null {
  if (value == null) return null
  const trimmed = value.trim()
  if (trimmed === '') return null

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(trimmed)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2])
    const day = Number(isoMatch[3])
    const d = new Date(Date.UTC(year, month - 1, day))
    if (d.getUTCFullYear() !== year || d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) {
      return null
    }
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
  }

  const parsed = new Date(trimmed)
  if (!Number.isFinite(parsed.getTime())) return null
  const year = parsed.getUTCFullYear()
  if (year < 1990 || year > 2100) return null
  return parsed.toISOString().slice(0, 10)
}

export function matchCompetitorByName(
  name: string | null | undefined,
  competitors: CompetitorRecord[],
): string | null {
  if (name == null || name.trim() === '') return null
  const lower = name.trim().toLowerCase()
  return competitors.find((c) => c.name.trim().toLowerCase() === lower)?.id ?? null
}

export function detectDuplicateExternalId(
  externalId: string | null | undefined,
  existingReviews: ReviewRecord[],
  existingExternalIds?: Set<string | null>,
): string | null {
  if (externalId == null || externalId.trim() === '') return null
  const clean = externalId.trim()
  if (existingExternalIds?.has(clean)) {
    return existingReviews.find((r) => r.external_review_id === clean)?.id ?? clean
  }
  return existingReviews.find((r) => r.external_review_id === clean)?.id ?? null
}

function buildContentFingerprint(
  competitorName: string,
  reviewText: string,
  reviewDate: string | null,
): string {
  return `${competitorName.trim().toLowerCase()}::${reviewText.trim().toLowerCase()}::${reviewDate ?? ''}`
}

export async function validateCsvImport(
  csvText: string,
  competitors: CompetitorRecord[],
  existingReviews: ReviewRecord[],
  existingExternalIds?: Set<string | null>,
  options?: { allowAutoCreateCompetitors?: boolean },
): Promise<CsvImportValidationResult> {
  const { headers, rows } = await parseCsvText(csvText)
  const normalizedHeaderLookup = new Map<string, string>()
  headers.forEach((h) => {
    normalizedHeaderLookup.set(h.toLowerCase(), h)
    normalizedHeaderLookup.set(h.toLowerCase().replace(/[\s_-]+/g, ''), h)
  })

  const findColumn = (key: keyof CsvImportColumnSummary): string | null => {
    for (const alias of COLUMN_ALIASES[key]) {
      const hit =
        normalizedHeaderLookup.get(alias) ??
        normalizedHeaderLookup.get(alias.replace(/[\s_-]+/g, ''))
      if (hit) return hit
    }
    return null
  }

  const columnSummary: CsvImportColumnSummary = {
    competitorName: findColumn('competitorName'),
    productName: findColumn('productName'),
    reviewText: findColumn('reviewText'),
    rating: findColumn('rating'),
    reviewDate: findColumn('reviewDate'),
    sourceName: findColumn('sourceName'),
    sourceUrl: findColumn('sourceUrl'),
    externalReviewId: findColumn('externalReviewId'),
  }

  const requiredFound = CSV_REQUIRED_COLUMNS.filter((c) => columnSummary[c] != null)
  const missingRequired = CSV_REQUIRED_COLUMNS.filter((c) => columnSummary[c] == null)

  const seenExternalIds = new Set<string>()
  const existingFingerprints = new Set<string>()
  const compNameById = new Map(competitors.map((c) => [c.id, c.name]))
  for (const r of existingReviews) {
    const cName = compNameById.get(r.competitor_id) ?? ''
    if (cName && r.review_text) {
      existingFingerprints.add(buildContentFingerprint(cName, r.review_text, r.review_date))
    }
  }
  const seenFingerprints = new Set<string>()

  const preview: CsvImportPreviewItem[] = rows.map((row, index) => {
    const values: Record<string, string | null> = {}
    for (const h of headers) {
      const v = row[h]
      values[h] = v != null && String(v).trim() !== '' ? String(v).trim() : null
    }

    const errors: string[] = []

    const competitorName = columnSummary.competitorName
      ? (values[columnSummary.competitorName] ?? null)
      : null
    const reviewText = columnSummary.reviewText ? (values[columnSummary.reviewText] ?? null) : null
    const ratingRaw = columnSummary.rating ? (values[columnSummary.rating] ?? null) : null
    const reviewDateRaw = columnSummary.reviewDate
      ? (values[columnSummary.reviewDate] ?? null)
      : null
    const sourceUrlRaw = columnSummary.sourceUrl ? (values[columnSummary.sourceUrl] ?? null) : null
    const externalIdRaw = columnSummary.externalReviewId
      ? (values[columnSummary.externalReviewId] ?? null)
      : null

    if (missingRequired.length > 0) {
      errors.push(`Missing required CSV column(s): ${missingRequired.join(', ')}`)
    }

    const matchedCompetitorId = matchCompetitorByName(competitorName, competitors)
    if (!competitorName) {
      errors.push('Competitor name is required')
    } else if (!matchedCompetitorId && !options?.allowAutoCreateCompetitors) {
      errors.push(`Competitor "${competitorName}" not found`)
    }

    if (!reviewText) {
      errors.push('Review text is required')
    }

    if (ratingRaw != null) {
      const rating = normalizeRating(ratingRaw)
      if (rating == null) errors.push('Rating must be a number between 1 and 5')
    }

    let normalizedDateValue: string | null = null
    if (reviewDateRaw != null) {
      normalizedDateValue = normalizeDate(reviewDateRaw)
      if (normalizedDateValue == null) errors.push('Review date is not a valid date')
    }

    if (sourceUrlRaw != null && !sanitizeHttpUrl(sourceUrlRaw)) {
      errors.push('Source URL must be a valid http:// or https:// URL')
    }

    const matchedExternalId = externalIdRaw ? externalIdRaw.trim() : null
    let existingReviewId = detectDuplicateExternalId(
      matchedExternalId,
      existingReviews,
      existingExternalIds,
    )
    let isDuplicate = existingReviewId != null

    if (matchedExternalId) {
      if (seenExternalIds.has(matchedExternalId)) {
        isDuplicate = true
        existingReviewId = existingReviewId ?? `csv-duplicate:${matchedExternalId}`
      } else {
        seenExternalIds.add(matchedExternalId)
      }
    } else if (competitorName && reviewText) {
      const fp = buildContentFingerprint(competitorName, reviewText, normalizedDateValue)
      if (existingFingerprints.has(fp) || seenFingerprints.has(fp)) {
        isDuplicate = true
        existingReviewId = 'content-match'
      } else {
        seenFingerprints.add(fp)
      }
    }

    return {
      rowIndex: index,
      values,
      status: errors.length ? ('invalid' as const) : ('valid' as const),
      errors,
      mappedCompetitorId: matchedCompetitorId,
      matchedExternalId,
      isDuplicate,
      existingReviewId,
    }
  })

  return {
    columns: headers,
    preview,
    columnSummary,
    requiredFound: [...requiredFound],
    missingRequired: [...missingRequired],
    totalRows: rows.length,
  }
}

export async function importReviewsFromCsv(
  userId: string,
  _csvText: string,
  validation: CsvImportValidationResult,
  competitors: CompetitorRecord[],
  label: string,
  sourceType: string,
  fileName: string | null,
  onProgress?: (successCount: number, failureCount: number, duplicateCount: number) => void | null,
  options?: { allowAutoCreateCompetitors?: boolean },
): Promise<CsvImportResult> {
  const { preview, columnSummary } = validation
  const competitorMap = new Map(competitors.map((c) => [c.name.trim().toLowerCase(), c.id]))

  const initialInvalid = preview.filter((p) => p.status === 'invalid').length
  const initialDuplicates = preview.filter((p) => p.status === 'valid' && p.isDuplicate).length

  const run = await createImportRun({
    user_id: userId,
    source_label: label,
    source_type: sourceType,
    import_type: 'csv',
    file_name: fileName,
    total_rows: preview.length,
    success_count: 0,
    failure_count: initialInvalid,
    duplicate_count: initialDuplicates,
    status: 'processing',
  })

  const competitorNameCol = columnSummary.competitorName
  const productNameCol = columnSummary.productName
  const reviewTextCol = columnSummary.reviewText
  const externalIdCol = columnSummary.externalReviewId
  const sourceUrlCol = columnSummary.sourceUrl
  const reviewDateCol = columnSummary.reviewDate
  const ratingCol = columnSummary.rating
  const sourceNameCol = columnSummary.sourceName

  const pendingErrors: Array<{
    import_run_id: string
    row_index: number
    row_values?: Record<string, string | null> | null
    error_code: string
    error_message: string
  }> = []

  const toInsert: Array<{
    rowIndex: number
    values: Record<string, string | null>
    payload: {
      competitor_id: string
      source_id: string | null
      external_review_id: string | null
      reviewer_label: string | null
      review_text: string | null
      rating: number | null
      review_date: string | null
      source_url: string | null
    }
  }> = []

  // Cache review_sources per (competitorId, sourceName) so we don't create duplicates
  const reviewSourceCache = new Map<string, string>()

  const getOrCreateReviewSourceId = async (
    competitorId: string,
    sourceName: string,
    sourceUrl: string | null,
  ): Promise<string> => {
    const cacheKey = `${competitorId}::${sourceName.toLowerCase()}`
    const cached = reviewSourceCache.get(cacheKey)
    if (cached) return cached

    const existingSources = await getReviewSources(competitorId)
    for (const s of existingSources) {
      reviewSourceCache.set(`${competitorId}::${s.source_name.toLowerCase()}`, s.id)
    }
    const matched = reviewSourceCache.get(cacheKey)
    if (matched) return matched

    const created = await createReviewSource({
      competitor_id: competitorId,
      source_name: sourceName,
      source_url: sourceUrl,
      source_type: sourceType,
      access_method: 'csv_import',
      permission_status: 'user_provided',
    })
    reviewSourceCache.set(cacheKey, created.id)
    return created.id
  }

  for (const row of preview) {
    if (row.status === 'invalid') {
      pendingErrors.push({
        import_run_id: run.id,
        row_index: row.rowIndex,
        row_values: row.values,
        error_code: 'validation_failed',
        error_message: row.errors.join('; '),
      })
      continue
    }

    if (row.isDuplicate) {
      pendingErrors.push({
        import_run_id: run.id,
        row_index: row.rowIndex,
        row_values: row.values,
        error_code: 'duplicate',
        error_message: `Duplicate review detected (${row.matchedExternalId ? `external ID "${row.matchedExternalId}"` : 'matching review content'}).`,
      })
      continue
    }

    const rawCompetitorName = competitorNameCol ? (row.values[competitorNameCol] ?? '').trim() : ''
    let competitorId =
      row.mappedCompetitorId ?? competitorMap.get(rawCompetitorName.toLowerCase()) ?? null

    if (!competitorId && options?.allowAutoCreateCompetitors && rawCompetitorName) {
      const productName = productNameCol ? (row.values[productNameCol] ?? null) : null
      const createdComp = await createCompetitor({
        name: rawCompetitorName,
        product_name: productName,
        website_url: null,
        description: 'Created during CSV import',
        user_id: userId,
      })
      competitorId = createdComp.id
      competitorMap.set(rawCompetitorName.toLowerCase(), createdComp.id)
    }

    if (!competitorId) {
      pendingErrors.push({
        import_run_id: run.id,
        row_index: row.rowIndex,
        row_values: row.values,
        error_code: 'competitor_missing',
        error_message: `Competitor "${rawCompetitorName}" not found.`,
      })
      continue
    }

    const rawSourceUrl = sourceUrlCol ? (row.values[sourceUrlCol] ?? null) : null
    const cleanSourceUrl = sanitizeHttpUrl(rawSourceUrl)
    const rawSourceName = sourceNameCol ? (row.values[sourceNameCol] ?? '').trim() : ''
    const sourceId = rawSourceName
      ? await getOrCreateReviewSourceId(competitorId, rawSourceName, cleanSourceUrl)
      : null

    toInsert.push({
      rowIndex: row.rowIndex,
      values: row.values,
      payload: {
        competitor_id: competitorId,
        source_id: sourceId,
        external_review_id: externalIdCol ? (row.values[externalIdCol] ?? null) : null,
        reviewer_label:
          productNameCol && row.values[productNameCol]
            ? `Product: ${row.values[productNameCol]}`
            : null,
        review_text: reviewTextCol ? (row.values[reviewTextCol] ?? null) : null,
        rating: ratingCol ? normalizeRating(row.values[ratingCol] ?? '') : null,
        review_date: reviewDateCol ? normalizeDate(row.values[reviewDateCol] ?? '') : null,
        source_url: cleanSourceUrl,
      },
    })
  }

  let successCount = 0
  let insertFailureCount = 0
  const chunkSize = 100

  for (let i = 0; i < toInsert.length; i += chunkSize) {
    const chunk = toInsert.slice(i, i + chunkSize)
    if (!isSupabaseConfigured) {
      const db = loadSandboxDb()
      const now = new Date().toISOString()
      const newRows: ReviewRecord[] = chunk.map((item) => ({
        id: generateUuid(),
        competitor_id: item.payload.competitor_id,
        source_id: item.payload.source_id,
        external_review_id: item.payload.external_review_id,
        reviewer_label: item.payload.reviewer_label,
        review_text: item.payload.review_text,
        rating: item.payload.rating,
        review_date: item.payload.review_date,
        collected_at: now,
        source_url: item.payload.source_url,
        created_at: now,
      }))
      db.reviews.unshift(...newRows)
      saveSandboxDb(db)
      successCount += newRows.length
    } else {
      const { error } = await supabase.from('reviews').insert(chunk.map((c) => c.payload))
      if (!error) {
        successCount += chunk.length
      } else {
        // Fallback per-row insert on chunk failure so valid rows still succeed
        for (const item of chunk) {
          try {
            await createReview(item.payload)
            successCount += 1
          } catch (rowErr: unknown) {
            insertFailureCount += 1
            pendingErrors.push({
              import_run_id: run.id,
              row_index: item.rowIndex,
              row_values: item.values,
              error_code: 'insert_failed',
              error_message: rowErr instanceof Error ? rowErr.message : 'Failed to insert review.',
            })
          }
        }
      }
    }

    if (onProgress) {
      onProgress(successCount, initialInvalid + insertFailureCount, initialDuplicates)
    }
  }

  const persistedErrors = await createImportRunErrorsBatch(pendingErrors)
  const totalFailureCount = initialInvalid + insertFailureCount

  await updateImportRun(run.id, {
    status: successCount === 0 && totalFailureCount > 0 ? 'failed' : 'completed',
    completed_at: new Date().toISOString(),
    success_count: successCount,
    failure_count: totalFailureCount,
    duplicate_count: initialDuplicates,
  })

  return {
    runId: run.id,
    totalRows: preview.length,
    successCount,
    failureCount: totalFailureCount,
    duplicateCount: initialDuplicates,
    errors: persistedErrors,
  }
}

// ============================================================================
// Reports
// ============================================================================

export async function getReports() {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return [...db.reports].sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ReportRecord[]
}

export async function createReport(input: {
  title: string
  report_type?: string | null
  date_from?: string | null
  date_to?: string | null
  report_content?: Record<string, unknown> | null
  user_id?: string
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const record: ReportRecord = {
      id: generateUuid(),
      user_id: input.user_id ?? 'demo-user-1',
      title: input.title,
      report_type: input.report_type ?? null,
      date_from: input.date_from ?? null,
      date_to: input.date_to ?? null,
      report_content: input.report_content ?? null,
      created_at: new Date().toISOString(),
    }
    db.reports.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('reports').insert(input).select().single()
  if (error) throw error
  return data as ReportRecord
}

export async function updateReport(id: string, input: Partial<ReportRecord>) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.reports.findIndex((r) => r.id === id)
    if (idx < 0) throw new Error('Report not found')
    db.reports[idx] = { ...db.reports[idx], ...input }
    saveSandboxDb(db)
    return db.reports[idx]
  }
  const { data, error } = await supabase
    .from('reports')
    .update(input)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as ReportRecord
}

export async function deleteReport(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    db.reports = db.reports.filter((r) => r.id !== id)
    saveSandboxDb(db)
    return
  }
  const { error } = await supabase.from('reports').delete().eq('id', id)
  if (error) throw error
}

// ============================================================================
// Theme Clusters & History
// ============================================================================

export async function getThemeClusters() {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return [...db.theme_clusters].sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  const { data, error } = await supabase
    .from('theme_clusters')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ThemeClusterRecord[]
}

export async function getThemeCluster(id: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const found = db.theme_clusters.find((c) => c.id === id)
    if (!found) throw new Error('Theme cluster not found')
    return found
  }
  const { data, error } = await supabase.from('theme_clusters').select('*').eq('id', id).single()
  if (error) throw error
  return data as ThemeClusterRecord
}

export async function getThemeClustersForCompetitor(competitorId: string) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.theme_clusters.filter((c) => c.competitor_id === competitorId)
  }
  const { data, error } = await supabase
    .from('theme_clusters')
    .select('*')
    .eq('competitor_id', competitorId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ThemeClusterRecord[]
}

export async function getThemeClusterHistory(
  themeClusterId: string,
  dateFrom?: string,
  dateTo?: string,
) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    return db.theme_cluster_history
      .filter((h) => {
        if (h.theme_cluster_id !== themeClusterId) return false
        if (dateFrom && h.period < dateFrom) return false
        if (dateTo && h.period > dateTo) return false
        return true
      })
      .sort((a, b) => a.period.localeCompare(b.period))
  }
  let query = supabase
    .from('theme_cluster_history')
    .select('*')
    .eq('theme_cluster_id', themeClusterId)
    .order('period', { ascending: true })
  if (dateFrom) query = query.gte('period', dateFrom)
  if (dateTo) query = query.lte('period', dateTo)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as ThemeClusterHistoryRecord[]
}

export async function recordThemeClusterHistory(input: {
  theme_cluster_id: string
  period: string
  frequency: number
  sentiment_score: number | null
  sentiment_breakdown?: Record<string, number> | null
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const record: ThemeClusterHistoryRecord = {
      id: generateUuid(),
      theme_cluster_id: input.theme_cluster_id,
      period: input.period,
      frequency: input.frequency,
      sentiment_score: input.sentiment_score,
      sentiment_breakdown: input.sentiment_breakdown ?? null,
      recorded_at: new Date().toISOString(),
    }
    db.theme_cluster_history.push(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase
    .from('theme_cluster_history')
    .insert(input)
    .select()
    .single()
  if (error) throw error
  return data as ThemeClusterHistoryRecord
}

export async function updateThemeCluster(input: {
  id: string
  frequency?: number
  sentiment_score?: number | null
  sentiment_breakdown?: Record<string, number> | null
  first_observed_at?: string
  latest_observed_at?: string
  quotes?:
    | { text: string; review_id: string; competitor_id: string; date: string; sentiment: string }[]
    | null
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const idx = db.theme_clusters.findIndex((c) => c.id === input.id)
    if (idx < 0) throw new Error('Theme cluster not found')
    db.theme_clusters[idx] = { ...db.theme_clusters[idx], ...input }
    saveSandboxDb(db)
    return db.theme_clusters[idx]
  }
  const { data, error } = await supabase
    .from('theme_clusters')
    .update(input)
    .eq('id', input.id)
    .select()
    .single()
  if (error) throw error
  return data as ThemeClusterRecord
}

export async function findOrCreateThemeCluster(input: {
  theme_name: string
  description?: string | null
  category?: string | null
  origin?: string | null
  competitor_id?: string | null
}) {
  if (!isSupabaseConfigured) {
    const db = loadSandboxDb()
    const now = new Date().toISOString()
    const record: ThemeClusterRecord = {
      id: generateUuid(),
      user_id: 'demo-user-1',
      competitor_id: input.competitor_id ?? null,
      theme_name: input.theme_name,
      description: input.description ?? null,
      category: input.category ?? null,
      origin: input.origin ?? 'ai',
      sentiment_score: null,
      created_at: now,
      frequency: 0,
      first_observed_at: now,
      latest_observed_at: now,
      sentiment_breakdown: { positive: 0, neutral: 0, negative: 0 },
      quotes: [],
    }
    db.theme_clusters.unshift(record)
    saveSandboxDb(db)
    return record
  }
  const { data, error } = await supabase.from('theme_clusters').insert(input).select().single()
  if (error) throw error
  return data as ThemeClusterRecord
}

// ============================================================================
// Types (mirrors DB)
// ============================================================================

export interface CompetitorRecord {
  id: string
  user_id: string
  name: string
  product_name: string | null
  website_url: string | null
  description: string | null
  created_at: string
  updated_at: string
}

export interface ReviewSourceRecord {
  id: string
  competitor_id: string
  source_name: string
  source_url: string | null
  source_type: string | null
  access_method: string | null
  permission_status: string | null
  created_at: string
}

export interface ReviewRecord {
  id: string
  competitor_id: string
  source_id: string | null
  external_review_id: string | null
  reviewer_label: string | null
  review_text: string | null
  rating: number | null
  review_date: string | null
  collected_at: string
  source_url: string | null
  created_at: string
  source?: ReviewSourceRecord | null
  analysis?: AiAnalysisRecord | null
}

export interface AiAnalysisRecord {
  id: string
  review_id: string
  sentiment: string | null
  sentiment_score: number | null
  confidence_score: number | null
  strengths: Record<string, unknown> | null
  complaints: Record<string, unknown> | null
  feature_requests: Record<string, unknown> | null
  model_name: string | null
  analyzed_at: string
}

export interface ThemeRecord {
  id: string
  user_id: string
  competitor_id: string | null
  theme_name: string
  description: string | null
  category: string | null
  origin: string | null
  sentiment_score: number | null
  created_at: string
}

export interface ThemeSummary {
  id: string
  theme_name: string
  description: string | null
  category: string | null
}

export interface ReviewThemeRecord {
  id: string
  review_id: string
  theme_id: string
  relevance_score: number
  created_at: string
}

export interface ImportRunRecord {
  id: string
  user_id: string
  source_label: string
  source_type: string
  import_type: string
  file_name: string | null
  total_rows: number
  success_count: number
  failure_count: number
  duplicate_count: number
  status: string
  created_at: string
  completed_at: string | null
}

export interface ImportRunErrorRecord {
  id: string
  import_run_id: string
  row_index: number
  row_values: Record<string, string | null> | null
  error_code: string
  error_message: string
  reviewed: boolean
  resolved_at: string | null
  created_at: string
}

export interface SourceRecord {
  id: string
  user_id: string
  source_name: string
  source_type: string
  source_url: string | null
  access_method: string | null
  permission_status: string
  permission_notes: string | null
  tos_verified?: boolean
  robots_compliant?: boolean
  rate_limit_rpm?: number | null
  auth_requirement?: string | null
  copyright_notes?: string | null
  last_successful_collection_at: string | null
  last_collection_status?: string | null
  last_collection_error?: string | null
  scheduled_collection_enabled: boolean
  scheduled_collection_cron: string | null
  data_retention_days: number | null
  created_at: string
  updated_at: string
}

export interface CsvImportPreviewItem {
  rowIndex: number
  values: Record<string, string | null>
  status: 'valid' | 'invalid'
  errors: string[]
  mappedCompetitorId: string | null
  matchedExternalId: string | null
  isDuplicate: boolean
  existingReviewId: string | null
}

export interface CsvImportColumnSummary {
  competitorName: string | null
  productName: string | null
  reviewText: string | null
  rating: string | null
  reviewDate: string | null
  sourceName: string | null
  sourceUrl: string | null
  externalReviewId: string | null
}

export interface CsvImportValidationResult {
  columns: string[]
  preview: CsvImportPreviewItem[]
  columnSummary: CsvImportColumnSummary
  requiredFound: string[]
  missingRequired: string[]
  totalRows: number
}

export interface CsvImportResult {
  runId: string
  totalRows: number
  successCount: number
  failureCount: number
  duplicateCount: number
  errors: ImportRunErrorRecord[]
}

export interface ThemeClusterRecord {
  id: string
  user_id: string
  competitor_id: string | null
  theme_name: string
  description: string | null
  category: string | null
  origin: string | null
  sentiment_score: number | null
  created_at: string
  frequency: number
  first_observed_at: string
  latest_observed_at: string
  sentiment_breakdown: Record<string, number> | null
  quotes:
    | { text: string; review_id: string; competitor_id: string; date: string; sentiment: string }[]
    | null
}

export interface ThemeClusterHistoryRecord {
  id: string
  theme_cluster_id: string
  period: string
  frequency: number
  sentiment_score: number | null
  sentiment_breakdown: Record<string, number> | null
  recorded_at: string
}

export interface ReportRecord {
  id: string
  user_id: string
  title: string
  report_type: string | null
  date_from: string | null
  date_to: string | null
  report_content: Record<string, unknown> | null
  created_at: string
}
