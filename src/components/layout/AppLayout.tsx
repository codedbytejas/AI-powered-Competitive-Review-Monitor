import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Building2,
  MessageSquareText,
  BrainCircuit,
  Layers,
  GitCompareArrows,
  FileBarChart2,
  Settings,
  Upload,
  Globe,
  ClipboardCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  CalendarDays,
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from '@/components/ui/toast'
import { useAuth, signOut } from '@/lib/auth'
import { isSupabaseConfigured } from '@/lib/supabase'

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/competitors', label: 'Competitors', icon: Building2 },
  { to: '/reviews', label: 'Reviews', icon: MessageSquareText },
  { to: '/import', label: 'Review Collection', icon: Upload },
  { to: '/sources', label: 'Source Monitoring', icon: Globe },
  { to: '/intelligence', label: 'AI Intelligence', icon: BrainCircuit },
  { to: '/themes', label: 'Theme Explorer', icon: Layers },
  { to: '/comparison', label: 'Comparison', icon: GitCompareArrows },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/deliverables', label: 'Case Study', icon: ClipboardCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const ranges = ['Last 7 days', 'Last 30 days', 'Last 90 days', 'All time'] as const
export type GlobalDateRange = (typeof ranges)[number]

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [range, setRange] = useState<GlobalDateRange>(ranges[1])
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()

  const signOutSafe = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    navigate(`/reviews?q=${encodeURIComponent(trimmed)}`)
    setQuery('')
  }

  const sidebarContent = (isMobile: boolean) => (
    <>
      <div className="flex h-16 items-center justify-between gap-2.5 border-b border-line px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-lavender to-blue text-white">
            <BrainCircuit size={16} />
          </div>
          {(!collapsed || isMobile) && (
            <span className="truncate text-sm font-semibold">ReviewRadar AI</span>
          )}
        </div>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        )}
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => isMobile && setMobileOpen(false)}
            title={collapsed && !isMobile ? label : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors',
                isActive
                  ? 'bg-lavender-soft font-medium text-lavender'
                  : 'text-muted hover:bg-canvas hover:text-ink',
                collapsed && !isMobile && 'justify-center px-0',
              )
            }
          >
            <Icon size={17} className="shrink-0" />
            {(!collapsed || isMobile) && <span className="truncate">{label}</span>}
          </NavLink>
        ))}
      </nav>
      {!isMobile && (
        <div className="border-t border-line p-3">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted hover:bg-canvas hover:text-ink"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      )}
    </>
  )

  return (
    <div className="flex min-h-full">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200 md:flex print:hidden',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden print:hidden">
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-line bg-surface shadow-xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-canvas/90 px-3 backdrop-blur sm:gap-3 sm:px-6 print:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface text-muted hover:text-ink md:hidden"
            aria-label="Open navigation"
          >
            <Menu size={18} />
          </button>

          <form onSubmit={submitSearch} className="relative min-w-0 flex-1 max-w-md">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reviews…"
              aria-label="Search reviews"
              className="h-9 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm outline-none placeholder:text-muted focus:border-lavender focus:ring-2 focus:ring-lavender/20"
            />
          </form>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {!isSupabaseConfigured && (
              <span className="hidden lg:inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
                Local Sandbox
              </span>
            )}
            <label className="relative flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs sm:px-3 sm:text-sm">
              <CalendarDays size={15} className="hidden shrink-0 text-muted sm:block" />
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as GlobalDateRange)}
                aria-label="Global date range"
                className="cursor-pointer appearance-none bg-transparent pr-4 outline-none"
              >
                {ranges.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-2 text-muted sm:right-3"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                toast('No new source alerts. View Source Monitoring for collection status.', 'info')
              }
              className="hidden h-9 w-9 place-items-center rounded-xl border border-line bg-surface text-muted hover:text-ink sm:grid"
              aria-label="Notifications"
            >
              <Bell size={16} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex h-9 items-center gap-2 rounded-xl border border-line bg-surface pl-1 pr-2 text-sm hover:border-lavender/40 sm:pr-2.5"
                aria-expanded={menuOpen}
              >
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-lavender to-blue text-xs font-semibold text-white">
                  {user?.email?.slice(0, 2).toUpperCase() ?? 'U'}
                </span>
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {user?.full_name ?? user?.email?.split('@')[0] ?? 'You'}
                </span>
                <ChevronDown size={14} className="text-muted" />
              </button>
              {menuOpen && (
                <div
                  className="absolute right-0 mt-2 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-lg"
                  onMouseLeave={() => setMenuOpen(false)}
                >
                  <div className="px-3 py-2">
                    <div className="truncate text-sm font-medium">
                      {user?.full_name ?? user?.email?.split('@')[0] ?? 'You'}
                    </div>
                    <div className="truncate text-xs text-muted">{user?.email}</div>
                  </div>
                  <div className="my-1 h-px bg-line" />
                  <NavLink
                    key="profile"
                    to="/settings"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-lg px-3 py-2 text-sm hover:bg-canvas"
                  >
                    Profile & Settings
                  </NavLink>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      signOutSafe()
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-neg hover:bg-rose-50"
                  >
                    <LogOut size={14} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          key={location.pathname}
          className="flex-1 p-4 sm:p-6 print:p-0 animate-[fadeIn_200ms_ease-out]"
        >
          <Outlet context={{ range }} />
        </main>
      </div>
    </div>
  )
}
