import { useState, useCallback, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth'
import {
  getCompetitors,
  getReviews,
  createCompetitor,
  getImportRun,
  getImportRunErrors,
  getImportRunErrorReport,
  getImportRuns,
  validateCsvImport,
  importReviewsFromCsv,
  type CsvImportValidationResult,
  type ImportRunRecord,
  type ImportRunErrorRecord,
  type CompetitorRecord,
  type ReviewRecord,
} from '@/lib/api'
import {
  Upload,
  FileDown,
  AlertCircle,
  CheckCircle2,
  X,
  RefreshCw,
  List,
  FileSpreadsheet,
  HardDrive,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

type ImportStep = 'upload' | 'preview' | 'importing' | 'result'
type PreviewFilter = 'all' | 'valid' | 'duplicate' | 'invalid'

const PAGE_SIZE = 25

const COLUMN_LABELS: Array<{
  key: keyof CsvImportValidationResult['columnSummary']
  label: string
  required?: boolean
}> = [
  { key: 'competitorName', label: 'Competitor name', required: true },
  { key: 'productName', label: 'Product name' },
  { key: 'reviewText', label: 'Review text', required: true },
  { key: 'rating', label: 'Rating' },
  { key: 'reviewDate', label: 'Review date' },
  { key: 'sourceName', label: 'Source name' },
  { key: 'sourceUrl', label: 'Source URL' },
  { key: 'externalReviewId', label: 'External review ID' },
]

export function ReviewCollection() {
  const { user } = useAuth()
  const [step, setStep] = useState<ImportStep>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [csvText, setCsvText] = useState<string | null>(null)
  const [validation, setValidation] = useState<CsvImportValidationResult | null>(null)
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([])
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)
  const [run, setRun] = useState<ImportRunRecord | null>(null)
  const [errors, setErrors] = useState<ImportRunErrorRecord[]>([])
  const [loadingCompetitors, setLoadingCompetitors] = useState(true)
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState({ success: 0, failure: 0, duplicate: 0 })
  const [allRuns, setAllRuns] = useState<ImportRunRecord[]>([])
  const [sampleDatasetOpen, setSampleDatasetOpen] = useState(false)
  const [seedCompetitorLoading, setSeedCompetitorLoading] = useState(false)
  const [autoCreateCompetitors, setAutoCreateCompetitors] = useState(true)
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all')
  const [previewPage, setPreviewPage] = useState(0)

  const loadReferenceData = useCallback(async () => {
    setLoadingCompetitors(true)
    try {
      const [comps, existingReviews, runs] = await Promise.all([
        getCompetitors(),
        getReviews(undefined, 2000),
        getImportRuns(20),
      ])
      setCompetitors(comps)
      setReviews(existingReviews)
      setAllRuns(runs)
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to load reference data.', 'error')
    } finally {
      setLoadingCompetitors(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([getCompetitors(), getReviews(undefined, 2000), getImportRuns(20)])
      .then(([comps, existingReviews, runs]) => {
        if (!cancelled) {
          setCompetitors(comps)
          setReviews(existingReviews)
          setAllRuns(runs)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled)
          toast(err instanceof Error ? err.message : 'Failed to load reference data.', 'error')
      })
      .finally(() => {
        if (!cancelled) setLoadingCompetitors(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const loadRun = useCallback(async (id: string) => {
    try {
      const [runRecord, runErrors] = await Promise.all([getImportRun(id), getImportRunErrors(id)])
      setRun(runRecord)
      setErrors(runErrors)
      setSelectedRunId(runRecord.id)
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to load import run details.', 'error')
    }
  }, [])

  const refreshRunHistory = useCallback(async () => {
    try {
      const runs = await getImportRuns(20)
      setAllRuns(runs)
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to load import history.', 'error')
    }
  }, [])

  const existingExternalIds = useMemo(() => {
    const set = new Set<string | null>()
    reviews.forEach((r) => {
      if (r.external_review_id) set.add(r.external_review_id)
    })
    return set
  }, [reviews])

  const readFile = useCallback((f: File) => {
    if (!f.name.toLowerCase().endsWith('.csv') && f.type !== 'text/csv') {
      toast('Please upload a .csv file.', 'error')
      return
    }
    setFile(f)
    setValidation(null)
    const reader = new FileReader()
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : ''
      setCsvText(text)
    }
    reader.onerror = () => {
      toast('Failed to read the uploaded file.', 'error')
    }
    reader.readAsText(f)
  }, [])

  const validate = useCallback(async () => {
    if (csvText == null) return
    try {
      const result = await validateCsvImport(csvText, competitors, reviews, existingExternalIds, {
        allowAutoCreateCompetitors: autoCreateCompetitors,
      })
      setValidation(result)
      setPreviewFilter('all')
      setPreviewPage(0)
      setStep('preview')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'CSV validation failed.', 'error')
    }
  }, [csvText, competitors, reviews, existingExternalIds, autoCreateCompetitors])

  const runImport = useCallback(async () => {
    if (validation == null || file == null || csvText == null) return
    if (!user?.id) {
      toast('You must be signed in to import reviews.', 'error')
      return
    }
    setImporting(true)
    setProgress({ success: 0, failure: 0, duplicate: 0 })
    setStep('importing')

    try {
      const result = await importReviewsFromCsv(
        user.id,
        csvText,
        validation,
        competitors,
        file.name || 'manual-csv-import.csv',
        'manual_csv_import',
        file.name || null,
        (successCount, failureCount, duplicateCount) => {
          setProgress({ success: successCount, failure: failureCount, duplicate: duplicateCount })
        },
        { allowAutoCreateCompetitors: autoCreateCompetitors },
      )
      setSelectedRunId(result.runId)
      toast(
        `Imported ${result.successCount} review(s). ${result.failureCount} failed, ${result.duplicateCount} duplicate(s).`,
        result.failureCount ? 'info' : 'success',
      )
      await Promise.all([loadRun(result.runId), loadReferenceData()])
      setProgress({
        success: result.successCount,
        failure: result.failureCount,
        duplicate: result.duplicateCount,
      })
      setStep('result')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error')
      setStep('preview')
    } finally {
      setImporting(false)
    }
  }, [
    validation,
    file,
    csvText,
    user,
    competitors,
    autoCreateCompetitors,
    loadRun,
    loadReferenceData,
  ])

  const downloadErrorReport = useCallback(async (id: string) => {
    try {
      const report = await getImportRunErrorReport(id)
      const blob = new Blob([report], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `import-errors-${id.slice(0, 8)}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast('Error report downloaded.', 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to download error report.', 'error')
    }
  }, [])

  const [sampleSize, setSampleSize] = useState<'quick' | 'full'>('quick')

  const quickSampleCsv = useMemo(
    () =>
      [
        'competitorName,productName,reviewText,rating,reviewDate,sourceName,sourceUrl,externalReviewId',
        'Notion-like Docs,Notion-like Docs,"Great offline sync, but search is slow on large workspaces",4,2026-11-28,G2,https://reviews.example.test/g2/101,sample-r1001',
        'Notion-like Docs,Notion-like Docs,"Pricing jumped without notice at renewal and support was unhelpful",2,2026-11-29,Capterra,https://reviews.example.test/capterra/102,sample-r1002',
        'Flowboard,Flowboard,"Mobile app crashes on photo attachments",1,2026-11-30,App Store,https://reviews.example.test/appstore/103,sample-r1003',
        'Flowboard,Flowboard,"Recurring automations are powerful and saved our team hours",5,2026-12-01,Google Play,https://reviews.example.test/googleplay/104,sample-r1004',
        'TaskHive,TaskHive,"Easy setup and solid for small teams",4,2026-12-02,Trustpilot,https://reviews.example.test/trustpilot/105,sample-r1005',
        'Canvasly,Canvasly,"Best whiteboard performance even with large boards",5,2026-12-03,G2,https://reviews.example.test/g2/106,sample-r1006',
        'Canvasly,Canvasly,"Export to PDF drops table formatting",2,2026-12-04,Capterra,https://reviews.example.test/capterra/107,sample-r1007',
      ].join('\n'),
    [],
  )

  const fullSampleCsv = useMemo(
    () =>
      [
        'competitorName,productName,reviewText,rating,reviewDate,sourceName,sourceUrl,externalReviewId',
        'Notion-like Docs,Notion-like Docs,"Great offline sync on flaky train connections, though search is slow on large workspaces.",4,2026-11-02,G2,https://reviews.example.test/g2/2001,sample-w1-01',
        'Notion-like Docs,Notion-like Docs,"Seat pricing jumped 40% at renewal with no notice and support was unhelpful.",2,2026-11-04,Capterra,https://reviews.example.test/capterra/2002,sample-w1-02',
        'Notion-like Docs,Notion-like Docs,"Clean editor and easy setup for small documentation teams.",5,2026-11-06,G2,https://reviews.example.test/g2/2003,sample-w1-03',
        'Notion-like Docs,Notion-like Docs,"Works fine in the browser, would love a native desktop build for Linux.",3,2026-11-10,Trustpilot,https://reviews.example.test/trustpilot/2004,sample-w2-04',
        'Notion-like Docs,Notion-like Docs,"Search takes several seconds whenever our knowledge base grows past 5,000 pages.",2,2026-11-14,G2,https://reviews.example.test/g2/2005,sample-w2-05',
        'Notion-like Docs,Notion-like Docs,"Export to PDF drops table column widths when sharing with stakeholders.",2,2026-11-20,Capterra,https://reviews.example.test/capterra/2006,sample-w3-06',
        'Notion-like Docs,Notion-like Docs,"Offline sync stayed reliable during travel and API docs have clear examples.",4,2026-11-27,G2,https://reviews.example.test/g2/2007,sample-w4-07',
        'Notion-like Docs,Notion-like Docs,"Renewal pricing feels expensive for growing startups and search performance still lags.",2,2026-12-03,Trustpilot,https://reviews.example.test/trustpilot/2008,sample-w5-08',
        'Flowboard,Flowboard,"Mobile app crashes every time we upload photo attachments from the camera.",1,2026-11-03,App Store,https://reviews.example.test/appstore/2009,sample-w1-09',
        'Flowboard,Flowboard,"Recurring automations are powerful and saved our operations team three hours every week.",5,2026-11-05,G2,https://reviews.example.test/g2/2010,sample-w1-10',
        'Flowboard,Flowboard,"Every comment triggers email and push alerts; notification noise forced us to mute the workspace.",2,2026-11-11,Google Play,https://reviews.example.test/googleplay/2011,sample-w2-11',
        'Flowboard,Flowboard,"Mobile stability is poor after the latest update and crashes during attachment uploads.",1,2026-11-16,App Store,https://reviews.example.test/appstore/2012,sample-w2-12',
        'Flowboard,Flowboard,"Automation triggers are easy to configure and integrations took less than a day.",5,2026-11-22,G2,https://reviews.example.test/g2/2013,sample-w3-13',
        'Flowboard,Flowboard,"Guest permissions are confusing and we almost exposed a private sprint board.",2,2026-11-28,Capterra,https://reviews.example.test/capterra/2014,sample-w4-14',
        'Flowboard,Flowboard,"Would love a dedicated Linux desktop client instead of relying on browser tabs.",3,2026-12-02,Trustpilot,https://reviews.example.test/trustpilot/2015,sample-w5-15',
        'Flowboard,Flowboard,"Powerful automations for sprint triage, but mobile app still crashes on large PDFs.",3,2026-12-05,App Store,https://reviews.example.test/appstore/2016,sample-w5-16',
        'TaskHive,TaskHive,"Setup took ten minutes and onboarding is solid for small teams.",4,2026-11-04,Trustpilot,https://reviews.example.test/trustpilot/2017,sample-w1-17',
        'TaskHive,TaskHive,"Guest access rules and folder permissions are hard to understand.",2,2026-11-09,Capterra,https://reviews.example.test/capterra/2018,sample-w2-18',
        'TaskHive,TaskHive,"Reasonable task tracker, nothing special, though notifications are overwhelming by default.",2,2026-11-15,Google Play,https://reviews.example.test/googleplay/2019,sample-w2-19',
        'TaskHive,TaskHive,"Simple daily standup views and fast board loading for small teams.",4,2026-11-21,G2,https://reviews.example.test/g2/2020,sample-w3-20',
        'TaskHive,TaskHive,"Good API docs with copyable examples for webhook integrations.",4,2026-11-26,G2,https://reviews.example.test/g2/2021,sample-w4-21',
        'TaskHive,TaskHive,"Unexpected price hike on annual seats and slow support replies.",2,2026-12-01,Capterra,https://reviews.example.test/capterra/2022,sample-w5-22',
        'TaskHive,TaskHive,"Need a native desktop application with offline mode for Linux.",3,2026-12-04,Trustpilot,https://reviews.example.test/trustpilot/2023,sample-w5-23',
        'TaskHive,TaskHive,"Easy to adopt without training; automations save repetitive status updates.",5,2026-12-05,G2,https://reviews.example.test/g2/2024,sample-w5-24',
        'Canvasly,Canvasly,"Best whiteboard performance; boards with thousands of sticky notes still pan smoothly.",5,2026-11-05,G2,https://reviews.example.test/g2/2025,sample-w1-25',
        'Canvasly,Canvasly,"Export to PDF drops formatting on multi-column architecture diagrams.",2,2026-11-12,Capterra,https://reviews.example.test/capterra/2026,sample-w2-26',
        'Canvasly,Canvasly,"Smooth zooming and fast rendering during live design workshops.",5,2026-11-18,G2,https://reviews.example.test/g2/2027,sample-w3-27',
        'Canvasly,Canvasly,"Search across sticky notes is slow on big retrospective boards.",2,2026-11-24,Trustpilot,https://reviews.example.test/trustpilot/2028,sample-w3-28',
        'Canvasly,Canvasly,"Would love an offline Linux desktop client for workshop facilitation.",3,2026-11-30,G2,https://reviews.example.test/g2/2029,sample-w4-29',
        'Canvasly,Canvasly,"Great responsive canvas, but guest permissions are confusing for external clients.",3,2026-12-02,Capterra,https://reviews.example.test/capterra/2030,sample-w5-30',
        'Canvasly,Canvasly,"PDF export still loses table borders, though board performance remains unmatched.",4,2026-12-04,G2,https://reviews.example.test/g2/2031,sample-w5-31',
        'Canvasly,Canvasly,"Pricing jumped for external guest editors without clear tier documentation.",2,2026-12-05,Trustpilot,https://reviews.example.test/trustpilot/2032,sample-w5-32',
      ].join('\n'),
    [],
  )

  const sampleDatasetCsv = sampleSize === 'full' ? fullSampleCsv : quickSampleCsv

  const downloadTemplate = useCallback(() => {
    const header =
      'competitorName,productName,reviewText,rating,reviewDate,sourceName,sourceUrl,externalReviewId\n'
    const example =
      'Acme Corp,Acme Suite,"Fast onboarding, but mobile search is slow",4,2026-12-01,G2,https://reviews.example.test/g2/ext-1,ext-1\n'
    const blob = new Blob([header + example], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'reviewradar-import-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }, [])

  const openSampleDataset = useCallback(async () => {
    setSeedCompetitorLoading(true)
    try {
      const sampleNames = ['Notion-like Docs', 'Flowboard', 'TaskHive', 'Canvasly']
      const nextComps = [...competitors]
      for (const name of sampleNames) {
        if (!nextComps.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          const created = await createCompetitor({
            name,
            product_name: name,
            website_url: null,
            description: 'Sample competitor seeded for CSV import',
            user_id: user?.id,
          })
          nextComps.unshift(created)
        }
      }
      setCompetitors(nextComps)
      setCsvText(sampleDatasetCsv)
      const blob = new Blob([sampleDatasetCsv], { type: 'text/csv' })
      const sampleFile = new File([blob], 'sample-reviews.csv', { type: 'text/csv' })
      setFile(sampleFile)
      const result = await validateCsvImport(
        sampleDatasetCsv,
        nextComps,
        reviews,
        existingExternalIds,
        {
          allowAutoCreateCompetitors: autoCreateCompetitors,
        },
      )
      setValidation(result)
      setPreviewFilter('all')
      setPreviewPage(0)
      setSampleDatasetOpen(false)
      setStep('preview')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Failed to prepare sample dataset.', 'error')
    } finally {
      setSeedCompetitorLoading(false)
    }
  }, [competitors, reviews, existingExternalIds, sampleDatasetCsv, autoCreateCompetitors, user])

  const validRows = useMemo(
    () => validation?.preview.filter((r) => r.status === 'valid' && !r.isDuplicate) ?? [],
    [validation],
  )
  const invalidRows = useMemo(
    () => validation?.preview.filter((r) => r.status === 'invalid') ?? [],
    [validation],
  )
  const duplicateRows = useMemo(
    () => validation?.preview.filter((r) => r.status === 'valid' && r.isDuplicate) ?? [],
    [validation],
  )

  const filteredPreviewRows = useMemo(() => {
    if (!validation) return []
    if (previewFilter === 'valid') return validRows
    if (previewFilter === 'duplicate') return duplicateRows
    if (previewFilter === 'invalid') return invalidRows
    return validation.preview
  }, [validation, previewFilter, validRows, duplicateRows, invalidRows])

  const totalPreviewPages = Math.max(1, Math.ceil(filteredPreviewRows.length / PAGE_SIZE))
  const pagedPreviewRows = useMemo(
    () => filteredPreviewRows.slice(previewPage * PAGE_SIZE, (previewPage + 1) * PAGE_SIZE),
    [filteredPreviewRows, previewPage],
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Review Collection</h1>
          <p className="text-sm text-muted">
            Import reviews via CSV with column validation, preview, duplicate detection, and error
            reporting.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
          >
            <FileDown size={14} /> CSV template
          </button>
          <Link
            to="/sources"
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
          >
            Source monitoring
          </Link>
        </div>
      </div>

      {loadingCompetitors ? (
        <Card className="p-8">
          <div className="flex items-center gap-3">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
            <span className="text-sm text-muted">Loading competitors and existing reviews…</span>
          </div>
        </Card>
      ) : step === 'upload' ? (
        <Card className="p-6">
          <CardHeader
            title="Upload CSV"
            subtitle="Expected columns: competitorName, productName, reviewText, rating (1–5), reviewDate, sourceName, sourceUrl, externalReviewId."
          />
          <div className="mt-4 flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm hover:bg-canvas">
                <Upload size={16} className="text-lavender" />
                Choose CSV file
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) readFile(f)
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setSampleDatasetOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm hover:bg-canvas"
              >
                <FileSpreadsheet size={16} className="text-lavender" />
                Load sample dataset
              </button>
            </div>

            <label className="flex items-center gap-2 text-sm text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={autoCreateCompetitors}
                onChange={(e) => setAutoCreateCompetitors(e.target.checked)}
                className="h-4 w-4 rounded border-line text-lavender focus:ring-lavender"
              />
              Auto-create competitors that do not yet exist in your workspace
            </label>

            {file && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lavender bg-lavender-soft/30 p-3 text-sm">
                <div>
                  <span className="font-medium text-lavender">{file.name}</span>
                  {' · '}
                  <span className="text-muted">{(file.size / 1024).toFixed(1)} KB</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null)
                      setCsvText(null)
                      setValidation(null)
                    }}
                    className="text-xs text-muted hover:text-ink"
                  >
                    Remove
                  </button>
                  {csvText && (
                    <button
                      type="button"
                      onClick={validate}
                      className="inline-flex h-8 items-center gap-2 rounded-lg bg-ink px-3 text-xs font-medium text-white hover:bg-ink/85"
                    >
                      Validate & preview
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </Card>
      ) : step === 'preview' && validation ? (
        <Card className="p-6">
          <CardHeader
            title="Import Preview"
            subtitle={`${validation.totalRows} rows parsed · ${validation.requiredFound.length}/${2} required columns matched`}
          />

          {/* Detected column mapping */}
          <div className="mt-4 rounded-xl border border-line bg-canvas/60 p-4">
            <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
              Detected CSV Columns
            </div>
            <div className="flex flex-wrap gap-2">
              {COLUMN_LABELS.map((col) => {
                const matched = validation.columnSummary[col.key]
                return (
                  <Badge
                    key={col.key}
                    tone={matched ? 'positive' : col.required ? 'negative' : 'neutral'}
                  >
                    {col.label}: {matched ?? (col.required ? 'MISSING' : 'not present')}
                  </Badge>
                )
              })}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Card className="p-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span className="text-sm font-medium">Valid rows</span>
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{validRows.length}</div>
              <div className="mt-1 text-xs text-muted">Ready to import</div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-2">
                <AlertCircle size={14} className="text-rose-600" />
                <span className="text-sm font-medium">Invalid rows</span>
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{invalidRows.length}</div>
              <div className="mt-1 text-xs text-muted">Validation errors</div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-2">
                <HardDrive size={14} className="text-amber-600" />
                <span className="text-sm font-medium">Duplicates skipped</span>
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{duplicateRows.length}</div>
              <div className="mt-1 text-xs text-muted">External ID or content match</div>
            </Card>
          </div>

          {/* Preview filter tabs */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['all', `All (${validation.totalRows})`],
                  ['valid', `Valid (${validRows.length})`],
                  ['duplicate', `Duplicates (${duplicateRows.length})`],
                  ['invalid', `Invalid (${invalidRows.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setPreviewFilter(key)
                    setPreviewPage(0)
                  }}
                  className={`h-8 rounded-lg border px-3 text-xs font-medium ${
                    previewFilter === key
                      ? 'border-lavender bg-lavender-soft text-lavender'
                      : 'border-line bg-surface text-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {totalPreviewPages > 1 && (
              <div className="flex items-center gap-2 text-xs text-muted">
                <button
                  type="button"
                  disabled={previewPage === 0}
                  onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                  className="grid h-7 w-7 place-items-center rounded-lg border border-line disabled:opacity-40"
                  aria-label="Previous preview page"
                >
                  <ChevronLeft size={14} />
                </button>
                <span>
                  Page {previewPage + 1} of {totalPreviewPages}
                </span>
                <button
                  type="button"
                  disabled={previewPage + 1 >= totalPreviewPages}
                  onClick={() => setPreviewPage((p) => Math.min(totalPreviewPages - 1, p + 1))}
                  className="grid h-7 w-7 place-items-center rounded-lg border border-line disabled:opacity-40"
                  aria-label="Next preview page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>

          {/* Full preview table */}
          <div className="mt-3 overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Row</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Competitor</th>
                  <th className="px-3 py-2.5 font-medium">Review</th>
                  <th className="px-3 py-2.5 font-medium">Rating</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Source / ID</th>
                  <th className="px-3 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pagedPreviewRows.map((r) => {
                  const cs = validation.columnSummary
                  const comp = cs.competitorName ? r.values[cs.competitorName] : null
                  const text = cs.reviewText ? r.values[cs.reviewText] : null
                  const ratingVal = cs.rating ? r.values[cs.rating] : null
                  const dateVal = cs.reviewDate ? r.values[cs.reviewDate] : null
                  const srcName = cs.sourceName ? r.values[cs.sourceName] : null
                  return (
                    <tr key={r.rowIndex} className="hover:bg-canvas/50">
                      <td className="px-3 py-2.5 tabular-nums text-muted">{r.rowIndex + 1}</td>
                      <td className="px-3 py-2.5">
                        {r.status === 'invalid' ? (
                          <Badge tone="negative">Invalid</Badge>
                        ) : r.isDuplicate ? (
                          <Badge tone="neutral">Duplicate</Badge>
                        ) : (
                          <Badge tone="positive">Valid</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap">{comp ?? '—'}</td>
                      <td className="max-w-xs px-3 py-2.5 truncate">{text ?? '—'}</td>
                      <td className="px-3 py-2.5 tabular-nums">{ratingVal ?? '—'}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        {dateVal ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted">
                        {[srcName, r.matchedExternalId].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="max-w-xs px-3 py-2.5 text-xs text-rose-700">
                        {r.errors.length
                          ? r.errors.join('; ')
                          : r.isDuplicate
                            ? `Already imported (${r.existingReviewId})`
                            : '—'}
                      </td>
                    </tr>
                  )
                })}
                {pagedPreviewRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted">
                      No rows match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setStep('upload')}
              className="h-9 rounded-xl border border-line bg-surface px-4 text-sm hover:bg-canvas"
            >
              Back
            </button>
            <button
              type="button"
              onClick={runImport}
              disabled={
                importing ||
                validation.missingRequired.length > 0 ||
                (validRows.length === 0 && invalidRows.length === 0 && duplicateRows.length === 0)
              }
              className="inline-flex h-9 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-50"
            >
              <Upload size={14} />
              {validRows.length > 0
                ? `Import ${validRows.length} valid review${validRows.length === 1 ? '' : 's'}`
                : 'Record import run (0 valid rows)'}
            </button>
          </div>
        </Card>
      ) : step === 'importing' ? (
        <Card className="p-8">
          <CardHeader title="Importing" subtitle="Validating and persisting review records…" />
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Imported</span>
              <span className="font-medium tabular-nums text-emerald-700">{progress.success}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Failed</span>
              <span className="font-medium tabular-nums text-rose-600">{progress.failure}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Duplicates skipped</span>
              <span className="font-medium tabular-nums">{progress.duplicate}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-canvas">
              <div
                className="h-full rounded-full bg-lavender transition-all"
                style={{
                  width: `${
                    validation && validation.totalRows
                      ? Math.min(
                          100,
                          ((progress.success + progress.failure + progress.duplicate) /
                            validation.totalRows) *
                            100,
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </Card>
      ) : step === 'result' && (run || selectedRunId) ? (
        <Card className="p-6">
          <CardHeader
            title={`Import ${run ? run.status : 'loading'}`}
            subtitle={
              run
                ? `${run.success_count} imported · ${run.failure_count} failed · ${run.duplicate_count} duplicate(s)`
                : 'Loading import run details…'
            }
            action={
              <button
                type="button"
                onClick={() => {
                  setFile(null)
                  setCsvText(null)
                  setValidation(null)
                  setStep('upload')
                }}
                className="h-9 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
              >
                New import
              </button>
            }
          />
          {run ? (
            <>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <Card className="p-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-600" />
                    <span className="text-sm font-medium">Imported</span>
                  </div>
                  <div className="mt-2 text-2xl font-semibold tabular-nums">
                    {run.success_count}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="flex items-center gap-2">
                    <AlertCircle size={14} className="text-rose-600" />
                    <span className="text-sm font-medium">Failed</span>
                  </div>
                  <div className="mt-2 text-2xl font-semibold tabular-nums">
                    {run.failure_count}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="flex items-center gap-2">
                    <X size={14} className="text-muted" />
                    <span className="text-sm font-medium">Duplicates skipped</span>
                  </div>
                  <div className="mt-2 text-2xl font-semibold tabular-nums">
                    {run.duplicate_count}
                  </div>
                </Card>
              </div>
              {(run.failure_count > 0 || run.duplicate_count > 0) && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => loadRun(run.id)}
                    className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
                  >
                    <List size={14} />
                    Refresh error details
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadErrorReport(run.id)}
                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-ink px-3.5 text-sm font-medium text-white hover:bg-ink/85"
                  >
                    <FileDown size={14} />
                    Download error report (CSV)
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="mt-4 text-sm text-muted">
              Loading import run {selectedRunId?.slice(0, 8)}…
            </div>
          )}
        </Card>
      ) : null}

      {errors.length > 0 && run && (
        <Card className="p-6">
          <CardHeader
            title="Import Error & Duplicate Log"
            subtitle={`${errors.length} flagged row(s) from run ${run.id.slice(0, 8)}`}
            action={
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => downloadErrorReport(run.id)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium hover:bg-canvas"
                >
                  <FileDown size={13} /> Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrors([])
                    if (step !== 'result') {
                      setSelectedRunId(null)
                      setRun(null)
                    }
                  }}
                  className="h-8 rounded-lg border border-line bg-surface px-3 text-xs hover:bg-canvas"
                >
                  Close
                </button>
              </div>
            }
          />
          <div className="mt-4 max-h-96 overflow-auto rounded-xl border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Row</th>
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Message</th>
                  <th className="px-4 py-3 font-medium">Values</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {errors.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 tabular-nums">{e.row_index + 1}</td>
                    <td className="px-4 py-3">
                      <Badge tone={e.error_code === 'duplicate' ? 'neutral' : 'negative'}>
                        {e.error_code}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-rose-700">{e.error_message}</td>
                    <td className="max-w-md truncate px-4 py-3 text-xs text-muted">
                      {e.row_values
                        ? Object.entries(e.row_values)
                            .filter(([, v]) => v != null)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(' · ')
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <SampleDatasetDialog
        open={sampleDatasetOpen}
        onClose={() => setSampleDatasetOpen(false)}
        csvText={sampleDatasetCsv}
        sampleSize={sampleSize}
        onChangeSize={setSampleSize}
        onConfirm={openSampleDataset}
        seedCompetitorLoading={seedCompetitorLoading}
      />

      <Card className="p-4">
        <CardHeader
          title="Import history"
          subtitle="Recent CSV import runs"
          action={
            <button
              type="button"
              onClick={refreshRunHistory}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs text-muted hover:bg-canvas"
            >
              <RefreshCw size={12} /> Refresh
            </button>
          }
        />
        <div className="mt-3 max-h-56 overflow-auto">
          {allRuns.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted">No import runs yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {allRuns.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-medium">{r.source_label}</span>
                    <span className="text-muted">
                      {' · '}
                      {r.success_count} ok / {r.failure_count} failed / {r.duplicate_count} dup
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge
                      tone={
                        r.status === 'completed'
                          ? 'positive'
                          : r.status === 'processing'
                            ? 'default'
                            : 'negative'
                      }
                    >
                      {r.status}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => {
                        loadRun(r.id)
                        setStep('result')
                      }}
                      className="text-xs font-medium text-lavender hover:underline"
                    >
                      Inspect ({r.id.slice(0, 8)})
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  )
}

function SampleDatasetDialog({
  open,
  onClose,
  csvText,
  sampleSize,
  onChangeSize,
  onConfirm,
  seedCompetitorLoading,
}: {
  open: boolean
  onClose: () => void
  csvText: string
  sampleSize: 'quick' | 'full'
  onChangeSize: (s: 'quick' | 'full') => void
  onConfirm: () => void
  seedCompetitorLoading?: boolean
}) {
  if (!open) return null
  return (
    <Card className="p-6 border-lavender bg-lavender-soft/20">
      <CardHeader
        title="Sample Dataset"
        subtitle="Load a representative CSV to test validation, deduplication, and multi-week comparison."
        action={
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onChangeSize('quick')}
              className={`h-8 rounded-lg border px-2.5 text-xs ${sampleSize === 'quick' ? 'border-lavender bg-lavender-soft text-lavender' : 'border-line bg-surface text-muted'}`}
            >
              7-row quick
            </button>
            <button
              type="button"
              onClick={() => onChangeSize('full')}
              className={`h-8 rounded-lg border px-2.5 text-xs ${sampleSize === 'full' ? 'border-lavender bg-lavender-soft text-lavender' : 'border-line bg-surface text-muted'}`}
            >
              32-row multi-week
            </button>
          </div>
        }
      />
      <div className="mt-4 max-h-48 overflow-auto rounded-xl bg-surface border border-line p-3 font-mono text-xs">
        <pre className="whitespace-pre-wrap break-all">{csvText}</pre>
      </div>
      {seedCompetitorLoading && (
        <div className="mt-4 flex items-center gap-2 text-sm text-muted">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-lavender border-t-transparent" />
          Preparing sample competitors and validating CSV…
        </div>
      )}
      <div className="mt-4 flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="h-9 rounded-xl border border-line bg-surface px-3 text-sm hover:bg-canvas"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={seedCompetitorLoading}
          className="inline-flex h-9 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-50"
        >
          {seedCompetitorLoading ? 'Preparing sample…' : 'Load & validate sample'}
        </button>
      </div>
    </Card>
  )
}
