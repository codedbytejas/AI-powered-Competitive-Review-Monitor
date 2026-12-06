import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import type { ThemeChange, Sentiment } from '@/types'

interface ThemeTimeSeriesProps {
  changes: ThemeChange[]
  className?: string
}

function barSentimentColor(sentiment: Sentiment): string {
  return sentiment === 'positive' ? '#16a34a' : sentiment === 'negative' ? '#e11d48' : '#94a3b8'
}

export function ThemeTimeSeries({ changes, className }: ThemeTimeSeriesProps) {
  const maxFreq = Math.max(1, ...changes.map((c) => c.frequency))

  const bars = useMemo(() => {
    return changes.map((change) => {
      const total =
        change.sentimentBreakdown.positive +
        change.sentimentBreakdown.neutral +
        change.sentimentBreakdown.negative
      return {
        ...change,
        positiveWidth: total > 0 ? (change.sentimentBreakdown.positive / total) * 100 : 0,
        neutralWidth: total > 0 ? (change.sentimentBreakdown.neutral / total) * 100 : 0,
        negativeWidth: total > 0 ? (change.sentimentBreakdown.negative / total) * 100 : 0,
      }
    })
  }, [changes])

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex items-baseline justify-between text-xs text-muted">
        <span>Themes over time</span>
        <span className="tabular-nums">frequency capped at {maxFreq}</span>
      </div>
      <div className="flex items-end gap-1 h-40">
        {bars.map((bar) => {
          const height = (bar.frequency / maxFreq) * 100
          return (
            <div key={bar.period} className="flex-1 flex flex-col items-center justify-end h-full">
              <span className="mb-1 text-[10px] text-muted tabular-nums">{bar.frequency}</span>
              <div
                className="w-full rounded-t border border-inset bg-surface"
                style={{ height: `${height}%`, minHeight: 4 }}
              >
                <div className="h-full flex">
                  {bar.sentimentBreakdown.positive > 0 && (
                    <div
                      className="h-full bg-emerald-400"
                      style={{ width: `${bar.positiveWidth}%` }}
                    />
                  )}
                  {bar.sentimentBreakdown.neutral > 0 && (
                    <div
                      className="h-full bg-slate-400"
                      style={{ width: `${bar.neutralWidth}%` }}
                    />
                  )}
                  {bar.sentimentBreakdown.negative > 0 && (
                    <div
                      className="h-full bg-rose-400"
                      style={{ width: `${bar.negativeWidth}%` }}
                    />
                  )}
                </div>
              </div>
              <span className="mt-1 text-[10px] text-muted">{bar.period}</span>
            </div>
          )
        })}
      </div>
      <div className="flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Positive
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Neutral
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Negative
        </span>
      </div>
    </div>
  )
}

interface SentimentBreakBarProps {
  breakdown: Record<Sentiment, number>
  className?: string
}

export function SentimentBreakBar({ breakdown, className }: SentimentBreakBarProps) {
  const total = breakdown.positive + breakdown.neutral + breakdown.negative

  if (total === 0) {
    return <div className={cn('h-3 w-full rounded-full bg-surface', className)} />
  }

  return (
    <div className={cn('h-3 w-full overflow-hidden rounded-full bg-surface', className)}>
      <div
        className="h-full rounded-none bg-emerald-400"
        style={{ width: `${(breakdown.positive / total) * 100}%` }}
      />
      <div
        className="h-full bg-slate-400"
        style={{ width: `${(breakdown.neutral / total) * 100}%` }}
      />
      <div
        className="h-full bg-rose-400"
        style={{ width: `${(breakdown.negative / total) * 100}%` }}
      />
    </div>
  )
}
