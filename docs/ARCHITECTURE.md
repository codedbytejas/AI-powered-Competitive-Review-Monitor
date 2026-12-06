# System Architecture

**ReviewRadar AI** (Case Study No. 170) is a full-stack competitive review intelligence application built with React 19, TypeScript, Vite 8, Tailwind CSS v4, Supabase (PostgreSQL + Auth + RLS + Edge Functions), and Google Gemini 2.5 Flash.

## High-Level Topology

```mermaid
flowchart LR
  User["Browser Client (React 19 + Recharts)"]

  subgraph DualBackend["Dual Runtime Storage & Auth"]
    direction TB
    SB["Supabase Mode\nAuth JWT + Postgres + 13 RLS Tables"]
    LS["Local Sandbox Mode\nlocalStorage (sandboxStore.ts)"]
  end

  subgraph AIGateway["Server-Side AI & Feed Proxy"]
    direction TB
    MW["Vite Middleware (server/gemini.ts)\nDev & Preview Proxy"]
    EF["Supabase Edge Function\n(analyze-review)"]
    GEM["Google Gemini 2.5 Flash API\nMulti-key Failover"]
    NLP["Local Deterministic Fallback\n(reviewradar-local-v2)"]
  end

  User -->|"VITE_SUPABASE_* set"| SB
  User -->|"Unconfigured / ?demo=1"| LS
  User -->|"POST /api/analyze-review"| MW
  User -->|"POST /functions/v1/analyze-review"| EF
  MW -->|"x-goog-api-key failover"| GEM
  EF -->|"x-goog-api-key failover"| GEM
  MW -.->|"Quota/network fallback"| NLP
  User -.->|"Client fallback if offline"| NLP
```

## Module Map

| Layer | File(s) | Responsibility |
| --- | --- | --- |
| **Routing & Auth Guard** | `src/App.tsx`, `src/components/ProtectedRoute.tsx`, `src/lib/auth.ts` | Lazy-loaded page routes, `<ProtectedRoute>` / `<PublicOnly>` guards, Supabase session listener, and `?demo=1` Sandbox activation |
| **Data & Ingestion API** | `src/lib/api.ts`, `src/lib/sandboxStore.ts`, `src/lib/showcase.ts` | Unified CRUD over Supabase or Local Sandbox, 8-column CSV parser, duplicate detection, batched imports (`import_runs`, `import_run_errors`), and 32-review Case Study showcase seeding |
| **AI & Grounding** | `src/lib/ai.ts`, `server/gemini.ts`, `supabase/functions/analyze-review/index.ts` | Prompt construction, Zod schema validation (`safeParseAiResponse`), multi-key Gemini failover, `verifyAndGroundAnalysis`, synonymous theme clustering, and `reviewradar-local-v2` fallback |
| **Reports & Exports** | `src/lib/reports.ts`, `src/pages/ReportsPage.tsx`, `src/pages/Deliverables.tsx` | 14-section evidence-backed digest builder (`weekly`, `monthly`, `custom`), sample-size/skew caveats, Markdown export, print/PDF view, and live prompt tester |
| **Database Schema** | `supabase/schema.sql` | 13 tables with per-user `auth.uid()` RLS policies and schema/table/sequence `GRANT` statements |

## Key Design Flows

### 1. Evidence-First Extraction & Grounding
1. A review (`reviewText`, optional `rating`) is submitted to `/api/analyze-review` (or the `analyze-review` Edge Function in production).
2. Prompt delimiters instruct Gemini to return JSON containing `sentiment`, `sentiment_score`, `confidence_score`, and bucketed `{ count, evidence }` items for `strengths`, `complaints`, and `feature_requests`.
3. `safeParseAiResponse` validates types, ranges, and structure.
4. `verifyAndGroundAnalysis` checks every `evidence` quote against the original review text (exact substring match first, whitespace/case-insensitive repair second), strips ungrounded claims, and records `{ verifiedCount, repairedCount, strippedCount }`.
5. If Gemini keys are missing or all configured slots fail (429/5xx/network), execution falls back transparently to `reviewradar-local-v2` so workflows remain testable.

### 2. Dual-Mode Execution
- **Supabase Mode:** Enabled automatically when non-placeholder `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are provided. All queries execute under Supabase JWT auth constrained by PostgreSQL RLS.
- **Local Sandbox Mode:** Activated automatically when Supabase environment variables are absent or placeholders (and via `?demo=1` for zero-login preview). State persists in browser `localStorage` (`reviewradar_sandbox_db_v1`) seeded cleanly with sample records via `sandboxStore.ts`.

### 3. Feed Governance & Collection (`server/gemini.ts`)
- `POST /api/collect-feed` requires `permissionStatus` of `'approved'` or `'public_feed'` and `tosVerified: true`.
- `assertSafeFeedUrl` validates protocol (`http:` / `https:`), strips userinfo, blocks local/internal hostnames, resolves DNS (`dns.lookup`), and rejects private, loopback, CGNAT, link-local, metadata, and IPv6 ULA ranges via `isPrivateOrReservedIp`.
- Fetches enforce manual redirect validation (max 2 hops, re-checking each `Location`), an 8-second timeout, `robots.txt` directive evaluation when `robotsCompliant` is enabled, and a 2 MB response size cap.
