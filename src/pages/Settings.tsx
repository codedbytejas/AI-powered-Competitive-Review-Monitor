import { useState, useEffect } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useAuth, ensureProfile } from '@/lib/auth'
import { getReports, type ReportRecord } from '@/lib/api'
import { isSupabaseConfigured } from '@/lib/supabase'
import { getRealtimeAiStatus, type RealtimeAiStatus } from '@/lib/ai'
import { seedShowcaseWorkspace } from '@/lib/showcase'
import { getErrorMessage } from '@/lib/utils'

export function Settings() {
  const { user, loading: authLoading } = useAuth()
  const [nameOverride, setNameOverride] = useState<string | null>(null)
  const [emailOverride, setEmailOverride] = useState<string | null>(null)
  const [role, setRole] = useState('Product Manager')
  const [saving, setSaving] = useState(false)
  const [reports, setReports] = useState<ReportRecord[]>([])
  const [aiStatus, setAiStatus] = useState<RealtimeAiStatus>({
    geminiConfigured: false,
    keyCount: 0,
    model: 'reviewradar-local-v2',
  })
  const [seeding, setSeeding] = useState(false)

  const name = nameOverride ?? user?.full_name ?? ''
  const email = emailOverride ?? user?.email ?? ''

  useEffect(() => {
    let cancelled = false
    Promise.all([getReports().catch(() => [] as ReportRecord[]), getRealtimeAiStatus()]).then(
      ([list, status]) => {
        if (!cancelled) {
          setReports(list)
          setAiStatus(status)
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) {
      toast('Sign in to save your profile.', 'error')
      return
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast('Please enter a valid email address.', 'error')
      return
    }
    setSaving(true)
    try {
      await ensureProfile({
        id: user.id,
        email: email.trim(),
        full_name: name.trim() || null,
        isDemo: user.isDemo,
      })
      toast('Profile saved.', 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Save failed.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted">Profile, integrations, and workspace status</p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="User profile" />
          <form onSubmit={save} className="space-y-4 p-5">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Full name</span>
              <input
                value={name}
                onChange={(e) => setNameOverride(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender focus:ring-2 focus:ring-lavender/20"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmailOverride(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender focus:ring-2 focus:ring-lavender/20"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Role</span>
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender focus:ring-2 focus:ring-lavender/20"
              />
            </label>
            <button
              type="submit"
              disabled={saving || authLoading}
              className="h-9 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </form>
        </Card>
        <Card>
          <CardHeader title="Platform status" subtitle="Live environment diagnostics" />
          <ul className="divide-y divide-line">
            <li className="flex items-center justify-between px-5 py-3.5 text-sm">
              <span>Supabase connection</span>
              <Badge tone={isSupabaseConfigured ? 'positive' : 'default'}>
                {isSupabaseConfigured ? 'Connected' : 'Local sandbox'}
              </Badge>
            </li>
            <li className="flex items-center justify-between px-5 py-3.5 text-sm">
              <span>CSV ingestion pipeline</span>
              <Badge tone="positive">Active</Badge>
            </li>
            <li className="flex items-center justify-between px-5 py-3.5 text-sm">
              <span>Gemini real-time AI (server-side)</span>
              <Badge tone={aiStatus.geminiConfigured ? 'positive' : 'neutral'}>
                {aiStatus.geminiConfigured
                  ? `Connected · ${aiStatus.model} (${aiStatus.keyCount} key${aiStatus.keyCount === 1 ? '' : 's'})`
                  : 'Not set (using local fallback)'}
              </Badge>
            </li>
            <li className="flex items-center justify-between px-5 py-3.5 text-sm">
              <span>Schema-validated AI pipeline</span>
              <Badge tone="blue">Active (Zod validation)</Badge>
            </li>
            <li className="flex items-center justify-between px-5 py-3.5 text-sm">
              <span>Reports stored</span>
              <Badge tone="default">{reports.length}</Badge>
            </li>
          </ul>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader
            title="Showcase & Sample Data"
            subtitle="Populate your database with Case Study #170 sample competitors, sources, 32 reviews, and a digest report"
          />
          <div className="flex flex-wrap items-center justify-between gap-4 p-5 text-sm">
            <div>
              <p className="font-medium">One-click showcase dataset</p>
              <p className="text-muted">
                Safely seeds 4 competitors, 3 governed sources, 32 multi-week reviews, AI analyses,
                and a monthly digest (duplicates skipped).
              </p>
            </div>
            <button
              type="button"
              disabled={seeding || !user}
              onClick={async () => {
                if (!user?.id) return
                setSeeding(true)
                try {
                  const res = await seedShowcaseWorkspace(user.id)
                  toast(
                    `Seeded ${res.competitorsAdded} competitors, ${res.reviewsImported} reviews, ${res.reviewsAnalyzed} analyses.`,
                    'success',
                  )
                  const list = await getReports().catch(() => reports)
                  setReports(list)
                } catch (err: unknown) {
                  toast(getErrorMessage(err, 'Failed to seed showcase data.'), 'error')
                } finally {
                  setSeeding(false)
                }
              }}
              className="h-9 rounded-xl bg-lavender px-4 text-sm font-medium text-white hover:bg-lavender/90 disabled:opacity-60"
            >
              {seeding ? 'Seeding showcase…' : 'Load Showcase Dataset'}
            </button>
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Account & data governance" />
          <div className="flex flex-wrap items-center justify-between gap-4 p-5 text-sm">
            <div>
              <p className="font-medium">Auto-archive inactive competitors</p>
              <p className="text-muted">Flag competitors with no new reviews for 90 days.</p>
            </div>
            <Toggle label="Auto-archive" />
          </div>
        </Card>
      </div>
    </div>
  )
}

function Toggle({ label }: { label: string }) {
  const [on, setOn] = useState(false)
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        setOn((v) => !v)
        toast(`${label} ${on ? 'disabled' : 'enabled'}.`, 'success')
      }}
      className={`relative h-6 w-11 rounded-full transition-colors ${on ? 'bg-lavender' : 'bg-line'}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          on ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  )
}
