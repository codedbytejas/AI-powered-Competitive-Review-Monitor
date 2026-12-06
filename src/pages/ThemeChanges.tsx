import { useState, useEffect } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Calendar, Tag, Loader2 } from 'lucide-react'
import { getTheme } from '@/lib/api'
import { ThemeRecord } from '@/lib/api'

export function ThemeChanges() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [theme, setTheme] = useState<ThemeRecord | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    const fetchData = async () => {
      try {
        const data = await getTheme(id)
        if (!cancelled) {
          setTheme(data)
        }
      } catch (err) {
        if (!cancelled) {
          setError(String(err))
        }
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
  }, [id])

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Theme Changes</h1>
          <p className="text-sm text-muted">Track how themes evolve over time</p>
        </div>
        <Card className="grid place-items-center p-16 text-centered">
          <Loader2 size={32} className="animate-spin text-lavender" />
          <p className="mt-3 text-sm text-muted">Loading theme changes…</p>
        </Card>
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Theme Changes</h1>
          <p className="text-sm text-muted">Track how themes evolve over time</p>
        </div>
        <Card className="grid place-items-center p-16 text-centered">
          <p className="font-medium text-neg">Failed to load theme</p>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <Link to="/theme-explorer" className="mt-4 text-sm text-lavender hover:underline">
            Back to explorer
          </Link>
        </Card>
      </div>
    )
  }

  if (!theme) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Theme Changes</h1>
          <p className="text-sm text-muted">Track how themes evolve over time</p>
        </div>
        <Card className="grid place-items-center p-16 text-centered">
          <Tag className="h-12 w-12 text-muted" />
          <p className="mt-4 font-medium">Theme not found</p>
          <Link to="/theme-explorer" className="mt-3 text-sm text-lavender hover:underline">
            Back to explorer
          </Link>
        </Card>
      </div>
    )
  }

  const competitorName = theme.competitor_id ?? 'None'

  return (
    <div className="space-y-6">
      {/* Back link */}
      <Link
        to="/theme-explorer"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={14} className="inline mr-1.5" /> Theme Explorer
      </Link>

      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Theme Changes</h1>
        <p className="text-sm text-muted">Track how themes evolve over time</p>
      </div>

      {/* Theme overview card */}
      <Card className="p-5">
        <CardHeader
          title={theme.theme_name}
          subtitle={`Theme ${theme.origin === 'ai' ? 'AI-generated' : 'Manual'} · ${theme.category === 'strength' ? 'Strength' : theme.category === 'feature_request' ? 'Feature Request' : 'Complaint'}`}
        />
        <div className="mt-4 space-y-3 text-sm text-muted">
          <div className="flex justify-between">
            <span>Description</span>
            <span className="text-right max-w-xs truncate">
              {theme.description ?? 'No description'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Category</span>
            <span className="capitalize">{theme.category ?? 'complaint'}</span>
          </div>
          <div className="flex justify-between">
            <span>Origin</span>
            <span className="capitalize">{theme.origin ?? 'unknown'}</span>
          </div>
          <div className="flex justify-between">
            <span>Competitor</span>
            <span>{competitorName}</span>
          </div>
          <div className="flex justify-between">
            <span>Created</span>
            <span>{new Date(theme.created_at).toLocaleDateString()}</span>
          </div>
        </div>
      </Card>

      {/* Note about time series */}
      <Card className="p-5">
        <CardHeader title="Time Series Analysis" subtitle="Track theme changes over time" />
        <div className="mt-4 text-sm text-muted space-y-2">
          <p>
            Theme “{theme.theme_name}” was created on{' '}
            {new Date(theme.created_at).toLocaleDateString()}.
          </p>
          <p>
            Currently, time-series data is not available. Theme changes over time would typically
            show:
          </p>
          <ul className="list-disc list-inside space-y-1 text-muted">
            <li>Frequency of reviews mentioning this theme per time period</li>
            <li>Sentiment distribution changes over time</li>
            <li>First and latest observed dates for the theme</li>
            <li>Competitor distribution over time</li>
          </ul>
          <p>
            Connect to a database with historical review data to enable full time-series analysis.
          </p>
        </div>
      </Card>
    </div>
  )
}
