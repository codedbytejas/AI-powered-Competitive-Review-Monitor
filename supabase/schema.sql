-- ReviewRadar AI — Complete Supabase PostgreSQL Schema & Row Level Security
-- Run in Supabase SQL Editor to provision all tables and RLS policies.

create extension if not exists pgcrypto;

-- 1. Profiles
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table profiles enable row level security;
drop policy if exists "profiles_select_own" on profiles;
create policy "profiles_select_own" on profiles for select using (auth.uid() = id);
drop policy if exists "profiles_insert_own" on profiles;
create policy "profiles_insert_own" on profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on profiles;
create policy "profiles_update_own" on profiles for update using (auth.uid() = id);

-- 2. Competitors
create table if not exists competitors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  product_name text,
  website_url text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table competitors enable row level security;
drop policy if exists "competitors_own_all" on competitors;
create policy "competitors_own_all" on competitors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3. Review Sources (per competitor)
create table if not exists review_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  competitor_id uuid not null references competitors(id) on delete cascade,
  source_name text not null,
  source_url text,
  source_type text,
  access_method text,
  permission_status text default 'user_provided',
  created_at timestamptz not null default now()
);
alter table review_sources enable row level security;
drop policy if exists "review_sources_own_all" on review_sources;
create policy "review_sources_own_all" on review_sources
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 4. Reviews
create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  competitor_id uuid not null references competitors(id) on delete cascade,
  source_id uuid references review_sources(id) on delete set null,
  external_review_id text,
  reviewer_label text,
  review_text text,
  rating numeric(3,1) check (rating is null or (rating >= 1 and rating <= 5)),
  review_date date,
  collected_at timestamptz not null default now(),
  source_url text,
  created_at timestamptz not null default now()
);
create unique index if not exists reviews_user_external_id_uidx
  on reviews (user_id, competitor_id, external_review_id)
  where external_review_id is not null;
alter table reviews enable row level security;
drop policy if exists "reviews_own_all" on reviews;
create policy "reviews_own_all" on reviews
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 5. AI Analyses
create table if not exists ai_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  review_id uuid not null unique references reviews(id) on delete cascade,
  sentiment text check (sentiment in ('positive', 'neutral', 'negative')),
  sentiment_score numeric(4,3),
  confidence_score numeric(4,3),
  strengths jsonb,
  complaints jsonb,
  feature_requests jsonb,
  model_name text,
  analyzed_at timestamptz not null default now()
);
alter table ai_analyses enable row level security;
drop policy if exists "ai_analyses_own_all" on ai_analyses;
create policy "ai_analyses_own_all" on ai_analyses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 6. Themes & Review-Theme Linkages
create table if not exists themes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  competitor_id uuid references competitors(id) on delete cascade,
  theme_name text not null,
  description text,
  category text check (category in ('strength', 'complaint', 'feature_request')),
  origin text default 'ai',
  sentiment_score numeric(4,3),
  created_at timestamptz not null default now()
);
alter table themes enable row level security;
drop policy if exists "themes_own_all" on themes;
create policy "themes_own_all" on themes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists review_themes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  review_id uuid not null references reviews(id) on delete cascade,
  theme_id uuid not null references themes(id) on delete cascade,
  relevance_score numeric(4,3) not null default 0.5,
  created_at timestamptz not null default now()
);
alter table review_themes enable row level security;
drop policy if exists "review_themes_own_all" on review_themes;
create policy "review_themes_own_all" on review_themes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 7. Theme Clusters & History
create table if not exists theme_clusters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  competitor_id uuid references competitors(id) on delete cascade,
  theme_name text not null,
  description text,
  category text,
  origin text default 'ai',
  sentiment_score numeric(4,3),
  frequency integer not null default 0,
  first_observed_at timestamptz not null default now(),
  latest_observed_at timestamptz not null default now(),
  sentiment_breakdown jsonb,
  quotes jsonb,
  created_at timestamptz not null default now()
);
alter table theme_clusters enable row level security;
drop policy if exists "theme_clusters_own_all" on theme_clusters;
create policy "theme_clusters_own_all" on theme_clusters
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists theme_cluster_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  theme_cluster_id uuid not null references theme_clusters(id) on delete cascade,
  period text not null,
  frequency integer not null default 0,
  sentiment_score numeric(4,3),
  sentiment_breakdown jsonb,
  recorded_at timestamptz not null default now()
);
alter table theme_cluster_history enable row level security;
drop policy if exists "theme_cluster_history_own_all" on theme_cluster_history;
create policy "theme_cluster_history_own_all" on theme_cluster_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 8. Import Runs & Errors
create table if not exists import_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_label text not null,
  source_type text not null,
  import_type text not null default 'csv',
  file_name text,
  total_rows bigint not null default 0,
  success_count bigint not null default 0,
  failure_count bigint not null default 0,
  duplicate_count bigint not null default 0,
  status text not null default 'processing',
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table import_runs enable row level security;
drop policy if exists "import_runs_own_all" on import_runs;
create policy "import_runs_own_all" on import_runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists import_run_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  import_run_id uuid not null references import_runs(id) on delete cascade,
  row_index bigint not null,
  row_values jsonb,
  error_code text not null,
  error_message text not null,
  reviewed boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table import_run_errors enable row level security;
drop policy if exists "import_run_errors_own_all" on import_run_errors;
create policy "import_run_errors_own_all" on import_run_errors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 9. Permitted Sources Monitoring
create table if not exists sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_name text not null,
  source_type text not null,
  source_url text,
  access_method text,
  permission_status text not null default 'pending',
  permission_notes text,
  tos_verified boolean not null default false,
  robots_compliant boolean not null default false,
  rate_limit_rpm integer,
  auth_requirement text,
  copyright_notes text,
  last_successful_collection_at timestamptz,
  last_collection_status text,
  last_collection_error text,
  scheduled_collection_enabled boolean not null default false,
  scheduled_collection_cron text,
  data_retention_days bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table sources enable row level security;
drop policy if exists "sources_own_all" on sources;
create policy "sources_own_all" on sources
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 10. Evidence-backed Reports
create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  report_type text,
  date_from date,
  date_to date,
  report_content jsonb,
  created_at timestamptz not null default now()
);
alter table reports enable row level security;
drop policy if exists "reports_own_all" on reports;
create policy "reports_own_all" on reports
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 11. Table & Schema Grants for Supabase authenticated role (RLS still enforces per-user rows)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table
  profiles,
  competitors,
  review_sources,
  reviews,
  ai_analyses,
  themes,
  review_themes,
  theme_clusters,
  theme_cluster_history,
  import_runs,
  import_run_errors,
  sources,
  reports
to authenticated;
grant usage, select on all sequences in schema public to authenticated;
notify pgrst, 'reload schema';
