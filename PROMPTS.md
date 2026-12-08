# ReviewRadar AI — Build Prompts

A nine-prompt sequence for building ReviewRadar AI, in order: user interface,
Supabase backend, AI engine, theme intelligence, competitor comparison,
CSV/source collection, reports, a full application audit, and finally GitHub
and portfolio preparation.

Prompt text is preserved below; headings, lists, and spacing have been
standardized for readability.

1. Build the complete application UI
2. Connect Supabase and build the backend
3. Implement the AI engine
4. Build Theme Intelligence
5. Build competitor comparison
6. CSV import and approved-source collection
7. Reports and PDF export
8. Full application audit
9. GitHub and portfolio preparation

---

## Prompt 1 — Build the complete application UI

Act as a senior SaaS product designer and frontend architect.

Build a premium SaaS application called ReviewRadar AI.

### PRODUCT

ReviewRadar AI is an AI-powered competitor review monitoring platform that helps product managers understand customer feedback across competing products.

### DESIGN DIRECTION

- Premium B2B SaaS interface.
- White and warm off-white background.
- Subtle lavender and blue accents.
- Clean typography using Geist.
- Professional sidebar navigation.
- Consistent spacing and rounded cards.
- High-quality charts and tables.
- Fully responsive.
- Avoid generic AI-generated website designs.
- Use realistic but clearly labelled demo data.

### APPLICATION STRUCTURE

1. **Dashboard**
  - Total reviews analyzed
  - Competitors monitored
  - Positive, negative and neutral sentiment
  - Most common complaints
  - Trending feature requests
  - Recent analysis activity
  - Review sentiment trend chart
  - Competitor comparison chart

2. **Competitors**
  - Competitor listing
  - Add competitor
  - Edit and delete competitor
  - Competitor detail page
  - Review statistics

3. **Reviews**
  - Review listing table
  - Search and filtering
  - Rating and sentiment filters
  - Competitor filters
  - Source links
  - Review detail view

4. **AI Intelligence**
  - Strength extraction
  - Complaint extraction
  - Feature request extraction
  - Sentiment analysis
  - Recurring theme detection
  - Confidence indicators
  - Supporting review evidence

5. **Theme Explorer**
  - Group similar customer feedback
  - Theme frequency
  - Positive and negative sentiment
  - Supporting quotations
  - Competitor association

6. **Competitor Comparison**
  - Compare products
  - Compare sentiment
  - Compare customer complaints
  - Compare feature requests
  - Date filters

7. **Reports**
  - Weekly reports
  - Monthly reports
  - Key findings
  - Evidence and limitations
  - Export PDF

8. **Settings**
  - User profile
  - API integration status
  - Account settings

### DESIGN DETAILS

Create a professional dashboard with:
- Fixed collapsible sidebar.
- Top navigation with global search.
- Date range selector.
- User profile dropdown.
- Reusable cards.
- Interactive charts.
- Skeleton loading states.
- Empty states.
- Error states.
- Toast notifications.

### TECHNICAL

- React
- TypeScript
- Vite
- Tailwind CSS
- shadcn/ui
- Recharts
- Lucide icons

### IMPORTANT

Build actual navigable pages and reusable components.
Do not build a single landing page pretending to be an application.
Do not leave dead buttons.
Use mock data only for this initial UI stage.
Keep the architecture modular so Supabase can be connected later.

Start implementing the application now.

> **Expected outcome:** A fully navigable application interface with all major screens. At this stage, it is okay if the data is mock data.

## Prompt 2 — Connect Supabase and build the backend

> **Before starting:** First, create a Supabase project and connect it to Lovable through its Supabase integration, then open the Supabase dashboard for the project.

Now implement the real backend for ReviewRadar AI.

Connect the existing frontend to Supabase.

Do not redesign the existing UI unless required.

### DATABASE REQUIREMENTS

Create the following PostgreSQL tables:

1. **profiles**
  - id
  - full_name
  - email
  - created_at

2. **competitors**
  - id (UUID)
  - user_id
  - name
  - product_name
  - website_url
  - description
  - created_at
  - updated_at

3. **review_sources**
  - id
  - competitor_id
  - source_name
  - source_url
  - source_type
  - access_method
  - permission_status
  - created_at

4. **reviews**
  - id
  - competitor_id
  - source_id
  - external_review_id
  - reviewer_label
  - review_text
  - rating
  - review_date
  - collected_at
  - source_url
  - created_at

5. **ai_analyses**
  - id
  - review_id
  - sentiment
  - sentiment_score
  - confidence_score
  - strengths (JSONB)
  - complaints (JSONB)
  - feature_requests (JSONB)
  - model_name
  - analyzed_at

6. **themes**
  - id
  - user_id
  - competitor_id
  - theme_name
  - description
  - category
  - created_at

7. **review_themes**
  - id
  - review_id
  - theme_id
  - relevance_score

8. **reports**
  - id
  - user_id
  - title
  - report_type
  - date_from
  - date_to
  - report_content (JSONB)
  - created_at

### BACKEND REQUIREMENTS

- Implement Supabase authentication.
- Email/password registration and login.
- Protected application routes.
- User-specific data access.
- Create, read, update and delete competitors.
- Create, read, update and delete review sources.
- Import and manage reviews.
- Store AI analysis results.
- Store generated reports.
- Implement proper foreign keys and indexes.
- Use UUID primary keys.
- Add created_at and updated_at where appropriate.
- Enable Row Level Security on all user-owned tables.
- Write restrictive RLS policies.
- Ensure users cannot access other users' information.
- Use database migrations rather than undocumented manual changes.

### IMPORTANT

Never expose service-role credentials in frontend code.
Do not store API secrets in localStorage.
Use Supabase Edge Functions for privileged operations.
Do not replace real database functionality with mock responses.

After implementation, verify every CRUD operation and authentication flow.

## Prompt 3 — Implement the AI engine

This is the most important part of the project. It is what differentiates ReviewRadar AI from an ordinary dashboard.

Implement the AI intelligence engine for ReviewRadar AI.

Use the Gemini API through a secure Supabase Edge Function.

### CORE FUNCTION

When a user selects reviews and clicks "Analyze Reviews", process the review content and generate structured insights.

### AI MUST EXTRACT

1. **Sentiment**
  - Positive
  - Negative
  - Neutral
  - Sentiment confidence score

2. **Product Strengths**
  - Identify positive product characteristics.
  - Explain what customers appreciate.
  - Include supporting review evidence.

3. **Customer Complaints**
  - Identify recurring customer problems.
  - Categorize complaints.
  - Estimate severity based on the review content.
  - Include supporting evidence.

4. **Feature Requests**
  - Detect explicit customer feature requests.
  - Extract the requested functionality.
  - Categorize requests.

5. **Theme Detection**
  - Group similar reviews into recurring themes.
  - Detect repeated problems across reviews.
  - Identify themes that are increasing or decreasing over time.

6. **Evidence**
  - Preserve original review quotations.
  - Link each insight to its review ID.
  - Preserve source URLs.
  - Never invent customer quotations.

### AI OUTPUT

Return structured JSON with:
- sentiment
- sentiment_confidence
- strengths
- complaints
- feature_requests
- themes
- evidence_review_ids
- summary
- limitations

### IMPLEMENTATION RULES

- Validate AI output using Zod.
- Handle invalid JSON responses.
- Handle API errors and rate limits.
- Store analysis results in Supabase.
- Do not send unnecessary personal information to the AI provider.
- Do not expose API keys to the browser.
- Support batch processing.
- Avoid duplicate analysis unless explicitly requested.
- Display loading and error states.

### RELIABILITY

- Never create evidence that does not exist.
- Every extracted insight must reference an actual review.
- Distinguish explicit customer requests from inferred opportunities.
- Do not claim statistical significance from small samples.
- Flag insufficient evidence.
- Clearly identify AI-generated interpretations.

Build the complete working AI analysis workflow.

## Prompt 4 — Build Theme Intelligence

Implement the Theme Intelligence module.

### OBJECTIVE

Help product managers identify recurring customer feedback patterns across competitor products.

### FEATURES

1. Automatically group semantically similar reviews.
2. Identify recurring themes.
3. Display theme frequency.
4. Display sentiment distribution per theme.
5. Display affected competitors.
6. Display supporting quotations.
7. Provide links to original reviews.
8. Show theme changes across selected time periods.

### EXAMPLE THEMES

- Poor customer support
- Expensive subscription
- Difficult onboarding
- Missing integrations
- Slow application performance
- Excellent user experience

Create an interactive Theme Explorer.

Each theme should display:
- Theme title
- Description
- Number of supporting reviews
- Positive/negative/neutral distribution
- Related competitors
- Supporting evidence
- First observed and latest observed dates

Allow users to filter themes by competitor, sentiment and date range.

### IMPORTANT

Do not group unrelated feedback just to increase theme counts.
Use evidence-based grouping.
Clearly distinguish AI-generated themes from manually created themes.

## Prompt 5 — Build competitor comparison

Implement the Competitor Comparison module.

Allow users to compare multiple competitor products.

### COMPARISON METRICS

- Total reviews
- Average review rating
- Sentiment distribution
- Most common positive themes
- Most common complaints
- Most requested features
- Customer satisfaction trends
- Changes across time periods

### VISUALIZATION

Use Recharts to create:
- Sentiment comparison bar chart.
- Review volume line chart.
- Theme frequency chart.
- Competitor comparison table.

### FILTERS

- Competitor selection.
- Date range.
- Sentiment.
- Theme category.

Every metric must be calculated from actual stored review records.

Clearly display sample sizes for each competitor.

If a competitor has insufficient review data, display a warning instead of making misleading comparisons.

Make the comparison interface interactive and responsive.

## Prompt 6 — CSV import and approved-source collection

Implement the review collection module.

### CSV IMPORT

Allow users to upload CSV files containing:

- Competitor name
- Product name
- Review text
- Rating
- Review date
- Source name
- Source URL
- External review ID

### REQUIREMENTS

- Validate CSV columns.
- Preview records before importing.
- Detect duplicate reviews.
- Validate ratings and dates.
- Show successful and failed import counts.
- Allow users to download an import error report.

### SOURCE MONITORING

Create a source management system for permitted review sources.

Support:
- Approved API integrations.
- User-provided datasets.
- Permitted public review feeds.
- Manual CSV imports.

Add a scheduled collection configuration where the source explicitly permits automated access.

Respect:
- Terms of service.
- Robots directives where applicable.
- API rate limits.
- Authentication requirements.
- Copyright and data retention restrictions.

Do not bypass access restrictions or scrape websites without authorization.

Display source permission status and last successful collection date.

For the initial version, prioritize CSV import and a working sample dataset before external API integrations.

## Prompt 7 — Reports and PDF export

Build the Reports module for ReviewRadar AI.

Generate evidence-backed competitor feedback reports.

### REPORT TYPES

1. Weekly competitor feedback digest.
2. Monthly competitor intelligence report.
3. Custom date-range report.

### REPORT STRUCTURE

- Executive summary.
- Competitors monitored.
- Number of reviews analyzed.
- Overall sentiment distribution.
- Major product strengths.
- Major customer complaints.
- Emerging feature requests.
- Recurring customer themes.
- Competitor comparison.
- Supporting review quotations.
- Original source links.
- Sample size and collection period.
- Data limitations and potential biases.
- Suggested areas for product manager investigation.

### FUNCTIONALITY

- Generate reports from actual database records.
- Save generated reports in Supabase.
- Allow report preview.
- Export as PDF.
- Allow date filtering.
- Display report generation date.
- Clearly label AI-generated recommendations.
- Never present unsupported inferences as facts.

Create a professional report layout suitable for sharing with product managers.

---

## Final quality and testing prompts

*Do not skip these. A beautiful dashboard with broken functionality is not a strong portfolio project.*

## Prompt 8 — Full application audit

Act as a senior QA engineer and full-stack application reviewer.

Perform a complete audit of ReviewRadar AI.

### TEST THE FOLLOWING

1. **Authentication**
  - Registration
  - Login
  - Logout
  - Protected routes
  - Session persistence

2. **Database**
  - Competitor CRUD
  - Review CRUD
  - Source management
  - AI analysis persistence
  - Report persistence
  - Row Level Security

3. **AI**
  - Sentiment accuracy on test cases
  - Strength extraction
  - Complaint extraction
  - Feature request extraction
  - Theme grouping
  - Evidence traceability
  - Invalid AI response handling

4. **CSV**
  - Valid uploads
  - Invalid formats
  - Duplicate detection
  - Missing values
  - Large files

5. **Dashboard**
  - Accurate database calculations
  - Date filters
  - Competitor filters
  - Empty states
  - Loading states

6. **Reports**
  - Correct date ranges
  - Correct review counts
  - Evidence references
  - PDF generation

7. **Security**
  - No exposed API keys
  - No unauthorized database access
  - No insecure frontend operations
  - Proper input validation

8. **Responsive design**
  - Desktop
  - Tablet
  - Mobile

### IMPORTANT

Do not simply report problems.

Fix the problems you identify, verify the fixes and provide a summary of:
- Issues discovered
- Changes implemented
- Tests passed
- Tests requiring manual verification

Never claim a test passed unless it was actually executed.

## Prompt 9 — GitHub and portfolio preparation

Prepare ReviewRadar AI for a professional GitHub portfolio release.

### PROJECT NAME

ReviewRadar AI

Create:

1. Professional README.md
2. Project overview.
3. Problem statement.
4. Features.
5. Technology stack.
6. System architecture.
7. Database schema documentation.
8. AI processing workflow.
9. Installation instructions.
10. Environment variable documentation.
11. Supabase setup instructions.
12. API integration instructions.
13. Screenshots section.
14. Deployment instructions.
15. Known limitations.
16. Future improvements.
17. Contribution guidelines.
18. License section.

Also:

- Add a professional .gitignore.
- Add .env.example without actual secrets.
- Remove unused dependencies.
- Remove unnecessary console logs.
- Check TypeScript errors.
- Ensure production build succeeds.
- Add meaningful error handling.
- Add a basic test suite.
- Add GitHub Actions CI for linting, type checking and build verification.

Write the README in a professional engineering style.

Do not claim integrations or features that are not implemented.
