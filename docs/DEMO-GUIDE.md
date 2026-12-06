# 5-Minute Reviewer & Demo Walkthrough

This guide lets hiring managers, reviewers, and contributors verify ReviewRadar AI end-to-end in under 5 minutes without creating external accounts.

## 1. Launch in One Command

```bash
npm ci
npm run dev
```

Visit **`http://localhost:5173/?demo=1`** in your browser.
- **No Supabase setup needed:** Because `.env` is absent/placeholder, the `?demo=1` parameter initializes Local Sandbox Mode automatically and seeds sample competitors, sources, 32+ reviews, theme clusters, and digest data into browser storage.

> Prefer starting from an empty workspace? Visit `http://localhost:5173/login`, create a Sandbox account, then click **Load Showcase Dataset** inside **Settings** or on the **Dashboard** empty state.

## 2. Guided Feature Tour (5 Minutes)

1. **Dashboard (`/`) — 45s**
   - Review KPI cards (positive/negative share, competitor breakdown), time-window selector (`7d / 30d / 90d / All time`), and trend chart.
2. **Source Monitoring (`/sources`) — 45s**
   - Inspect permitted-source governance flags (`permission_status`, `tos_verified`, `robots_compliant`, `rate_limit_rpm`, `data_retention_days`).
   - Toggle ToS verification off on a draft source to verify collection gates block unauthorized ingestion.
3. **Review Collection (`/import`) — 45s**
   - Upload [`docs/case-study/sample-competitor-reviews.csv`](case-study/sample-competitor-reviews.csv) or test malformed rows to see row-level validation, rating/date normalization, intra-CSV + DB deduplication, and downloadable CSV error reports.
4. **Reviews & Live Prompt Tester (`/reviews`, `/deliverables`) — 60s**
   - Click **Analyze** on a review to run structured extraction (Gemini 2.5 Flash if configured server-side, or deterministic `reviewradar-local-v2` fallback).
   - Open **Case Study → 2. Extraction Prompt & Tester** to run an interactive prompt test and inspect the returned `{ strengths, complaints, feature_requests }` JSON and verbatim quotes.
5. **Theme Explorer & Cross-Product Comparison (`/theme-explorer`, `/comparison`) — 60s**
   - Drill into canonicalized theme clusters with quote links and timelines (`/theme/:id`).
   - Compare multiple competitors on `/comparison` and notice the explicit small-sample warning card whenever any competitor has fewer than 10 analyzed reviews.
6. **Evidence-Backed Digest (`/reports`) — 45s**
   - Generate a Weekly/Monthly/Custom digest report, check the automatic **Data Limitations & Single-Source Skew** section, copy sanitized Markdown, or export print/PDF.

## 3. Verify Automated Checks Locally

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```
