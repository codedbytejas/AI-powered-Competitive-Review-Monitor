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

## Option 3 — Production Hosting on Render (Recommended Full-Stack Node Web Service)

This repository includes a [`render.yaml`](../render.yaml) Blueprint and compiled production server (`server/start.ts` → `dist-server/start.js`) that serves `dist/` (with SPA fallback) alongside `/healthz` and all `/api/*` Gemini & SSRF-hardened feed endpoints on Render's `$PORT`.

### Deploy via Render Blueprint (`render.yaml`) or Manual Web Service
1. Sign in to [Render](https://dashboard.render.com) with GitHub.
2. Click **New + → Blueprint** (or **New + → Web Service**) and connect `codedbytejas/AI-powered-Competitive-Review-Monitor`.
   - **Runtime:** `Node` (`NODE_VERSION=22`)
   - **Build Command:** `npm ci --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/healthz`
3. Configure **Environment Variables** in Render (leaving Supabase blank launches **Local Sandbox Mode** automatically at `https://<your-app>.onrender.com/?demo=1`; filling them enables full stack):
   - `VITE_SUPABASE_URL` *(public Vite var, baked at build time)*
   - `VITE_SUPABASE_ANON_KEY` *(public Vite var, baked at build time)*
   - `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` *(server-only)*
   - `GEMINI_MODEL=gemini-2.5-flash`
4. **Update Supabase Auth Redirect URLs** (when Supabase is enabled):
   - In Supabase Dashboard → **Authentication → URL Configuration**, add your Render URL (`https://<your-app>.onrender.com` and `https://<your-app>.onrender.com/**`) to **Site URL** / **Redirect URLs** so email verification and login redirects work cleanly.

> **Free plan note:** Render's Free Web Service spins down after ~15 minutes of inactivity and wakes automatically on the next HTTP request (~30–50s cold start). If you change `VITE_*` variables after initial deploy, trigger **Manual Deploy → Clear build cache & deploy** so Vite rebuilds `dist/`.

---

## Option 4 — Static CDN Hosting (Vercel / Netlify / Cloudflare Pages + Supabase Edge Functions)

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
