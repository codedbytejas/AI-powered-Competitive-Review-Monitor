import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth'
import { sanitizeHttpUrl } from '@/lib/utils'
import {
  getSources,
  createSource,
  updateSource,
  deleteSource,
  recordSourceCollection,
  isAutomationPermitted,
  getCompetitors,
  createCompetitor,
  createReview,
  getReviews,
  type SourceRecord,
} from '@/lib/api'
import {
  Plus,
  Trash2,
  RefreshCw,
  Globe,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Clock,
  Upload,
} from 'lucide-react'

const PERMISSION_LABELS: Record<string, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  user_provided: 'User provided',
  public_feed: 'Public feed',
  restricted: 'Restricted',
}

const PERMISSION_TONE: Record<string, 'default' | 'positive' | 'negative' | 'neutral'> = {
  pending: 'neutral',
  approved: 'positive',
  user_provided: 'default',
  public_feed: 'positive',
  restricted: 'negative',
}

const SOURCE_TYPE_LABELS: Record<string, string> = {
  api_integration: 'Approved API integration',
  user_dataset: 'User-provided dataset',
  public_feed: 'Permitted public review feed',
  manual_csv: 'Manual CSV import',
}

const DEFAULT_FORM: Partial<SourceRecord> = {
  source_name: '',
  source_type: 'user_dataset',
  source_url: '',
  access_method: '',
  permission_status: 'user_provided',
  permission_notes: '',
  tos_verified: false,
  robots_compliant: false,
  rate_limit_rpm: 10,
  auth_requirement: '',
  copyright_notes: '',
  scheduled_collection_enabled: false,
  scheduled_collection_cron: '0 6 * * *',
  data_retention_days: 90,
}

export function SourceManagement() {
  const { user } = useAuth()
  const [sources, setSources] = useState<SourceRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Partial<SourceRecord>>(DEFAULT_FORM)
  const [collectingId, setCollectingId] = useState<string | null>(null)
  const [collectingStatus, setCollectingStatus] = useState<
    'success' | 'failure' | 'partial' | 'skipped' | null
  >(null)
  const [collectionErrorNote, setCollectionErrorNote] = useState('')
  const [fetchingFeedId, setFetchingFeedId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await getSources()
      setSources(list)
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to load sources.', 'error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getSources()
      .then((list) => {
        if (!cancelled) setSources(list)
      })
      .catch((err: unknown) => {
        if (!cancelled)
          toast(err instanceof Error ? err.message : 'Failed to load sources.', 'error')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const openAdd = useCallback(() => {
    setForm({ ...DEFAULT_FORM })
    setAdding(true)
    setEditingId(null)
  }, [])

  const openEdit = useCallback((s: SourceRecord) => {
    setForm({
      source_name: s.source_name,
      source_type: s.source_type,
      source_url: s.source_url ?? '',
      access_method: s.access_method ?? '',
      permission_status: s.permission_status ?? 'pending',
      permission_notes: s.permission_notes ?? '',
      tos_verified: s.tos_verified ?? false,
      robots_compliant: s.robots_compliant ?? false,
      rate_limit_rpm: s.rate_limit_rpm ?? 10,
      auth_requirement: s.auth_requirement ?? '',
      copyright_notes: s.copyright_notes ?? '',
      scheduled_collection_enabled: s.scheduled_collection_enabled,
      scheduled_collection_cron: s.scheduled_collection_cron ?? '0 6 * * *',
      data_retention_days: s.data_retention_days ?? 90,
    })
    setEditingId(s.id)
    setAdding(false)
  }, [])

  const closeForm = useCallback(() => {
    setAdding(false)
    setEditingId(null)
    setForm({ ...DEFAULT_FORM })
  }, [])

  const automationAllowedForForm = isAutomationPermitted(form.permission_status)

  const submit = useCallback(async () => {
    if (!user?.id) {
      toast('Sign in to manage review sources.', 'error')
      return
    }
    if (!form.source_name?.trim()) {
      toast('Source name is required.', 'error')
      return
    }
    if (!form.source_type) {
      toast('Source type is required.', 'error')
      return
    }
    const cleanUrl = form.source_url?.trim() || null
    if (cleanUrl && !sanitizeHttpUrl(cleanUrl)) {
      toast('Source URL must be a valid http:// or https:// URL.', 'error')
      return
    }

    const permissionStatus = form.permission_status ?? 'pending'
    const scheduleEnabled = Boolean(
      form.scheduled_collection_enabled && isAutomationPermitted(permissionStatus),
    )
    if (form.scheduled_collection_enabled && !isAutomationPermitted(permissionStatus)) {
      toast(
        'Scheduled collection is only allowed when permission status is Approved or Public feed.',
        'error',
      )
      return
    }
    if (scheduleEnabled && !form.tos_verified) {
      toast('Confirm Terms of Service compliance before enabling scheduled collection.', 'error')
      return
    }

    try {
      if (adding) {
        const created = await createSource({
          user_id: user.id,
          source_name: form.source_name.trim(),
          source_type: form.source_type,
          source_url: cleanUrl,
          access_method: form.access_method?.trim() || null,
          permission_status: permissionStatus,
          permission_notes: form.permission_notes?.trim() || null,
          tos_verified: Boolean(form.tos_verified),
          robots_compliant: Boolean(form.robots_compliant),
          rate_limit_rpm: typeof form.rate_limit_rpm === 'number' ? form.rate_limit_rpm : null,
          auth_requirement: form.auth_requirement?.trim() || null,
          copyright_notes: form.copyright_notes?.trim() || null,
          scheduled_collection_enabled: scheduleEnabled,
          scheduled_collection_cron: scheduleEnabled
            ? form.scheduled_collection_cron?.trim() || '0 6 * * *'
            : null,
          data_retention_days: form.data_retention_days ?? null,
        })
        setSources((prev) => [created, ...prev])
        toast('Source added.', 'success')
      } else if (editingId) {
        const updated = await updateSource(editingId, {
          source_name: form.source_name.trim(),
          source_type: form.source_type,
          source_url: cleanUrl,
          access_method: form.access_method?.trim() || null,
          permission_status: permissionStatus,
          permission_notes: form.permission_notes?.trim() || null,
          tos_verified: Boolean(form.tos_verified),
          robots_compliant: Boolean(form.robots_compliant),
          rate_limit_rpm: typeof form.rate_limit_rpm === 'number' ? form.rate_limit_rpm : null,
          auth_requirement: form.auth_requirement?.trim() || null,
          copyright_notes: form.copyright_notes?.trim() || null,
          scheduled_collection_enabled: scheduleEnabled,
          scheduled_collection_cron: scheduleEnabled
            ? form.scheduled_collection_cron?.trim() || '0 6 * * *'
            : null,
          data_retention_days: form.data_retention_days ?? null,
        })
        setSources((prev) => prev.map((s) => (s.id === editingId ? updated : s)))
        toast('Source updated.', 'success')
      }
      closeForm()
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Save failed.', 'error')
    }
  }, [user, adding, editingId, form, closeForm])

  const remove = useCallback(async (id: string) => {
    if (!window.confirm('Delete this source?')) return
    try {
      await deleteSource(id)
      setSources((prev) => prev.filter((s) => s.id !== id))
      toast('Source deleted.', 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    }
  }, [])

  const startCollection = useCallback((s: SourceRecord) => {
    setCollectingId(s.id)
    setCollectingStatus(s.permission_status === 'restricted' ? 'skipped' : 'success')
    setCollectionErrorNote(
      s.permission_status === 'restricted' ? 'Blocked by source access restrictions.' : '',
    )
  }, [])

  const confirmCollection = useCallback(async () => {
    if (collectingId == null || collectingStatus == null) return
    try {
      const updated = await recordSourceCollection(
        collectingId,
        collectingStatus,
        new Date().toISOString(),
        collectionErrorNote.trim() || null,
      )
      setSources((prev) => prev.map((s) => (s.id === collectingId ? updated : s)))
      toast(`Source collection recorded as ${collectingStatus}.`, 'success')
      setCollectingId(null)
      setCollectingStatus(null)
      setCollectionErrorNote('')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Collection recording failed.', 'error')
    }
  }, [collectingId, collectingStatus, collectionErrorNote])

  const cancelCollection = useCallback(() => {
    setCollectingId(null)
    setCollectingStatus(null)
    setCollectionErrorNote('')
  }, [])

  const fetchPermittedFeedNow = useCallback(
    async (s: SourceRecord) => {
      if (!user?.id) {
        toast('Sign in to collect from feeds.', 'error')
        return
      }
      if (!s.source_url || !isAutomationPermitted(s.permission_status) || !s.tos_verified) {
        toast(
          'Feed fetch requires Approved/Public feed status, Terms of Service verified, and a valid URL.',
          'error',
        )
        return
      }
      setFetchingFeedId(s.id)
      try {
        const res = await fetch('/api/collect-feed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceUrl: s.source_url,
            permissionStatus: s.permission_status,
            tosVerified: Boolean(s.tos_verified),
            robotsCompliant: Boolean(s.robots_compliant),
          }),
        })
        const payload = (await res.json()) as {
          reviews?: Array<{
            reviewText: string
            rating: number | null
            reviewDate: string | null
            sourceUrl: string | null
            externalReviewId: string | null
          }>
          error?: string
        }
        if (!res.ok) {
          await recordSourceCollection(
            s.id,
            'failure',
            new Date().toISOString(),
            payload.error ?? 'Feed fetch failed',
          )
          throw new Error(payload.error ?? 'Feed fetch failed')
        }

        const items = payload.reviews ?? []
        const [comps, existing] = await Promise.all([getCompetitors(), getReviews(undefined, 2000)])
        const existingIds = new Set(existing.map((r) => r.external_review_id).filter(Boolean))
        let targetComp = comps[0]
        if (!targetComp) {
          targetComp = await createCompetitor({
            name: s.source_name,
            product_name: s.source_name,
            website_url: s.source_url,
            description: 'Created by permitted feed collection',
            user_id: user.id,
          })
        }

        let inserted = 0
        for (const item of items) {
          if (item.externalReviewId && existingIds.has(item.externalReviewId)) continue
          await createReview({
            competitor_id: targetComp.id,
            external_review_id: item.externalReviewId,
            review_text: item.reviewText,
            rating: item.rating,
            review_date: item.reviewDate,
            source_url: item.sourceUrl,
          })
          inserted++
        }

        const updated = await recordSourceCollection(
          s.id,
          'success',
          new Date().toISOString(),
          null,
        )
        setSources((prev) => prev.map((row) => (row.id === s.id ? updated : row)))
        toast(
          `Collected ${inserted} new review(s) from permitted feed (${items.length - inserted} duplicates skipped).`,
          'success',
        )
      } catch (err: unknown) {
        toast(err instanceof Error ? err.message : 'Feed collection failed.', 'error')
        load()
      } finally {
        setFetchingFeedId(null)
      }
    },
    [user, load],
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Source Monitoring</h1>
          <p className="text-sm text-muted">
            Manage permitted review sources, compliance controls, scheduled collection, and
            collection history.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/import"
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
          >
            <Upload size={14} /> CSV Import
          </Link>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink/85"
          >
            <Plus size={14} />
            Add source
          </button>
        </div>
      </div>

      <Card className="p-4 border-lavender/30 bg-lavender-soft/20">
        <div className="flex items-start gap-2.5 text-xs text-ink/80">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-lavender" />
          <p>
            ReviewRadar AI only collects from authorized sources. Automated schedules are restricted
            to <strong>Approved</strong> or <strong>Public feed</strong> sources with verified Terms
            of Service, robots directives, rate limits, authentication, and retention policies.
            Restricted sources are never scraped or bypassed.
          </p>
        </div>
      </Card>

      {loading ? (
        <Card className="p-8">
          <div className="flex items-center gap-3">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
            <span className="text-sm text-muted">Loading sources…</span>
          </div>
        </Card>
      ) : sources.length === 0 ? (
        <Card className="p-8">
          <div className="flex flex-col items-center gap-2 text-sm text-muted">
            <Globe size={20} className="text-muted" />
            No sources configured yet. Add a permitted source or import a CSV dataset.
          </div>
        </Card>
      ) : (
        <div className="grid gap-4">
          {sources.map((s) => {
            const safeUrl = sanitizeHttpUrl(s.source_url)
            return (
              <Card key={s.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{
                        background:
                          s.permission_status === 'approved' ||
                          s.permission_status === 'public_feed'
                            ? '#16a34a'
                            : s.permission_status === 'restricted'
                              ? '#e11d48'
                              : '#94a3b8',
                      }}
                    />
                    <span className="font-medium">{s.source_name}</span>
                    <Badge tone={PERMISSION_TONE[s.permission_status] ?? 'default'}>
                      {PERMISSION_LABELS[s.permission_status] ?? s.permission_status}
                    </Badge>
                    <Badge tone="blue">{SOURCE_TYPE_LABELS[s.source_type] ?? s.source_type}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {editingId !== s.id && !adding && (
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="h-8 rounded-lg border border-line bg-surface px-2.5 text-xs text-muted hover:bg-canvas hover:text-ink"
                      >
                        Edit
                      </button>
                    )}
                    {editingId !== s.id && !adding && (
                      <button
                        type="button"
                        onClick={() => remove(s.id)}
                        className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-surface text-xs text-muted hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Delete ${s.source_name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    {isAutomationPermitted(s.permission_status) &&
                      s.tos_verified &&
                      s.source_url && (
                        <button
                          type="button"
                          onClick={() => fetchPermittedFeedNow(s)}
                          disabled={fetchingFeedId === s.id}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-lavender bg-lavender-soft px-2.5 text-xs font-medium text-lavender hover:bg-lavender-soft/80 disabled:opacity-50"
                        >
                          <RefreshCw
                            size={12}
                            className={fetchingFeedId === s.id ? 'animate-spin' : ''}
                          />
                          {fetchingFeedId === s.id ? 'Fetching…' : 'Fetch feed'}
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => startCollection(s)}
                      disabled={collectingId === s.id}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs text-muted hover:bg-canvas hover:text-ink disabled:opacity-50"
                    >
                      <RefreshCw
                        size={12}
                        className={collectingId === s.id ? 'animate-spin' : ''}
                      />
                      Record run
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-lavender hover:underline"
                    >
                      <Globe size={11} />
                      {safeUrl}
                    </a>
                  )}
                  {s.access_method && <span>Access: {s.access_method}</span>}
                  <span className="inline-flex items-center gap-1">
                    {s.last_successful_collection_at ? (
                      <>
                        <CheckCircle2 size={11} className="text-emerald-600" />
                        <span className="text-emerald-700">
                          Last collected:{' '}
                          {new Date(s.last_successful_collection_at).toLocaleString()}
                        </span>
                      </>
                    ) : (
                      <>
                        <Clock size={11} />
                        <span>Never collected</span>
                      </>
                    )}
                  </span>
                  {s.scheduled_collection_enabled && isAutomationPermitted(s.permission_status) && (
                    <span className="inline-flex items-center gap-1 text-ink">
                      <Clock size={11} className="text-lavender" />
                      Schedule: {s.scheduled_collection_cron || 'Enabled'}
                    </span>
                  )}
                  {s.data_retention_days != null && (
                    <span>Retention: {s.data_retention_days} days</span>
                  )}
                </div>

                {/* Compliance badges */}
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <Badge tone={s.tos_verified ? 'positive' : 'neutral'}>
                    ToS: {s.tos_verified ? 'Verified' : 'Unverified'}
                  </Badge>
                  <Badge tone={s.robots_compliant ? 'positive' : 'neutral'}>
                    Robots: {s.robots_compliant ? 'Respected' : 'N/A / Pending'}
                  </Badge>
                  {s.rate_limit_rpm != null && (
                    <Badge tone="default">Rate limit: {s.rate_limit_rpm} req/min</Badge>
                  )}
                  {s.auth_requirement && <Badge tone="default">Auth: {s.auth_requirement}</Badge>}
                </div>

                {s.permission_notes && (
                  <p className="mt-2.5 text-xs text-muted">{s.permission_notes}</p>
                )}
                {s.copyright_notes && (
                  <p className="mt-1 text-xs text-muted">
                    Copyright & retention: {s.copyright_notes}
                  </p>
                )}

                {s.permission_status === 'restricted' && (
                  <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50/40 p-2.5 text-xs text-rose-700">
                    <div className="flex items-center gap-1.5">
                      <AlertCircle size={12} />
                      Access restricted. Automated collection is disabled and scraping is
                      prohibited.
                    </div>
                  </div>
                )}
                {s.permission_status === 'pending' && (
                  <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 text-xs text-amber-800">
                    <div className="flex items-center gap-1.5">
                      <Clock size={12} />
                      Pending approval. Verify Terms of Service and update status before enabling
                      automated access.
                    </div>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {(adding || editingId) && (
        <Card className="p-6">
          <CardHeader
            title={adding ? 'Add review source' : 'Edit review source'}
            subtitle="Configure source permissions, compliance directives, and optional scheduled collection."
            action={
              <button
                type="button"
                onClick={closeForm}
                className="h-8 rounded-lg border border-line bg-surface px-3 text-xs text-muted hover:bg-canvas"
              >
                Cancel
              </button>
            }
          />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-muted">Source name</label>
              <input
                value={form.source_name ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, source_name: e.target.value }))}
                placeholder="G2 Partner API / Customer CSV"
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Source type</label>
              <select
                value={form.source_type ?? 'user_dataset'}
                onChange={(e) => setForm((prev) => ({ ...prev, source_type: e.target.value }))}
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              >
                <option value="api_integration">Approved API integration</option>
                <option value="user_dataset">User-provided dataset</option>
                <option value="public_feed">Permitted public review feed</option>
                <option value="manual_csv">Manual CSV import</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Source URL (http/https)</label>
              <input
                value={form.source_url ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, source_url: e.target.value }))}
                placeholder="https://api.example.test/reviews"
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Access method</label>
              <input
                value={form.access_method ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, access_method: e.target.value }))}
                placeholder="Official REST API, RSS feed, Manual CSV"
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Permission status</label>
              <select
                value={form.permission_status ?? 'pending'}
                onChange={(e) => {
                  const status = e.target.value
                  setForm((prev) => ({
                    ...prev,
                    permission_status: status,
                    scheduled_collection_enabled: isAutomationPermitted(status)
                      ? prev.scheduled_collection_enabled
                      : false,
                  }))
                }}
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              >
                <option value="pending">Pending review</option>
                <option value="approved">Approved (automated access permitted)</option>
                <option value="user_provided">User provided (manual upload)</option>
                <option value="public_feed">Public feed (automated access permitted)</option>
                <option value="restricted">Restricted (no automated access)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Authentication requirement</label>
              <input
                value={form.auth_requirement ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, auth_requirement: e.target.value }))}
                placeholder="OAuth 2.0, API Key header, None"
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">API rate limit (requests/min)</label>
              <input
                type="number"
                min={0}
                value={form.rate_limit_rpm ?? 10}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    rate_limit_rpm:
                      e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                  }))
                }
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Data retention (days)</label>
              <input
                type="number"
                min={1}
                value={form.data_retention_days ?? 90}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    data_retention_days:
                      e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                  }))
                }
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-muted">Permission & ToS notes</label>
              <input
                value={form.permission_notes ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, permission_notes: e.target.value }))}
                placeholder="Terms of service review, partner agreement reference, robots directives"
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-muted">
                Copyright & data retention restrictions
              </label>
              <input
                value={form.copyright_notes ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, copyright_notes: e.target.value }))}
                placeholder="Attribution requirements, purge schedule, internal-only restriction"
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap gap-6 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(form.tos_verified)}
                  onChange={(e) => setForm((prev) => ({ ...prev, tos_verified: e.target.checked }))}
                  className="h-4 w-4 rounded border-line text-lavender focus:ring-lavender"
                />
                Terms of Service verified
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(form.robots_compliant)}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, robots_compliant: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-line text-lavender focus:ring-lavender"
                />
                Robots directives respected
              </label>
              <label
                className={`flex items-center gap-2 text-sm ${
                  automationAllowedForForm
                    ? 'cursor-pointer text-ink'
                    : 'cursor-not-allowed text-muted opacity-60'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!automationAllowedForForm}
                  checked={Boolean(form.scheduled_collection_enabled && automationAllowedForForm)}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, scheduled_collection_enabled: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-line text-lavender focus:ring-lavender"
                />
                Enable scheduled collection
              </label>
            </div>

            {!automationAllowedForForm && (
              <p className="sm:col-span-2 text-xs text-muted">
                Scheduled automated collection is disabled unless Permission status is set to{' '}
                <strong>Approved</strong> or <strong>Public feed</strong>.
              </p>
            )}

            {form.scheduled_collection_enabled && automationAllowedForForm && (
              <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-muted">Schedule preset</label>
                  <select
                    value={form.scheduled_collection_cron ?? '0 6 * * *'}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, scheduled_collection_cron: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
                  >
                    <option value="0 6 * * *">Daily at 06:00 UTC (0 6 * * *)</option>
                    <option value="0 6 * * 1">Weekly on Mondays (0 6 * * 1)</option>
                    <option value="0 */6 * * *">Every 6 hours (0 */6 * * *)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">Cron expression</label>
                  <input
                    value={form.scheduled_collection_cron ?? ''}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, scheduled_collection_cron: e.target.value }))
                    }
                    placeholder="0 6 * * *"
                    className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
                  />
                </div>
              </div>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              onClick={closeForm}
              className="h-9 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              className="inline-flex h-9 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85"
            >
              {adding ? 'Add source' : 'Save source'}
            </button>
          </div>
        </Card>
      )}

      {collectingId && collectingStatus && (
        <Card className="p-6 border-lavender bg-lavender-soft/20">
          <CardHeader
            title="Record collection run"
            subtitle={`Recording status for ${sources.find((s) => s.id === collectingId)?.source_name ?? 'this source'}.`}
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted">Status:</span>
            <div className="flex flex-wrap gap-1.5">
              {(['success', 'partial', 'failure', 'skipped'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCollectingStatus(st)}
                  className={`h-8 rounded-lg border px-2.5 text-xs capitalize ${
                    collectingStatus === st
                      ? 'border-lavender bg-lavender-soft text-lavender'
                      : 'border-line bg-surface text-muted'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          {(collectingStatus === 'failure' || collectingStatus === 'skipped') && (
            <div className="mt-3">
              <label className="mb-1 block text-xs text-muted">Reason / error note</label>
              <input
                value={collectionErrorNote}
                onChange={(e) => setCollectionErrorNote(e.target.value)}
                placeholder="Rate limit hit, permission restricted, etc."
                className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
              />
            </div>
          )}
          <div className="mt-4 flex justify-end gap-3">
            <button
              type="button"
              onClick={cancelCollection}
              className="h-9 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmCollection}
              className="inline-flex h-9 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85"
            >
              <CheckCircle2 size={14} />
              Save run
            </button>
          </div>
        </Card>
      )}
    </div>
  )
}
