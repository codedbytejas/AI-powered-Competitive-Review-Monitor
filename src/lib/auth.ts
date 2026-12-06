import { useSyncExternalStore } from 'react'
import { supabase, isSupabaseConfigured } from './supabase'

export interface AuthUser {
  id: string
  email: string
  full_name?: string | null
  isDemo?: boolean
}

export interface AuthState {
  user: AuthUser | null
  loading: boolean
}

const DEMO_SESSION_KEY = 'reviewradar_demo_session_v1'
const listeners = new Set<() => void>()

let currentAuthState: AuthState = { user: null, loading: true }
let initialized = false

function broadcast(next: AuthState) {
  currentAuthState = next
  listeners.forEach((fn) => fn())
}

function readDemoUser(): AuthUser | null {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(DEMO_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthUser
    if (parsed && typeof parsed.id === 'string' && typeof parsed.email === 'string') {
      return { ...parsed, isDemo: true }
    }
    return null
  } catch {
    return null
  }
}

function writeDemoUser(user: AuthUser | null) {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return
  try {
    if (user) {
      window.localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify({ ...user, isDemo: true }))
    } else {
      window.localStorage.removeItem(DEMO_SESSION_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

async function resolveProfileName(
  userId: string,
  fallbackName?: string | null,
): Promise<string | null> {
  if (!isSupabaseConfigured) return fallbackName ?? null
  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle()
    return profile?.full_name ?? fallbackName ?? null
  } catch {
    return fallbackName ?? null
  }
}

function initAuthListener() {
  if (initialized) return
  initialized = true

  if (!isSupabaseConfigured) {
    let demo = readDemoUser()
    if (
      !demo &&
      typeof window !== 'undefined' &&
      typeof window.location?.search === 'string' &&
      new URLSearchParams(window.location.search).get('demo') === '1'
    ) {
      demo = {
        id: 'demo-user-1',
        email: 'demo@reviewradar.local',
        full_name: 'Demo Product Manager',
        isDemo: true,
      }
      writeDemoUser(demo)
    }
    broadcast({ user: demo, loading: false })
    return
  }

  interface SupabaseSessionLike {
    user?: {
      id: string
      email?: string
      user_metadata?: Record<string, unknown>
    }
  }

  let settled = false
  const authSafetyTimer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => {
          if (!settled && currentAuthState.loading) {
            broadcast({ user: null, loading: false })
          }
        }, 4000)
      : null

  const applySession = (session: SupabaseSessionLike | null) => {
    settled = true
    if (authSafetyTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(authSafetyTimer)
    }
    const authUser = session?.user
    if (!authUser) {
      broadcast({ user: null, loading: false })
      return
    }
    const metaName =
      typeof authUser.user_metadata?.full_name === 'string'
        ? authUser.user_metadata.full_name
        : null
    broadcast({
      user: { id: authUser.id, email: authUser.email ?? '', full_name: metaName },
      loading: false,
    })

    // Defer profile lookup out of the auth lock callback to avoid Supabase v2 getSession deadlock
    setTimeout(() => {
      void resolveProfileName(authUser.id, metaName).then((fullName) => {
        if (
          fullName &&
          currentAuthState.user?.id === authUser.id &&
          currentAuthState.user.full_name !== fullName
        ) {
          broadcast({
            user: { ...currentAuthState.user, full_name: fullName },
            loading: false,
          })
        }
      })
    }, 0)
  }

  supabase.auth.onAuthStateChange((_event: string, session: SupabaseSessionLike | null) => {
    applySession(session)
  })

  supabase.auth
    .getSession()
    .then(({ data: { session } }: { data: { session: SupabaseSessionLike | null } }) => {
      applySession(session)
    })
    .catch(() => {
      applySession(null)
    })
}

function subscribeAuth(listener: () => void): () => void {
  initAuthListener()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getAuthSnapshot(): AuthState {
  initAuthListener()
  return currentAuthState
}

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribeAuth, getAuthSnapshot, getAuthSnapshot)
}

export async function signUp(full_name: string, email: string, password: string) {
  if (!isSupabaseConfigured) {
    const demoUser: AuthUser = {
      id: 'demo-user-1',
      email: email.trim().toLowerCase(),
      full_name: full_name.trim() || 'Product Manager',
      isDemo: true,
    }
    writeDemoUser(demoUser)
    broadcast({ user: demoUser, loading: false })
    return { data: { user: demoUser, session: { user: demoUser } }, error: null }
  }
  return supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { full_name: full_name.trim() } },
  })
}

export async function signIn(email: string, password: string) {
  if (!isSupabaseConfigured) {
    const existing = readDemoUser()
    const demoUser: AuthUser = {
      id: 'demo-user-1',
      email: email.trim().toLowerCase(),
      full_name: existing?.full_name ?? 'Demo Product Manager',
      isDemo: true,
    }
    writeDemoUser(demoUser)
    broadcast({ user: demoUser, loading: false })
    return { data: { user: demoUser, session: { user: demoUser } }, error: null }
  }
  return supabase.auth.signInWithPassword({ email: email.trim(), password })
}

export async function signInDemoSandbox() {
  const demoUser: AuthUser = {
    id: 'demo-user-1',
    email: 'pm@reviewradar.local',
    full_name: 'Demo Product Manager',
    isDemo: true,
  }
  writeDemoUser(demoUser)
  broadcast({ user: demoUser, loading: false })
  return demoUser
}

export async function signOut() {
  if (!isSupabaseConfigured) {
    writeDemoUser(null)
    broadcast({ user: null, loading: false })
    return { error: null }
  }
  const res = await supabase.auth.signOut()
  broadcast({ user: null, loading: false })
  return res
}

export async function ensureProfile(user: AuthUser) {
  if (!user.id) return
  if (!isSupabaseConfigured || user.isDemo) {
    const nextUser: AuthUser = {
      ...user,
      full_name: user.full_name ?? currentAuthState.user?.full_name ?? null,
      isDemo: true,
    }
    writeDemoUser(nextUser)
    broadcast({ user: nextUser, loading: false })
    return
  }

  const { data: existing } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('id', user.id)
    .maybeSingle()

  if (!existing) {
    await supabase.from('profiles').insert({
      id: user.id,
      email: user.email,
      full_name: user.full_name ?? null,
    })
  } else {
    const nextName =
      user.full_name !== undefined && user.full_name !== null ? user.full_name : existing.full_name
    await supabase
      .from('profiles')
      .update({ email: user.email, full_name: nextName })
      .eq('id', user.id)
    if (currentAuthState.user?.id === user.id) {
      broadcast({
        user: { id: user.id, email: user.email, full_name: nextName },
        loading: false,
      })
    }
  }
}

export function _resetAuthForTests() {
  initialized = false
  currentAuthState = { user: null, loading: true }
  listeners.clear()
}
