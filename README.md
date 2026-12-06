# ReviewRadar AI

**Evidence-first competitive review intelligence with verbatim quote grounding, SSRF-hardened source governance, and zero-backend sandbox evaluation.**

[![CI](https://github.com/codedbytejas/AI-powered-Competitive-Review-Monitor/actions/workflows/ci.yml/badge.svg)](https://github.com/codedbytejas/AI-powered-Competitive-Review-Monitor/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6.svg)](tsconfig.json)
[![React](https://img.shields.io/badge/React-19-149ECA.svg)](package.json)
[![Live App](https://img.shields.io/badge/Live%20App-Render-46E3B7.svg)](https://ai-powered-competitive-review-monitor.onrender.com)

**Live Deployment:** [https://ai-powered-competitive-review-monitor.onrender.com](https://ai-powered-competitive-review-monitor.onrender.com) *(Render Free tier may take ~30–50s to wake on cold start)*

> 📸 *Capture your real dashboard screenshot at `1440×900` using [docs/assets/VISUAL-ASSETS-GUIDE.md](docs/assets/VISUAL-ASSETS-GUIDE.md) and save to `docs/assets/hero-dashboard.png` to display the hero image here.*

---

## Problem → Solution

Product teams rely on competitor reviews to spot unmet customer needs, yet naive LLM summaries routinely hallucinate features, ignore tiny sample sizes, or scrape unpermitted sites. **ReviewRadar AI** (Case Study No. 170) enforces permitted-source governance before ingestion, extracts structured strengths, complaints, and feature requests via **Gemini 2.5 Flash** (with multi-key failover and deterministic local NLP fallback), verifies every claim against a **verbatim substring quote** in the source review, and outputs evidence-backed PM digests with explicit sample-size and bias caveats.

---

## Key Features & Module Map

| Capability | Description | Module |
| --- | --- | --- |
| **Dashboard & Time-Window KPIs** | Filter sentiment ratios, trend series, and competitor metrics across 7d / 30d / 90d / All time | `src/pages/Dashboard.tsx` |
| **Permitted-Source Governance** | Enforces ToS verification, `robots.txt` directives, permission status gates, rate limits, and SSRF IP/DNS validation before feed collection | `src/pages/SourceManagement.tsx`, `server/gemini.ts` |
| **Validated CSV Collection** | 8-column schema validator, rating normalization (1–5), strict calendar checks, DB + intra-CSV deduplication, batched ingestion, and downloadable formula-escaped CSV error logs | `src/pages/ReviewCollection.tsx`, `src/lib/api.ts` |
| **Grounded AI Extraction** | Prompt isolation + Zod schema validation + multi-key Gemini 2.5 Flash failover (`GEMINI_API_KEY*`) + `reviewradar-local-v2` deterministic fallback | `src/lib/ai.ts`, `server/gemini.ts`, `supabase/functions/analyze-review/index.ts` |
| **Theme Clustering & Explorer** | Canonicalizes synonymous labels (e.g., *Slow search* / *Search speed*), tracks sentiment breakdown, observation dates, and verbatim quotes (`/theme/:id`) | `src/pages/ThemeExplorer.tsx`, `src/pages/ThemeAnalysis.tsx` |
| **Cross-Product Comparison** | Side-by-side strengths, complaints, requests, multi-period trend chart, and automatic warnings when `N < 10` analyzed reviews | `src/pages/Comparison.tsx` |
| **Evidence-Backed Digest Reports** | Generates Weekly, Monthly, or Custom 14-section PM reports with data limitations, clickable source links, Markdown export, and print/PDF view | `src/pages/ReportsPage.tsx`, `src/lib/reports.ts` |
| **Case Study #170 Hub** | Interactive workflow walkthrough, live prompt & grounding tester, sample dataset summary, and persistent governance checklist | `src/pages/Deliverables.tsx` |

---

## How It Works

```mermaid
flowchart LR
  Sources["Permitted Sources\n(CSV / RSS / JSON feeds)"] -->|"ToS, robots.txt & SSRF check"| Validation["Validation & Deduplication\n(8-col schema, dates, ratings)"]
  Validation --> Analysis["AI Extraction\n(Gemini 2.5 Flash failover\nor reviewradar-local-v2)"]
  Analysis --> Grounding["Anti-Hallucination Check\n(Zod + verbatim quote repair/strip)"]
  Grounding --> Themes["Theme Clustering\n(Canonical labels & timelines)"]
  Themes --> Reports["Evidence-Backed Reports\n(Quotes, URLs, N & skew caveats)"]
```

---

## Responsible AI, Security & Data Governance

- **Verbatim Quote Traceability:** `verifyAndGroundAnalysis` checks every extracted theme claim against the source review text, repairs casing differences when an exact match exists, and strips ungrounded claims before saving or rendering.
- **Sample-Size & Bias Transparency:** Digests in `src/lib/reports.ts` flag small samples (`N < 10` per competitor / preliminary `< 30` overall), detect single-source skew (`> 70%` from one source), attach original review URLs (validated via `sanitizeHttpUrl`), and mark synthesized recommendations explicitly as `AI-Generated Recommendation`.
- **Server-Side Key Isolation & RLS:** Gemini keys remain strictly server-side (`server/gemini.ts` and `supabase/functions/analyze-review`); all 13 PostgreSQL tables in `supabase/schema.sql` enforce `auth.uid()` Row-Level Security.
- **SSRF & Export Hardening:** `/api/collect-feed` resolves DNS and blocks private, loopback, CGNAT, link-local, metadata, and IPv6 ULA addresses, caps responses at 2 MB with an 8s timeout, and checks redirects manually. CSV exports neutralize `=`, `+`, `-`, `@`, tab, and CR formula prefixes.
- **Synthetic Sample Dataset:** All 32 sample reviews in [`docs/case-study/sample-competitor-reviews.csv`](docs/case-study/sample-competitor-reviews.csv) cover fictional products (*Notion-like Docs*, *Flowboard*, *TaskHive*, *Canvasly*).

See [docs/SECURITY-AND-COMPLIANCE.md](docs/SECURITY-AND-COMPLIANCE.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full details.

---

## 5-Minute Quick Start

### Option A — Zero-Backend Local Sandbox (No keys or DB needed)

```bash
git clone https://github.com/codedbytejas/AI-powered-Competitive-Review-Monitor.git
cd AI-powered-Competitive-Review-Monitor
npm ci
npm run dev
```

Open **`http://localhost:5173/?demo=1`** to jump straight into a pre-seeded Local Sandbox workspace stored in browser `localStorage` using the built-in `reviewradar-local-v2` NLP fallback.

> See [docs/DEMO-GUIDE.md](docs/DEMO-GUIDE.md) for a step-by-step 5-minute walkthrough.

### Option B — Full Stack (Supabase Auth/Postgres + Gemini 2.5 Flash Failover)

1. Apply [`supabase/schema.sql`](supabase/schema.sql) inside your Supabase SQL Editor.
2. Copy `.env.example` to `.env` and fill in your values:
   ```bash
   cp .env.example .env
   ```
3. Run `npm run dev` locally, or deploy directly to **Render** via [`render.yaml`](render.yaml) (`npm ci --include=dev && npm run build` / `npm start`) or static CDNs + `supabase/functions/analyze-review` using [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Environment Variables

| Variable | Scope | Required | Purpose |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Client (public) | Optional* | Supabase project URL (`*` omit for Local Sandbox) |
| `VITE_SUPABASE_ANON_KEY` | Client (public) | Optional* | Supabase `anon` key (`*` omit for Local Sandbox) |
| `GEMINI_API_KEY` | Server-only | Optional | Primary Gemini API key for `/api/analyze-review` & Edge Function |
| `GEMINI_API_KEY_2` | Server-only | Optional | Second failover key on quota/rate-limit errors |
| `GEMINI_API_KEY_3` | Server-only | Optional | Third failover key on quota/rate-limit errors |
| `GEMINI_API_KEYS` | Server-only | Optional | Alternative comma-separated key list |
| `GEMINI_MODEL` | Server-only | Optional | Model identifier (defaults to `gemini-2.5-flash`) |

> Never prefix any Gemini key or Supabase `service_role` key with `VITE_`.

---

## Scripts & Verification

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite dev server with local `/api/*` Gemini & feed middleware |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Preview production `dist/` locally |
| `npm run lint` | Run ESLint across project source and tests |
| `npm run format` / `npm run format:check` | Format or verify Prettier style on TS/TSX/CSS |
| `npm run typecheck` | Run TypeScript (`tsc -b`) |
| `npm test` | Run automated QA suite (`tests/qa.test.ts` — 16 tests covering Auth, RLS schema, AI grounding, failover, CSV pipeline, reporting, security & SSRF) |

---

## Case Study #170 Deliverables

All original case-study deliverables are maintained under [`docs/case-study/`](docs/case-study):

- [01-review-monitoring-workflow.md](docs/case-study/01-review-monitoring-workflow.md) — End-to-end permitted-source monitoring & sampling methodology
- [02-theme-extraction-prompt.md](docs/case-study/02-theme-extraction-prompt.md) — Grounded JSON extraction & semantic clustering prompt specification
- [03-source-sampling-interpretation-checklist.md](docs/case-study/03-source-sampling-interpretation-checklist.md) — PM compliance, sampling, and interpretation checklist
- [sample-competitor-reviews.csv](docs/case-study/sample-competitor-reviews.csv) — Synthetic 32-review multi-week benchmark dataset
- [sample-digest-summary.md](docs/case-study/sample-digest-summary.md) — Sample Weekly/Monthly digest summary

Additional engineering docs: [Architecture](docs/ARCHITECTURE.md) · [Security & Compliance](docs/SECURITY-AND-COMPLIANCE.md) · [Deployment](docs/DEPLOYMENT.md) · [Portfolio Case Study](docs/portfolio/CASE-STUDY.md).

---

## Known Limitations & Roadmap

Honest engineering boundaries observed in the current release:

1. **Local middleware auth scope:** `server/gemini.ts` handles `/api/*` on local Vite dev/preview without requiring a Supabase JWT, whereas production Edge Function calls (`supabase/functions/analyze-review`) verify caller JWTs.
2. **Schedule metadata:** Source configuration stores `scheduled_collection_enabled`, `rate_limit_rpm`, and `data_retention_days`, while automated background cron execution requires an external scheduler (such as Supabase Cron + Edge Functions) rather than an in-browser loop.
3. **Ephemeral SSRF / rate-limit state:** Vite's per-IP rate limiter resets on server restart; production traffic should front Edge Functions with platform rate limits.
4. **Heuristic fallback fidelity:** When no Gemini key is configured, `reviewradar-local-v2` performs deterministic rule-based extraction so workflows stay runnable offline, with lower nuance than Gemini 2.5 Flash.

Planned next improvements: automated scheduled feed ingestion worker, cross-user Edge Function parity tests in CI, Playwright end-to-end visual tests, and stricter ESLint `--max-warnings=0` cleanup across legacy page files.

---

## License & Author

Released under the [MIT License](LICENSE) © 2026 **Tejas Chavan ([@codedbytejas](https://github.com/codedbytejas))**.
