import { useMemo, useState, useCallback } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { toast } from '@/components/ui/toast'
import type { CompetitorSummary } from './CompetitorSummary'
import { Save, ClipboardList, AlertTriangle } from 'lucide-react'

interface Props {
  summaries: CompetitorSummary[]
  selector: (id: string) => string
}

export function CompetitorComparisonClipboard({ summaries, selector }: Props) {
  const [draft, setDraft] = useState<string>('')
  const [copied, setCopied] = useState(false)

  const rows = useMemo(() => {
    return summaries
      .map((c) => ({
        competitor: selector(c.id),
        total: c.totalReviews,
        analyzed: c.analyzedReviews,
        avgRating: c.avgRating ? c.avgRating.toFixed(2) : '—',
        positive: `${c.positivePct}% (${c.positiveCount})`,
        neutral: `${c.neutralPct}% (${c.neutralCount})`,
        negative: `${c.negativePct}% (${c.negativeCount})`,
        themes: c.positiveThemes.join(', ') || '—',
      }))
      .map((r) =>
        [
          r.competitor,
          r.total,
          r.analyzed,
          r.avgRating,
          r.positive,
          r.neutral,
          r.negative,
          r.themes,
        ].join('\t'),
      )
  }, [summaries, selector])

  const text = useMemo(() => {
    const header = [
      'Competitor',
      'Total reviews',
      'Analyzed',
      'Avg rating',
      'Positive',
      'Neutral',
      'Negative',
      'Top positive themes',
    ].join('\t')
    return [header, ...rows].join('\n')
  }, [rows])

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast('Comparison table copied to clipboard.', 'success')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast('Failed to copy comparison table.', 'error')
    }
  }, [text])

  const download = useCallback(() => {
    const blob = new Blob([text], { type: 'text/tab-separated-values' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'competitor-comparison.tsv'
    a.click()
    URL.revokeObjectURL(url)
  }, [text])

  const canExport = summaries.length >= 2 && summaries.every((c) => c.status === 'ok')

  return (
    <Card className="p-5">
      <CardHeader
        title="Export comparison"
        subtitle="Copy or download a tab-separated comparison table"
        action={
          <div className="flex gap-2">
            <Save size={14} className="text-muted" />
            <span className="text-xs text-muted">TSV ready</span>
          </div>
        }
      />
      <div className="mt-4 flex flex-wrap gap-3">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Paste an extra notes column here to keep beside the exported table…"
          className="flex-1 min-h-[88px] rounded-xl border border-line bg-surface px-3 py-2 text-sm font-mono outline-none focus:border-lavender"
        />
        <div className="flex gap-2 shrink-0">
          <button
            onClick={copy}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
          >
            <ClipboardList size={14} />
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            onClick={download}
            disabled={!canExport}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas disabled:opacity-50"
          >
            Download TSV
          </button>
        </div>
      </div>
      <div className="mt-3 flex items-start gap-3 text-xs text-muted">
        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
        <p>
          Export includes the selected competitors and metrics computed from actual stored review
          records. Ratings and sentiment reflect only analyzed reviews.
        </p>
      </div>
    </Card>
  )
}
