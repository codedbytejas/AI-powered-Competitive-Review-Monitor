# Changelog

All notable changes to **ReviewRadar AI** are documented in this file.

## [1.0.0] - 2026-12-06

### Added
- **Review Collection (`/import`):** 8-column CSV ingestion with column alias detection, rating (`1–5`) and calendar-date validation, DB + intra-CSV + content duplicate detection, batched 100-row inserts, downloadable formula-escaped CSV error reports, and 7-row / 32-row sample datasets.
- **Source Monitoring (`/sources`):** Governance system for approved API integrations, user-provided datasets, permitted public feeds, and manual CSVs with ToS/robots/rate-limit/retention metadata, permission-gated scheduling, and SSRF-hardened feed collection (`POST /api/collect-feed`).
- **Real-Time AI & Anti-Hallucination (`server/gemini.ts`, `supabase/functions/analyze-review`, `src/lib/ai.ts`):** Server-side Gemini 2.5 Flash proxy with multi-key failover (`GEMINI_API_KEYS` / `GEMINI_API_KEY*`), Zod schema validation, verbatim-quote grounding verification, semantic theme normalization, and deterministic local fallback (`reviewradar-local-v2`).
- **Analytics & Reports (`/`, `/reviews`, `/intelligence`, `/themes`, `/comparison`, `/reports`):** Evidence-backed Weekly, Monthly, and Custom PM digests across 14 structured sections with sample-size/skew caveats, labeled AI recommendations, PDF export, Markdown copy, and JSON export.
- **Case Study No. 170 Deliverables (`/deliverables`, `docs/case-study/`):** Review-monitoring workflow, extraction prompt spec + live tester, 32-review multi-week sample CSV + summary, and interactive 12-point Source/Sampling/Interpretation checklist.
- **Security, Hygiene & CI:** Supabase RLS schema (`supabase/schema.sql`), ESLint + Prettier, GitHub Actions CI, CodeQL, Dependabot, security policy, and portfolio documentation.
