import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Plus, Pencil, Trash2, X } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { StatCard } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import {
  getCompetitors,
  createCompetitor,
  updateCompetitor,
  deleteCompetitor,
  getReviews,
} from '@/lib/api'
import { CompetitorRecord, ReviewRecord } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { normalizeWebsiteUrl } from '@/lib/utils'

const palette = ['#6D5BD0', '#3B82F6', '#14B8A6', '#F59E0B', '#E11D48', '#8B5CF6']

function mapCompetitor(c: CompetitorRecord): CompetitorUI {
  return {
    id: c.id,
    name: c.name,
    category: c.product_name ?? c.description ?? 'General',
    website: c.website_url ?? '',
    color: palette[Math.floor(Math.random() * palette.length)],
    addedAt: new Date(c.created_at).toISOString().slice(0, 10),
  }
}

interface CompetitorUI {
  id: string
  name: string
  category: string
  website: string
  color: string
  addedAt: string
}

type Draft = Omit<CompetitorUI, 'id' | 'addedAt' | 'color'>
const empty: Draft = { name: '', category: '', website: '' }

export function Competitors() {
  const { user } = useAuth()
  const [list, setList] = useState<CompetitorUI[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<CompetitorUI | 'new' | null>(null)
  const [draft, setDraft] = useState<Draft>(empty)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState(false)

  const [reviewsByCompetitor, setReviewsByCompetitor] = useState<Map<string, ReviewRecord[]>>(
    new Map(),
  )

  useEffect(() => {
    let cancelled = false
    const fetch = async () => {
      try {
        const records = await getCompetitors()
        if (!cancelled) setList(records.map(mapCompetitor))
        try {
          const reviews = await getReviews()
          if (!cancelled) {
            const map = new Map<string, ReviewRecord[]>()
            reviews.forEach((r) => {
              const list = map.get(r.competitor_id) ?? []
              list.push(r)
              map.set(r.competitor_id, list)
            })
            setReviewsByCompetitor(map)
          }
        } catch {
          // ignore
        }
      } catch (err: any) {
        toast(err?.message ?? 'Failed to load competitors.', 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetch()
    return () => {
      cancelled = true
    }
  }, [])

  const open = (c: CompetitorUI | 'new') => {
    setEditing(c)
    setDraft(c === 'new' ? empty : { name: c.name, category: c.category, website: c.website })
  }

  const save = async () => {
    if (!draft.name.trim() || !draft.website.trim()) {
      toast('Name and website are required.', 'error')
      return
    }
    const cleanWebsite = normalizeWebsiteUrl(draft.website)
    if (!cleanWebsite) {
      toast('Website must be a valid http:// or https:// URL.', 'error')
      return
    }
    setSaving(true)
    try {
      if (editing === 'new') {
        const record = await createCompetitor({
          name: draft.name.trim(),
          product_name: draft.category.trim() || null,
          website_url: cleanWebsite,
          description: null,
          user_id: user?.id,
        })
        setList((l) => [...l, mapCompetitor(record)])
        toast(`${draft.name} added.`, 'success')
      } else if (editing) {
        const record = await updateCompetitor(editing.id, {
          name: draft.name.trim(),
          product_name: draft.category.trim() || null,
          website_url: cleanWebsite,
        })
        setList((l) => l.map((c) => (c.id === editing.id ? mapCompetitor(record) : c)))
        toast('Competitor updated.', 'success')
      }
      setEditing(null)
    } catch (err: any) {
      toast(err?.message ?? 'Save failed.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id: string) => {
    const c = list.find((x) => x.id === id)
    try {
      await deleteCompetitor(id)
      setList((l) => l.filter((x) => x.id !== id))
      setConfirmId(null)
      toast(`${c?.name ?? 'Competitor'} removed.`, 'success')
    } catch (err: any) {
      toast(err?.message ?? 'Delete failed.', 'error')
    }
  }

  const shown = list.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Competitors</h1>
          <p className="text-sm text-muted">Products you are monitoring for customer feedback</p>
        </div>
        <div className="flex gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter competitors"
            className="h-9 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
          />
          <button
            onClick={() => open('new')}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink/85"
          >
            <Plus size={15} /> Add competitor
          </button>
        </div>
      </div>

      {loading ? (
        <Card className="grid place-items-center p-12 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
          <p className="mt-3 text-sm text-muted">Loading competitors…</p>
        </Card>
      ) : shown.length === 0 ? (
        <Card className="grid place-items-center p-12 text-center">
          <p className="font-medium">{q ? `No competitors match “${q}”` : 'No competitors yet'}</p>
          <p className="mt-1 text-sm text-muted">
            {q
              ? 'Try a different name or add a new competitor.'
              : 'Add your first competitor to start monitoring feedback.'}
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => {
            const rs = reviewsByCompetitor.get(c.id) ?? []
            const rated = rs.filter(
              (r) => typeof r.rating === 'number' && Number.isFinite(r.rating),
            )
            const avg = rated.length
              ? (rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length).toFixed(1)
              : '–'
            return (
              <Card key={c.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <span
                      className="grid h-10 w-10 place-items-center rounded-xl text-sm font-semibold text-white"
                      style={{ background: c.color }}
                    >
                      {c.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <Link to={`/competitors/${c.id}`} className="font-medium hover:text-lavender">
                        {c.name}
                      </Link>
                      <p className="text-xs text-muted">{c.category}</p>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => open(c)}
                      className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
                      aria-label={`Edit ${c.name}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => setConfirmId(c.id)}
                      className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Delete ${c.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="mt-5 flex gap-6 text-sm">
                  <div>
                    <div className="text-xs text-muted">Reviews</div>
                    <div className="font-semibold tabular-nums">{rs.length}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Avg rating</div>
                    <div className="font-semibold tabular-nums">{avg}</div>
                  </div>
                  <div className="ml-auto self-end">
                    <Badge tone="blue" className="text-lavender">
                      {c.website ?? ''}
                    </Badge>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-40 grid place-items-center bg-ink/30 p-4"
          onClick={() => setEditing(null)}
        >
          <Card className="w-full max-w-md p-6">
            <div onClick={(e) => e.stopPropagation()}>
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-lg font-semibold">
                  {editing === 'new' ? 'Add competitor' : 'Edit competitor'}
                </h2>
                <button
                  onClick={() => setEditing(null)}
                  className="text-muted hover:text-ink"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-4">
                {(['name', 'category', 'website'] as const).map((k) => (
                  <label key={k} className="block">
                    <span className="mb-1.5 block text-xs font-medium capitalize text-muted">
                      {k}
                    </span>
                    <input
                      value={draft[k]}
                      onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                      className="h-10 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-lavender focus:ring-2 focus:ring-lavender/20"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  onClick={() => setEditing(null)}
                  className="h-9 rounded-xl border border-line px-4 text-sm hover:bg-canvas"
                >
                  Cancel
                </button>
                <button
                  onClick={save}
                  disabled={saving}
                  className="h-9 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {confirmId && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-ink/30 p-4">
          <Card className="w-full max-w-sm p-6">
            <h2 className="font-semibold">Delete competitor?</h2>
            <p className="mt-1 text-sm text-muted">
              Its reviews and sources will be removed from your account.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setConfirmId(null)}
                className="h-9 rounded-xl border border-line px-4 text-sm hover:bg-canvas"
              >
                Cancel
              </button>
              <button
                onClick={() => remove(confirmId)}
                className="h-9 rounded-xl bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700"
              >
                Delete
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}

export function CompetitorDetail() {
  const { id } = useParams<{ id: string }>()
  const [competitor, setCompetitor] = useState<CompetitorUI | null>(null)
  const [loading, setLoading] = useState(Boolean(id))
  const [reviewsList, setReviewsList] = useState<ReviewRecord[]>([])
  const [error, setError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    Promise.all([getCompetitors(), getReviews(id).catch(() => [] as ReviewRecord[])])
      .then(([all, reviews]) => {
        const record = all.find((c) => c.id === id)
        if (!record) throw new Error('Competitor not found')
        if (!cancelled) {
          setCompetitor(mapCompetitor(record))
          setReviewsList(reviews)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Competitor not found')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) {
    return (
      <div className="space-y-6">
        <Link
          to="/competitors"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <X size={14} className="inline mr-1.5" /> Competitors
        </Link>
        <Card className="grid place-items-center p-12 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
          <p className="mt-3 text-sm text-muted">Loading competitor…</p>
        </Card>
      </div>
    )
  }

  if (error || !competitor) {
    return (
      <div className="space-y-6">
        <Link
          to="/competitors"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <X size={14} className="inline mr-1.5" /> Competitors
        </Link>
        <Card className="grid place-items-center p-12 text-center">
          <p className="font-medium">{error ?? 'Competitor not found'}</p>
          <Link to="/" className="mt-3 text-sm text-lavender hover:underline">
            Back to dashboard
          </Link>
        </Card>
      </div>
    )
  }

  const pct = (s: string) => {
    if (!reviewsList.length) return 0
    const count = reviewsList.filter((r) => (r.analysis?.sentiment ?? 'neutral') === s).length
    return Math.round((count / reviewsList.length) * 100)
  }

  return (
    <div className="space-y-6">
      <Link
        to="/competitors"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <X size={14} className="inline mr-1.5" /> Competitors
      </Link>
      <div className="flex items-center gap-3">
        <span
          className="grid h-12 w-12 place-items-center rounded-xl text-white font-semibold"
          style={{ background: competitor.color }}
        >
          {competitor.name.slice(0, 2).toUpperCase()}
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{competitor.name}</h1>
          <p className="text-sm text-muted">
            {competitor.category} · {competitor.website} · added {competitor.addedAt}
          </p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Reviews" value={String(reviewsList.length)} />
        <StatCard label="Positive" value={`${pct('positive')}%`} />
        <StatCard label="Neutral" value={`${pct('neutral')}%`} />
        <StatCard label="Negative" value={`${pct('negative')}%`} />
      </div>
      <Card className="p-5">
        <div className="flex items-start justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Recent reviews</h2>
            <p className="mt-0.5 text-xs text-muted">From connected review sources</p>
          </div>
        </div>
        <ul className="divide-y divide-line">
          {reviewsList.slice(0, 20).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <span className="truncate">{r.review_text ?? r.external_review_id ?? r.id}</span>
              {r.analysis ? (
                <Badge tone={r.analysis.sentiment ?? 'default'}>
                  {r.analysis.sentiment ?? 'pending'}
                </Badge>
              ) : (
                <Badge tone="default">pending</Badge>
              )}
            </li>
          ))}
          {reviewsList.length === 0 && (
            <li className="px-5 py-4 text-sm text-muted">
              No reviews yet. Import or connect a review source to start collecting feedback.
            </li>
          )}
        </ul>
      </Card>
    </div>
  )
}

export function NotFoundBlock({ label }: { label: string }) {
  return (
    <Card className="grid place-items-center p-12 text-center">
      <p className="font-medium">{label}</p>
      <Link to="/" className="mt-3 text-sm text-lavender hover:underline">
        Back to dashboard
      </Link>
    </Card>
  )
}
