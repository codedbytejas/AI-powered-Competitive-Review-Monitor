# Visual Assets & Recording Guide

Use this checklist to capture real screenshots and a demo walkthrough from your running application for `README.md` and portfolio pages. Never commit mockups or fabricated numbers.

## 1. Required Screenshots (Capture at `1440×900`, clean browser profile)

Save captured PNGs in `docs/assets/` using these exact filenames so links stay organized:

| File | Route | What to Capture |
| --- | --- | --- |
| `docs/assets/hero-dashboard.png` | `/?demo=1` | Full Dashboard showing populated KPI cards, competitor sentiment distribution, and trend chart |
| `docs/assets/source-governance.png` | `/sources` | Source Monitoring table showing ToS, `robots.txt`, rate-limit, and permission badges |
| `docs/assets/csv-import-validation.png` | `/import` | Sample CSV loaded in preview showing valid vs. duplicate/error row counts |
| `docs/assets/reviews-ai-grounding.png` | `/reviews` | Review drawer open showing extracted `strengths`/`complaints`/`feature_requests` paired with verbatim quotes |
| `docs/assets/comparison-trends.png` | `/comparison` | Multi-competitor comparison chart alongside small-sample caveat card |
| `docs/assets/digest-report.png` | `/reports` | Generated Weekly/Monthly digest showing quotes, limitations, and labeled `AI-Generated Recommendation` |

Once `hero-dashboard.png` is captured and committed, add it under the badges in `README.md`:
```markdown
![ReviewRadar AI Dashboard](docs/assets/hero-dashboard.png)
```

## 2. 60–90 Second Demo Video Script (Loom / Screen Studio / MP4)

- **0:00–0:15 — Problem & Launch:** Open `http://localhost:5173/?demo=1`. Show instant sandbox workspace load with 4 fictional competitors (`Notion-like Docs`, `Flowboard`, `TaskHive`, `Canvasly`).
- **0:15–0:30 — Governance & Safe Ingestion:** Switch to `/sources` and `/import`. Highlight ToS/robots/SSRF gates, then preview `docs/case-study/sample-competitor-reviews.csv` validation & deduplication.
- **0:30–0:50 — Anti-Hallucination Grounding:** Switch to `/deliverables` → *Extraction Prompt & Tester*, paste a mixed review, run extraction, and point to verbatim evidence quotes alongside Gemini/fallback badge.
- **0:50–1:10 — Comparison & Digest:** Open `/comparison` (highlight multi-competitor trend chart + `< 10` sample warning), then finish on `/reports` exporting a Markdown digest.

## 3. Social Preview Banner (`1280×640` for GitHub Settings → Social preview)

- Canvas size: `1280×640 px` (leave `40 px` safe padding around edges).
- Left column: **ReviewRadar AI** title, subtitle *"Evidence-First Competitor Review Monitor · Gemini 2.5 Flash + Supabase RLS"*, and 3 crisp pill badges (`Verbatim Quote Grounding`, `SSRF & RLS Protected`, `Zero-Backend Sandbox`).
- Right column: Cropped, angled card of `docs/assets/hero-dashboard.png` showing real sentiment breakdown and verified quotes.
