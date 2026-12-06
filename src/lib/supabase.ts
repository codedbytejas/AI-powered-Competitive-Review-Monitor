import { createBrowserClient } from '@supabase/ssr'

const env: Record<string, string | undefined> =
  typeof import.meta !== 'undefined' &&
  (import.meta as { env?: Record<string, string | undefined> }).env
    ? ((import.meta as { env?: Record<string, string | undefined> }).env as Record<
        string,
        string | undefined
      >)
    : {}

const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? '').trim()
const SUPABASE_ANON_KEY = (env.VITE_SUPABASE_ANON_KEY ?? '').trim()

const PLACEHOLDER_URLS = new Set(['https://your-project.supabase.co', ''])
const PLACEHOLDER_KEYS = new Set(['your-anon-key', ''])

export const isSupabaseConfigured =
  !PLACEHOLDER_URLS.has(SUPABASE_URL) &&
  !PLACEHOLDER_KEYS.has(SUPABASE_ANON_KEY) &&
  /^https?:\/\//i.test(SUPABASE_URL)

export const supabase = createBrowserClient(
  isSupabaseConfigured ? SUPABASE_URL : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? SUPABASE_ANON_KEY : 'placeholder-anon-key',
)
