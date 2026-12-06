# Security & Compliance

ReviewRadar AI is designed around least-privilege data isolation, permitted-source governance, and defense against SSRF, CSV injection, and AI hallucinations.

## 1. Secrets & Client Bundle Hygiene

- **No secrets in frontend bundles:** Only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` use the `VITE_` prefix. Gemini keys (`GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`, `GEMINI_API_KEYS`) are read strictly on the server inside `server/gemini.ts` (loaded by `vite.config.ts`) and inside `supabase/functions/analyze-review/index.ts`.
- **Placeholder filtering:** `server/gemini.ts` filters placeholder prefixes (`your-`, `replace-`, `example`) before attempting API calls.
- **CI enforcement:** `.github/workflows/ci.yml` fails the build if credential patterns appear in `src/`, `server/`, `.env.example`, or the compiled `dist/` bundle.

## 2. Database Isolation (PostgreSQL Row-Level Security)

`supabase/schema.sql` enables `ROW LEVEL SECURITY` across all 13 user-scoped tables:

- `profiles`, `competitors`, `review_sources`, `reviews`, `ai_analyses`, `themes`, `review_themes`, `theme_clusters`, `theme_cluster_history`, `import_runs`, `import_run_errors`, `sources`, `reports`

Every table binds row access to `auth.uid()` (`USING` / `WITH CHECK` policies) and uses authenticated role grants without shipping any `service_role` key to the frontend.

## 3. Server-Side SSRF, Rate-Limit & Payload Controls (`server/gemini.ts`)

| Endpoint | Controls Implemented |
| --- | --- |
| `POST /api/collect-feed` | Requires `permissionStatus` in `['approved', 'public_feed']` and `tosVerified === true`; DNS resolution + IP range blocking via `isPrivateOrReservedIp` (`127.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`, `::ffff:*`); blocks embedded URL credentials; manual redirect checks (max 2 hops); 8s timeout; 2 MB response limit; optional `robots.txt` check; sliding-window IP rate limit (15 req/min) |
| `POST /api/analyze-review` | 32 KB request body limit; `10,000` character cap on `reviewText`; server-side `x-goog-api-key` header (keys never sent in URLs); multi-key failover; Zod/structural validation + quote grounding; sliding-window IP rate limit (40 req/min) |

> **Honest scope note on auth in local dev middleware:** The local Vite dev/preview proxy (`/api/*`) runs on developer localhost without requiring a Supabase JWT, while the production Supabase Edge Function (`supabase/functions/analyze-review/index.ts`) verifies caller JWTs via Supabase Auth. Before exposing the Vite preview server beyond localhost, front `/api/*` with authenticated reverse-proxy rules or route all production traffic through the Edge Function.

## 4. Input Sanitization & Export Safety

- **URL sanitization (`sanitizeHttpUrl`):** Rejects non-HTTP(S) protocols (`javascript:`, `data:`, `vbscript:`) before rendering links in UI views or Markdown exports.
- **CSV formula neutralization (`escapeCsvCell`):** Prefixes cells starting with `=`, `+`, `-`, `@`, tab (`\t`), or carriage return (`\r`) to mitigate spreadsheet formula injection in error/review exports.
- **CSV integrity checks:** Validates expected column structure, rating range (1–5 normalized), strict calendar date parsing, intra-file deduplication, and batch ingestion error logging.

## 5. Permitted-Source Governance & AI Caveats

- Sources store governance metadata: `source_type`, `permission_status`, `tos_verified`, `robots_compliant`, `rate_limit_rpm`, `data_retention_days`, and `scheduled_collection_enabled`.
- Reports (`src/lib/reports.ts`) disclose exact analyzed sample sizes (`N`), flag single-source skew (`> 70%` from one source) and small samples (`N < 10` per competitor / `< 30` overall), keep source URLs attached to quotes, and label synthesized recommendations explicitly as `AI-Generated Recommendation`.
- Sample data shipped in [`docs/case-study/sample-competitor-reviews.csv`](case-study/sample-competitor-reviews.csv) is 100% synthetic across fictional products (`Notion-like Docs`, `Flowboard`, `TaskHive`, `Canvasly`).

To report a security issue privately, see [SECURITY.md](../SECURITY.md).
