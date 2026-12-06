import {
  getCompetitors,
  createCompetitor,
  getSources,
  createSource,
  getReviews,
  validateCsvImport,
  importReviewsFromCsv,
  saveAiAnalysis,
  createReport,
  getReports,
  type CompetitorRecord,
} from './api'
import { analyzeReviewText } from './ai'
import { buildEvidenceBackedReport, getDefaultDateRange } from './reports'

export const SHOWCASE_32_CSV = [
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
].join('\n')

export async function seedShowcaseWorkspace(userId: string): Promise<{
  competitorsAdded: number
  reviewsImported: number
  reviewsAnalyzed: number
  sourcesAdded: number
  reportCreated: boolean
}> {
  const existingComps = await getCompetitors()
  const seedCompetitors = [
    {
      name: 'Notion-like Docs',
      product_name: 'Knowledge base',
      website_url: 'https://example-docs.test',
      description: 'Collaborative wiki and docs platform',
    },
    {
      name: 'Flowboard',
      product_name: 'Project management',
      website_url: 'https://flowboard.example.test',
      description: 'Workflow automation and sprint boards',
    },
    {
      name: 'TaskHive',
      product_name: 'Task tracking',
      website_url: 'https://taskhive.example.test',
      description: 'Lightweight team task tracker',
    },
    {
      name: 'Canvasly',
      product_name: 'Whiteboarding',
      website_url: 'https://canvasly.example.test',
      description: 'Infinite canvas visual collaboration',
    },
  ]

  const allComps: CompetitorRecord[] = [...existingComps]
  let competitorsAdded = 0
  for (const item of seedCompetitors) {
    if (!allComps.some((c) => c.name.toLowerCase() === item.name.toLowerCase())) {
      const created = await createCompetitor({ ...item, user_id: userId })
      allComps.push(created)
      competitorsAdded++
    }
  }

  // Seed governed sources
  const existingSources = await getSources()
  const seedSources = [
    {
      source_name: 'Sample G2 Export Dataset',
      source_type: 'user_dataset',
      source_url: 'https://reviews.example.test/g2',
      access_method: 'Manual CSV upload',
      permission_status: 'user_provided',
      permission_notes: 'User-provided CSV dataset for competitive review monitoring.',
      tos_verified: true,
      robots_compliant: true,
      rate_limit_rpm: null,
      auth_requirement: 'None (user-supplied CSV)',
      copyright_notes: 'Internal product research only.',
      scheduled_collection_enabled: false,
      data_retention_days: 90,
    },
    {
      source_name: 'App Store Public RSS Feed',
      source_type: 'public_feed',
      source_url: 'https://itunes.apple.com/rss/customerreviews',
      access_method: 'Official public RSS feed',
      permission_status: 'public_feed',
      permission_notes: 'Permitted public feed polled once daily.',
      tos_verified: true,
      robots_compliant: true,
      rate_limit_rpm: 10,
      auth_requirement: 'None (public feed)',
      copyright_notes: 'Keep original source URLs attached.',
      scheduled_collection_enabled: true,
      scheduled_collection_cron: '0 6 * * *',
      data_retention_days: 180,
    },
    {
      source_name: 'Restricted Web Portal (Blocked)',
      source_type: 'api_integration',
      source_url: 'https://restricted.example.test/reviews',
      access_method: 'Partner API (pending approval)',
      permission_status: 'restricted',
      permission_notes: 'Terms prohibit scraping; awaiting partner API license.',
      tos_verified: false,
      robots_compliant: false,
      rate_limit_rpm: 0,
      auth_requirement: 'Partner OAuth token required',
      copyright_notes: 'Automated collection blocked.',
      scheduled_collection_enabled: false,
      data_retention_days: 30,
    },
  ]

  let sourcesAdded = 0
  for (const src of seedSources) {
    if (
      !existingSources.some((s) => s.source_name.toLowerCase() === src.source_name.toLowerCase())
    ) {
      await createSource({ ...src, user_id: userId })
      sourcesAdded++
    }
  }

  // Import 32-row multi-week sample CSV (deduplicated automatically)
  const existingReviews = await getReviews(undefined, 2000)
  const validation = await validateCsvImport(SHOWCASE_32_CSV, allComps, existingReviews)
  const importRes = await importReviewsFromCsv(
    userId,
    SHOWCASE_32_CSV,
    validation,
    allComps,
    'Showcase 32-Review Multi-Week Dataset',
    'user_dataset',
    'sample-competitor-reviews.csv',
  )

  // Analyze any unanalyzed reviews so Dashboard, AI Intelligence, Themes, Comparison, and Reports populate immediately
  const refreshedReviews = await getReviews(undefined, 2000)
  let reviewsAnalyzed = 0
  for (const r of refreshedReviews) {
    if (!r.analysis && r.review_text) {
      const parsed = analyzeReviewText(r.review_text, r.rating)
      await saveAiAnalysis({ review_id: r.id, ...parsed })
      reviewsAnalyzed++
    }
  }

  // Generate an initial Weekly Digest report if none exist yet
  const existingReports = await getReports()
  let reportCreated = false
  if (existingReports.length === 0) {
    const finalReviews = await getReviews(undefined, 2000)
    const { dateFrom, dateTo } = getDefaultDateRange('monthly')
    const content = buildEvidenceBackedReport({
      reportType: 'monthly',
      dateFrom,
      dateTo,
      competitors: allComps,
      reviews: finalReviews,
    })
    await createReport({
      user_id: userId,
      title: `Showcase Competitor Intelligence Report (${dateFrom} – ${dateTo})`,
      report_type: 'monthly',
      date_from: dateFrom,
      date_to: dateTo,
      report_content: content as unknown as Record<string, unknown>,
    })
    reportCreated = true
  }

  return {
    competitorsAdded,
    reviewsImported: importRes.successCount,
    reviewsAnalyzed,
    sourcesAdded,
    reportCreated,
  }
}
