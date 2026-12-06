import { useState, useEffect } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Link, useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  Tag,
  RefreshCw,
  Search,
  Globe,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { getThemes, getReviews, getReviewThemesForTheme } from '@/lib/api'
import { createTheme } from '@/lib/api'
import { ThemeRecord, ReviewRecord, CompetitorRecord } from '@/lib/api'

export function ThemeAnalysis() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [themes, setThemes] = useState<ThemeRecord[]>([])
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([])
  const [refreshLoading, setRefreshLoading] = useState(false)

  // Filter state
  const [filterKind, setFilterKind] = useState<
    'all' | 'complaint' | 'strength' | 'feature_request'
  >('all')
  const [filterCompetitor, setFilterCompetitor] = useState<'all' | string>('all')
  const [searchQuery, setSearchQuery] = useState('')

  // Selected theme detail state
  const [selectedTheme, setSelectedTheme] = useState<ThemeRecord | null>(null)
  const [themeReviews, setThemeReviews] = useState<ReviewRecord[]>([])
  const [loadingThemeReviews, setLoadingThemeReviews] = useState(false)

  // Create theme dialog state
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [newThemeName, setNewThemeName] = useState('')
  const [newThemeDescription, setNewThemeDescription] = useState('')
  const [newThemeCategory, setNewThemeCategory] = useState<
    'complaint' | 'strength' | 'feature_request'
  >('complaint')
  const [newThemeOrigin, setNewThemeOrigin] = useState<'ai' | 'manual'>('manual')
  const [newThemeCompetitorId, setNewThemeCompetitorId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  // Fetch all data
  useEffect(() => {
    if (!user) return
    let cancelled = false
    const fetchData = async () => {
      try {
        const [themesData, reviewsData] = await Promise.all([getThemes(), getReviews()])
        if (!cancelled) {
          setThemes(themesData)
          setReviews(reviewsData)
          // Extract unique competitors from reviews
          const uniqueCompetitors = new Map<string, CompetitorRecord>()
          reviewsData.forEach((r) => {
            uniqueCompetitors.set(r.competitor_id, {
              id: r.competitor_id,
              user_id: '',
              name: r.competitor_id,
              product_name: null,
              website_url: null,
              description: null,
              created_at: '',
              updated_at: '',
            })
          })
          setCompetitors(Array.from(uniqueCompetitors.values()))
        }
      } catch {
        // empty state handled cleanly
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [user])

  // Fetch theme reviews when selected theme changes
  useEffect(() => {
    if (!selectedTheme) return
    let cancelled = false
    const fetchReviews = async () => {
      try {
        setLoadingThemeReviews(true)
        const reviewLinks = await getReviewThemesForTheme(selectedTheme.id)
        const linked = reviews.filter((r) => reviewLinks.some((link) => link.review_id === r.id))
        if (!cancelled) {
          setThemeReviews(linked)
        }
      } catch {
        // empty state handled cleanly
      } finally {
        if (!cancelled) {
          setLoadingThemeReviews(false)
        }
      }
    }
    fetchReviews()
    return () => {
      cancelled = true
    }
  }, [selectedTheme, reviews])

  // Refresh data
  const refreshData = async () => {
    if (!user) return
    setRefreshLoading(true)
    try {
      const [themesData, reviewsData] = await Promise.all([getThemes(), getReviews()])
      setThemes(themesData)
      setReviews(reviewsData)
    } catch {
      // refresh failure handled cleanly
    } finally {
      setRefreshLoading(false)
    }
  }

  // Create new theme
  const handleCreateTheme = async () => {
    if (!newThemeName.trim()) return
    setCreating(true)
    setCreateError(null)
    try {
      const theme = await createTheme({
        theme_name: newThemeName.trim(),
        description: newThemeDescription.trim() || null,
        category: newThemeCategory,
        origin: newThemeOrigin,
        competitor_id: newThemeCompetitorId,
        sentiment_score: null,
      })
      setThemes((prev) => [theme, ...prev])
      setSelectedTheme(theme)
      setShowCreateDialog(false)
      setNewThemeName('')
      setNewThemeDescription('')
      setNewThemeCategory('complaint')
      setNewThemeOrigin('manual')
      setNewThemeCompetitorId(null)
      setCreateError(null)
    } catch (err) {
      setCreateError(String(err))
    } finally {
      setCreating(false)
    }
  }

  // Filter themes
  const filteredThemes = themes
    .filter((theme) => {
      // Category filter
      if (filterKind !== 'all') {
        if (filterKind === 'complaint' && theme.category !== 'complaint') return false
        if (filterKind === 'strength' && theme.category !== 'strength') return false
        if (filterKind === 'feature_request' && theme.category !== 'feature_request') return false
      }
      // Competitor filter
      if (filterCompetitor !== 'all' && theme.competitor_id !== filterCompetitor) {
        return false
      }
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase()
        const matchesThemeName = theme.theme_name.toLowerCase().includes(query)
        const matchesDescription = theme.description?.toLowerCase().includes(query)
        if (!matchesThemeName && !matchesDescription) return false
      }
      return true
    })
    .sort((a, b) => (b.sentiment_score ?? 0) - (a.sentiment_score ?? 0))

  // Competitor options for filter and create dialog
  const competitorOptions = [
    { value: 'all', label: 'All Competitors' },
    ...competitors.map((c) => ({ value: c.id, label: c.name })),
  ]

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Loader2 size={24} className="animate-spin text-lavender" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Theme Analysis</h1>
            <p className="text-sm text-muted">Analyzing themes and sentiment patterns</p>
          </div>
        </div>
        <Card className="grid place-items-center p-16 text-centered">
          <Loader2 size={32} className="animate-spin text-lavender" />
          <p className="mt-3 text-sm text-muted">Loading themes…</p>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/theme-explorer"
            className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
          >
            <ArrowLeft size={14} className="inline mr-1.5" /> Theme Explorer
          </Link>
          <Loader2 size={16} className="animate-spin text-lavender" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Theme Analysis</h1>
            <p className="text-sm text-muted">Deep dive into theme patterns and sentiment</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refreshData}
            disabled={refreshLoading}
            className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
          >
            {refreshLoading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Refreshing
              </>
            ) : (
              <>
                <RefreshCw size={14} /> Refresh
              </>
            )}
          </button>
          <button
            onClick={() => setShowCreateDialog(true)}
            className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg bg-ink text-white hover:bg-ink/90 transition-colors"
          >
            <Search size={14} /> Add Theme
          </button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-5">
        <CardHeader
          title="Filters"
          subtitle="Narrow down themes by category, competitor, and search"
        />
        <div className="mt-4 flex flex-wrap gap-4">
          {/* Category filter */}
          <select
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value as any)}
            className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface"
          >
            <option value="all">All Categories</option>
            <option value="complaint">Complaints</option>
            <option value="strength">Strengths</option>
            <option value="feature_request">Feature Requests</option>
          </select>

          {/* Competitor filter */}
          <select
            value={filterCompetitor}
            onChange={(e) => setFilterCompetitor(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface"
          >
            <option value="all">All Competitors</option>
            {competitors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
            <input
              type="text"
              placeholder="Search themes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 w-64 px-3 text-sm rounded-lg border border-line bg-surface"
            />
          </div>

          {/* Clear filters */}
          <button
            onClick={() => {
              setFilterKind('all')
              setFilterCompetitor('all')
              setSearchQuery('')
            }}
            className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
          >
            Clear Filters
          </button>
        </div>
      </Card>

      {/* Theme list or detail view */}
      {selectedTheme ? (
        <ThemeDetail
          theme={selectedTheme}
          reviews={reviews}
          competitors={competitors}
          themeReviews={themeReviews}
          loadingThemeReviews={loadingThemeReviews}
          onClear={() => setSelectedTheme(null)}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {filteredThemes.map((theme) => (
            <Card
              key={theme.id}
              className="p-5 hover:border-lavender transition-colors cursor-pointer"
              onClick={() => setSelectedTheme(theme)}
            >
              <div className="space-y-4">
                {/* Theme header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold truncate">{theme.theme_name}</h3>
                      {theme.origin === 'ai' && <Badge>AI</Badge>}
                      {theme.origin === 'manual' && <Badge>Manual</Badge>}
                    </div>
                    {theme.description && (
                      <p className="mt-1 text-sm text-muted line-clamp-2">{theme.description}</p>
                    )}
                  </div>
                  <Badge
                    tone={
                      theme.category === 'strength'
                        ? 'positive'
                        : theme.category === 'feature_request'
                          ? 'blue'
                          : 'negative'
                    }
                    className="shrink-0"
                  >
                    {theme.category === 'strength'
                      ? 'Strength'
                      : theme.category === 'feature_request'
                        ? 'Request'
                        : 'Complaint'}
                  </Badge>
                </div>

                {/* Metadata */}
                <div className="flex flex-wrap gap-4 text-xs text-muted">
                  <span className="flex items-center gap-1">
                    <Calendar size={12} />
                    {new Date(theme.created_at).toLocaleDateString()}
                  </span>
                  {theme.competitor_id && (
                    <span className="flex items-center gap-1">
                      <Globe size={12} />
                      {competitors.find((c) => c.id === theme.competitor_id)?.name ?? 'Unknown'}
                    </span>
                  )}
                </div>

                {/* Review score bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted">
                    <span>Sentiment Score</span>
                    <span className="tabular-nums font-medium">
                      {theme.sentiment_score?.toFixed(2) ?? '—'}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-lavender"
                      style={{
                        width: `${theme.sentiment_score ? Math.min((theme.sentiment_score / 10) * 100, 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>

                {/* View details button */}
                <div className="flex justify-end">
                  <button
                    className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
                    onClick={(e) => {
                      e.stopPropagation()
                      navigate(`/theme/${theme.id}`)
                    }}
                  >
                    View Details
                  </button>
                </div>
              </div>
            </Card>
          ))}

          {/* Empty state */}
          {filteredThemes.length === 0 && (
            <Card className="grid place-items-center p-16 text-centered col-span-full">
              <Search className="h-12 w-12 text-muted" />
              <p className="mt-4 font-medium">No themes found</p>
              <p className="mt-1 text-sm text-muted">
                Try adjusting your filters or create a new theme
              </p>
            </Card>
          )}
        </div>
      )}

      {/* Create Theme Dialog */}
      {showCreateDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Create New Theme</h2>
              <button
                onClick={() => setShowCreateDialog(false)}
                className="p-1 rounded hover:bg-line/50 text-muted"
              >
                <span className="text-lg">×</span>
              </button>
            </div>
            <p className="text-sm text-muted mb-4">
              Add a manual theme to track specific feedback patterns
            </p>

            <div className="space-y-4">
              {/* Theme name */}
              <div>
                <label className="text-sm font-medium block mb-1">Theme Name</label>
                <input
                  type="text"
                  placeholder="e.g., Poor customer support"
                  value={newThemeName}
                  onChange={(e) => setNewThemeName(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-line bg-surface"
                />
              </div>

              {/* Description */}
              <div>
                <label className="text-sm font-medium block mb-1">Description</label>
                <textarea
                  placeholder="Describe the theme and its significance..."
                  value={newThemeDescription}
                  onChange={(e) => setNewThemeDescription(e.target.value)}
                  rows={3}
                  className="w-full px-3 text-sm rounded-lg border border-line bg-surface resize-none"
                />
              </div>

              {/* Category */}
              <div>
                <label className="text-sm font-medium block mb-1">Category</label>
                <select
                  value={newThemeCategory}
                  onChange={(e) => setNewThemeCategory(e.target.value as any)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-line bg-surface"
                >
                  <option value="complaint">Complaint</option>
                  <option value="strength">Strength</option>
                  <option value="feature_request">Feature Request</option>
                </select>
              </div>

              {/* Origin */}
              <div>
                <label className="text-sm font-medium block mb-1">Origin</label>
                <select
                  value={newThemeOrigin}
                  onChange={(e) => setNewThemeOrigin(e.target.value as any)}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-line bg-surface"
                >
                  <option value="manual">Manual</option>
                  <option value="ai">AI-generated</option>
                </select>
              </div>

              {/* Competitor */}
              <div>
                <label className="text-sm font-medium block mb-1">Competitor (optional)</label>
                <select
                  value={newThemeCompetitorId ?? 'all'}
                  onChange={(e) =>
                    setNewThemeCompetitorId(e.target.value === 'all' ? null : e.target.value)
                  }
                  className="w-full h-9 px-3 text-sm rounded-lg border border-line bg-surface"
                >
                  <option value="all">None</option>
                  {competitors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Error */}
              {createError && (
                <div className="flex items-center gap-2 text-sm text-rose-600">
                  <AlertCircle size={16} />
                  {createError}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowCreateDialog(false)}
                className="px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateTheme}
                disabled={creating || !newThemeName.trim()}
                className="px-3 py-1.5 text-sm rounded-lg bg-ink text-white hover:bg-ink/90 transition-colors disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create Theme'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Theme detail component
interface ThemeDetailProps {
  theme: ThemeRecord
  reviews: ReviewRecord[]
  competitors: CompetitorRecord[]
  themeReviews: ReviewRecord[]
  loadingThemeReviews: boolean
  onClear: () => void
}

function ThemeDetail({
  theme,
  reviews,
  competitors,
  themeReviews,
  loadingThemeReviews,
  onClear,
}: ThemeDetailProps) {
  const navigate = useNavigate()
  const competitorName = competitors.find((c) => c.id === theme.competitor_id)?.name || 'Unknown'

  const positiveCount = themeReviews.filter((r) => getSentiment(r) === 'positive').length
  const neutralCount = themeReviews.filter((r) => getSentiment(r) === 'neutral').length
  const negativeCount = themeReviews.filter((r) => getSentiment(r) === 'negative').length
  const totalReviews = themeReviews.length

  if (loadingThemeReviews) {
    return (
      <Card className="p-6">
        <div className="flex items-center justify-center p-8">
          <Loader2 size={32} className="animate-spin text-lavender" />
          <p className="mt-3 text-sm text-muted">Loading theme details…</p>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* Theme header */}
      <Card className="p-6">
        <div className="space-y-4">
          {/* Title and badges */}
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-xl font-semibold">{theme.theme_name}</h2>
            <Badge
              tone={
                theme.category === 'strength'
                  ? 'positive'
                  : theme.category === 'feature_request'
                    ? 'blue'
                    : 'negative'
              }
            >
              {theme.category === 'strength'
                ? 'Strength'
                : theme.category === 'feature_request'
                  ? 'Request'
                  : 'Complaint'}
            </Badge>
            {theme.origin === 'ai' && <Badge>AI-generated</Badge>}
            {theme.origin === 'manual' && <Badge>Manual</Badge>}
            {theme.competitor_id && <Badge>{competitorName}</Badge>}
          </div>

          {/* Description */}
          {theme.description && <p className="text-muted">{theme.description}</p>}

          {/* Metadata */}
          <div className="flex flex-wrap gap-4 text-sm text-muted">
            <span className="flex items-center gap-2">
              <Calendar size={14} />
              Created {new Date(theme.created_at).toLocaleDateString()}
            </span>
            <span className="flex items-center gap-2">
              <Globe size={14} />
              Competitor: {competitorName}
            </span>
            {theme.sentiment_score && (
              <span className="flex items-center gap-2">
                <Tag size={14} />
                Sentiment Score: {theme.sentiment_score.toFixed(2)}
              </span>
            )}
          </div>
        </div>
      </Card>

      {/* Sentiment distribution */}
      <Card className="p-5">
        <CardHeader title="Sentiment Distribution" subtitle="Breakdown of review sentiments" />
        <div className="mt-4 space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted">Positive</span>
            <span className="font-medium text-emerald-600">{positiveCount} reviews</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted">Neutral</span>
            <span className="font-medium">{neutralCount} reviews</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted">Negative</span>
            <span className="font-medium text-rose-600">{negativeCount} reviews</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full rounded-full bg-emerald-400"
              style={{ width: `${totalReviews > 0 ? (positiveCount / totalReviews) * 100 : 0}%` }}
            />
            <div
              className="h-full rounded-full bg-slate-400"
              style={{ width: `${totalReviews > 0 ? (neutralCount / totalReviews) * 100 : 0}%` }}
            />
            <div
              className="h-full rounded-full bg-rose-400"
              style={{ width: `${totalReviews > 0 ? (negativeCount / totalReviews) * 100 : 0}%` }}
            />
          </div>
        </div>
      </Card>

      {/* Supporting reviews */}
      <Card className="p-5">
        <CardHeader
          title="Supporting Reviews"
          subtitle={`${totalReviews} reviews linked to this theme`}
        />
        <div className="mt-4 space-y-3">
          {themeReviews.slice(0, 5).map((review) => {
            const sentiment = getSentiment(review)
            return (
              <Link
                key={review.id}
                to={`/review/${review.id}`}
                className="block p-3 rounded-lg border border-line hover:border-lavender transition-colors"
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {review.review_text?.slice(0, 100) ?? 'No text'}
                    </p>
                    <p className="mt-1 text-xs text-muted line-clamp-2">
                      {review.review_text ?? 'No review text available'}
                    </p>
                  </div>
                  <Badge
                    tone={
                      sentiment === 'positive'
                        ? 'positive'
                        : sentiment === 'negative'
                          ? 'negative'
                          : 'default'
                    }
                    className="shrink-0"
                  >
                    {sentiment}
                  </Badge>
                </div>
                <div className="mt-2 text-xs text-muted">
                  {new Date(review.created_at).toLocaleDateString()}
                  {theme.competitor_id && <> · {competitorName}</>}
                </div>
              </Link>
            )
          })}
          {themeReviews.length > 5 && (
            <button
              className="w-full mt-2 px-3 py-1.5 text-sm rounded-lg border border-line bg-surface text-muted hover:text-ink hover:border-lavender transition-colors"
              onClick={() => navigate(`/theme/${theme.id}`)}
            >
              View all {themeReviews.length} reviews
            </button>
          )}
          {themeReviews.length === 0 && (
            <p className="text-sm text-muted">No reviews linked to this theme</p>
          )}
        </div>
      </Card>
    </div>
  )
}

// Helper to get sentiment from review
function getSentiment(review: ReviewRecord): 'positive' | 'neutral' | 'negative' {
  const analysis = review.analysis
  if (analysis?.sentiment) {
    return analysis.sentiment as 'positive' | 'neutral' | 'negative'
  }
  return 'neutral'
}
