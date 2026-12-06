# Deliverable 3: Sample Competitor Review Digest Summary

**Dataset:** `docs/case-study/sample-competitor-reviews.csv`
**Collection Period:** `2026-11-02` to `2026-12-05`
**Sample Size:** `32` permitted user-provided reviews across `4` competitors (`8` reviews each) and `5` platforms (`G2`, `Capterra`, `Trustpilot`, `App Store`, `Google Play`)

---

## 1. Executive Summary
Across 32 sampled reviews for **Notion-like Docs**, **Flowboard**, **TaskHive**, and **Canvasly**, customer praise centers on **automation workflows**, **whiteboard rendering performance**, **offline sync**, and **ease of team setup**. Recurring friction concentrates around **unexpected renewal price hikes**, **mobile attachment crashes (Flowboard)**, **slow workspace search (Notion-like Docs / Canvasly)**, **confusing guest permissions**, and **PDF export formatting loss**. Linux desktop support appears as a cross-product feature request across all four competitors.

---

## 2. Competitor Breakdown (Sampled Cohort)

| Competitor | Reviews | Avg Rating | Primary Strengths (Evidence-Backed) | Primary Complaints (Evidence-Backed) |
| :--- | :---: | :---: | :--- | :--- |
| **Notion-like Docs** | 8 | 3.0 / 5 | Sync reliability, Ease of use, API docs | Search performance (2), Pricing & billing (2), Export formatting (1) |
| **Flowboard** | 8 | 2.8 / 5 | Automation (2), API & integrations (1) | Mobile stability (3), Notification noise (1), Permissions & access (1) |
| **TaskHive** | 8 | 3.1 / 5 | Ease of use (3), API & integrations (1), Automation (1) | Permissions & access (1), Notification noise (1), Pricing & billing (1) |
| **Canvasly** | 8 | 3.6 / 5 | Performance (4) | Export formatting (2), Search performance (1), Permissions & access (1), Pricing & billing (1) |

---

## 3. Supporting Review Quotations & Source Links

- **Sync reliability (Notion-like Docs):** *"Great offline sync on flaky train connections, though search is slow on large workspaces."* — G2 (`2026-11-02`, `https://reviews.example.test/g2/2001`)
- **Pricing & billing (Notion-like Docs):** *"Seat pricing jumped 40% at renewal with no notice and support was unhelpful."* — Capterra (`2026-11-04`, `https://reviews.example.test/capterra/2002`)
- **Mobile stability (Flowboard):** *"Mobile app crashes every time we upload photo attachments from the camera."* — App Store (`2026-11-03`, `https://reviews.example.test/appstore/2009`)
- **Automation (Flowboard):** *"Recurring automations are powerful and saved our operations team three hours every week."* — G2 (`2026-11-05`, `https://reviews.example.test/g2/2010`)
- **Performance (Canvasly):** *"Best whiteboard performance; boards with thousands of sticky notes still pan smoothly."* — G2 (`2026-11-05`, `https://reviews.example.test/g2/2025`)
- **Export formatting (Canvasly):** *"Export to PDF drops formatting on multi-column architecture diagrams."* — Capterra (`2026-11-12`, `https://reviews.example.test/capterra/2026`)
- **Linux desktop client (Cross-product request):** *"Would love a dedicated Linux desktop client instead of relying on browser tabs."* — Trustpilot (`2026-12-02`, `https://reviews.example.test/trustpilot/2015`)

---

## 4. Data Limitations & Potential Biases
- **Small per-competitor sample (`8` reviews per product):** Below the `N >= 10` comparison reliability threshold and `N >= 30` statistical threshold; treat theme rankings as directional signals.
- **Platform self-selection bias:** Public review sites disproportionately capture highly satisfied (`5★`) or frustrated (`1–2★`) reviewers.
- **Synthetic/sample provenance:** `docs/case-study/sample-competitor-reviews.csv` is an illustrative dataset using `.example.test` placeholder links for workflow demonstration.

---

## 5. Suggested Areas for Product Manager Investigation *(AI-Generated Recommendations)*
1. **[AI-Generated Recommendation] Audit attachment upload reliability on mobile** *(3 supporting reviews on Flowboard)*: Benchmark our mobile attachment upload crash rate before highlighting mobile reliability in positioning.
2. **[AI-Generated Recommendation] Evaluate transparent renewal pricing & guest-seat clarity** *(4 pricing mentions across 3 competitors)*: Ensure pricing tiers and external collaborator rules are explicit to capture dissatisfied switchers.
3. **[AI-Generated Recommendation] Validate demand for PDF export fidelity & large-workspace search** *(5 combined mentions)*: Cross-check internal support tickets before prioritizing export/search engineering sprints.
