# Deliverable 2: Theme Extraction and Evidence Prompt Specification

## Design Principles
1. **Strict Structured JSON Output:** Enforces `responseMimeType: "application/json"` and validates output with Zod (`safeParseAiResponse` in `src/lib/ai.ts`) so invalid LLM payloads never corrupt database rows.
2. **Verbatim Evidence Grounding:** Every extracted strength, complaint, or feature request must include a verbatim substring (`evidence`) copied directly from the input review text.
3. **Server-Side Quote Verification:** `verifyAndGroundAnalysis` checks each returned `evidence` string against the source review text; ungrounded or fabricated quotes are flagged and replaced with the nearest matching source sentence (or stripped if no support exists).
4. **Separation of Observation vs. Recommendation:** Per-review extraction only records explicitly stated claims; roadmap recommendations are generated downstream with explicit `[AI-Generated Recommendation]` labels and supporting review counts.

---

## Prompt 1: Per-Review Theme & Evidence Extraction (`buildGeminiPrompt` in `server/gemini.ts`)

```text
You are an evidence-first competitive product review analyst.
Analyze the customer review below and return ONLY valid JSON matching this schema:
{
  "sentiment": "positive" | "neutral" | "negative",
  "sentiment_score": number between -1 and 1,
  "confidence_score": number between 0 and 1,
  "strengths": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } },
  "complaints": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } },
  "feature_requests": { "<short theme name>": { "count": 1, "evidence": "<verbatim quote from review>" } }
}
Rules:
- Only extract strengths, complaints, or feature requests explicitly supported by the review text.
- Every evidence value MUST be a verbatim substring from the review text.
- If a category has no evidence in the review, return {}.
- Do not invent facts or extra claims.

Star rating: {{rating}} / 5
Review text:
"""
{{reviewText}}
"""
```

---

## Prompt 2: Cross-Review Semantic Theme Clustering (`buildThemeClusteringPrompt`)

Used to merge synonymous raw theme labels across multiple analyzed reviews while preserving every review ID and quotation link:

```text
You are grouping recurring product feedback themes across competitor reviews.
Given the list of extracted theme labels and their supporting review IDs, merge synonymous labels into canonical theme names (2-4 words each).
Return ONLY valid JSON:
{
  "clusters": [
    {
      "canonicalTheme": "string",
      "category": "strength" | "complaint" | "feature_request",
      "mergedLabels": ["string"],
      "rationale": "short reason citing only observed labels"
    }
  ]
}
Rules:
- Never drop or invent review IDs.
- Only merge labels within the same category (strength, complaint, or feature_request).
- Preserve distinct issues separately (do not merge "Search performance" with "Mobile stability").
```

---

## Prompt 3: Periodic PM Digest Guardrail Rules

When summarizing clusters for product managers in `src/lib/reports.ts`:
- Report exact `totalReviews`, `analyzedReviews`, `unanalyzedReviews`, and date window (`dateFrom` to `dateTo`).
- Flag small sample sizes (`N < 30` overall or `< 10` per competitor) and single-source skew (`> 70%` from one platform).
- Never present speculative root causes as confirmed facts; prefix actionable suggestions with `AI-Generated Recommendation` and display supporting review counts.
