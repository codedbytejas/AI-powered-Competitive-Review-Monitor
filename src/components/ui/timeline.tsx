import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { Sentiment } from '@/types'

function sentimentColor(sentiment: Sentiment): string {
  return sentiment === 'positive'
    ? 'bg-emerald-400'
    : sentiment === 'negative'
      ? 'bg-rose-400'
      : 'bg-slate-400'
}

export function Timeline({
  events,
  className,
}: {
  events: {
    date: string
    sentiment: Sentiment
    text: string
    reviewId: string
    competitorName: string
  }[]
  className?: string
}) {
  if (events.length === 0) {
    return <p className={cn('text-sm text-muted', className)}>No evidence quotations yet.</p>
  }

  const sorted = [...events].sort(
    (a, b) => a.date.localeCompare(b.date) || a.reviewId.localeCompare(b.reviewId),
  )

  return (
    <ul className={cn('space-y-2', className)}>
      {sorted.map((event) => (
        <li key={`${event.reviewId}-${event.date}`} className="relative pl-7">
          <span
            className={cn(
              'absolute left-2 top-1 h-2 w-2 rounded-full',
              sentimentColor(event.sentiment),
            )}
          />
          <div className="mb-2 truncate text-sm">
            <span className="font-medium text-ink">{event.text}</span>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span>{new Date(event.date).toLocaleDateString()}</span>
            <span>{event.competitorName}</span>
            <span className="capitalize">{event.sentiment}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}
