# Resume Bullets & Portfolio Project Cards

> Every metric and technical claim below is directly verified in the codebase.

## Resume Bullet Options

### Full-Stack / AI Product Engineer Focus
- **Built ReviewRadar AI (React 19, TypeScript, Supabase, Gemini 2.5 Flash)**, an evidence-first competitor review monitor enforcing **per-user PostgreSQL RLS across 13 tables**, **verbatim quote grounding** to strip ungrounded LLM claims, and **3-key Gemini failover** with an offline deterministic NLP fallback.
- Engineered an **SSRF-hardened feed collector** (`dns.lookup` private/metadata IP blocking, manual redirect validation, `robots.txt` & ToS enforcement) alongside a **1,500-row batched CSV ingestion pipeline** with formula-injection escaping and duplicate detection.
- Designed **evidence-backed PM digest reports** with automatic small-sample (`N < 10`) and single-source skew (`> 70%`) warnings, verified by a **16-test automated QA suite**, ESLint, TypeScript strict checks, and GitHub Actions CI.

### Security & Reliability Focus (Alternative)
- Hardened a React 19 / Vite 8 / Supabase competitive intelligence platform with **13-table `auth.uid()` RLS policies**, server-side Gemini key isolation, DNS/IPv6 SSRF protection on `/api/collect-feed`, CSV formula neutralization, and automated secret scanning in CI.

---

## Portfolio Project Card Copy

### Short Card (2–3 lines)
> **ReviewRadar AI — Evidence-First Competitor Review Monitor**
> Full-stack competitive intelligence platform built with React 19, TypeScript, Supabase RLS, and Gemini 2.5 Flash. Extracts customer strengths, complaints, and feature requests with verbatim quote verification, SSRF-safe source governance, and zero-backend Local Sandbox mode.

### Stack Tags
`React 19` · `TypeScript` · `Vite 8` · `Tailwind CSS v4` · `Recharts` · `Supabase (Auth + RLS + Edge Functions)` · `Gemini 2.5 Flash` · `Zod` · `GitHub Actions`
