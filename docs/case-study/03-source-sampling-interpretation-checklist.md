# Deliverable 4: Source, Sampling, and Interpretation Checklist

Use this checklist before collecting from a new review source and before sharing any competitive feedback digest with Product Managers.

## A. Source Permission & Compliance Checklist
- [ ] **Permitted Source Type:** Source is an approved API integration, permitted public RSS/JSON feed, or user-provided CSV dataset.
- [ ] **Terms of Service Verified:** Platform Terms of Service explicitly allow the configured collection/export method (`tos_verified = true`).
- [ ] **Robots Directives Respected:** Automated public feed endpoints respect `robots.txt` allow/disallow rules (`robots_compliant = true`).
- [ ] **Rate Limits & Auth Configured:** `rate_limit_rpm` and authentication headers/tokens are configured; no scraping or access-control bypass is used.
- [ ] **Copyright & Retention Policy:** `data_retention_days` and attribution/copyright notes are documented, and original source URLs remain attached.

## B. Sampling & Data Quality Checklist
- [ ] **Sample Size Disclosed:** Exact review count (`N`) and analyzed count are stated clearly (`N < 30` flagged as preliminary; `< 10` per competitor marked limited).
- [ ] **Date Range Explicit:** Collection window (`date_from` to `date_to`) is visible so weekly/monthly shifts are not confused with all-time aggregates.
- [ ] **Duplicate Removal Verified:** Duplicate `externalReviewId` entries and identical review payloads were deduplicated during import.
- [ ] **Platform Selection Bias Checked:** Distribution across sources (e.g., G2 vs. App Store vs. Trustpilot) is checked; >70% single-source share is flagged.
- [ ] **Self-Selection Bias Acknowledged:** Public reviews over-represent extreme positive/negative experiences compared to silent active users.

## C. Interpretation & PM Sharing Checklist
- [ ] **Verbatim Evidence Attached:** Every strength, complaint, and feature request links back to verbatim customer quotations and source URLs.
- [ ] **Quote Grounding Verified:** Automated AI extractions were verified against original review text (no ungrounded claims).
- [ ] **Observations Separated from Recommendations:** Factual counts/quotes are clearly separated from `AI-Generated Recommendations`.
- [ ] **Limitations & Unsupported Inferences Flagged:** Low-volume competitors, unanalyzed reviews, and non-generalizable trends are explicitly noted before sharing.
