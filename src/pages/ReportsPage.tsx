import { useState, useEffect, useMemo } from 'react'
import {
  Download,
  FileText,
  Sparkles,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Calendar,
  Bot,
  CheckCircle2,
  Copy,
  FileJson,
} from 'lucide-react'
import { Card, CardHeader, StatCard } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth'
import {
  getReports,
  createReport,
  deleteReport,
  getCompetitors,
  getReviews,
  getThemes,
  type ReportRecord,
  type CompetitorRecord,
  type ReviewRecord,
  type ThemeRecord,
} from '@/lib/api'
import {
  buildEvidenceBackedReport,
  formatReportAsMarkdown,
  getDefaultDateRange,
  type GeneratedReportContent,
  type ReportKind,
} from '@/lib/reports'

const REPORT_TYPE_LABEL: Record<ReportKind, string> = {
  weekly: 'Weekly Competitor Feedback Digest',
  monthly: 'Monthly Competitor Intelligence Report',
  custom: 'Custom Date-Range Report',
}

function isStructuredReport(
  content: Record<string, unknown> | null,
): content is Record<string, unknown> & GeneratedReportContent {
  return Boolean(content && (content as { version?: number }).version === 2)
}

export function Reports() {
  const { user } = useAuth()
  const [reports, setReports] = useState<ReportRecord[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([])
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [themes, setThemes] = useState<ThemeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Builder controls
  const [reportType, setReportType] = useState<ReportKind>('weekly')
  const initialRange = useMemo(() => getDefaultDateRange('weekly'), [])
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom)
  const [dateTo, setDateTo] = useState(initialRange.dateTo)
  const [selectedCompetitorIds, setSelectedCompetitorIds] = useState<string[]>([])
  const [customTitle, setCustomTitle] = useState('')
  const [previewDraft, setPreviewDraft] = useState<GeneratedReportContent | null>(null)

  useEffect(() => {
    let cancelled = false
    const loadAll = async () => {
      try {
        const [repList, comps, revs, thms] = await Promise.all([
          getReports(),
          getCompetitors(),
          getReviews(undefined, 2000),
          getThemes(),
        ])
        if (cancelled) return
        setReports(repList)
        setCompetitors(comps)
        setReviews(revs)
        setThemes(thms)
        if (repList.length > 0) setActiveId(repList[0].id)
      } catch (err: unknown) {
        toast(err instanceof Error ? err.message : 'Failed to load reports data.', 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadAll()
    return () => {
      cancelled = true
    }
  }, [])

  const handleReportTypeChange = (next: ReportKind) => {
    setReportType(next)
    if (next === 'weekly' || next === 'monthly') {
      const def = getDefaultDateRange(next)
      setDateFrom(def.dateFrom)
      setDateTo(def.dateTo)
    }
  }

  const toggleCompetitor = (id: string) => {
    setSelectedCompetitorIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const buildDraft = (): GeneratedReportContent | null => {
    if (!dateFrom || !dateTo) {
      toast('Start date and end date are required.', 'error')
      return null
    }
    if (dateFrom > dateTo) {
      toast('Start date must be on or before end date.', 'error')
      return null
    }
    return buildEvidenceBackedReport({
      reportType,
      dateFrom,
      dateTo,
      competitors,
      reviews,
      themes,
      selectedCompetitorIds,
    })
  }

  const handlePreview = () => {
    const draft = buildDraft()
    if (!draft) return
    setPreviewDraft(draft)
    setActiveId(null)
    toast('Report preview generated from current database records.', 'info')
  }

  const handleGenerateAndSave = async () => {
    if (!user?.id) {
      toast('Sign in to save reports.', 'error')
      return
    }
    const draft = buildDraft()
    if (!draft) return
    const autoTitle =
      customTitle.trim() || `${REPORT_TYPE_LABEL[reportType]} (${dateFrom} – ${dateTo})`

    setSaving(true)
    try {
      const created = await createReport({
        user_id: user.id,
        title: autoTitle,
        report_type: reportType,
        date_from: dateFrom,
        date_to: dateTo,
        report_content: draft as unknown as Record<string, unknown>,
      })
      setReports((prev) => [created, ...prev])
      setActiveId(created.id)
      setPreviewDraft(null)
      setCustomTitle('')
      toast('Evidence-backed report generated and saved.', 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to save report.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await deleteReport(id)
      const next = reports.filter((r) => r.id !== id)
      setReports(next)
      if (activeId === id) {
        setActiveId(next[0]?.id ?? null)
      }
      toast('Report deleted.', 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    }
  }

  const exportPdf = () => {
    window.print()
    toast('Opening print dialog — choose "Save as PDF" to export.', 'success')
  }

  const copyMarkdownDigest = async () => {
    if (!activeContent) return
    const md = formatReportAsMarkdown(activeTitle, activeContent)
    try {
      await navigator.clipboard.writeText(md)
      toast('PM digest copied as Markdown (ready for Slack/Notion/email).', 'success')
    } catch {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${activeTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`
      a.click()
      URL.revokeObjectURL(url)
      toast('Markdown digest downloaded.', 'success')
    }
  }

  const exportJson = () => {
    if (!activeContent) return
    const blob = new Blob([JSON.stringify(activeContent, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${activeTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast('Structured report JSON exported.', 'success')
  }

  const savedActiveRecord = reports.find((x) => x.id === activeId) ?? null
  const activeContent: GeneratedReportContent | null = previewDraft
    ? previewDraft
    : savedActiveRecord && isStructuredReport(savedActiveRecord.report_content)
      ? savedActiveRecord.report_content
      : null

  const activeTitle = previewDraft
    ? customTitle.trim() || `${REPORT_TYPE_LABEL[reportType]} (Preview)`
    : (savedActiveRecord?.title ?? 'Select or generate a report')

  const activeGeneratedAt = previewDraft
    ? previewDraft.generatedAt
    : (savedActiveRecord?.created_at ?? null)

  return (
    <div className="space-y-6">
      {/* Header & Export */}
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-muted">
            Evidence-backed competitive intelligence reports generated from database records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={copyMarkdownDigest}
            disabled={!activeContent}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas disabled:opacity-50"
          >
            <Copy size={14} /> Copy Markdown
          </button>
          <button
            type="button"
            onClick={exportJson}
            disabled={!activeContent}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas disabled:opacity-50"
          >
            <FileJson size={14} /> Export JSON
          </button>
          <button
            type="button"
            onClick={exportPdf}
            disabled={!activeContent && !savedActiveRecord}
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-50"
          >
            <Download size={15} /> Export PDF
          </button>
        </div>
      </div>

      {/* Report Generator Controls */}
      <Card className="p-5 print:hidden">
        <CardHeader
          title="Generate Competitor Feedback Report"
          subtitle="Select report type, date window, and optional competitor filter."
        />
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Report type</label>
            <select
              value={reportType}
              onChange={(e) => handleReportTypeChange(e.target.value as ReportKind)}
              className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
            >
              <option value="weekly">Weekly feedback digest</option>
              <option value="monthly">Monthly intelligence report</option>
              <option value="custom">Custom date-range report</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">From date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value)
                setReportType('custom')
              }}
              className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">To date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value)
                setReportType('custom')
              }}
              className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Custom title (optional)
            </label>
            <input
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={`${REPORT_TYPE_LABEL[reportType].split(' ')[0]} report…`}
              className="h-9 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender"
            />
          </div>
        </div>

        {competitors.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 text-xs font-medium text-muted">
              Competitors included (
              {selectedCompetitorIds.length === 0
                ? 'All monitored'
                : `${selectedCompetitorIds.length} selected`}
              )
            </div>
            <div className="flex flex-wrap gap-2">
              {competitors.map((c) => {
                const selected = selectedCompetitorIds.includes(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCompetitor(c.id)}
                    className={`h-8 rounded-lg border px-2.5 text-xs ${
                      selected
                        ? 'border-lavender bg-lavender-soft font-medium text-lavender'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {c.name}
                  </button>
                )
              })}
              {selectedCompetitorIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCompetitorIds([])}
                  className="h-8 px-2 text-xs text-muted hover:text-ink"
                >
                  All competitors
                </button>
              )}
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={handlePreview}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-sm hover:bg-canvas"
          >
            <FileText size={14} /> Preview report
          </button>
          <button
            type="button"
            onClick={handleGenerateAndSave}
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-60"
          >
            <Sparkles size={14} /> {saving ? 'Generating…' : 'Generate & save report'}
          </button>
        </div>
      </Card>

      {/* Main Split: Saved Reports Sidebar + Printable Report Preview */}
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <div className="space-y-2 print:hidden">
          <div className="px-1 text-xs font-medium uppercase tracking-wide text-muted">
            Saved reports ({reports.length})
          </div>
          {loading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-canvas" />
              ))}
            </div>
          ) : reports.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-6 text-center">
              <FileText size={24} className="mx-auto text-lavender" />
              <p className="mt-3 text-sm font-medium">No saved reports yet</p>
              <p className="mt-1 text-xs text-muted">
                Use the generator above to preview or save a report from your database records.
              </p>
            </div>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                onClick={() => {
                  setPreviewDraft(null)
                  setActiveId(r.id)
                }}
                role="button"
                tabIndex={0}
                className={`w-full cursor-pointer rounded-2xl border p-4 text-left transition-colors ${
                  !previewDraft && activeId === r.id
                    ? 'border-lavender bg-lavender-soft'
                    : 'border-line bg-surface hover:bg-canvas'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-lavender" />
                    <Badge tone="default">{r.report_type ?? 'report'}</Badge>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDelete(r.id)
                    }}
                    className="text-muted hover:text-rose-600"
                    aria-label={`Delete ${r.title}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="mt-2 text-sm font-medium leading-snug">{r.title}</div>
                <div className="mt-1 text-xs text-muted">
                  Generated {new Date(r.created_at).toLocaleDateString()}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Printable Report Document */}
        <div className="space-y-5 print:col-span-full">
          {!activeContent ? (
            <Card className="p-10 text-center">
              <FileText size={28} className="mx-auto text-muted" />
              <p className="mt-3 font-medium">
                {savedActiveRecord ? savedActiveRecord.title : 'No report selected'}
              </p>
              <p className="mt-1 text-sm text-muted">
                Click "Preview report" or "Generate & save report" above to build an evidence-backed
                report.
              </p>
            </Card>
          ) : (
            <Card className="p-6 sm:p-8 print:border-none print:shadow-none print:p-0">
              {/* Report Banner */}
              <div className="border-b border-line pb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="default">
                      {REPORT_TYPE_LABEL[activeContent.reportType] ?? activeContent.reportType}
                    </Badge>
                    {previewDraft && <Badge tone="blue">Unsaved preview</Badge>}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                    <Calendar size={12} />
                    Generated:{' '}
                    {activeGeneratedAt ? new Date(activeGeneratedAt).toLocaleString() : 'Now'}
                  </span>
                </div>
                <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
                  {activeTitle}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Collection period: <strong>{activeContent.collectionPeriod.dateFrom}</strong> to{' '}
                  <strong>{activeContent.collectionPeriod.dateTo}</strong> · Sample size:{' '}
                  <strong>{activeContent.sampleSize.totalReviews}</strong> stored reviews (
                  <strong>{activeContent.sampleSize.analyzedReviews}</strong> analyzed) across{' '}
                  <strong>{activeContent.sampleSize.competitorsMonitored}</strong> competitor(s)
                </p>
              </div>

              {/* 1. Executive Summary */}
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  1. Executive Summary
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink/90">
                  {activeContent.executiveSummary}
                </p>
              </section>

              {/* 2–4. Sample & Overall Sentiment Distribution */}
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  2. Sample Size, Monitored Competitors & Sentiment Distribution
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard
                    label="Competitors monitored"
                    value={String(activeContent.sampleSize.competitorsMonitored)}
                    hint={
                      activeContent.competitorsMonitored.map((c) => c.name).join(', ') || 'None'
                    }
                  />
                  <StatCard
                    label="Reviews analyzed"
                    value={`${activeContent.sampleSize.analyzedReviews} / ${activeContent.sampleSize.totalReviews}`}
                    hint={
                      activeContent.sampleSize.unanalyzedReviews > 0
                        ? `${activeContent.sampleSize.unanalyzedReviews} pending analysis`
                        : 'All matched reviews analyzed'
                    }
                  />
                  <StatCard
                    label="Positive sentiment"
                    value={`${activeContent.sentimentDistribution.positivePct}%`}
                    hint={`${activeContent.sentimentDistribution.positive} positive · ${activeContent.sentimentDistribution.neutral} neutral`}
                  />
                  <StatCard
                    label="Negative sentiment"
                    value={`${activeContent.sentimentDistribution.negativePct}%`}
                    hint={`${activeContent.sentimentDistribution.negative} negative${
                      activeContent.sentimentDistribution.avgRating != null
                        ? ` · Avg ${activeContent.sentimentDistribution.avgRating}/5★`
                        : ''
                    }`}
                  />
                </div>
              </section>

              {/* 5–7. Strengths, Complaints, Feature Requests */}
              <section className="mt-6 grid gap-4 md:grid-cols-3">
                <InsightListCard
                  title="Major Product Strengths"
                  emptyText="No strength themes extracted in this period."
                  items={activeContent.majorStrengths}
                  tone="positive"
                />
                <InsightListCard
                  title="Major Customer Complaints"
                  emptyText="No complaint themes extracted in this period."
                  items={activeContent.majorComplaints}
                  tone="negative"
                />
                <InsightListCard
                  title="Emerging Feature Requests"
                  emptyText="No feature requests extracted in this period."
                  items={activeContent.emergingFeatureRequests}
                  tone="blue"
                />
              </section>

              {/* 8. Recurring Customer Themes */}
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  3. Recurring Customer Themes
                </h3>
                {activeContent.recurringThemes.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">
                    No recurring themes identified in this sample.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto rounded-xl border border-line">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Theme</th>
                          <th className="px-4 py-2.5 font-medium">Category</th>
                          <th className="px-4 py-2.5 font-medium">Mentions</th>
                          <th className="px-4 py-2.5 font-medium">Avg Sentiment</th>
                          <th className="px-4 py-2.5 font-medium">Competitors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {activeContent.recurringThemes.map((t) => (
                          <tr key={`${t.category}-${t.themeName}`}>
                            <td className="px-4 py-2.5 font-medium">{t.themeName}</td>
                            <td className="px-4 py-2.5">
                              <Badge
                                tone={
                                  t.category === 'strength'
                                    ? 'positive'
                                    : t.category === 'complaint'
                                      ? 'negative'
                                      : 'blue'
                                }
                              >
                                {t.category.replace('_', ' ')}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5 tabular-nums">{t.frequency}</td>
                            <td className="px-4 py-2.5 tabular-nums">
                              {t.avgSentimentScore.toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 text-muted">{t.competitors.join(', ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* 9. Competitor Comparison */}
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  4. Competitor Comparison
                </h3>
                {activeContent.competitorComparison.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">No competitors selected.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto rounded-xl border border-line">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Competitor</th>
                          <th className="px-4 py-2.5 font-medium">Reviews</th>
                          <th className="px-4 py-2.5 font-medium">Analyzed</th>
                          <th className="px-4 py-2.5 font-medium">Avg Rating</th>
                          <th className="px-4 py-2.5 font-medium">Positive</th>
                          <th className="px-4 py-2.5 font-medium">Negative</th>
                          <th className="px-4 py-2.5 font-medium">Top Strength / Complaint</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {activeContent.competitorComparison.map((row) => (
                          <tr key={row.competitorId}>
                            <td className="px-4 py-2.5 font-medium">{row.competitorName}</td>
                            <td className="px-4 py-2.5 tabular-nums">{row.reviewCount}</td>
                            <td className="px-4 py-2.5 tabular-nums">{row.analyzedCount}</td>
                            <td className="px-4 py-2.5 tabular-nums">
                              {row.avgRating != null ? `${row.avgRating} / 5` : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-emerald-700 tabular-nums">
                              {row.positivePct}% ({row.positiveCount})
                            </td>
                            <td className="px-4 py-2.5 text-rose-700 tabular-nums">
                              {row.negativePct}% ({row.negativeCount})
                            </td>
                            <td className="px-4 py-2.5 text-xs text-muted">
                              <div>+ {row.topStrength ?? '—'}</div>
                              <div>− {row.topComplaint ?? '—'}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* 10. Supporting Review Quotations */}
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  5. Supporting Review Quotations
                </h3>
                {activeContent.supportingQuotations.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">
                    No review quotations available in this period.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {activeContent.supportingQuotations.map((q) => (
                      <div
                        key={q.reviewId}
                        className="rounded-xl border border-line bg-canvas/50 p-3.5 text-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{q.competitorName}</span>
                          <Badge
                            tone={
                              q.sentiment === 'positive'
                                ? 'positive'
                                : q.sentiment === 'negative'
                                  ? 'negative'
                                  : 'neutral'
                            }
                          >
                            {q.sentiment}
                          </Badge>
                        </div>
                        <p className="mt-2 text-ink/85">“{q.quote}”</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span>{q.date ?? 'Undated'}</span>
                          <span>· {q.sourceName}</span>
                          {q.rating != null && <span>· {q.rating}/5★</span>}
                          {q.sourceUrl && (
                            <a
                              href={q.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-lavender hover:underline"
                            >
                              Source <ExternalLink size={10} />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 11. Original Source Links */}
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  6. Original Source Links
                </h3>
                {activeContent.originalSourceLinks.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">
                    No external source URLs attached to reviews in this period.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {activeContent.originalSourceLinks.map((src) => (
                      <li key={src.sourceUrl} className="flex flex-wrap items-center gap-2">
                        <Badge tone="default">{src.sourceName}</Badge>
                        <a
                          href={src.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-lavender hover:underline break-all"
                        >
                          {src.sourceUrl} <ExternalLink size={11} />
                        </a>
                        <span className="text-xs text-muted">
                          ({src.reviewCount} review{src.reviewCount === 1 ? '' : 's'})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* 12–13. Data Limitations & Biases */}
              <section className="mt-6 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                  <AlertTriangle size={15} />
                  7. Sample Size, Data Limitations & Potential Biases
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-amber-900/90">
                  {activeContent.dataLimitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </section>

              {/* 14. AI-Generated PM Recommendations (Clearly Labeled) */}
              <section className="mt-6 rounded-xl border border-lavender/40 bg-lavender-soft/25 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <Bot size={16} className="text-lavender" />
                    8. Suggested Areas for Product Manager Investigation
                  </div>
                  <Badge tone="default">AI-Generated Recommendations</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">
                  These suggestions are AI-generated from observed database patterns and should be
                  validated with internal product analytics and customer discovery.
                </p>
                <div className="mt-3 space-y-3">
                  {activeContent.aiRecommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-line bg-surface p-3.5 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-lavender">
                          <CheckCircle2 size={12} /> {rec.label}
                        </span>
                        <span className="text-xs text-muted">
                          {rec.evidenceCount} supporting review(s)
                        </span>
                      </div>
                      <p className="mt-1.5 text-ink/90">{rec.recommendation}</p>
                      <p className="mt-1 text-xs text-muted">{rec.confidenceNote}</p>
                    </div>
                  ))}
                </div>
              </section>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

function InsightListCard({
  title,
  emptyText,
  items,
  tone,
}: {
  title: string
  emptyText: string
  items: GeneratedReportContent['majorStrengths']
  tone: 'positive' | 'negative' | 'blue'
}) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="text-sm font-semibold">{title}</div>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-muted">{emptyText}</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {items.slice(0, 5).map((item) => (
            <li key={item.name} className="text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{item.name}</span>
                <Badge tone={tone}>{item.mentions}</Badge>
              </div>
              <div className="mt-0.5 text-muted">{item.competitors.join(', ')}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
