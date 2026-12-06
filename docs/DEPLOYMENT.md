# Deployment Guide

ReviewRadar AI can run in three modes depending on your target environment: **Local Sandbox**, **Local Full-Stack (Vite + Gemini + Supabase)**, or **Production Static Frontend + Supabase Edge Function**.

## Option 1 — Zero-Backend Portfolio / Reviewer Demo (Recommended for Quick Evaluation)

No `.env` file or Supabase project is required.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173/?demo=1` (or click **Continue in Demo Mode** on `/login`). All features—including CSV import, sentiment/theme extraction via `reviewradar-local-v2`, cross-product comparison, and report generation—run against seeded browser `localStorage`.

---

## Option 2 — Local Full-Stack (Supabase + Real Gemini 2.5 Flash Failover)

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Apply database schema & RLS policies:**
   - Open the Supabase **SQL Editor** and run [`supabase/schema.sql`](../supabase/schema.sql).
   - Verify all 13 tables are created with Row-Level Security enabled.
3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Fill in:
   - `VITE_SUPABASE_URL` — Project URL (`https://<project-ref>.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` — Project public `anon` key
   - `GEMINI_API_KEY` (and optional `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`) — Server-only Google AI Studio / Gemini API keys
   - `GEMINI_MODEL` — Defaults to `gemini-2.5-flash`
4. **Start dev server:**
   ```bash
   npm run dev
   ```
   Vite's server middleware handles `/api/ai-status`, `/api/prompt-templates`, `/api/analyze-review`, and `/api/collect-feed` locally without exposing Gemini keys to the browser.

---

## Option 3 — Production Hosting (Vercel / Netlify / Cloudflare Pages + Supabase Edge Functions)

Because Vite's dev middleware (`server/gemini.ts`) does not run on static CDN hosts, production deployments use the Supabase Edge Function (`supabase/functions/analyze-review/index.ts`) for AI calls.

### Step 1: Deploy the Edge Function
```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase secrets set GEMINI_API_KEY=<key-1> GEMINI_API_KEY_2=<key-2> GEMINI_API_KEY_3=<key-3> GEMINI_MODEL=gemini-2.5-flash
supabase functions deploy analyze-review
```

### Step 2: Build & Deploy the Frontend
Set the **public** environment variables on your host (Vercel, Netlify, or Cloudflare Pages):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Build settings:
- **Build command:** `npm run build`
- **Output directory:** `dist`
- **SPA fallback:** Route all unmatched paths to `/index.html` (e.g., `vercel.json` rewrite or Netlify `_redirects`) so client routes like `/comparison` and `/theme-explorer` reload cleanly.

> **Important:** Never add `GEMINI_API_KEY*` with a `VITE_` prefix in any hosting dashboard. Always store Gemini secrets inside Supabase Edge Function Secrets (`supabase secrets set`).
