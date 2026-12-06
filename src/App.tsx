import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ProtectedRoute, PublicOnly } from '@/components/ProtectedRoute'
import { Toaster } from '@/components/ui/toast'

const LoginPage = lazy(() => import('@/pages/AuthPages').then((m) => ({ default: m.LoginPage })))
const Dashboard = lazy(() => import('@/pages/Dashboard').then((m) => ({ default: m.Dashboard })))
const Competitors = lazy(() =>
  import('@/pages/Competitors').then((m) => ({ default: m.Competitors })),
)
const CompetitorDetail = lazy(() =>
  import('@/pages/CompetitorDetail').then((m) => ({ default: m.CompetitorDetail })),
)
const Reviews = lazy(() => import('@/pages/ReviewsPage').then((m) => ({ default: m.Reviews })))
const Intelligence = lazy(() =>
  import('@/pages/Intelligence').then((m) => ({ default: m.Intelligence })),
)
const Themes = lazy(() => import('@/pages/ThemesPage').then((m) => ({ default: m.Themes })))
const ThemeExplorer = lazy(() =>
  import('@/pages/ThemeExplorer').then((m) => ({ default: m.ThemeExplorer })),
)
const SentimentDistribution = lazy(() =>
  import('@/pages/SentimentDistribution').then((m) => ({ default: m.SentimentDistribution })),
)
const ThemeChanges = lazy(() =>
  import('@/pages/ThemeChanges').then((m) => ({ default: m.ThemeChanges })),
)
const ThemeAnalysis = lazy(() =>
  import('@/pages/ThemeAnalysis').then((m) => ({ default: m.ThemeAnalysis })),
)
const ThemeSourcePartition = lazy(() =>
  import('@/pages/ThemeSourcePartition').then((m) => ({ default: m.ThemeSourcePartition })),
)
const ThemeReviewDetail = lazy(() =>
  import('@/pages/ThemeReviewDetail').then((m) => ({ default: m.ThemeReviewDetail })),
)
const ThemeTimeSeries = lazy(() =>
  import('@/pages/ThemeTimeSeries').then((m) => ({ default: m.ThemeTimeSeries })),
)
const Comparison = lazy(() => import('@/pages/Comparison').then((m) => ({ default: m.Comparison })))
const ReviewCollection = lazy(() =>
  import('@/pages/ReviewCollection').then((m) => ({ default: m.ReviewCollection })),
)
const SourceManagement = lazy(() =>
  import('@/pages/SourceManagement').then((m) => ({ default: m.SourceManagement })),
)
const Reports = lazy(() => import('@/pages/ReportsPage').then((m) => ({ default: m.Reports })))
const Deliverables = lazy(() =>
  import('@/pages/Deliverables').then((m) => ({ default: m.Deliverables })),
)
const Settings = lazy(() => import('@/pages/Settings').then((m) => ({ default: m.Settings })))
const NotFound = lazy(() => import('@/pages/NotFound').then((m) => ({ default: m.NotFound })))

function PageFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Toaster />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route element={<PublicOnly />}>
            <Route path="login" element={<LoginPage />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="competitors" element={<Competitors />} />
              <Route path="competitors/:id" element={<CompetitorDetail />} />
              <Route path="reviews" element={<Reviews />} />
              <Route path="intelligence" element={<Intelligence />} />
              <Route path="themes" element={<Themes />} />
              <Route path="theme-explorer" element={<ThemeExplorer />} />
              <Route path="theme/:id" element={<ThemeExplorer />} />
              <Route path="sentiment-distribution" element={<SentimentDistribution />} />
              <Route path="theme-changes" element={<ThemeChanges />} />
              <Route path="theme-analysis" element={<ThemeAnalysis />} />
              <Route path="theme-source-partition" element={<ThemeSourcePartition />} />
              <Route path="theme-review-detail" element={<ThemeReviewDetail />} />
              <Route path="theme-time-series" element={<ThemeTimeSeries />} />
              <Route path="comparison" element={<Comparison />} />
              <Route path="import" element={<ReviewCollection />} />
              <Route path="sources" element={<SourceManagement />} />
              <Route path="reports" element={<Reports />} />
              <Route path="deliverables" element={<Deliverables />} />
              <Route path="settings" element={<Settings />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
