import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { isSupabaseConfigured } from '@/lib/supabase'
import { signUp, signIn, signInDemoSandbox, ensureProfile } from '@/lib/auth'
import { Card } from '@/components/ui/card'
import { toast } from '@/components/ui/toast'
import { LogIn, User, AlertCircle, Sparkles } from 'lucide-react'

export function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [redirectToApp, setRedirectToApp] = useState(false)
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setConfirmationMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password.trim()) {
      toast('Email and password are required.', 'error')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast('Please enter a valid email address.', 'error')
      return
    }
    if (mode === 'register' && !fullName.trim()) {
      toast('Full name is required for new accounts.', 'error')
      return
    }
    if (password.length < 6) {
      toast('Password must be at least 6 characters.', 'error')
      return
    }

    setLoading(true)
    try {
      if (mode === 'register') {
        const { data, error } = await signUp(fullName.trim(), trimmedEmail, password)
        if (error) throw error
        if (data?.session && data?.user) {
          await ensureProfile({
            id: data.user.id,
            email: trimmedEmail,
            full_name: fullName.trim(),
          })
          toast('Account created and signed in.', 'success')
          setRedirectToApp(true)
        } else {
          setConfirmationMessage(
            'Check your email for a confirmation link to finish signing up, then sign in.',
          )
          toast('Check your email for a confirmation link.', 'success')
          setMode('login')
        }
      } else {
        const { data, error } = await signIn(trimmedEmail, password)
        if (error) throw error
        const userId = data?.user?.id ?? ''
        if (userId) {
          await ensureProfile({
            id: userId,
            email: trimmedEmail,
          })
        }
        toast('Signed in.', 'success')
        setRedirectToApp(true)
      }
    } catch (err: unknown) {
      const rawMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' &&
              err !== null &&
              'message' in err &&
              typeof (err as { message?: unknown }).message === 'string'
            ? (err as { message: string }).message
            : 'Authentication failed.'
      if (/rate limit/i.test(rawMsg)) {
        setConfirmationMessage(
          'Supabase built-in email rate limit reached. In Supabase Dashboard → Authentication → Providers → Email, turn off "Confirm email" for dev/testing, or add an auto-confirmed user under Authentication → Users.',
        )
      }
      toast(rawMsg, 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleDemoLogin = async () => {
    setLoading(true)
    try {
      await signInDemoSandbox()
      toast('Entered local sandbox workspace.', 'success')
      setRedirectToApp(true)
    } finally {
      setLoading(false)
    }
  }

  if (redirectToApp) {
    return <Navigate to="/" replace />
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4 sm:p-6">
      <Card className="w-full max-w-md p-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">ReviewRadar AI</h1>
            <p className="text-xs text-muted">Competitive Review Intelligence</p>
          </div>
          <span className="rounded-full bg-lavender-soft px-2.5 py-1 text-xs font-medium text-lavender">
            {mode === 'login' ? 'Sign in' : 'Register'}
          </span>
        </div>

        {!isSupabaseConfigured && (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertCircle size={15} className="mt-0.5 shrink-0 text-amber-700" />
              <div className="space-y-1.5">
                <p className="font-medium">Supabase environment variables not configured</p>
                <p className="text-amber-800">
                  Set <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_URL</code> and{' '}
                  <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_ANON_KEY</code> in{' '}
                  <code className="rounded bg-amber-100 px-1">.env</code> for live persistence, or
                  explore with the local sandbox workspace below.
                </p>
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={loading}
                  className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-900 px-3 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60"
                >
                  <Sparkles size={13} />
                  Open Local Sandbox Workspace
                </button>
              </div>
            </div>
          </div>
        )}

        {confirmationMessage && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {confirmationMessage}
          </div>
        )}

        <div className="mb-5 flex items-center gap-2 text-sm text-muted">
          {mode === 'login' ? 'Sign in to your account' : 'Create a new account'}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <label htmlFor="auth-fullname" className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Full name</span>
              <input
                id="auth-fullname"
                name="fullName"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender focus:ring-2 focus:ring-lavender/20"
                placeholder="Alex Rivera"
                required
              />
            </label>
          )}
          <label htmlFor="auth-email" className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Email</span>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender focus:ring-2 focus:ring-lavender/20"
              placeholder="you@company.com"
              required
            />
          </label>
          <label htmlFor="auth-password" className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Password</span>
            <input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-lavender focus:ring-2 focus:ring-lavender/20"
              placeholder="At least 6 characters"
              required
              minLength={6}
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink/85 disabled:opacity-60"
          >
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login')
              setConfirmationMessage(null)
            }}
            className="text-sm text-lavender hover:underline"
          >
            {mode === 'login' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
          </button>
        </div>

        <div className="mt-4 flex justify-center gap-5 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <LogIn size={12} /> Protected sessions
          </span>
          <span className="flex items-center gap-1.5">
            <User size={12} /> RLS isolated
          </span>
        </div>
      </Card>
    </div>
  )
}
