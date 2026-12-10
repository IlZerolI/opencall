import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react';
import { api, errorMessage, type ApplicationEntry, type OpportunityListItem } from '../lib/api';
import { CATEGORY_LABELS, formatDate, daysUntil } from '../lib/format';
import { cn } from '../lib/cn';
import { useAuth } from '../context/AuthContext';
import { Badge, Button, EmptyState, ErrorState, Skeleton } from '../components/ui';

interface DeadlineEntry {
  key: string;
  title: string;
  slug: string;
  deadline: string;
  source: 'saved' | 'tracker' | 'catalogue';
  category?: string;
  organization?: string;
  status?: string;
}

interface SavedResponse {
  id: string;
  slug: string;
  title: string;
  organizationName: string;
  category: string;
  applicationDeadline: string | null;
}

function isoDay(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}`;
}

function monthLabel(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function buildMonthGrid(month: Date): (Date | null)[] {
  const first = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1));
  const startOffset = (first.getUTCDay() + 6) % 7; // Monday-first
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  const daysInMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), day)));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export default function Deadlines() {
  const { reminders } = useAuth();
  const [entries, setEntries] = useState<DeadlineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [saved, applications, catalogue] = await Promise.all([
        api.list<SavedResponse>('/api/saved?sort=deadline'),
        api.list<ApplicationEntry>('/api/applications'),
        api.list<OpportunityListItem>(
          '/api/opportunities?sort=deadline_asc&pageSize=40&closingSoon=true&includeSamples=true',
        ),
      ]);

      const merged: DeadlineEntry[] = [];
      for (const item of saved.data) {
        if (!item.applicationDeadline) continue;
        merged.push({
          key: `saved-${item.id}`,
          title: item.title,
          slug: item.slug,
          deadline: item.applicationDeadline,
          source: 'saved',
          category: item.category,
          organization: item.organizationName,
        });
      }
      for (const item of applications.data) {
        const deadline = item.personalDeadline ?? item.opportunity.applicationDeadline;
        if (!deadline) continue;
        merged.push({
          key: `tracker-${item.id}`,
          title: item.opportunity.title,
          slug: item.opportunity.slug,
          deadline,
          source: 'tracker',
          category: item.opportunity.category,
          organization: item.opportunity.organizationName,
          status: item.status,
        });
      }
      for (const item of catalogue.data) {
        if (!item.applicationDeadline) continue;
        if (merged.some((entry) => entry.slug === item.slug)) continue;
        merged.push({
          key: `catalogue-${item.id}`,
          title: item.title,
          slug: item.slug,
          deadline: item.applicationDeadline,
          source: 'catalogue',
          category: item.category,
          organization: item.organizationName,
        });
      }
      merged.sort((a, b) => a.deadline.localeCompare(b.deadline));
      setEntries(merged);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const byDay = useMemo(() => {
    const map = new Map<string, DeadlineEntry[]>();
    for (const entry of entries) {
      const key = entry.deadline.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return map;
  }, [entries]);

  const overdue = entries.filter((entry) => (daysUntil(entry.deadline) ?? 0) < 0);
  const upcoming = entries.filter((entry) => {
    const days = daysUntil(entry.deadline);
    return days !== null && days >= 0 && days <= 30;
  });
  const later = entries.filter((entry) => (daysUntil(entry.deadline) ?? 0) > 30);

  const grid = buildMonthGrid(month);
  const todayIso = isoDay(new Date());
  const selectedEntries = selectedDay ? (byDay.get(selectedDay) ?? []) : [];

  const sourceBadge = (source: DeadlineEntry['source']) =>
    source === 'tracker' ? (
      <Badge tone="accent">Tracker</Badge>
    ) : source === 'saved' ? (
      <Badge tone="info">Saved</Badge>
    ) : (
      <Badge>Catalogue</Badge>
    );

  const renderGroup = (title: string, list: DeadlineEntry[], tone?: string) => {
    if (!list.length) return null;
    return (
      <section className="card p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-slate-100">{title}</h2>
          <span className="text-[11px] text-slate-500">{list.length}</span>
        </div>
        <ul className="mt-2 divide-y divide-white/[0.05]">
          {list.slice(0, 8).map((entry) => {
            const days = daysUntil(entry.deadline) ?? 0;
            return (
              <li key={entry.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link
                    to={`/app/opportunities/${entry.slug}`}
                    className="truncate text-[13px] font-medium text-slate-200 hover:text-accent-200"
                  >
                    {entry.title}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    {sourceBadge(entry.source)}
                    {entry.organization ?? CATEGORY_LABELS[entry.category ?? ''] ?? entry.category}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn('text-[12px] font-medium', tone ?? 'text-slate-300')}>
                    {days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? 'Today' : `${days}d left`}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-600">{formatDate(entry.deadline)}</p>
                </div>
              </li>
            );
          })}
        </ul>
        {list.length > 8 && (
          <p className="mt-2 text-[11px] text-slate-600">+{list.length - 8} more in the calendar</p>
        )}
      </section>
    );
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Deadlines</h1>
          <p className="mt-1 text-[13px] text-slate-400">
            Saved, tracked and closing catalogue opportunities in one calendar. Dates are shown in UTC.
          </p>
        </div>
        <Link to="/app/settings" className="btn-secondary text-[12px]">
          <Bell size={13} />
          {reminders?.inAppReminders ? 'Reminders on' : 'Turn on reminders'}
        </Link>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading ? (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Skeleton className="h-[420px] rounded-xl" />
          <div className="space-y-4">
            <Skeleton className="h-40 rounded-xl" />
            <Skeleton className="h-40 rounded-xl" />
          </div>
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<CalendarClock size={18} />}
          title="No deadlines to show"
          description="Save opportunities or add them to your tracker — their deadlines will appear here with countdowns."
          action={
            <Link to="/app/explore" className="btn-primary text-[12px]">
              Explore opportunities
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <section className="card p-4">
            <div className="flex items-center justify-between">
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1)))
                }
                aria-label="Previous month"
              >
                <ChevronLeft size={15} />
              </Button>
              <p className="text-[13px] font-medium text-slate-200">{monthLabel(month)}</p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1)))
                }
                aria-label="Next month"
              >
                <ChevronRight size={15} />
              </Button>
            </div>

            <div className="mt-3 grid grid-cols-7 gap-1 text-center">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                <div key={day} className="pb-1 text-[10px] font-medium uppercase tracking-wider text-slate-600">
                  {day}
                </div>
              ))}
              {grid.map((date, index) => {
                if (!date) return <div key={`empty-${index}`} className="h-11" />;
                const iso = isoDay(date);
                const dayEntries = byDay.get(iso) ?? [];
                const isToday = iso === todayIso;
                const isSelected = selectedDay === iso;
                const hasOverdue = dayEntries.some((entry) => (daysUntil(entry.deadline) ?? 0) < 0);
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedDay(isSelected ? null : iso)}
                    aria-label={`${formatDate(iso)}${dayEntries.length ? `, ${dayEntries.length} deadlines` : ''}`}
                    aria-pressed={isSelected}
                    className={cn(
                      'relative flex h-11 flex-col items-center justify-center rounded-lg border text-[12px] transition-colors',
                      isSelected
                        ? 'border-accent-400/60 bg-accent-500/15 text-accent-100'
                        : dayEntries.length
                          ? 'border-white/10 bg-ink-800/70 text-slate-200 hover:border-white/25'
                          : 'border-transparent text-slate-500 hover:bg-white/[0.04]',
                    )}
                  >
                    <span>{date.getUTCDate()}</span>
                    {isToday && <span className="mt-0.5 text-[8px] uppercase text-accent-300">today</span>}
                    {dayEntries.length > 0 && (
                      <span
                        className={cn(
                          'absolute bottom-1 h-1 w-1 rounded-full',
                          hasOverdue ? 'bg-danger' : 'bg-accent-400',
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedDay && (
              <div className="mt-4 border-t border-white/[0.06] pt-3">
                <p className="text-[12px] font-medium text-slate-300">{formatDate(selectedDay)}</p>
                {selectedEntries.length === 0 ? (
                  <p className="mt-1 text-[12px] text-slate-500">No deadlines on this day.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {selectedEntries.map((entry) => (
                      <li key={entry.key}>
                        <Link
                          to={`/app/opportunities/${entry.slug}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-ink-900/60 px-2.5 py-2 text-[12px] text-slate-300 hover:bg-ink-800"
                        >
                          <span className="truncate">{entry.title}</span>
                          {sourceBadge(entry.source)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          <div className="space-y-4">
            {renderGroup('Overdue', overdue, 'text-danger')}
            {renderGroup('Next 30 days', upcoming, 'text-warning')}
            {renderGroup('Later', later)}
            <section className="rounded-xl border border-white/[0.07] bg-ink-900/40 p-3.5">
              <p className="text-[11px] leading-relaxed text-slate-500">
                Countdowns use the published deadline date in UTC, or your own personal deadline from
                the tracker. In-app reminders are generated only if you enable them in settings.
              </p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
