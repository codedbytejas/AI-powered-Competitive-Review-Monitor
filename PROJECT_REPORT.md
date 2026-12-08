# PROJECT_REPORT.md — ReviewRadar AI (AI-powered Competitive Review Monitor)

> **Audit type:** Read-only architecture / code-quality / security audit. No source code was modified; the only file created by this audit is this report.
> **Method:** Directory tree, configs, entry points and key modules were read directly; line references below are to the working tree at audit time. Behavioural claims were verified by running the project's own checks (results in §11/§14). Anything not found is marked **Not found / unclear** rather than assumed.
> **Secrets:** No secret values are printed anywhere in this report — environment variables are named only.

---

## 1. Executive Summary

**What it does (plain language).** ReviewRadar AI is a web dashboard that lets a product manager track what customers say in reviews of their own product *and* of competitors. Reviews are collected (manual entry, CSV upload, or permitted public feeds), an AI model (Google Gemini, with a deterministic local rule-based fallback) extracts sentiment plus strengths / complaints / feature requests, every extracted claim must be backed by a verbatim quote from the original review, and the results are turned into dashboards, theme explorers, side-by-side comparisons and downloadable evidence-backed reports ("digests") for product decisions.

**Target users & problem.** Product managers / product-marketing / competitive-intelligence staff. It solves three stated problems (`README.md:19`, `docs/case-study/01-review-monitoring-workflow.md`): (1) naive LLM summaries hallucinate features, (2) small/biased samples are presented as if representative, (3) reviews are scraped from sites whose terms forbid it. The product's differentiator is governance + grounding: permission gates before collection, and quote verification before a claim is saved or shown.

**Overall health (5–6 lines).**

- Functionally broad and unusually well-documented for a v1.0.0 portfolio-grade app; the core pipeline (CSV validation → grounded AI extraction → themes → reports) is real, tested code, not a mock-up.
- Verified at audit time: `npm test` 16/16 pass, `npm run typecheck` clean, `npm run build` succeeds, `npm audit` reported 0 known vulnerabilities.
- Biggest risk is not code quality but deployment shape: the production Node server's `/api/*` endpoints are **unauthenticated** (§8, SEC-01), so anyone who can reach the deployed server can spend the owner's Gemini quota and use the feed fetcher as a proxy.
- Two parallel data layers (Supabase Postgres vs. browser `localStorage` sandbox) are interleaved in one 1,965-line module (`src/lib/api.ts`), which doubles maintenance cost and has produced duplication/dead code (§10).
- Maturity is "polished MVP / case-study release": no migrations system, no scheduler despite scheduling UI, no e2e/component tests, 39 ESLint warnings, and several routes/pages that are reachable-by-URL but not linked from navigation.
- Overall: a coherent, security-conscious design (RLS everywhere, SSRF hardening, Zod validation, quote grounding) whose *server-side auth parity* and *data-layer duplication* are the priority fixes.

---

## 2. Tech Stack

Versions are from `package.json:41-76` / `package-lock.json` (lockfileVersion 3). Ranges (`^`) shown as declared; installed versions matched these at audit time (`npm outdated`).

| Layer | Choice | Version (declared) | Evidence |
|---|---|---|---|
| Language | TypeScript (strict) | `^6.0.3` | `package.json:73`, `tsconfig.json:12` |
| UI framework | React + ReactDOM | `^19.3.1` | `package.json:54-55` |
| Routing | react-router-dom (`BrowserRouter`, lazy routes) | `^7.18.7` | `package.json:56`, `src/App.tsx:65-99` |
| Bundler/dev server | Vite + `@vitejs/plugin-react` | `^8.4.1` / `^6.3.1` | `package.json:68,75`, `vite.config.ts` |
| Styling | Tailwind CSS (Vite plugin) + `@fontsource-variable/geist` | `^4.3.5` / `^5.3.0` | `package.json:42,63,72`, `src/main.tsx:3-4` |
| UI primitives | Radix UI (dialog, dropdown, select, slot, tooltip) — **declared but never imported in `src/`** (see §13) | `^1.3.2`–`^2.4.2` | `package.json:43-47`; grep for `@radix-ui` in `src/` = 0 hits |
| Icons / charts | lucide-react, recharts | `^1.88.0`, `^2.15.4` | `package.json:52,57` |
| CSV | papaparse | `^5.7.1` | `package.json:53`, `src/lib/api.ts:1` |
| Validation | zod | `^4.6.7` | `package.json:59`, `src/lib/ai.ts:22-39` |
| Utils | clsx, tailwind-merge, class-variance-authority | `^2.1.1`, `^3.7.3`, `^0.7.1` | `package.json:50-51,58`, `src/lib/utils.ts:1-6` |
| Backend-as-a-service | Supabase (`@supabase/supabase-js`, `@supabase/ssr` browser client) | `^2.120.0`, `^0.12.7` | `package.json:48-49`, `src/lib/supabase.ts:1,23` |
| Database | PostgreSQL via Supabase, 13 tables, RLS (`auth.uid()`) | — | `supabase/schema.sql` (see §7) |
| AI | Google Gemini `gemini-2.5-flash` via REST (`generativelanguage.googleapis.com/v1beta`, `x-goog-api-key` header), multi-key failover | model env-default | `server/gemini.ts:244-260`, `supabase/functions/analyze-review/index.ts:92-105` |
| Edge function runtime | Deno (`Deno.serve`, `https://esm.sh/@supabase/supabase-js@2`) | unpinned CDN | `supabase/functions/analyze-review/index.ts:7,35` |
| Production server | Hand-rolled Node `http` static server + API handler (no Express) | Node 22 (Render/CI) | `server/start.ts`, `render.yaml:10-11`, `.github/workflows/ci.yml` |
| Lint/format | ESLint 10 + typescript-eslint + react-hooks; Prettier 3 | `^10.16.0`, `^8.74.0`, `^7.1.1`, `^3.10.2` | `package.json:62,69-71`, `eslint.config.js`, `.prettierrc` |
| Tests | Node built-in test runner style (`node:test` assertions) executed via `jiti` | jiti **not a declared dependency** (§11) | `package.json:39`, `tests/qa.test.ts` |

- **Caches / queues:** None found. No Redis, no job queue, no cron worker in-repo (scheduling is metadata only — §5/§12). Browser `localStorage` is the sandbox "database" (`src/lib/sandboxStore.ts:16`).
- **Third-party services:** Supabase (Auth + Postgres + Edge Functions, optional), Google Gemini API (optional; local fallback exists), Render hosting (`render.yaml`), GitHub Actions CI + CodeQL.
- **Runtime requirements:** Node 22 for CI/Render (`.github/workflows/ci.yml` setup-node `22`, `render.yaml:11`). **Not found:** an `engines` field in `package.json` — local Node version is therefore unenforced. The Supabase Edge Function additionally requires Deno (deploy-time only).

---

## 3. Project Structure

```
AI-powered Competitive Review Monitor/
├── index.html                  Vite entry; mounts #root, loads /src/main.tsx (index.html:9-10)
├── package.json / package-lock.json   Scripts + deps (§2, §14); "type":"module"
├── vite.config.ts              React+Tailwind plugins; mounts server/gemini.ts middleware; "@"→src alias
├── tsconfig.json               Client TS config (strict, ES2022, bundler resolution, include: src only)
├── tsconfig.server.json        Server TS config (NodeNext → dist-server/, include: server/**)
├── eslint.config.js            Flat config; react-hooks; no-console(error except warn/error); ignores supabase/functions
├── .prettierrc / .editorconfig Formatting (no-semi, single-quote, width 100) / 2-space LF
├── .env.example                Placeholder env template (names only; §9)
├── .env                        Local env file — present, git-ignored (.gitignore:5), values not reproduced here
├── render.yaml                 Render Blueprint: build `npm ci --include=dev && npm run build`, start `npm start`, /healthz
├── LICENSE                     MIT (© 2026 Tejas Chavan)
├── README.md / CHANGELOG.md / CONTRIBUTING.md / CODE_OF_CONDUCT.md / SECURITY.md
├── .github/                    ci.yml, codeql.yml, dependabot.yml, CODEOWNERS, ISSUE_TEMPLATE/, PULL_REQUEST_TEMPLATE.md
├── docs/                       ARCHITECTURE.md, DEPLOYMENT.md, SECURITY-AND-COMPLIANCE.md, DEMO-GUIDE.md,
│                               case-study/ (workflow, prompt spec, checklist, sample CSV+digest),
│                               portfolio/ (case study, interview prep, resume/social drafts), assets/
├── server/
│   ├── gemini.ts   (768 L)     API handler + Vite middleware: Gemini proxy/failover, quote grounding, SSRF feed fetch, rate limits
│   └── start.ts  (112 L)       Production Node server: static dist/ serving, /healthz, /api/* dispatch, security headers
├── supabase/
│   ├── schema.sql              13 tables + RLS policies + grants (manual SQL-Editor provisioning; §7)
│   └── functions/analyze-review/index.ts   JWT-verified Edge Function twin of the Gemini proxy (138 L)
├── src/
│   ├── main.tsx                React root + StrictMode + font/CSS imports
│   ├── App.tsx                 Router: lazy routes, PublicOnly/ProtectedRoute wrappers (101 L)
│   ├── index.css               Tailwind entry/global styles (**content not audited line-by-line** — see Appendix)
│   ├── types/index.ts          Legacy UI/domain types (Sentiment used widely; several interfaces now superseded by api.ts records)
│   ├── components/
│   │   ├── ProtectedRoute.tsx  Auth guard + PublicOnly inverse (24 L)
│   │   ├── layout/AppLayout.tsx Sidebar/header shell, global date-range context, search, user menu (276 L)
│   │   ├── charts/Charts.tsx   Dashboard charts (recharts wrappers)
│   │   ├── charts/ThemesChart.tsx Theme bars/time-series + ThemeChange types
│   │   └── ui/                 badge.tsx, card.tsx, timeline.tsx, toast.tsx (custom toast system; no Radix usage)
│   ├── lib/
│   │   ├── api.ts        (1,965 L) Dual-mode data layer: every function branches sandbox vs Supabase; CSV pipeline; record types live here (bottom)
│   │   ├── ai.ts         (751 L)  Zod AI-response validation, local NLP fallback, theme grouping, realtime Gemini client w/ fallback chain
│   │   ├── auth.ts       (284 L)  useSyncExternalStore auth store; Supabase auth + demo/sandbox identities
│   │   ├── supabase.ts   (26 L)   Browser client creation + isSupabaseConfigured detection
│   │   ├── sandboxStore.ts (487 L) localStorage DB + seeded demo dataset (4 competitors, 8 reviews, 3 sources)
│   │   ├── dashboard.ts  (192 L)  Pure metrics computation for the Dashboard page
│   │   ├── reports.ts    (511 L)  Pure 14-section PM digest generation (weekly/monthly/custom)
│   │   ├── showcase.ts   (214 L)  32-review sample CSV constant + one-click seeding via the CSV pipeline
│   │   └── utils.ts      (68 L)   cn(), sanitizeHttpUrl, normalizeWebsiteUrl, escapeCsvCell, getErrorMessage
│   └── pages/ (23 files; see §5 for each)
│       ├── Dashboard.tsx, Competitors.tsx, CompetitorDetail.tsx, ReviewsPage.tsx, Intelligence.tsx,
│       ├── ThemeExplorer.tsx (+ ThemesPage.tsx re-export shim), Themes.tsx (orphan, §10),
│       ├── SentimentDistribution.tsx, ThemeChanges.tsx, ThemeAnalysis.tsx, ThemeSourcePartition.tsx,
│       ├── ThemeReviewDetail.tsx, ThemeTimeSeries.tsx, Comparison.tsx (+ CompetitorComparisonClipboard.tsx, CompetitorSummary.ts),
│       ├── ReviewCollection.tsx, SourceManagement.tsx, ReportsPage.tsx, Deliverables.tsx, Settings.tsx,
│       ├── AuthPages.tsx (LoginPage), NotFound.tsx
├── tests/qa.test.ts (960 L)    Single-file QA suite, 16 tests (§11)
└── dist/ , dist-server/        Build outputs — git-ignored (.gitignore:2-3), present locally after `npm run build`
```

**Entry points.**

| Entry | File | Notes |
|---|---|---|
| Browser app | `index.html:10` → `src/main.tsx:7-11` → `src/App.tsx` | `createRoot(...).render(<StrictMode><App/></StrictMode>)` |
| Dev server | `vite.config.ts:14-20` mounts `createGeminiMiddlewarePlugin` from `server/gemini.ts` | Serves SPA + `/api/*` locally |
| Production server | `server/start.ts:63,110` (`npm start` → `node dist-server/start.js`) | Static `dist/` + `/api/*` + `/healthz` (`start.ts:67-72`) |
| Edge Function | `supabase/functions/analyze-review/index.ts:35` `Deno.serve` | Production Gemini path when deployed to Supabase |
| Build | `package.json:31` `tsc -b && tsc -p tsconfig.server.json && vite build` | Client + server + bundle |
| Tests | `package.json:39` `jiti tests/qa.test.ts` | (§11) |

---

## 4. Architecture

**Pattern.** A single-page React application with a *dual-mode data layer* and a thin, framework-free Node API:

- **Monolith frontend** (one Vite SPA, lazy-loaded route pages) — no micro-frontends, no SSR. (`@supabase/ssr` is used only for its browser client, `src/lib/supabase.ts:1,23`.)
- **Mode A — Supabase (full stack):** SPA talks directly to PostgREST/Auth via `@supabase/supabase-js`; RLS enforces per-user ownership; Gemini calls go to the JWT-verified Edge Function *or* the Node `/api/analyze-review`.
- **Mode B — Local Sandbox (zero-backend):** if `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are missing/placeholder (`src/lib/supabase.ts:15-21`), every data function in `src/lib/api.ts` transparently switches to an in-browser `localStorage` store (`src/lib/sandboxStore.ts`), and auth becomes a locally-stored demo identity (`src/lib/auth.ts:76-93,181-226`). `?demo=1` auto-creates that identity.
- **Server tier (optional):** `server/gemini.ts` is simultaneously (a) Vite dev/preview middleware and (b) the handler used by the production static server (`server/start.ts:58-61,74-82`). The Supabase Edge Function is a third, divergent implementation of the same Gemini proxy (§10).

**Component interaction.** Pages never call Supabase directly (except auth/profile helpers); they call `src/lib/api.ts` functions, which branch on `isSupabaseConfigured`. AI flows go `analyzeReviewRealtime` (`src/lib/ai.ts:674-751`): Node `/api/analyze-review` → Edge Function → local NLP, with Zod validation + quote grounding applied client-side regardless of source. Reports/dashboards/themes-over-reviews are computed client-side from already-fetched rows (`src/lib/reports.ts`, `src/lib/dashboard.ts`, `groupThemesFromReviews` in `src/lib/ai.ts:530`).

```mermaid
flowchart TD
    subgraph Browser["Browser — Vite SPA (React 19)"]
        UI["Pages (src/pages/*)<br/>Dashboard, Reviews, Themes,<br/>Comparison, Reports, Sources…"]
        API["src/lib/api.ts<br/>dual-mode data layer"]
        AI["src/lib/ai.ts<br/>Zod validation + local NLP fallback<br/>reviewradar-local-v2"]
        AUTH["src/lib/auth.ts<br/>useSyncExternalStore store"]
        SBX["localStorage sandbox DB<br/>src/lib/sandboxStore.ts"]
        UI --> API
        UI --> AI
        UI --> AUTH
        API --> SBX
    end
    subgraph Supabase["Supabase (optional, Mode A)"]
        PG[("Postgres — 13 tables<br/>supabase/schema.sql<br/>RLS auth.uid()")]
        EDGE["Edge Function<br/>analyze-review (JWT verified)"]
        SUPAUTH["Supabase Auth"]
    end
    subgraph NodeTier["Node tier (optional)"]
        NODE["server/start.ts<br/>static dist/ + /healthz"]
        HANDLER["server/gemini.ts<br/>/api/analyze-review · /api/collect-feed<br/>/api/ai-status · /api/prompt-templates"]
    end
    GEM[("Google Gemini API<br/>gemini-2.5-flash, multi-key")]
    FEEDS[("Permitted public feeds<br/>RSS/JSON over http(s)")]
    API -->|"isSupabaseConfigured ?"| PG
    AUTH --> SUPAUTH
    AI -->|"1. POST /api/analyze-review"| HANDLER
    AI -->|"2. functions.invoke (if configured)"| EDGE
    HANDLER --> GEM
    EDGE --> GEM
    HANDLER -->|"SSRF-checked fetch"| FEEDS
    NODE --> HANDLER
    UI -.->|"static assets / /healthz"| NODE
```

**Main data flow (review ingestion → insight).**

```mermaid
sequenceDiagram
    participant U as User (PM)
    participant P as SPA page
    participant A as src/lib/api.ts
    participant DB as Supabase PG<br/>or localStorage sandbox
    participant S as Node /api or Edge Fn
    participant G as Gemini API
    U->>P: Upload CSV / add review / collect feed
    P->>A: validateCsvImport() — schema, rating 1–5, calendar dates, dedupe
    A->>DB: importReviewsFromCsv() — run record, batched inserts (100/chunk), error rows
    U->>P: Open Reviews → Analyze
    P->>S: analyzeReviewRealtime(reviewText, rating)
    alt Gemini configured
        S->>G: generateContent (temp 0.1, JSON mode), key failover
        G-->>S: JSON sentiment + theme buckets w/ evidence quotes
        S->>S: verifyAndGroundAnalysis() — repair/strip ungrounded claims
        S-->>P: analysis + provider/keySlot
    else fallback
        P->>P: analyzeReviewText() local lexicon + theme rules
    end
    P->>A: safeParseAiResponse (Zod) → verifyAnalysisGrounding() → saveAiAnalysis()
    A->>DB: upsert ai_analyses (onConflict review_id)
    U->>P: Dashboard / Themes / Comparison / Reports
    P->>A: getReviews() (joined w/ source+analysis, capped)
    A-->>P: rows
    P->>P: dashboard.ts / reports.ts / groupThemesFromReviews() compute aggregates client-side
    P-->>U: charts, themes w/ verbatim quotes, 14-section digest (MD/PDF/JSON export)
```

---

## 5. Features and Functionality

Every route below is registered in `src/App.tsx:68-97`. Nav-visible routes are those in `src/components/layout/AppLayout.tsx:30-42`; the rest are reachable only by URL/link (see §10).

| Feature / route | What it does | Implemented in | How it works |
|---|---|---|---|
| **Login / Register** `/login` | Email+password auth; demo-sandbox button | `src/pages/AuthPages.tsx:9` (`LoginPage`), `src/lib/auth.ts:181-226` | Client-side email regex + ≥6-char password (`AuthPages.tsx` handleSubmit); Supabase `signUp`/`signInWithPassword`, else local demo identity in `localStorage` (`reviewradar_demo_session_v1`, `auth.ts:16`). Register then `ensureProfile` upserts `profiles` row (`auth.ts:239-278`). |
| **Dashboard** `/` | KPIs, sentiment trend/distribution, top complaints/strengths/requests, recent activity; 7/30/90d/All-time via outlet context from `AppLayout` | `src/pages/Dashboard.tsx`, `src/lib/dashboard.ts:51-192` | Loads competitors + up to 2,000 reviews (`Dashboard.tsx` load), `computeDashboardMetrics` filters by cutoff/competitor and aggregates client-side; one-click showcase seeding (`seedShowcaseWorkspace`). |
| **Competitors** `/competitors`, detail `/competitors/:id` | CRUD competitors; per-competitor review list + delete | `src/pages/Competitors.tsx:44`, detail also duplicated at `Competitors.tsx:331` and `src/pages/CompetitorDetail.tsx:33` (routed component is the latter, `App.tsx:76`) | `createCompetitor/updateCompetitor/deleteCompetitor` (`api.ts:36-114`); website URL normalized via `normalizeWebsiteUrl` (`utils.ts:37-44`); card colour is `Math.random()`-chosen at map time (`Competitors.tsx:23-30`) so colours are not stable across reloads. |
| **Reviews** `/reviews` | Browse/search reviews, add manually, analyze one or all (bulk), view source link + analysis | `src/pages/ReviewsPage.tsx` (analyze calls at :108-148) | `getReviews` joined rows; per-review and bulk `analyzeReviewRealtime` → `saveAiAnalysis` upsert; external links rendered only after `sanitizeHttpUrl` (:190,452-454) with `rel="noreferrer"`. Global search navigates here with `?q=` (`AppLayout.tsx:62-68`). |
| **AI Intelligence** `/intelligence` | Derived insight cards (strength/complaint/request per competitor) with evidence quotes | `src/pages/Intelligence.tsx:35,81-113` | Re-groups `extractBucketEntries` from stored analyses client-side; defines its own local `Insight` interface (:24) instead of reusing `src/types`. |
| **Theme Explorer** `/themes`, `/theme-explorer`, `/theme/:id` | Canonical theme clusters with sentiment breakdown, frequency, first/latest observed, verbatim quotes, history | `src/pages/ThemeExplorer.tsx:58` (`groupThemesFromReviews` :24), `src/pages/ThemesPage.tsx` re-export shim | Fetches `theme_clusters` **and** derives clusters from reviews client-side — two sources of truth (§10). |
| **Theme sub-pages** `/sentiment-distribution`, `/theme-changes`, `/theme-analysis`, `/theme-source-partition`, `/theme-review-detail`, `/theme-time-series` | Filterable views over the *manual-link* theme model (`themes`/`review_themes` tables): distribution, per-theme change, CRUD-ish analysis, source partition, per-review linked themes, time series | `src/pages/{SentimentDistribution,ThemeChanges,ThemeAnalysis,ThemeSourcePartition,ThemeReviewDetail,ThemeTimeSeries}.tsx` | Each loads `getThemes()+getReviews()` (+links) and aggregates client-side. **Not in the sidebar nav** (`AppLayout.tsx:30-42`); only `/theme-time-series?id=` is linked from ThemeExplorer (:490). `ThemeAnalysis` supports creating themes (`createTheme`). |
| **Comparison** `/comparison` | Side-by-side competitor strengths/complaints/requests, multi-period trend chart, small-sample (`N<10`) warnings; copy-to-clipboard summary | `src/pages/Comparison.tsx` (1,106 L), `CompetitorSummary.ts`, `CompetitorComparisonClipboard.tsx` | Client-side aggregation over fetched reviews; exports a text summary for clipboard. Largest page component in the repo. |
| **Review Collection (CSV import)** `/import` | Upload CSV → preview/validation → import with progress; downloadable error-log CSV | `src/pages/ReviewCollection.tsx:57,167,190,343`; `src/lib/api.ts:1006-1509` | 8 logical columns with alias detection (`api.ts:1034-1050`), required `competitorName`+`reviewText`, rating normalization 1–5 (:1054-1062), strict calendar-date validation (:1064-1086), duplicate detection by external ID **and** content fingerprint (:1097-1116,1227-1242), auto-create competitor/source options, batched inserts of 100 with per-row fallback on chunk failure (:1440-1482), `import_runs`/`import_run_errors` persistence, formula-escaped error CSV (`utils.ts:49-56`, `api.ts:804-815`). |
| **Source Monitoring** `/sources` | Governance registry for collection sources: permission status, ToS/robots flags, rate limit, retention, schedule (metadata), last-collection status; manual "collect now" via feed API | `src/pages/SourceManagement.tsx:73,297`; `src/lib/api.ts:824-1000`; `server/gemini.ts:590-630` | `AUTOMATION_PERMITTED_STATUSES = {approved, public_feed}` (`api.ts:824-826`); collect posts to `/api/collect-feed`, which re-checks permission+ToS server-side, SSRF-validates, checks robots.txt, fetches ≤2 MB/8 s, parses ≤50 RSS/JSON items (`gemini.ts:399-472`). **Scheduling is stored, not executed** — no cron/worker exists in-repo (confirmed in `README.md:138`). |
| **Reports** `/reports` | Generate Weekly/Monthly/Custom evidence-backed PM digest; view saved reports; export Markdown/print-PDF/JSON | `src/pages/ReportsPage.tsx:51`; `src/lib/reports.ts` (`GeneratedReportContent` :53-99) | `filterReviewsForReport` + 14-section content (sample size, limitations, skew detection `>70%` single source, `N<10`/`<30` caveats, sanitized source links, labelled AI recommendations); saved to `reports.report_content` jsonb. |
| **Case Study hub** `/deliverables` | Workflow walkthrough, live prompt display (fetches `/api/prompt-templates`, :147), live grounding tester (`analyzeReviewRealtime` :180), persistent governance checklist in `localStorage` (:124-162) | `src/pages/Deliverables.tsx:105` | Presentation/demo surface for "Case Study #170" (`README.md:19,119-129`); checklist key is component-local. |
| **Settings** `/settings` | Profile name/email edit, workspace/AI status, showcase seeding, reset | `src/pages/Settings.tsx:12,56-67` | `ensureProfile` persists name/email only. **Role field is cosmetic** — local state (:16,99-103) never sent to `profiles` (table has no role column, §7). |
| **Showcase dataset** (no route) | One-click load of 32 fictional multi-week reviews into the current workspace (sandbox or Supabase) | `src/lib/showcase.ts:17,53,161-178`; buttons in `Dashboard.tsx:85-92`, `Settings.tsx:152-180` | Runs the real CSV pipeline over the embedded `SHOWCASE_32_CSV`, then analyzes each row with the *local* analyzer and saves analyses. Sample file also at `docs/case-study/sample-competitor-reviews.csv` (33 lines incl. header = 32 reviews, verified). |
| **Local NLP fallback** (no route) | Deterministic sentiment + theme extraction when Gemini is unavailable | `src/lib/ai.ts:345` (`analyzeReviewText`), lexicons/rules at :137-340 | Positive/negative word sets, negation handling, clause splitting, ~15 regex theme rules (strength/complaint/request), evidence = matched clause. Model label `reviewradar-local-v2`. |
| **Quote grounding** | Every AI theme claim verified against source text; repair-by-clause or strip | Server: `server/gemini.ts:178-236`; client twin: `src/lib/ai.ts:474` (`verifyAnalysisGrounding`) | Exact normalized-substring match → verified; else best lexical-overlap clause → repaired (evidence replaced with the real clause); else stripped. Counts returned as `grounding{verified,repaired,stripped}`. |
| **Multi-key Gemini failover** | Rotating keys on quota/auth/network failure | `server/gemini.ts:60-88,322-354`; Edge twin `index.ts:14-33,88-126` | Ordered deduped key list from `GEMINI_API_KEYS` + `GEMINI_API_KEY` + numbered vars; wraps around from a module-level `activeKeyIndex` (`gemini.ts:651,733`); error strings redact the key (`:348`). |

**User flows traced.**

- *Signup/login:* `/login` → `signUp/signIn` (`auth.ts:193,213`) → `onAuthStateChange`/`getSession` broadcast via `useSyncExternalStore` (`auth.ts:150-179`, with a 4 s safety timeout :105-112 and deferred profile fetch to avoid the Supabase lock deadlock :133-147) → `ProtectedRoute`/`PublicOnly` (`ProtectedRoute.tsx:4-16`) gate all app routes.
- *Import a competitor's reviews:* `/import` upload → `validateCsvImport` preview (errors/duplicates flagged per row) → confirm → `importReviewsFromCsv` creates `import_runs` row, optionally auto-creates competitors/review-sources, inserts in 100-row chunks, persists per-row errors, marks run completed/failed (`api.ts:1493-1508`).
- *Analyze:* `/reviews` → `analyzeReviewRealtime` (Node API → Edge Function → local) → Zod parse (`ai.ts:71-106`) → grounding → `saveAiAnalysis` upsert on `review_id` (`api.ts:394-396`); bulk path loops the same per review (`ReviewsPage.tsx:146-148`) — no batch endpoint exists (§12).
- *Collect a permitted feed:* `/sources` → source must be `approved`/`public_feed` + `tos_verified` → `POST /api/collect-feed` → SSRF/DNS checks + robots.txt → ≤50 parsed items returned to the page for import (server returns reviews; page-side handling beyond the fetch at `SourceManagement.tsx:297` was not traced line-by-line — **sampling/interpretation beyond this point: Not found / unclear in this audit pass**).
- *Produce a digest:* `/reports` → pick kind/date range → `buildReport…` in `reports.ts` over filtered reviews → save (`createReport`, `api.ts:1528`) → export Markdown/print/JSON from `ReportsPage.tsx`.

---

## 6. API / Routes / Interfaces

### 6.1 HTTP API (`server/gemini.ts` `createApiHandler`, mounted by Vite plugin and by `server/start.ts:74-82`)

| Method & path | Purpose | Auth required | Request shape | Response shape | Ref |
|---|---|---|---|---|---|
| `GET /api/ai-status` | Report Gemini configuration | **None** | — | `{geminiConfigured:boolean, keyCount:number, model:string}` | `gemini.ts:658-666` |
| `GET /api/prompt-templates` | Expose extraction + clustering prompts (Deliverables page) | **None** | — | `{extractionPrompt:string, clusteringPrompt:string}` | `gemini.ts:668-677` |
| `POST /api/analyze-review` | Analyze one review with Gemini + failover + grounding | **None in Node/Vite mode** (see SEC-01). Edge twin requires Supabase JWT | `{reviewText:string (≤10,000 chars), rating?:number\|null}`; body ≤32 KB | `200 {analysis:{sentiment,sentiment_score,confidence_score,strengths,complaints,feature_requests,model_name,grounding}, provider:"gemini", keySlot, failoverAttempts}`; `400/429/502/503` with `{error}` | `gemini.ts:704-745` |
| `POST /api/collect-feed` | Fetch+parse a permitted RSS/JSON feed | **None** (permission is self-asserted in body — SEC-01) | `{sourceUrl, permissionStatus, tosVerified, robotsCompliant}` | `200 {reviews:[{reviewText,rating,reviewDate,sourceUrl,externalReviewId}], robotsChecked}`; `403` blocked / `400` other / `429` rate-limited | `gemini.ts:679-702`, `590-630` |
| `GET /healthz` | Render health check (production server only) | None | — | `200 {ok:true, service:"reviewradar-ai"}` | `start.ts:67-72` |
| `GET/HEAD /*` (prod) | Static `dist/` files; SPA fallback to `index.html` | None (SPA itself gates via client auth) | — | file w/ MIME + cache headers; unknown paths → index.html | `start.ts:84-107` |
| any other `/api/*` | — | — | — | `404 {error:"API endpoint not found."}` | `start.ts:76-80` |

Rate limits (in-memory, per source IP, `gemini.ts:632-653`): analyze 40/min, collect-feed 15/min → `429`.

### 6.2 Supabase Edge Function

| Method & path | Purpose | Auth | Request → Response | Ref |
|---|---|---|---|---|
| `POST /functions/v1/analyze-review` | Gemini analysis (production static deployments) | **Required**: `Authorization` header verified via `supabase.auth.getUser()` → `401` if missing/invalid | `{reviewText, rating}` → `200 {provider, keySlot, failoverAttempts, analysis:{…parsed, model_name}}`; `400` missing text, `503` no keys, `502` all keys failed | `supabase/functions/analyze-review/index.ts:35-138` |
| `OPTIONS` (same) | CORS preflight | None | `Access-Control-Allow-Origin: *` etc. | `index.ts:9-12,36-38` |

Divergences from the Node handler: **no** 10k-char/body-size limit, **no** rate limiting, **no** server-side grounding/Zod (raw parsed JSON returned, `index.ts:111-122`), model name interpolated into the upstream URL unsanitized (`index.ts:93`, env-controlled).

### 6.3 Supabase PostgREST/Auth interface (client-side)

The SPA's real data API is PostgREST: `src/lib/api.ts` issues `from('<table>').select/insert/update/delete/upsert` for all 13 tables (§7), guarded by RLS. Auth: `supabase.auth.signUp/signInWithPassword/signOut/getSession/onAuthStateChange` (`src/lib/auth.ts`). Edge invocation: `supabase.functions.invoke('analyze-review', …)` (`src/lib/ai.ts:717-719`). **No WebSocket, SSE, or background-job interface was found** anywhere in `src/`, `server/`, or `supabase/` (grep for socket/event-stream patterns: none). Scheduled collection fields (`scheduled_collection_cron`) are data only.

### 6.4 Client routes

`/` Dashboard · `/competitors` · `/competitors/:id` · `/reviews` · `/intelligence` · `/themes` · `/theme-explorer` · `/theme/:id` · `/sentiment-distribution` · `/theme-changes` · `/theme-analysis` · `/theme-source-partition` · `/theme-review-detail` · `/theme-time-series` · `/comparison` · `/import` · `/sources` · `/reports` · `/deliverables` · `/settings` · `/login` (public-only) · `*` NotFound — all in `src/App.tsx:69-96`, all but `/login` behind `ProtectedRoute` + `AppLayout`.

### 6.5 CLI / npm scripts

Defined in `package.json:29-40`: `dev`, `build`, `preview`, `start`, `typecheck`, `lint`, `lint:fix`, `format`, `format:check`, `test`. No custom CLI binary/bin entry found.

---

## 7. Database and Data Models

**Provisioning:** a single hand-run script, `supabase/schema.sql` (265 lines), applied in the Supabase SQL Editor (`README.md:80`). **No `supabase/migrations/`, no `config.toml`, no migration history was found** — schema changes are edits to this one idempotent file (`create table if not exists`, `drop policy if exists`).

**Tables (13)** — types from `schema.sql`; TS mirror types are the `*Record` interfaces at `src/lib/api.ts:1757-1965`.

| Table (schema.sql lines) | Key columns (type · notes) | Relationships |
|---|---|---|
| `profiles` (:7-13) | `id uuid PK → auth.users`, `email text NOT NULL`, `full_name text`, timestamps | 1:1 auth user. RLS: select/insert/update own only — **no delete policy** |
| `competitors` (:23-32) | `id uuid PK`, `user_id uuid → auth.users`, `name text NOT NULL`, `product_name/website_url/description text` | parent of review_sources, reviews, themes, theme_clusters |
| `review_sources` (:39-49) | `id`, `user_id`, `competitor_id → competitors`, `source_name text NOT NULL`, `source_url/source_type/access_method/permission_status text` (default `user_provided`) | per-competitor source rows created by CSV import |
| `reviews` (:56-69) | `id`, `user_id`, `competitor_id → competitors`, `source_id → review_sources ON DELETE SET NULL`, `external_review_id text`, `reviewer_label text`, `review_text text`, `rating numeric(3,1) CHECK 1–5`, `review_date date`, `collected_at`, `source_url` | **Unique partial index** `(user_id, competitor_id, external_review_id) WHERE external_review_id IS NOT NULL` (:70-72) — the only non-PK index in the schema |
| `ai_analyses` (:79-91) | `id`, `user_id`, `review_id → reviews UNIQUE ON DELETE CASCADE`, `sentiment CHECK(pos/neg/neu)`, `sentiment_score numeric(4,3)`, `confidence_score numeric(4,3)`, `strengths/complaints/feature_requests jsonb`, `model_name text`, `analyzed_at` | 1:1 with review; upsert target (`onConflict: review_id`) |
| `themes` (:98-108) | `id`, `user_id`, `competitor_id → competitors (nullable)`, `theme_name text NOT NULL`, `description`, `category CHECK(strength/complaint/feature_request)`, `origin default 'ai'`, `sentiment_score numeric(4,3)` | manual-link theme model, parent of review_themes |
| `review_themes` (:114-121) | `id`, `user_id`, `review_id → reviews`, `theme_id → themes`, `relevance_score numeric(4,3) default 0.5` | M:N join reviews↔themes |
| `theme_clusters` (:128-143) | `id`, `user_id`, `competitor_id (nullable)`, `theme_name NOT NULL`, `description`, `category text` (no CHECK), `origin`, `sentiment_score`, `frequency int default 0`, `first/latest_observed_at`, `sentiment_breakdown jsonb`, `quotes jsonb` | derived/cluster model used by ThemeExplorer; parent of history |
| `theme_cluster_history` (:149-158) | `id`, `user_id`, `theme_cluster_id → theme_clusters`, `period text NOT NULL`, `frequency int`, `sentiment_score`, `sentiment_breakdown jsonb`, `recorded_at` | periodic snapshots |
| `import_runs` (:165-179) | `id`, `user_id`, `source_label/source_type NOT NULL`, `import_type default 'csv'`, `file_name`, `total/success/failure/duplicate_count bigint`, `status default 'processing'`, `completed_at` | parent of import_run_errors |
| `import_run_errors` (:185-196) | `id`, `user_id`, `import_run_id → import_runs`, `row_index bigint NOT NULL`, `row_values jsonb`, `error_code/error_message text NOT NULL`, `reviewed bool`, `resolved_at` | per-row import failures |
| `sources` (:203-225) | `id`, `user_id`, `source_name/source_type NOT NULL`, `source_url`, `access_method`, `permission_status default 'pending'`, `permission_notes`, `tos_verified/robots_compliant bool default false`, `rate_limit_rpm int`, `auth_requirement`, `copyright_notes`, `last_successful_collection_at`, `last_collection_status/error`, `scheduled_collection_enabled bool`, `scheduled_collection_cron text`, `data_retention_days bigint` | governance registry — **separate from `review_sources`**; no FK to/from it (both keyed only by `user_id`) |
| `reports` (:232-241) | `id`, `user_id`, `title NOT NULL`, `report_type text`, `date_from/date_to date`, `report_content jsonb`, `created_at` | saved digests (`GeneratedReportContent` shape, `reports.ts:53-99`) |

**RLS & grants.** Every table: `enable row level security` + an own-row policy `auth.uid() = user_id` (`FOR ALL … WITH CHECK`) — the repetitive blocks at `schema.sql:14-245`. `profiles` is split into select/insert/update-own policies (:15-20). Grants (:248-264): `authenticated` gets full DML on all 13 tables (RLS still filters rows); `anon` gets only schema `USAGE` (no table grants) — correct least-privilege shape. `notify pgrst, 'reload schema'` at :265.

**Sandbox mirror.** `SandboxDb` (`sandboxStore.ts:18-31`) mirrors 12 of the 13 tables (no `profiles`) as TS arrays in `localStorage` under `reviewradar_sandbox_db_v1`, seeded by `createSeededSandboxDb()` (:99-487) with 4 competitors, 4 review-sources, 8 reviews+analyses, 3 governance sources. `loadSandboxDb` auto-seeds on first read (:63-79); quota errors on save are silently swallowed (:88-90). **Seeds:** no SQL seed file; seeding is code-side (sandbox seed above + 32-review showcase in `showcase.ts`).

**Not found / unclear:** any FK indexes beyond the PKs and the one unique index (§12); `CHECK` on several `text` status/category columns in `sources`/`theme_clusters` (free-form strings in DB, constrained only by UI/API code); whether `themes` vs `theme_clusters` is the intended single model (both are written/read by different pages — §10).

```mermaid
erDiagram
    auth_users ||--o{ profiles : "1:1 id"
    auth_users ||--o{ competitors : owns
    auth_users ||--o{ sources : governs
    competitors ||--o{ review_sources : has
    competitors ||--o{ reviews : has
    competitors ||--o{ themes : has
    competitors ||--o{ theme_clusters : has
    review_sources ||--o{ reviews : sources
    reviews ||--|| ai_analyses : "1:1 analyzed as"
    reviews ||--o{ review_themes : linked
    themes ||--o{ review_themes : linked
    theme_clusters ||--o{ theme_cluster_history : snapshots
    import_runs ||--o{ import_run_errors : contains
    reviews {
        uuid id PK
        uuid competitor_id FK
        uuid source_id FK
        text external_review_id "unique per user+competitor"
        numeric rating "1..5"
        date review_date
        text review_text
    }
    ai_analyses {
        uuid review_id FK "UNIQUE"
        text sentiment
        numeric sentiment_score
        jsonb strengths
        jsonb complaints
        jsonb feature_requests
    }
    sources {
        uuid id PK
        text permission_status
        boolean tos_verified
        boolean robots_compliant
        text scheduled_collection_cron
    }
```

---

## 8. Authentication, Authorization and Security

**How auth works.**

- *Supabase mode:* email/password via Supabase Auth (`auth.ts:193,213`); session broadcast through a custom `useSyncExternalStore` store (`auth.ts:164-179`) fed by `onAuthStateChange` + `getSession` (:150-161), with a 4-second loading safety timeout (:105-112) and profile-name resolution deferred out of the auth-lock callback (:133-147) — both fixes are recent commits (`git log`: "avoid Supabase onAuthStateChange lock deadlock", "subscribe via useSyncExternalStore"). Route gating is `ProtectedRoute`/`PublicOnly` (`ProtectedRoute.tsx:4-16`). **No server-side session check exists for the Node API**; the Edge Function does verify JWTs (`index.ts:41-61`).
- *Sandbox mode (Supabase unconfigured):* `signIn` accepts **any** email/password and fabricates identity `demo-user-1` (`auth.ts:200-213`); `?demo=1` auto-logs-in on first load (:78-91); `signInDemoSandbox` (:216-226) is a one-click demo login. Data lives only in that browser's `localStorage`.
- *Authorization:* single-tenant-per-user only — RLS `auth.uid() = user_id` on every table (§7). **No roles, teams, sharing, orgs, MFA, or admin concept was found** (`profiles` has no role column; the Settings "Role" input is unpersisted local state, `Settings.tsx:16,99-103` — misleading UI). Password policy is whatever Supabase project settings enforce; the client only checks length ≥ 6 (`AuthPages.tsx` handleSubmit).

**Security issues found** (file:line; severity = impact in a default deployment):

| ID | Sev | Location | Issue | Suggested fix |
|---|---|---|---|---|
| SEC-01 | **Critical** | `server/gemini.ts:704-713,679-685`; used in prod by `server/start.ts:58-82` | **Production `/api/analyze-review` and `/api/collect-feed` are unauthenticated.** Anyone reaching the deployed server can burn the owner's Gemini keys (40 req/min/IP) and use the SSRF-hardened fetcher as an open fetch proxy (permission/ToS flags are self-asserted in the request body). README acknowledges the dev-middleware scope (`README.md:137`) — but `start.ts` mounts the same handler in production. | Verify a Supabase JWT (or shared secret) in `createApiHandler` before analyze/collect, mirroring the Edge Function (`index.ts:41-61`); or don't mount these routes in prod and rely on Edge Functions only. |
| SEC-02 | **High** (conditional) | `src/lib/auth.ts:76-93,200-213`; `render.yaml:14-17` (`sync:false` VITE vars) | If a deployment is built **without** `VITE_SUPABASE_*`, the app silently falls back to demo auth (any password) + sandbox data — with the unauthenticated Gemini API still attached (SEC-01). No build-time assertion that production has Supabase configured. | Fail the build or show a hard configuration error when `VITE_SUPABASE_*` are absent in a non-dev build; gate `?demo=1` behind `import.meta.env.DEV`. |
| SEC-03 | **Medium** | `server/gemini.ts:548-570` (`assertSafeFeedUrl` then `fetch`) | **DNS-rebinding TOCTOU:** hostnames are resolved and checked, then `fetch` re-resolves — a rebinding attacker with a short TTL can pass the check and reach a private IP on the second resolution. Redirects are re-validated per hop (good, :571-578), which does not close the initial gap. | Resolve once and fetch by validated IP with correct `Host`/TLS SNI, or use a dispatcher that pins the resolved address; treat residual risk explicitly. |
| SEC-04 | **Medium** | `server/gemini.ts:617-619` | **robots.txt fails open:** fetch/parse errors (other than an explicit robots block) are swallowed and collection proceeds. Combined with SEC-01's self-asserted `robotsCompliant`, the governance gate is advisory on this path. | Fail closed when `robotsCompliant=true` was requested but robots.txt could not be checked; log the failure into `last_collection_error`. |
| SEC-05 | **Medium** | `supabase/functions/analyze-review/index.ts:9-12,72-93` | Edge Function: `Access-Control-Allow-Origin: *`, no body-size/review-length cap, no rate limit, model name interpolated into URL unsanitized (env-controlled, low exploitability), upstream error text sliced into responses (:108). JWT-verified, which bounds abuse to authenticated users — but a free signup can still burn quota. | Restrict CORS to the app origin(s); add the same 10k-char cap and a per-user rate limit; sanitize model like `gemini.ts:244`. |
| SEC-06 | **Medium** | `server/gemini.ts:126-148`, `index.ts:81-86` | **Prompt-injection surface:** review text is interpolated between `"""` delimiters with no escaping; a review containing `"""` + instructions can break out of the data block. Mitigated downstream by Zod + grounding (claims without verbatim support are stripped), but sentiment/bucket hijacking and wasted calls remain possible. | Strip/escape delimiter sequences in review text; instruct model to treat block as data (already partly done); keep grounding as the backstop. |
| SEC-07 | **Medium** | `server/start.ts:52-56`; `index.html` (whole file) | **No Content-Security-Policy or HSTS** on the production server (only `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`). Combined with `localStorage`-stored Supabase sessions (default for `createBrowserClient`, `supabase.ts:23-26` — no explicit `auth.storage` config found), any future XSS becomes token theft. No XSS sink was found today (no `dangerouslySetInnerHTML`/`innerHTML`/`eval` in `src/` — verified by grep), so this is hardening debt, not a live bug. | Add a restrictive CSP (self + Supabase/GitHub-as-needed) and HSTS at `start.ts`; consider cookie-based SSR session storage if migrating to `@supabase/ssr` server client. |
| SEC-08 | **Medium** | `server/gemini.ts:632-646` | Rate limiter is an in-memory `Map` keyed by `remoteAddress`: resets on restart (acknowledged `README.md:139`), all users behind a proxy share one bucket, and entries are never evicted (unbounded growth under many IPs). | Move to platform/shared-store limiting in prod; evict expired keys; key by authenticated user once SEC-01 is fixed. |
| SEC-09 | **Low** | `server/gemini.ts:658-677` | `/api/ai-status` leaks `keyCount`+model and `/api/prompt-templates` is fully public. Minor fingerprinting/config disclosure. | Require auth or return booleans only (`geminiConfigured`) in prod. |
| SEC-10 | **Low** | `supabase/functions/analyze-review/index.ts:111-122` vs `server/gemini.ts:314` | Edge Function returns **ungrounded, unvalidated** Gemini JSON (`parsed` spread directly). Client re-validates (`ai.ts:734-737`), so impact is limited to direct API consumers and parity confusion. | Share the grounding/Zod logic (or accept + document client-side gating). |
| SEC-11 | **Low** | `src/lib/sandboxStore.ts:56-60` | UUID fallback uses `Math.random()` when `crypto.randomUUID` is absent (IDs only, sandbox-only impact). | Fail loudly or use `crypto.getRandomValues`. |
| SEC-12 | **Low** | `src/pages/Settings.tsx:16,99-103` | "Role" field implies permissions that don't exist; input is discarded on save. Misleading security UX (also §16 BUG-04). | Remove the field or persist a real role. |

**Things checked and found sound:** no hard-coded secrets in `src/`/`server/` (regex sweep + the suite's own secret test `tests/qa.test.ts:613-646` + CI grep for `AIza…`/`AQ.…`/`eyJhbGci…` in `ci.yml`); `.env` is git-ignored and untracked (`git ls-files` shows no `.env`; `.gitignore:5-7`); placeholder detection for both Supabase and Gemini keys (`supabase.ts:15-21`, `gemini.ts:12,49-54`); PostgREST parameterized queries throughout `api.ts` — **no SQL injection surface found** (no raw SQL strings in app code; the only SQL is the reviewed `schema.sql`); CSV formula-injection escaping on export (`utils.ts:51`); URL sanitization (`sanitizeHttpUrl`) applied at CSV import, source creation, and every external-link render found (`ReportsPage.tsx:701,731` consume already-sanitized `reports.ts` values :213,:298,:304); SSRF IP classification is thorough (loopback/private/CGNAT/link-local/ULA/metadata/IPv6-mapped, `gemini.ts:474-516`) and embedded-credential URLs are blocked (:528-530); feed size/timeout caps (2 MB, 8 s, `gemini.ts:8-10,579-586`); JSON body cap 32 KB (`gemini.ts:7,102-106`); Gemini keys are sent via header and redacted from failover errors (`gemini.ts:251,348`); `npm audit` reported **0 vulnerabilities** at audit time (321 deps total).

**CSRF posture:** no cookie-authenticated state-changing endpoints exist (Supabase JS uses bearer tokens; the Node API uses no cookies), so classic CSRF tokens are not applicable — SEC-01 is the real exposure.

---

## 9. Configuration and Environment

Variable **names** only (values never printed). Sources: `.env.example:1-13`, `vite.config.ts:8-20`, `server/start.ts:9-10,58-61`, `supabase/functions/analyze-review/index.ts:15,49-64`, `render.yaml:9-23`, plus key-name census of the local `.env` (names only).

| Variable | Scope | Required? | Purpose | Ref |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Client (public, build-time) | Optional* | Supabase project URL; placeholder/absent ⇒ sandbox mode | `supabase.ts:12,18-21` |
| `VITE_SUPABASE_ANON_KEY` | Client (public, build-time) | Optional* | Supabase anon key (RLS-protected) | `supabase.ts:13,18-21` |
| `GEMINI_API_KEY` | Server-only | Optional† | Primary Gemini key | `.env.example:8` |
| `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` (any `GEMINI_API_KEY_<N>`) | Server-only | Optional† | Failover keys, tried in numeric order | `gemini.ts:80-85` |
| `GEMINI_API_KEYS` | Server-only | Optional† | Comma-separated alternative key list (tried first) | `gemini.ts:72-76` |
| `GEMINI_MODEL` | Server-only | Optional | Defaults to `gemini-2.5-flash` | `gemini.ts:6`, `vite.config.ts:18`, `start.ts:60` |
| `PORT` | Prod server | Optional | Listen port, default `4173` | `start.ts:9` |
| `HOST` | Prod server | Optional | Bind host, default `0.0.0.0` | `start.ts:10` |
| `NODE_VERSION` | Render only | Set by blueprint (`22`) | Runtime pin | `render.yaml:10-11` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Edge Function (Deno-injected) | Required there | Builds the user-scoped client for JWT verification | `index.ts:49-53` |

\* Omit both for Local Sandbox. † Omit all ⇒ deterministic local NLP fallback (`reviewradar-local-v2`); `/api/analyze-review` then returns `503` and the client chain falls through (`ai.ts:688-751`).

**Config files & environments.**

- *Local dev:* `.env` loaded via Vite `loadEnv` and merged with `process.env` for the middleware (`vite.config.ts:8,15`). `npm run dev` = SPA + `/api/*` middleware on Vite's port.
- *Production (Render):* `render.yaml` blueprint — build `npm ci --include=dev && npm run build`, start `npm start`, health check `/healthz`, free plan, `Node 22`. `VITE_*` and `GEMINI_*` are `sync:false` (dashboard-entered). **Gotcha:** `VITE_*` are baked at *build* time, so they must be set before the build, not just at runtime (related to SEC-02).
- *Production (static + Supabase):* build to `dist/`, host anywhere static; deploy `analyze-review` Edge Function with `supabase secrets set GEMINI_API_KEY…` (`index.ts:3-5`). Gemini keys must never carry the `VITE_` prefix (`.env.example:6`, `README.md:101`) — enforced by nothing technical; the client bundle simply never reads them.
- *No staging environment definition was found* (no staging Render service, no `.env.staging`, no CI deploy job). TS configs differ only by target (`tsconfig.json` client/`noEmit` vs `tsconfig.server.json` NodeNext→`dist-server`). Formatting/lint configs are global (`.prettierrc`, `eslint.config.js`).

---

## 10. Code Quality Review

**Strengths.** Strict TypeScript client-wide; consistent Prettier style (no-semicolons/single-quote, `.prettierrc`); pure-function cores isolated well (`dashboard.ts`, `reports.ts`, CSV validators in `api.ts`, grounding in `gemini.ts`/`ai.ts`) and unit-tested; security-sensitive helpers centralized (`utils.ts` URL/CSV/phone-home functions, `sanitizeHttpUrl` reused everywhere); comments explain *why* in the tricky spots (auth deadlock `auth.ts:133`, SSRF `gemini.ts:474-558`, chunk-fallback `api.ts:1466`); no `TODO/FIXME/HACK` markers in `src/server/supabase/tests` (grep: none); exactly one `console.*` in app code (`server/start.ts:111`, a `warn` startup line allowed by lint config).

**Readability/consistency issues.**

- **Duplicated data layer (biggest hotspot):** `src/lib/api.ts` (1,965 lines) repeats the sandbox-vs-Supabase branch for ~50 functions, page by page identical shapes. Any schema/behaviour change must be made twice. The sandbox branch also silently diverges in edge cases (e.g. sandbox `deleteCompetitor` hand-cascades at :97-114 while Supabase relies on FK cascades).
- **Three implementations of the Gemini proxy:** `server/gemini.ts` (full: grounding, SSRF, limits), Edge Function (stripped: no grounding/limits — SEC-10), plus prompt strings duplicated in client-adjacent code (`ai.ts` comments, Deliverables via `/api/prompt-templates`). Behaviour has already drifted (§6.2).
- **Two grounding implementations:** server `verifyAndGroundAnalysis` (`gemini.ts:178-236`) and client `verifyAnalysisGrounding` (`ai.ts:474`) with the same repair/strip strategy — deliberate defence-in-depth, but unshared code that can drift.
- **Two theme models:** `themes`+`review_themes` (manual links, used by the 6 theme sub-pages) vs `theme_clusters`+history (used by ThemeExplorer) vs client-derived `groupThemesFromReviews` — ThemeExplorer consults both stored clusters and derived groups (`ThemeExplorer.tsx:24`), so the same concept can render differently by source.
- **Duplicated page component:** `CompetitorDetail` exists in both `src/pages/Competitors.tsx:331` (dead export, ~140 lines incl. its own `NotFoundBlock` :463) and `src/pages/CompetitorDetail.tsx:33` (the routed one). `Themes.tsx` (197 L) is an orphan — no importer; `/themes` routes to `ThemesPage.tsx`→`ThemeExplorer`. Legacy types in `src/types/index.ts` (`Competitor`, `Review`, `Theme`, `Insight`, `Report`) largely duplicate `api.ts` record types; only `Sentiment`/`ThemeChange` are still consumed (`timeline.tsx:3`, `badge.tsx:3`, `ThemesChart.tsx:3`), while `Intelligence.tsx:24` redefines `Insight` locally.
- **Large files / god components:** `api.ts` 1,965 L; `Comparison.tsx` 1,106 L; `ReviewCollection.tsx` 1,027 L; `SourceManagement.tsx` 889 L; `ReportsPage.tsx` 832 L; `ThemeAnalysis.tsx` 734 L. The theme report of 39 ESLint warnings clusters in `Comparison.tsx` (9) and `ThemeAnalysis.tsx` (7) — unused vars/hooks-deps indicating half-finished extractions.
- **Dead/placeholder UI:** notification bell only toasts a canned message (`AppLayout.tsx:205-214`); Settings role field unpersisted (SEC-12); routes `/sentiment-distribution`, `/theme-changes`, `/theme-analysis`, `/theme-source-partition`, `/theme-review-detail` have no inbound links from nav or other pages found (URL-only features); `eslint.config.js` allows the warnings to pass CI (no `--max-warnings=0` — acknowledged in `README.md:142`).

**Error handling & logging.** Data functions `throw` PostgREST errors raw (`api.ts` passim); pages mostly `catch (err: any)` → `getErrorMessage(err)` toast (e.g. `Competitors.tsx:78,127,141`, `Comparison.tsx:79`) — 9 `any` catches + 3 `as any` casts keep lint at warnings. Server side returns structured `{error}` JSON with sensible statuses (400/403/429/502/503). **No structured logging, request IDs, or error reporting (Sentry etc.) was found** — server `console` is limited to the startup line; client errors surface only as toasts. Sandbox storage failures are swallowed silently (`sandboxStore.ts:88-90`, `auth.ts:50-52`).

**Technical-debt hotspots by file** (ranked): `src/lib/api.ts` (dual-mode duplication, 1,965 L) · `src/pages/Comparison.tsx` (1,106 L, 9 lint warnings, unused state) · `src/pages/Competitors.tsx` (dead duplicate detail view) · `server/gemini.ts` (768 L multi-concern handler: prompts+grounding+SSRF+parsing+limits+HTTP — cohesive but single-file) · `src/pages/ThemeAnalysis.tsx` (7 warnings, unused `reviews`/`onClear` props :557-561) · `src/lib/ai.ts` (751 L: Zod + lexicon NLP + grouping + HTTP client in one module).

---

## 11. Testing

- **Suite:** one file, `tests/qa.test.ts` (960 lines), **16 tests**, run by `npm test` (`package.json:39`). Style: Node's built-in test/assert API, executed through `jiti` for TS. **Verified at audit time: 16 pass, 0 fail (~73 ms).**
- **Coverage areas (test names verbatim):** auth lifecycle sandbox persistence (:86); competitor/review/AI/report CRUD + cascading delete (:123); source-governance gates (:179); RLS-enabled schema assertion by string-matching `schema.sql` (:244); local-AI sentiment/negation/evidence (:271); malformed-AI rejection (:313); rating/date normalization (:343); CSV columns/dupes/error-export (:355); 1,500-row batched import (:411); dashboard metrics/date+competitor filters (:442); report date filtering + 14 sections + empty-data honesty (:539); unsafe-URL/CSV-formula/secret-pattern sweep (:613); Gemini proxy header/validation/fallback with mocked `fetch` (:647); multi-key failover (:725); grounding strip + synonym merge + robots + Markdown export (:806); SSRF private-IP matrix (:932).
- **Frameworks:** none beyond Node built-ins + `jiti`. **No coverage tool/config found** (no `coverage/` tooling in `package.json`; `.gitignore:4` lists `coverage/` aspirationally). **No component/DOM tests, no e2e tests (Playwright/Cypress absent), no Edge-Function tests, no live-Supabase integration tests** — the "Database/Auth" tests exercise the *sandbox* implementations and schema text, not a real Postgres (cross-user RLS is asserted by regex over `schema.sql`, :244-270).
- **Fragility:** `jiti` is **not in `package.json` dependencies** — it resolves only because it exists transitively in `node_modules` (lockfile `node_modules/jiti`, pulled by other tooling). A dependency reshuffle can break `npm test` in CI without any code change. (Medium, §16.)
- **Typecheck/lint/build verified:** `npm run typecheck` clean; `npm run lint` exit 0 with **39 warnings, 0 errors** (unused vars, `any`, 2× exhaustive-deps); `npm run build` succeeds with a chunk-size warning (`index` ≈ 554 kB / 163 kB gzip, `BarChart` ≈ 391 kB — lazy routes keep most pages small); `npm audit` 0 vulnerabilities at audit time. CI (`.github/workflows/ci.yml`) runs lint → format:check → typecheck → test → build → credential-grep over `src server dist .env.example`.
- **Untested / needs tests (priority):** authenticated vs unauthenticated `/api/*` behaviour (SEC-01 regression); Edge Function parity (grounding/limits); `server/start.ts` static serving + SPA fallback; React pages/components (rendering, form validation, protected-route redirects); CSV import against a real Supabase (RLS + unique-index race); robots.txt fail-open path (SEC-04); DNS-rebinding resistance (SEC-03, needs an integration harness); bulk-analyze UX at >200-review scale; accessibility smoke checks.

---

## 12. Performance and Scalability

**Observed bottlenecks/limits (evidence-based).**

- **Client-side everything:** dashboards/reports/themes fetch rows then aggregate in the browser (`dashboard.ts`, `reports.ts`, `groupThemesFromReviews`). `getReviews` defaults to a **1,000-row cap** (`api.ts:224`) and Dashboard/Intelligence explicitly fetch **2,000** — beyond that, analytics silently truncate (no pagination UI found). All theme sub-pages fan out `Promise.all([getThemes(), getReviews(), getReviewThemes(), …])` per mount and re-aggregate on filter change.
- **Missing indexes:** `schema.sql` defines only PKs + the partial unique index on `reviews` (:70-72). No indexes on `user_id`, `competitor_id`, `source_id`, `review_id`, `theme_id`, or `review_date` across the 13 tables — every filtered PostgREST query (`api.ts` passim: `.eq('competitor_id',…)`, `.eq('review_id',…)`) is a sequential-scan candidate as tenants grow; RLS predicates compound this. (FK columns in Postgres are not auto-indexed.)
- **N+1-ish patterns:** CSV import's `getOrCreateReviewSourceId` calls `getReviewSources(competitorId)` per distinct source name before caching (`api.ts:1331-1357` — bounded by distinct sources, acceptable); ThemeAnalysis fetches `getReviewThemesForTheme` on selection (:~120) after already loading all reviews. Bulk analysis is a client loop of single-review calls (`ReviewsPage.tsx:146-148`) — latency-bound, and each call re-derives provider (Node→Edge try-order) with no batching or concurrency limit found.
- **Blocking/IO:** `server/start.ts:93` `readFile`s the **entire** target file per request (no streaming/range) — fine for this bundle size, wasteful at scale; static index is built once at startup (:28-50) so newly deployed assets need a restart to be served (documented behaviour fix for a prior bug, `git log` f26c62c). No compression (gzip/br) headers are set by `start.ts`.
- **Bundle:** production build warns on chunk size; main `index` chunk ≈ 554 kB minified (163 kB gzip), recharts `BarChart` chunk ≈ 391 kB (102 kB gzip) — mitigated by per-route lazy loading (`App.tsx:7-53`), but the entry chunk still carries router/UI/toast/api code (`api` chunk ≈ 147 kB).
- **Sandbox ceiling:** `localStorage` (~5 MB typical) is the hard ceiling for sandbox mode; `saveSandboxDb` swallows quota errors (`sandboxStore.ts:88-90`), so data loss past the quota is silent.
- **Server scalability:** single-process Node, in-memory rate-limit/failover state (`gemini.ts:651-653`) ⇒ horizontal scaling breaks rate-limit coherence and key rotation (acknowledged `README.md:139`). Render free tier cold-starts ~30–50 s are documented in `README.md:11`.
- **Caching:** static assets under `/assets/` get `immutable, max-age=31536000`, everything else `no-cache` (`start.ts:97-102`) — sensible. No HTTP caching/ETag for API responses; no client query cache (no React Query/SWR — pages refetch on mount; `AppLayout` uses `key={location.pathname}` to remount main content, :268).

**Net:** perfectly adequate for the demonstrated dataset scale (hundreds–low thousands of reviews, single user); the first walls hit will be the 1,000/2,000-row client caps and missing FK indexes, not the server.

---

## 13. Dependencies

Snapshot at audit time: `npm audit` → **0 vulnerabilities** (121 prod incl. transitive per audit metadata: prod 115 / dev 207 / optional 47 / total 321). `npm outdated` showed only patch-level drift except: `recharts 2.15.4` (latest 3.x), `typescript 6.0.3` (latest 7.0.2), `@fontsource-variable/geist 5.3.0→5.3.1`, Radix patches, `lucide-react 1.88→1.89`, `vite 8.4.1→8.4.2`, `typescript-eslint 8.74→8.75`.

| Concern | Finding |
|---|---|
| **Unused (declared, zero imports in `src/`)** | All five `@radix-ui/*` packages (`package.json:43-47`) — grep `@radix-ui` across `src/` returns nothing; UI is hand-rolled (`src/components/ui/*`). Removing them shrinks audit surface/install. (Verify dialog/select usages truly absent before removal — audit found none.) |
| **Used but narrow** | `@supabase/ssr` used solely for `createBrowserClient` (`supabase.ts:1,23`) — legitimate, but note the SSR cookie helpers are unused; plain `supabase-js` would suffice unless SSR is planned. |
| **Phantom dependency** | `jiti` required by the test script (`package.json:39`) but absent from `dependencies`/`devDependencies` — present only transitively in the lockfile (§11). |
| **Major-version lag** | `recharts` 2→3 and `typescript` 6→7 are available; both are deliberate-pin candidates — upgrade only with chart re-verification / full typecheck+test pass. |
| **Unpinned remote code** | Edge Function imports `@supabase/supabase-js@2` from `esm.sh` at deploy/runtime (`index.ts:7`) — outside lockfile control. |
| **Licensing** | App itself MIT (`LICENSE`). Dependency licences were **not individually audited** in this pass — **Not found / unclear**; no `license-checker` config exists. All direct deps are mainstream OSS projects; recommend a one-off licence report before commercial redistribution. |
| **Update automation** | Dependabot weekly for npm + GitHub Actions (`.github/dependabot.yml`, limit 5 PRs) ✅; CodeQL weekly cron (`.github/workflows/codeql.yml`). |

---

## 14. DevOps and Deployment

**CI (`.github/workflows/ci.yml`):** on push to `main`/`chore/**`/`feat/**`/`fix/**` and PRs to `main` — Node 22, `npm ci`, lint, format:check, typecheck, test, build, then a credential-leak grep (`AIza…|AQ.…|eyJhbGci…`) over `src server dist .env.example`. Permissions `contents: read`, concurrency-cancel enabled. CodeQL (`codeql.yml`) runs javascript-typescript analysis on push/PR/weekly cron. **No deploy job, no coverage gate, no `--max-warnings=0`** (lint warnings pass).

**Hosting options (all documented in `docs/DEPLOYMENT.md`/`render.yaml`).**

1. **Render (primary, live):** Blueprint `render.yaml` — free web service `reviewradar-ai`, build `npm ci --include=dev && npm run build`, start `npm start` (`node dist-server/start.js`), health check `/healthz`, `NODE_VERSION=22`, `GEMINI_MODEL=gemini-2.5-flash`, secrets entered in dashboard (`sync:false`). Live URL in `README.md:11` (free-tier cold starts noted).
2. **Static + Supabase:** `npm run build` → host `dist/` on any static CDN; provision `schema.sql`; deploy Edge Function (`supabase functions deploy analyze-review` per `index.ts:5`); set `VITE_SUPABASE_*` at build time and Gemini secrets on the function.
3. **Local sandbox (zero-backend):** `npm ci && npm run dev`, open `http://localhost:5173/?demo=1` (`README.md:65-76`).

**Verified steps (run during this audit):**

```
npm ci            # (already installed in audit env)
npm test          → 16 pass, 0 fail
npm run typecheck → clean (exit 0)
npm run lint      → 0 errors, 39 warnings (exit 0)
npm run build     → success (tsc client+server, vite build; chunk-size advisory only)
npm audit         → 0 vulnerabilities found
```

`git status` remained clean after build (outputs are git-ignored). **Docker:** none found (no `Dockerfile`/compose anywhere). **Migrations/deploy automation for DB:** none — schema is manual SQL-Editor application (§7); rollback = re-running edited idempotent script by hand. **Environments:** dev (Vite+middleware) and prod (Render or static+Edge) only; staging Not found / unclear (§9).

---

## 15. Documentation Review

**Strong overall** — this repo documents itself well beyond MVP norms: `README.md` (148 lines: problem/solution, module map table, Mermaid flow, env table, scripts table, limitations :133-142); `docs/ARCHITECTURE.md` (61 L), `docs/DEPLOYMENT.md` (86 L), `docs/SECURITY-AND-COMPLIANCE.md` (40 L), `docs/DEMO-GUIDE.md` (43 L); a full case-study pack (`docs/case-study/` — workflow, prompt spec, interpretation checklist, sample CSV + sample digest); portfolio materials (`docs/portfolio/`); housekeeping files (`CHANGELOG.md` with a detailed 1.0.0 entry, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue/PR templates, `CODEOWNERS`).

**In-code docs:** header comments on most `src/lib/*` modules and on security-critical paths (SSRF classification, grounding, auth-lock workaround, CSV pipeline stages) — generally *why*-oriented and accurate against the code I sampled.

**Gaps / staleness risks.**

- `README.md:115` claims the suite covers "16 tests" — matches today, but will rot silently (no count is asserted anywhere).
- Hero screenshot is a TODO placeholder (`README.md:13`, `docs/assets/VISUAL-ASSETS-GUIDE.md`) — `docs/assets/hero-dashboard.png` does not exist in-tree.
- `docs/ARCHITECTURE.md`/`DEPLOYMENT.md` were inventoried but **not read line-by-line in this audit**; cross-checking every claim in them against code remains open (§18).
- API documentation exists only as the README tables + in-code shapes; no OpenAPI/`openapi.yaml` found. The Edge-vs-Node behavioural divergence (§6.2, SEC-10) is not documented.
- The six URL-only theme pages (§5) have no docs/user-guide entries found; discoverability relies on knowing the URL.
- `CHANGELOG.md` has a single [1.0.0] entry dated 2026-12-06; git history shows post-1.0.0 fix PRs (#7–#10) not yet reflected there.
- `.DS_Store` files exist under `src/` in the working tree (find output) — housekeeping noise; tracked status **unclear** (git-ignored pattern exists at `.gitignore:11`).

---

## 16. Issues and Bugs Found

Severity: C=Critical, H=High, M=Medium, L=Low. Security rows cross-reference §8.

| ID | Sev | File:Line | Description | Suggested fix |
|---|---|---|---|---|
| SEC-01 | C | `server/gemini.ts:704-745,679-702`; `server/start.ts:74-82` | Prod `/api/analyze-review` + `/api/collect-feed` unauthenticated; feed permission self-asserted | Require Supabase JWT (mirror Edge `index.ts:41-61`) or don't mount in prod |
| SEC-02 | H* | `src/lib/auth.ts:200-213`; `render.yaml:14-17` | Missing `VITE_SUPABASE_*` at build ⇒ silent demo-auth sandbox in prod (*conditional) | Build-time config assertion; gate `?demo=1` to DEV |
| SEC-03 | M | `server/gemini.ts:548-570` | DNS-rebinding TOCTOU between check and fetch | Pin resolved IP for the fetch |
| SEC-04 | M | `server/gemini.ts:617-619` | robots.txt failures fail open | Fail closed when robots check requested but unavailable |
| SEC-05 | M | `supabase/functions/analyze-review/index.ts:9-12,72` | CORS `*`, no size/rate limits on Edge Function | Origin allowlist + caps (parity with Node handler) |
| SEC-06 | M | `server/gemini.ts:146`; `index.ts:85` | Prompt delimiter break-out via crafted review text | Escape `"""` sequences; keep grounding backstop |
| SEC-07 | M | `server/start.ts:52-56` | No CSP/HSTS; sessions in localStorage by default | Add CSP+HSTS; review token storage |
| SEC-08 | M | `server/gemini.ts:632-646` | In-memory rate limiter: per-IP-behind-proxy, unbounded Map | Shared store + eviction; key by user after SEC-01 |
| SEC-09 | L | `server/gemini.ts:658-677` | Public `/api/ai-status` (keyCount) + `/api/prompt-templates` | Auth-gate or minimize payload in prod |
| SEC-10 | L | `index.ts:113-119` | Edge returns ungrounded/unvalidated analysis (parity gap) | Reuse grounding/Zod server-side |
| BUG-01 | M | `src/pages/Competitors.tsx:331-463` vs `src/pages/CompetitorDetail.tsx:33` | Duplicate dead `CompetitorDetail` (+`NotFoundBlock`) implementations; routed page is the latter | Delete the copy inside `Competitors.tsx`; keep one |
| BUG-02 | M | `src/pages/Themes.tsx` (whole file) | Orphan page component, no importer; `/themes` uses `ThemesPage.tsx`→ThemeExplorer | Delete or route it; avoid two "Themes" |
| BUG-03 | M | `src/lib/api.ts:224` (+ callers fetching 2,000) | Review lists silently cap (1,000 default / 2,000 ad-hoc); analytics under-report beyond cap with no UI signal | Server-side aggregation or paginated queries + truncation notice |
| BUG-04 | L | `src/pages/Settings.tsx:16,99-103,56-61` | Role input never persisted (no column, not sent) but UI implies it saves | Remove field or add real role column+RLS |
| BUG-05 | L | `src/components/layout/AppLayout.tsx:205-214` | Notification bell is a placeholder toast | Wire to real source-collection status or remove |
| BUG-06 | L | `src/pages/Competitors.tsx:23-30` | Competitor colour chosen via `Math.random()` on every map — unstable across reloads | Derive deterministically from id hash or persist |
| BUG-07 | L | `server/start.ts:90` | Any unknown path (incl. missing assets) returns `index.html` with 200 — masks broken asset deploys | Return 404 for asset-like paths (`/assets/*`, file extensions), SPA fallback only for navigations |
| BUG-08 | L | `src/lib/sandboxStore.ts:88-90` | `localStorage` quota errors swallowed — silent data loss in sandbox mode | Surface a toast/error state |
| BUG-09 | L | `package.json:39` | Test script depends on undeclared `jiti` (transitive only) | Add `jiti` to devDependencies (or run via `tsx`/`node --experimental-strip-types`) |
| DEPS-01 | L | `package.json:43-47` | Five `@radix-ui/*` deps have zero imports | Remove, or adopt for dialogs/selects and delete hand-rolled equivalents |
| PERF-01 | M | `supabase/schema.sql` (whole file) | No indexes on FK/filter columns (`user_id`, `competitor_id`, `review_id`, `theme_id`, `review_date`) | Add B-tree indexes per query patterns in `api.ts` |
| PERF-02 | L | `src/lib/api.ts:224-254`; pages fetching 2,000 | Full-table client aggregation; no pagination/query-cache | Move aggregates to DB views/RPC or paginate |
| DOC-01 | L | `README.md:13` | Missing hero screenshot (`docs/assets/hero-dashboard.png`) | Capture per visual-assets guide or drop the placeholder |

---

## 17. Recommendations and Roadmap

**Quick wins (≤1 day).**

1. **Close SEC-01** — JWT-verify (or shared-secret) the Node `/api/*` handlers; smallest change with largest risk reduction. Add a regression test: unauthenticated POST → 401.
2. **Declare `jiti`** in devDependencies (BUG-09); add `--max-warnings=0` goal ticket.
3. **Add CSP + HSTS** headers in `server/start.ts` (SEC-07) and restrict Edge CORS to the app origin (SEC-05).
4. **Delete dead code:** duplicate `CompetitorDetail` in `Competitors.tsx` (BUG-01), orphan `Themes.tsx` (BUG-02), unused Radix deps (DEPS-01) after a final import sweep.
5. **Remove or wire** the Settings role field (BUG-04) and bell placeholder (BUG-05); make competitor colours deterministic (BUG-06).
6. **DB indexes** for the hot FK/filter columns (PERF-01) — one additive, idempotent SQL block in `schema.sql`.

**Short term (1–2 weeks).**

7. **Unify the Gemini proxy:** extract one shared core (prompt, grounding, limits) used by both Node and Edge; parity tests incl. malformed/oversized inputs (SEC-05/06/10, §10).
8. **Harden feed collection:** fail-closed robots (SEC-04), pinned-IP fetch (SEC-03), evicting/shared rate limiter (SEC-08).
9. **Config guardrails:** build fails (or loud banner) when prod lacks `VITE_SUPABASE_*`; `?demo=1` dev-only (SEC-02).
10. **Introducetest depth:** component tests for ProtectedRoute/forms; a Playwright smoke (login→import→analyze→report) in sandbox mode; a real-Postgres RLS integration test (two users, cross-read attempts) replacing regex-over-SQL assertions; coverage reporting.
11. **Server pagination/aggregation:** replace 1,000/2,000-row client caps with paged `getReviews` + DB-side aggregates for dashboard/report numbers (BUG-03/PERF-02); add truncation signalling meanwhile.
12. **Adopt Supabase migrations** (`supabase/migrations/` + CLI) so schema changes are versioned/reviewable instead of edited-in-place SQL; backfill current `schema.sql` as migration 0001.
13. **Resolve the theme-model split** — pick `themes`+links *or* `theme_clusters` as canonical, migrate the other, delete the derived-only path or make it explicitly a view.

**Longer term.**

14. **Real ingestion worker:** scheduled collection (Supabase Cron/pg_cron + Edge Function or a queue-backed worker) honouring `sources.scheduled_collection_*`/`rate_limit_rpm`/`data_retention_days` — today these are display-only metadata; add retention enforcement jobs.
15. **Batch analysis endpoint** (concurrency-limited, per-user quota) to replace the client loop; cache identical `(review_text, rating, model)` analyses.
16. **Team/org model** if the product grows beyond single-user: organizations, membership roles (making the Settings role real), sharing policies in RLS — significant schema work, do deliberately.
17. **Observability:** structured server logs + error reporting; request IDs through `/api/*`; uptime/alert on `/healthz`.
18. **Bundle/perf pass:** recharts 3 upgrade evaluation, manual chunking for charts, streaming static responses + compression in `start.ts` if self-hosting at scale.
19. **Docs close-out:** capture hero image, refresh `CHANGELOG.md` from PRs #7–#10, document Edge-vs-Node parity + the URL-only theme pages (or link them from nav).

**Refactoring suggestions (structure).** Split `src/lib/api.ts` into per-resource modules behind a thin `DbAdapter` interface (Supabase impl / Sandbox impl) so the dual-mode branch exists once; split `Comparison.tsx`'s aggregation from rendering; consolidate the three type systems (`src/types`, `api.ts` records, `ai.ts` validated types) into one records module with UI types derived from it; move shared AI logic (`safeParseAiResponse`, grounding) to a package importable by both `server/` and the Deno Edge Function.

---

## 18. Appendix

### Glossary

| Term | Meaning in this codebase |
|---|---|
| **ReviewRadar AI** | Product name (`index.html:6`, `package.json:2`); repo/dir name is "AI-powered Competitive Review Monitor". |
| **Sandbox mode** | Zero-backend mode when Supabase env is unset: `localStorage` DB + demo identity (`src/lib/supabase.ts:18-21`, `sandboxStore.ts`). |
| **Grounded / grounding** | Verification that an AI-extracted theme's evidence quote is a verbatim substring (or repaired clause) of the source review (`gemini.ts:178-236`). |
| **`reviewradar-local-v2`** | Deterministic local NLP fallback model label (`ai.ts:345+`, fallback in `analyzeReviewRealtime` :746-750). |
| **Theme / theme cluster** | A recurring feedback label (strength/complaint/feature_request) with frequencies and quotes. Two storage models exist: manual `themes`+`review_themes`, derived `theme_clusters` (§7/§10). |
| **Permitted source** | A collection source whose `permission_status` is `approved` or `public_feed` (plus ToS verified) — the only kind the feed collector will fetch (`api.ts:824-826`, `gemini.ts:596-603`). |
| **Digest / report** | The 14-section evidence-backed PM report (`reports.ts:53-99`), kinds: weekly/monthly/custom. |
| **Showcase dataset** | Built-in 32-review fictional dataset for one-click seeding (`showcase.ts:17`). |
| **Failover key slot** | Index (+1 in responses) of the Gemini key that succeeded (`gemini.ts:737`). |

### Files analyzed

All 90 git-tracked files were inventoried; the following were read in substance (configs/entry points in full; large pages sampled at their data-loading/render cores as noted in §5):

- Root: `package.json`, `package-lock.json` (metadata), `vite.config.ts`, `tsconfig.json`, `tsconfig.server.json`, `eslint.config.js`, `.prettierrc`, `.editorconfig`, `.env.example`, `.gitignore`, `render.yaml`, `index.html`, `README.md`, `CHANGELOG.md`, `LICENSE` (head), `.env` (**names only**).
- Server: `server/gemini.ts` (full, 768 L), `server/start.ts` (full).
- Supabase: `supabase/schema.sql` (full), `supabase/functions/analyze-review/index.ts` (full).
- Client core: `src/main.tsx`, `src/App.tsx`, `src/types/index.ts`, `src/lib/supabase.ts`, `src/lib/auth.ts`, `src/lib/api.ts` (CRUD cores, CSV pipeline, records), `src/lib/ai.ts` (schema, local NLP lexicons/rules, realtime chain), `src/lib/sandboxStore.ts` (full), `src/lib/dashboard.ts` (full), `src/lib/reports.ts` (types + generators head), `src/lib/utils.ts` (full), `src/lib/showcase.ts` (structure), `src/components/ProtectedRoute.tsx`, `src/components/layout/AppLayout.tsx` (full).
- Pages (structure/data-flow level): `AuthPages.tsx`, `Dashboard.tsx`, `Competitors.tsx`, `CompetitorDetail.tsx`, `ReviewsPage.tsx`, `Intelligence.tsx`, `ThemeExplorer.tsx`, `ThemesPage.tsx`, `Themes.tsx`, `SentimentDistribution.tsx`, `ThemeChanges.tsx`, `ThemeAnalysis.tsx`, `ThemeSourcePartition.tsx`, `ThemeReviewDetail.tsx`, `ThemeTimeSeries.tsx`, `Comparison.tsx`, `CompetitorSummary.ts`, `CompetitorComparisonClipboard.tsx`, `ReviewCollection.tsx`, `SourceManagement.tsx`, `ReportsPage.tsx`, `Deliverables.tsx`, `Settings.tsx`, `NotFound.tsx`.
- Tests/CI/docs: `tests/qa.test.ts` (test inventory + key assertions), `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`, `docs/` (inventory + line counts; `README`-linked claims spot-checked), `docs/case-study/sample-competitor-reviews.csv` (header/count).

*Not read line-by-line:* `src/index.css`, `src/components/ui/*` and `src/components/charts/*` bodies (consumed interfaces verified), most JSX bodies of the six theme sub-pages (data flow verified), `docs/ARCHITECTURE.md`/`DEPLOYMENT.md`/`SECURITY-AND-COMPLIANCE.md` prose (see §15), `dist/`/`dist-server/` build outputs (sizes from build log only), `node_modules/`.

### Open questions for the developers

1. Is the Node `/api/*` tier intended to remain in production at all, or is the Edge Function the only supported prod path? (Determines whether SEC-01 is fixed by auth or by removal.)
2. Which theme model is canonical — `themes`/`review_themes` or `theme_clusters`? Is one slated for migration/deletion?
3. Are the six URL-only theme pages intentionally unlinked (power-user routes), or should they join the nav / be consolidated into ThemeExplorer?
4. Is scheduled collection planned as Supabase Cron + Edge Function, and will `data_retention_days` be enforced by a worker?
5. Should sandbox/demo mode be reachable in production builds at all (`?demo=1`, any-password sign-in), or dev-only?
6. Is `@supabase/ssr` cookie sessions planned (justifying the dep + a future SSR move), or can the client standardize on `supabase-js`?
7. Licence posture for bundled deps (any copyleft constraints for commercial use)? No licence inventory exists in-repo.
8. Was `jiti` intended as a direct devDependency, and is a coverage threshold desired in CI?
9. Roadmap intent for teams/roles (the UI hints at a "Role" that doesn't exist) — single-user tool by design, or pre-org groundwork?
10. Are the Radix dependencies slated for adoption (accessible dialogs/selects) or safe to remove?

---

*End of report. Audit method: direct code reading + executed `npm test` (16/16), `npm run typecheck`, `npm run lint` (39 warnings), `npm run build`, `npm audit`, and targeted greps. No source files were modified.*
