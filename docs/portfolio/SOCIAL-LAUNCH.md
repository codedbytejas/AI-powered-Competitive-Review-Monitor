# Social Launch & Portfolio Announcement Drafts

> Fill in your live deployment URL and attach screenshots captured per [docs/assets/VISUAL-ASSETS-GUIDE.md](../assets/VISUAL-ASSETS-GUIDE.md) before publishing.

## LinkedIn Launch Post

Most AI review summarizers have a trust problem: pass 50 competitor reviews to an LLM and it smoothly summarizes pain points—sometimes inventing claims nobody wrote or hiding that a conclusion came from 4 reviews on one biased forum.

So I built **ReviewRadar AI** (Case Study #170: AI-Powered Competitor Review Monitor) around three engineering rules:

1. **Zero ungrounded AI claims:** After Gemini 2.5 Flash extracts `{ strengths, complaints, feature_requests }`, a programmatic grounding verifier checks every claim against a verbatim substring quote from the customer's actual review—and strips ungrounded claims before saving.
2. **Permitted-source governance & SSRF defense:** Sources require explicit ToS verification and permission gates before feed collection. Server-side collection validates resolved DNS IPs against private/loopback/metadata ranges (`169.254.169.254`, RFC 1918, IPv6 ULA), checks `robots.txt`, and caps redirects/payload sizes.
3. **Honest statistics for PM decisions:** Side-by-side comparisons and Weekly/Monthly Markdown/PDF digests automatically warn readers when sample sizes drop below `N = 10` per product or when one platform drives `> 70%` of reviews.

Under the hood:
- React 19, TypeScript, Tailwind CSS v4, Recharts
- Supabase Auth + PostgreSQL with per-user RLS across 13 tables + Deno Edge Function
- Multi-key Gemini failover + offline deterministic fallback (`reviewradar-local-v2`) so anyone can test the app immediately in Local Sandbox Mode (`?demo=1`) with zero setup
- Audited end-to-end with 16 automated QA tests, CodeQL, and GitHub Actions CI

Repo: https://github.com/codedbytejas/AI-powered-Competitive-Review-Monitor
Live Demo: `<ADD_YOUR_DEPLOYED_DEMO_URL>/?demo=1`

Would love feedback from PMs and engineers on how you validate LLM outputs in production workflows!

#TypeScript #React #Supabase #GeminiAI #ProductEngineering #AppSec #BuildInPublic

---

## X / Twitter Thread (Short)

**1/4** Built **ReviewRadar AI** — an evidence-first competitive review monitor that refuses to show AI insights without verbatim customer quote proof.

Repo: https://github.com/codedbytejas/AI-powered-Competitive-Review-Monitor

**2/4** Every Gemini 2.5 Flash extraction passes schema validation + `verifyAndGroundAnalysis`: quotes are matched back to source text (or repaired for casing) and ungrounded claims are stripped automatically. Plus 3-key failover + an offline fallback engine (`reviewradar-local-v2`).

**3/4** Security wasn't an afterthought:
- 13 Postgres tables isolated via `auth.uid()` RLS
- Gemini keys strictly server-side (Edge Function + Vite proxy)
- DNS-checked SSRF blocklist + manual redirect checks on feed fetching
- Formula-injection escaping on CSV exports

**4/4** You can inspect and test the whole app locally in under a minute (`npm ci && npm run dev` → `/?demo=1`) with zero backend keys required. Feedback welcome!
