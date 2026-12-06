# Deliverable 1: Review-Monitoring Workflow (Case Study No. 170)

## Problem Statement
A product team wants to summarize publicly available competitor reviews by collecting permitted review data, grouping recurring product themes, preserving quotation and source-link traceability, and flagging sample-size or bias limitations before sharing findings with product managers.

## End-to-End Workflow Architecture

```mermaid
flowchart LR
    S["1. Source Governance<br/>(/sources)"] -->|Approved / Public Feed / User CSV| C["2. Permitted Collection<br/>(/import & /api/collect-feed)"]
    C -->|Validated & Deduplicated Reviews| DB[("3. PostgreSQL + RLS<br/>(or Local Sandbox)")]
    DB -->|Review Text + Rating| AI["4. Gemini Prompt Extraction<br/>(Multi-Key Failover + Zod)"]
    AI -->|Verbatim Quote Grounding| T["5. Theme Grouping & Comparison<br/>(/themes & /comparison)"]
    T -->|Sample-Size & Bias Checks| R["6. Periodic PM Digest<br/>(/reports)"]
    R -->|Checklist Verified| PM["7. Share PDF / Markdown<br/>with Product Managers"]
```

## Stage-by-Stage Responsibilities

1. **Source Governance (`/sources`)**
   - Registers each review source as `api_integration`, `user_dataset`, `public_feed`, or `manual_csv`.
   - Tracks Terms of Service verification (`tos_verified`), `robots.txt` compliance (`robots_compliant`), API rate limits (`rate_limit_rpm`), authentication requirements, and retention days.
   - **Hard Compliance Gate:** Automated collection schedules and live feed fetches are blocked for `restricted` or `pending` sources.
2. **Permitted Review Collection (`/import` & `/api/collect-feed`)**
   - **CSV Ingestion:** Validates required columns (`competitorName`, `reviewText`), rating bounds (`1–5`), calendar dates, URL safety (`http`/`https` only), and detects both database and intra-CSV duplicates before batched insertion.
   - **Permitted Feed Collector:** Fetches only `approved` or `public_feed` RSS/JSON sources after checking `robots.txt` disallow rules and enforcing `rate_limit_rpm`.
3. **Evidence-Backed AI Extraction (`server/gemini.ts`, `supabase/functions/analyze-review`)**
   - Uses server-side `GEMINI_API_KEY`s (never exposed to `VITE_` client bundles) with automatic multi-key failover.
   - Extracts `sentiment`, `sentiment_score`, `confidence_score`, `strengths`, `complaints`, and `feature_requests` with verbatim quotations.
   - Runs **quote grounding verification** against the original review text and validates output via Zod (`safeParseAiResponse`), falling back cleanly to deterministic local NLP (`reviewradar-local-v2`) if keys fail or responses are malformed.
4. **Theme Grouping & Cross-Product Comparison (`/themes`, `/intelligence`, `/comparison`)**
   - Canonicalizes synonymous theme labels (e.g., `Slow search` → `Search performance`) and tracks frequency, sentiment breakdown, first/latest observed dates, and direct review-ID quotations across time windows (`7d`, `30d`, `90d`, `All time`).
   - Flags comparators with `< 10` analyzed reviews as `limited` / `weak`.
5. **Periodic PM Digest & Pre-Share Verification (`/reports`)**
   - Generates Weekly, Monthly, or Custom date-range reports directly from database records.
   - Separates observed facts (counts, percentages, quotations, source URLs) from **clearly labeled AI-generated PM recommendations**.
   - Surfaces sample-size, unanalyzed-review, and single-source skew caveats alongside the Source, Sampling & Interpretation Checklist before PDF or Markdown export.
