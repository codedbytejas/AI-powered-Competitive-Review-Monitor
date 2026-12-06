# Technical Interview Prep Q&A — ReviewRadar AI

## Q1: How do you prevent Gemini from hallucinating competitor strengths or complaints?
**Answer:** Prompt instructions alone aren't reliable, so ReviewRadar AI validates in two deterministic stages after the model responds (`server/gemini.ts` and `src/lib/ai.ts`):
1. Structural / Zod validation rejects malformed JSON, invalid sentiment enums, or out-of-range scores.
2. `verifyAndGroundAnalysis` checks every bucket entry's `evidence` string against the raw review text. Exact matches pass immediately (`verifiedCount`); case or whitespace mismatches are normalized and repaired to the real substring (`repairedCount`); entries whose quotes cannot be located in the source review are deleted cleanly (`strippedCount`).

## Q2: Why support both Supabase + Edge Functions and Local Sandbox Mode?
**Answer:** Hiring managers and reviewers rarely want to provision a Postgres database and three API keys just to click through a portfolio app. By keeping a typed storage/auth interface in `src/lib/api.ts` and `src/lib/auth.ts`, setting Supabase env vars enables real multi-user JWT Auth and 13-table PostgreSQL RLS (`auth.uid()`), while omitting them (or opening `/?demo=1`) switches cleanly to `localStorage` (`sandboxStore.ts`) + `reviewradar-local-v2` NLP fallback.

## Q3: What SSRF risks exist when letting users enter feed URLs, and how did you mitigate them?
**Answer:** Accepting an arbitrary URL in `/api/collect-feed` lets an attacker probe `localhost`, RFC 1918 subnets, or cloud metadata (`169.254.169.254`). Naive hostname regexes miss DNS records resolving to private IPs, IPv6-mapped IPv4 addresses (`::ffff:127.0.0.1`), HTTP 302 redirects to internal hosts, and embedded URL credentials. Our `assertSafeFeedUrl` + `safeFetchText` in `server/gemini.ts` enforces `http(s)` only, resolves DNS via `dns.lookup(..., { all: true })`, checks every IP against `isPrivateOrReservedIp`, validates `Location` targets manually across redirects (max 2 hops), enforces an 8s timeout, and caps bodies at 2 MB.

## Q4: What CSV ingestion bugs or security issues did you account for?
**Answer:** `src/lib/api.ts` validates the 8-column format, parses quoted CSV fields properly, rejects invalid calendar dates (like `2026-02-30` rather than letting `new Date()` silently roll forward), detects both intra-CSV duplicates and already-stored external/content duplicates, inserts in batches logging failures to `import_run_errors`, and escapes formula-triggering prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) via `escapeCsvCell` in exported error CSVs.

## Q5: What limitations exist today that you would fix next in production?
**Answer:** I document four honestly in `README.md`: (1) the Vite local proxy `/api/*` omits JWT verification (whereas the Supabase Edge Function verifies JWTs), (2) source schedule metadata (`scheduled_collection_enabled`) needs a backend Cron trigger to run hands-free, (3) Vite's in-memory rate limiter isn't distributed across workers, and (4) the offline `reviewradar-local-v2` fallback uses deterministic keyword/clause rules that trade nuance for zero-dependency availability.
