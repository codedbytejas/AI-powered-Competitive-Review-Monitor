import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Legend,
} from 'recharts'
import type { SentimentTrendPoint } from '@/lib/dashboard'

const tooltipStyle = { borderRadius: 12, border: '1px solid #ebe8f2', fontSize: 12 }

export type { SentimentTrendPoint }

export function SentimentTrendChart({ data }: { data: SentimentTrendPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="grid h-64 w-full place-items-center text-sm text-muted">
        No analyzed reviews in this date range to plot a sentiment trend.
      </div>
    )
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#ebe8f2" vertical={false} />
          <XAxis
            dataKey="week"
            tick={{ fontSize: 12, fill: '#6b6878' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 12, fill: '#6b6878' }}
            axisLine={false}
            tickLine={false}
            unit="%"
            domain={[0, 100]}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(val: number, name: string) => [`${val}%`, name]}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Line
            type="monotone"
            dataKey="positive"
            name="Positive"
            stroke="#16a34a"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
          <Line
            type="monotone"
            dataKey="neutral"
            name="Neutral"
            stroke="#94a3b8"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
          <Line
            type="monotone"
            dataKey="negative"
            name="Negative"
            stroke="#e11d48"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

interface CompetitorComparisonChartProps {
  competitors: { id: string; name: string; color: string }[]
  reviews: {
    competitor_id: string
    rating?: number | null
    analysis?: { sentiment?: string | null } | null
  }[]
}

export function CompetitorComparisonChart({
  competitors,
  reviews,
}: CompetitorComparisonChartProps) {
  const data = competitors.map((c) => {
    const rs = reviews.filter((r) => r.competitor_id === c.id)
    const rated = rs.filter((r) => typeof r.rating === 'number' && Number.isFinite(r.rating))
    const avgRating = rated.length
      ? Number((rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length).toFixed(2))
      : 0
    const analyzed = rs.filter((r) => r.analysis != null)
    const positive = analyzed.length
      ? Math.round(
          (analyzed.filter((r) => r.analysis?.sentiment === 'positive').length / analyzed.length) *
            100,
        )
      : 0
    return {
      name: c.name,
      avgRating,
      avgRatingScaled: Math.round(avgRating * 20),
      positive,
      color: c.color,
    }
  })

  if (data.length === 0) {
    return (
      <div className="grid h-72 w-full place-items-center text-sm text-muted">
        Add competitors and import reviews to compare performance.
      </div>
    )
  }

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#ebe8f2" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 12, fill: '#6b6878' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 12, fill: '#6b6878' }}
            axisLine={false}
            tickLine={false}
            domain={[0, 100]}
            unit="%"
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(val: number, name: string, item: { payload?: { avgRating?: number } }) =>
              name === 'Avg rating (scaled)'
                ? [`${item.payload?.avgRating ?? 0} / 5 (${val}%)`, 'Avg rating']
                : [`${val}%`, name]
            }
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="positive" name="Positive %" fill="#7c6cd9" radius={[6, 6, 0, 0]} />
          <Bar
            dataKey="avgRatingScaled"
            name="Avg rating (scaled)"
            fill="#3b82f6"
            radius={[6, 6, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
