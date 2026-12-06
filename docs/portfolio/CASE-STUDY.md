# Case Study: ReviewRadar AI — Building an Evidence-First Competitive Review Monitor

## Context & Problem
Product managers frequently track public software reviews across G2, Capterra, TrustRadius, Reddit, and product forums to benchmark competitors and prioritize roadmaps. Passing raw reviews directly to an LLM produces readable bullet points, but introduces three severe engineering and product risks:
1. **Unverified hallucinations:** Models fabricate pain points or soften criticism without linking back to exact customer phrasing.
2. **Unethical or unsafe scraping:** Unrestricted fetch endpoints create Terms-of-Service violations and SSRF attack vectors.
3. **Misleading statistics:** Calling a 6-review sample a "trend" or trusting a single-platform feed distorts roadmap decisions.

## Architectural Approach
ReviewRadar AI pairs a **React 19 + TypeScript + Recharts** interface with a **dual-runtime persistence layer**:
- **Production Stack:** Supabase Auth (`@supabase/ssr`), PostgreSQL with per-user Row-Level Security (`auth.uid()`) across 13 tables, and a Deno Edge Function (`supabase/functions/analyze-review`) calling **Gemini 2.5 Flash**.
- **Zero-Config Evaluation Stack:** A client-side Local Sandbox (`sandboxStore.ts`) + deterministic NLP fallback (`reviewradar-local-v2`) so any reviewer can test the entire workflow immediately at `?demo=1` without provisioning keys.

## Hard Engineering Problems Solved

### 1. Eliminating LLM Hallucinations with Programmatic Quote Grounding
Prompts alone do not guarantee factual extraction. In both the Vite server proxy (`server/gemini.ts`) and client module (`src/lib/ai.ts`), AI JSON responses undergo strict structural/Zod validation followed by `verifyAndGroundAnalysis`:
- Every extracted strength, complaint, and feature request must include an `evidence` string.
- The verifier searches the original review text (normalized for whitespace and case). If an approximate casing variation matches, the exact substring is repaired; if no substring exists in the review, the claim is stripped and counted under `strippedCount`.
- Synonymous themes (*"Slow search"*, *"Search performance"*) are canonicalized deterministically so frequency charts don't fragment one pain point across five labels.

### 2. Multi-Key Failover Without Losing Responsiveness
Because free-tier and bursty Gemini workloads encounter 429/quota limits, `analyzeWithGeminiFailover` cycles cleanly across configured key slots (`GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` / `GEMINI_API_KEYS`) using `x-goog-api-key` headers (never query-string keys), switching the active sticky slot on failure and falling back gracefully to `reviewradar-local-v2` if every external key fails.

### 3. Permitted-Source Governance & SSRF Defense
The `/sources` registry treats compliance as structured state (`permission_status`, `tos_verified`, `robots_compliant`, `rate_limit_rpm`, `data_retention_days`). Server-side feed collection (`collectPermittedFeed`) blocks unapproved or unverified sources, validates URLs through `dns.lookup` + `isPrivateOrReservedIp` (blocking loopback, RFC 1918, CGNAT, link-local metadata `169.254.169.254`, IPv6 ULA/link-local, and redirect hops to private networks), enforces an 8s timeout and 2 MB cap, and honors `robots.txt` directives.

### 4. Decision-Safe Analytics & CSV Ingestion
- **CSV Pipeline:** Validates an 8-column contract, normalizes star ratings, rejects impossible calendar dates (e.g., Feb 30), removes intra-CSV + DB duplicates, batches inserts into `import_runs` / `import_run_errors`, and escapes formula prefixes (`=`, `+`, `-`, `@`, tab, CR) on error-log CSV exports.
- **Statistical Caveats:** Comparison and Report views warn when analyzed counts drop below `N = 10` per competitor or when a single platform supplies `> 70%` of reviews.

## Verification & Results
- **Automated QA Suite (`npm test`):** 16 tests in `tests/qa.test.ts` verifying auth lifecycle, RLS coverage across all 13 schema tables, quote grounding repair/stripping, multi-key Gemini failover, 1,500-row batched CSV import, report caveats, CSV/XSS sanitization, and private/metadata SSRF blocking.
- **Static Quality Gates:** 0 ESLint errors (`eslint .`), 0 TypeScript errors (`tsc -b`), clean Vite production code-split build, and CI secret-scanning verification across `src/`, `server/`, `.env.example`, and `dist/`.

## Trade-offs & Next Steps
- **Local dev proxy convenience vs. JWT auth:** Keeping `/api/*` open on local Vite dev simplifies contributor setup while the Supabase Edge Function handles JWT verification in production. Next step: add an optional shared dev bearer check and deploy a scheduled Cron worker for `scheduled_collection_enabled` sources.
