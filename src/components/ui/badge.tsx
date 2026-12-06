import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { Sentiment } from '@/types'

const tones: Record<string, string> = {
  positive: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-500/15',
  negative: 'bg-rose-50 text-rose-700 ring-rose-600/15',
  default: 'bg-lavender-soft text-lavender ring-lavender/20',
  blue: 'bg-blue-soft text-blue-700 ring-blue-600/15',
}

interface BadgeProps {
  tone?: keyof typeof tones | Sentiment | string
  className?: string
  children: ReactNode
  onClick?: () => void
}

export function Badge({ tone = 'default', className, children, onClick }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset capitalize',
        tones[tone],
        className,
      )}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {children}
    </span>
  )
}
