import { useEffect, useRef, useState } from 'react';
import {
  NavLink,
  Outlet,
  Link,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  Bell,
  Bookmark,
  CalendarClock,
  Check,
  ClipboardList,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { api, type Notification } from '../lib/api';
import { relativeTime } from '../lib/format';
import { cn } from '../lib/cn';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { initials } from '../lib/format';

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/explore', label: 'Explore', icon: Compass },
  { to: '/app/saved', label: 'Saved', icon: Bookmark },
  { to: '/app/tracker', label: 'Applications', icon: ClipboardList },
  { to: '/app/deadlines', label: 'Deadlines', icon: CalendarClock },
  { to: '/app/import', label: 'Import', icon: Sparkles },
];

const SECONDARY = [
  { to: '/app/profile', label: 'Student profile', icon: UserRound },
  { to: '/app/settings', label: 'Settings', icon: SettingsIcon },
];

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/app" className="flex items-center gap-2.5" aria-label="OPENCALL home">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-500 text-[15px] font-bold text-white">
        O
      </span>
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight text-slate-100">
          OPENCALL
        </span>
      )}
    </Link>
  );
}

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  return (
    <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4" aria-label="Main">
      <div className="space-y-0.5">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                isActive
                  ? 'bg-white/[0.07] text-slate-100'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200',
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon
                  size={16}
                  className={isActive ? 'text-accent-300' : 'text-slate-500 group-hover:text-slate-400'}
                />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </div>

      <div className="space-y-0.5">
        <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
          Account
        </p>
        {SECONDARY.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                isActive
                  ? 'bg-white/[0.07] text-slate-100'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200',
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon
                  size={16}
                  className={isActive ? 'text-accent-300' : 'text-slate-500 group-hover:text-slate-400'}
                />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
        {user?.role === 'admin' && (
          <NavLink
            to="/app/admin"
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                isActive
                  ? 'bg-accent-500/10 text-accent-100'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200',
              )
            }
          >
            <ShieldCheck size={16} className="text-accent-400" />
            Admin console
          </NavLink>
        )}
      </div>
    </nav>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const toast = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.get<{ notifications: Notification[]; unread: number }>(
        '/api/notifications',
      );
      setItems(data.notifications);
      setUnread(data.unread);
    } catch (err) {
      toast.error('Could not load notifications', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const markRead = async (id: string) => {
    await api.patch(`/api/notifications/${id}/read`);
    setItems((current) =>
      current.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
    );
    setUnread((n) => Math.max(0, n - 1));
  };

  const openItem = async (item: Notification) => {
    if (!item.readAt) await markRead(item.id);
    setOpen(false);
    if (item.link) navigate(item.link);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="relative rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-slate-100"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
      >
        <Bell size={17} />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[9px] font-semibold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] animate-slide-in overflow-hidden rounded-xl border border-white/10 bg-ink-850 shadow-pop">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
            <p className="text-[13px] font-semibold text-slate-100">Notifications</p>
            {unread > 0 && (
              <button
                type="button"
                className="text-[11px] font-medium text-accent-300 hover:text-accent-200"
                onClick={async () => {
                  await api.post('/api/notifications/read-all');
                  setItems((current) => current.map((n) => ({ ...n, readAt: new Date().toISOString() })));
                  setUnread(0);
                }}
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {loading && items.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-slate-500">Loading…</p>
            )}
            {!loading && items.length === 0 && (
              <p className="px-4 py-8 text-center text-xs leading-relaxed text-slate-500">
                Nothing yet. Save opportunities or add them to your tracker to get deadline reminders.
              </p>
            )}
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void openItem(item)}
                className={cn(
                  'flex w-full items-start gap-2.5 border-b border-white/[0.05] px-4 py-3 text-left transition-colors last:border-0 hover:bg-white/[0.03]',
                  !item.readAt && 'bg-accent-500/[0.04]',
                )}
              >
                <span
                  className={cn(
                    'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                    item.readAt ? 'bg-transparent' : 'bg-accent-400',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-5 text-slate-200">
                    {item.title}
                  </span>
                  {item.body && (
                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{item.body}</span>
                  )}
                  <span className="mt-1 block text-[11px] text-slate-600">
                    {relativeTime(item.createdAt)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg p-1 pr-2 text-left transition-colors hover:bg-white/5"
        aria-label="Account menu"
        aria-expanded={open}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-500/20 text-[11px] font-semibold text-accent-200">
          {initials(user?.displayName ?? user?.email)}
        </span>
        <span className="hidden max-w-[9rem] truncate text-[13px] text-slate-300 sm:block">
          {user?.displayName ?? user?.email}
        </span>
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-56 animate-slide-in overflow-hidden rounded-xl border border-white/10 bg-ink-850 py-1 shadow-pop">
          <div className="border-b border-white/[0.07] px-3 py-2.5">
            <p className="truncate text-[13px] font-medium text-slate-200">
              {user?.displayName ?? 'Student'}
            </p>
            <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate('/app/profile');
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-300 hover:bg-white/5"
          >
            <UserRound size={14} className="text-slate-500" /> Profile
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate('/app/settings');
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-300 hover:bg-white/5"
          >
            <SettingsIcon size={14} className="text-slate-500" /> Settings
          </button>
          <button
            type="button"
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/');
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-300 hover:bg-white/5"
          >
            <LogOut size={14} className="text-slate-500" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const term = query.trim();
    navigate(term ? `/app/explore?q=${encodeURIComponent(term)}` : '/app/explore');
    setQuery('');
  };

  return (
    <div className="min-h-screen bg-ink-950">
      {/* Sidebar — desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col border-r border-white/[0.06] bg-ink-900/70 lg:flex">
        <div className="flex h-14 items-center border-b border-white/[0.06] px-4">
          <Logo />
        </div>
        <NavItems />
        <div className="border-t border-white/[0.06] p-3">
          <div className="rounded-lg border border-white/[0.06] bg-ink-850/60 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <Check size={12} className="text-success" /> Source-first by design
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Every fact keeps its original source. Unknown stays unknown.
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative flex h-full w-[264px] animate-slide-in flex-col border-r border-white/10 bg-ink-900">
            <div className="flex h-14 items-center justify-between border-b border-white/[0.06] px-4">
              <Logo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5"
                aria-label="Close navigation"
              >
                <X size={18} />
              </button>
            </div>
            <NavItems onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="lg:pl-[236px]">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-white/[0.06] bg-ink-950/85 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-slate-400 hover:bg-white/5 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu size={18} />
          </button>
          <div className="lg:hidden">
            <Logo compact />
          </div>

          <form onSubmit={submitSearch} className="ml-auto hidden w-full max-w-md sm:block" role="search">
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search opportunities, organisations, topics…"
                aria-label="Search opportunities"
                className="w-full rounded-lg border border-white/[0.08] bg-ink-850 py-2 pl-9 pr-14 text-[13px] text-slate-200
                  placeholder:text-slate-500 transition-colors hover:border-white/15 focus:border-accent-400/60
                  focus:outline-none focus:ring-2 focus:ring-accent-500/20"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center gap-1 text-[10px] text-slate-600 md:flex">
                <span className="kbd">Enter</span>
              </span>
            </div>
          </form>

          <div className="ml-auto flex items-center gap-1 sm:ml-0">
            <Link
              to="/app/explore"
              className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-slate-100 sm:hidden"
              aria-label="Search opportunities"
            >
              <Search size={17} />
            </Link>
            <NotificationBell />
            <div className="mx-1 h-5 w-px bg-white/[0.07]" />
            <UserMenu />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
          {user?.role === 'admin' && (
            <p className="mt-10 text-center text-[11px] text-slate-700">
              Signed in with administrator access
            </p>
          )}
        </main>
      </div>
    </div>
  );
}
