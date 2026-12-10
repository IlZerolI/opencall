import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  ClipboardList,
  Compass,
  Eye,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import { api, type EligibilityStatus, type Profile } from '../lib/api';
import {
  CATEGORY_LABELS,
  ELIGIBILITY_LABELS,
  ELIGIBILITY_TONE,
  APPLICATION_STATUS_LABELS,
  deadlineLabel,
  formatDate,
  pluralize,
} from '../lib/format';
import { cn } from '../lib/cn';
import { useAuth } from '../context/AuthContext';
import { Badge, Button, EmptyState, ErrorState, Progress, Skeleton } from '../components/ui';
import { errorMessage } from '../lib/api';

interface CompactOpportunity {
  id: string;
  slug: string;
  title: string;
  organizationName: string;
  category: string;
  summary: string;
  location: string | null;
  remote: boolean;
  applicationDeadline: string | null;
  verificationStatus: string;
  isSample: boolean;
  daysLeft: number | null;
  eligibility?: EligibilityStatus | null;
  viewedAt?: string;
}

interface DashboardData {
  profile: Profile;
  stats: {
    publishedCount: number;
    sampleCount: number;
    savedCount: number;
    trackedCount: number;
    dueSoonCount: number;
  };
  recommendations: (CompactOpportunity & {
    score: number;
    reasons: string[];
    eligibility: { status: EligibilityStatus; headline: string; summary: string } | null;
  })[];
  recent: CompactOpportunity[];
  upcoming: CompactOpportunity[];
  saved: CompactOpportunity[];
  savedCount: number;
  applications: { counts: Record<string, number>; total: number };
  trackedDeadlines: {
    id: string;
    status: string;
    title: string;
    slug: string;
    deadline: string | null;
    daysLeft: number | null;
  }[];
  categoryDistribution: { category: string; count: number }[];
  eligibilityDistribution: Record<EligibilityStatus, number>;
  recentlyViewed: CompactOpportunity[];
}

function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  to,
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: typeof Compass;
  to?: string;
}) {
  const inner = (
    <div className="card card-hover flex h-full flex-col justify-between p-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</p>
        <Icon size={14} className="text-slate-600" />
      </div>
      <div className="mt-3">
        <p className="text-2xl font-semibold tabular-nums text-slate-100">{value}</p>
        {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
      </div>
    </div>
  );
  return to ? (
    <Link to={to} className="block focus-visible:rounded-xl">
      {inner}
    </Link>
  ) : (
    inner
  );
}

function DeadlineRow({ item }: { item: CompactOpportunity }) {
  const deadline = deadlineLabel(item.applicationDeadline);
  return (
    <li>
      <Link
        to={`/app/opportunities/${item.slug}`}
        className="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-white/[0.04]"
      >
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-slate-200">{item.title}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            {item.organizationName} · {CATEGORY_LABELS[item.category] ?? item.category}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p
            className={cn(
              'text-[11px] font-medium',
              deadline.tone === 'urgent'
                ? 'text-danger'
                : deadline.tone === 'soon'
                  ? 'text-warning'
                  : deadline.tone === 'passed'
                    ? 'text-slate-600'
                    : 'text-slate-400',
            )}
          >
            {deadline.text}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-600">
            {item.applicationDeadline ? formatDate(item.applicationDeadline) : 'No date'}
          </p>
        </div>
      </Link>
    </li>
  );
}

export default function Dashboard() {
  const { profile, user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.get<DashboardData>('/api/dashboard'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  })();

  const firstName = (user?.displayName ?? '').trim().split(/\s+/)[0] ?? '';

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-80" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[104px] rounded-xl" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-xl lg:col-span-2" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={load} />;
  }
  if (!data) return null;

  const eligibilityTotal = Object.values(data.eligibilityDistribution).reduce((a, b) => a + b, 0);
  const profileIncomplete = (data.profile.completeness ?? 0) < 100;
  const pipeline = ['preparing', 'ready', 'submitted'].map((status) => ({
    status,
    count: data.applications.counts[status] ?? 0,
  }));
  const maxCategory = Math.max(1, ...data.categoryDistribution.map((c) => c.count));

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">
            {greeting}, {firstName || 'there'}.
          </h1>
          <p className="mt-1 text-[13px] text-slate-400">
            {data.stats.publishedCount} {pluralize(data.stats.publishedCount, 'opportunity', 'opportunities')}{' '}
            in the catalogue · {data.stats.dueSoonCount} closing in the next 30 days
          </p>
        </div>
        <form
          className="relative w-full sm:w-80"
          onSubmit={(event) => {
            event.preventDefault();
            navigate(query.trim() ? `/app/explore?q=${encodeURIComponent(query.trim())}` : '/app/explore');
          }}
          role="search"
        >
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="input pl-9"
            placeholder="Quick search — “scholarship”, “remote”, “AI”…"
            aria-label="Quick search opportunities"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </form>
      </div>

      {profileIncomplete && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-400/25 bg-accent-500/[0.07] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <Target size={16} className="mt-0.5 shrink-0 text-accent-300" />
            <div>
              <p className="text-[13px] font-medium text-slate-100">
                Your profile is {data.profile.completeness}% complete
              </p>
              <p className="mt-0.5 text-[12px] text-slate-400">
                Eligibility checks need your country, education level and field of study to be
                conclusive.
              </p>
            </div>
          </div>
          <Link to="/app/profile" className="btn-secondary text-[12px]">
            Complete profile <ArrowRight size={13} />
          </Link>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Matches"
          value={data.eligibilityDistribution.eligible + data.eligibilityDistribution.potentially_eligible}
          hint="Eligible or potentially eligible"
          icon={Target}
          to="/app/explore?eligibility=eligible"
        />
        <StatTile label="Saved" value={data.stats.savedCount} hint="Opportunities on your list" icon={Bookmark} to="/app/saved" />
        <StatTile
          label="Applications"
          value={data.applications.total}
          hint={`${data.applications.counts.submitted ?? 0} submitted`}
          icon={ClipboardList}
          to="/app/tracker"
        />
        <StatTile
          label="Due soon"
          value={data.stats.dueSoonCount}
          hint="Deadlines within 30 days"
          icon={CalendarClock}
          to="/app/deadlines"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <div className="mb-3 flex items-end justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-100">Recommended for you</h2>
              <p className="mt-0.5 text-[12px] text-slate-500">
                Ranked by your profile, with the reason for each match.
              </p>
            </div>
            <Link to="/app/explore" className="text-[12px] font-medium text-accent-300 hover:text-accent-200">
              Explore all
            </Link>
          </div>

          {data.recommendations.length === 0 ? (
            <EmptyState
              icon={<Sparkles size={18} />}
              title="No recommendations yet"
              description="Add your interests, country and education level to your profile — or browse the full catalogue directly."
              action={
                <div className="flex gap-2">
                  <Link to="/app/profile" className="btn-primary text-[12px]">
                    Complete profile
                  </Link>
                  <Link to="/app/explore" className="btn-secondary text-[12px]">
                    Browse all
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {data.recommendations.map((item) => {
                const tone = item.eligibility ? ELIGIBILITY_TONE[item.eligibility.status] : null;
                return (
                  <Link
                    key={item.id}
                    to={`/app/opportunities/${item.slug}`}
                    className="card card-hover block p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="accent">{CATEGORY_LABELS[item.category] ?? item.category}</Badge>
                      {item.eligibility && tone && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                            tone.badge,
                          )}
                        >
                          <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} />
                          {ELIGIBILITY_LABELS[item.eligibility.status]}
                        </span>
                      )}
                      <span className="ml-auto text-[11px] text-slate-500">
                        {deadlineLabel(item.applicationDeadline).text}
                      </span>
                    </div>
                    <h3 className="mt-2 text-[14px] font-semibold text-slate-100">{item.title}</h3>
                    <p className="mt-0.5 text-[12px] text-slate-500">{item.organizationName}</p>
                    <ul className="mt-2 space-y-1">
                      {item.reasons.slice(0, 2).map((reason) => (
                        <li key={reason} className="flex items-start gap-1.5 text-[12px] text-slate-400">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent-400" />
                          {reason}
                        </li>
                      ))}
                    </ul>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="card p-4">
            <h2 className="text-[15px] font-semibold text-slate-100">Eligibility snapshot</h2>
            <p className="mt-0.5 text-[12px] text-slate-500">
              Across {eligibilityTotal} published {pluralize(eligibilityTotal, 'opportunity', 'opportunities')}
            </p>
            {eligibilityTotal === 0 ? (
              <p className="mt-4 text-[12px] text-slate-500">No published opportunities yet.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {(['eligible', 'potentially_eligible', 'insufficient_information', 'not_eligible'] as const).map(
                  (status) => {
                    const count = data.eligibilityDistribution[status];
                    return (
                      <div key={status}>
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="text-slate-400">{ELIGIBILITY_LABELS[status]}</span>
                          <span className="tabular-nums text-slate-300">{count}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-700">
                          <div
                            className={cn('h-full rounded-full', ELIGIBILITY_TONE[status].dot)}
                            style={{ width: `${(count / Math.max(1, eligibilityTotal)) * 100}%` }}
                          />
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            )}
          </section>

          <section className="card p-4">
            <h2 className="text-[15px] font-semibold text-slate-100">Application pipeline</h2>
            {data.applications.total === 0 ? (
              <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
                Nothing tracked yet. Open an opportunity and choose “Add to tracker”.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {pipeline.map((item) => (
                  <div key={item.status}>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-slate-400">{APPLICATION_STATUS_LABELS[item.status]}</span>
                      <span className="tabular-nums text-slate-300">{item.count}</span>
                    </div>
                    <Progress
                      value={(item.count / Math.max(1, data.applications.total)) * 100}
                      className="mt-1"
                    />
                  </div>
                ))}
                <Link
                  to="/app/tracker"
                  className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-accent-300 hover:text-accent-200"
                >
                  Open tracker <ArrowRight size={12} />
                </Link>
              </div>
            )}
          </section>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <div className="flex items-end justify-between">
            <h2 className="text-[15px] font-semibold text-slate-100">Upcoming deadlines</h2>
            <Link to="/app/deadlines" className="text-[12px] font-medium text-accent-300 hover:text-accent-200">
              Calendar
            </Link>
          </div>
          {data.upcoming.length === 0 ? (
            <p className="mt-3 text-[12px] text-slate-500">No upcoming deadlines are recorded.</p>
          ) : (
            <ul className="mt-2 divide-y divide-white/[0.04]">
              {data.upcoming.slice(0, 5).map((item) => (
                <DeadlineRow key={item.id} item={item} />
              ))}
            </ul>
          )}
        </section>

        <section className="card p-4">
          <div className="flex items-end justify-between">
            <h2 className="text-[15px] font-semibold text-slate-100">On your list</h2>
            <Link to="/app/saved" className="text-[12px] font-medium text-accent-300 hover:text-accent-200">
              Saved ({data.savedCount})
            </Link>
          </div>
          {data.saved.length === 0 ? (
            <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
              Save an opportunity to keep it here with its deadline and eligibility status.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-white/[0.04]">
              {data.saved.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/app/opportunities/${item.slug}`}
                    className="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-white/[0.04]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-slate-200">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{item.organizationName}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {deadlineLabel(item.applicationDeadline).text}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-2">
          <h2 className="text-[15px] font-semibold text-slate-100">Catalogue by category</h2>
          {data.categoryDistribution.length === 0 ? (
            <p className="mt-3 text-[12px] text-slate-500">Nothing published yet.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {data.categoryDistribution.slice(0, 6).map((row) => (
                <Link
                  key={row.category}
                  to={`/app/explore?category=${row.category}`}
                  className="block"
                >
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-400">{CATEGORY_LABELS[row.category] ?? row.category}</span>
                    <span className="tabular-nums text-slate-300">{row.count}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-700">
                    <div
                      className="h-full rounded-full bg-accent-500/80"
                      style={{ width: `${(row.count / maxCategory) * 100}%` }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card p-4">
          <div className="flex items-center gap-2">
            <Eye size={14} className="text-slate-500" />
            <h2 className="text-[15px] font-semibold text-slate-100">Recently viewed</h2>
          </div>
          {data.recentlyViewed.length === 0 ? (
            <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
              Opportunities you open will appear here for a quick return.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {data.recentlyViewed.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/app/opportunities/${item.slug}`}
                    className="block rounded-lg px-2 py-2 text-[12px] text-slate-300 hover:bg-white/[0.04]"
                  >
                    <span className="line-clamp-1">{item.title}</span>
                    <span className="mt-0.5 block text-[10px] text-slate-600">
                      {CATEGORY_LABELS[item.category] ?? item.category}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {data.stats.sampleCount > 0 && (
        <p className="rounded-lg border border-info/15 bg-info/[0.05] px-3 py-2 text-[11px] leading-relaxed text-info/90">
          {data.stats.sampleCount} of these records are clearly labelled sample data for
          demonstration. Verify every detail on the linked source before applying.
        </p>
      )}

      {data.trackedDeadlines.length > 0 && (
        <section className="card p-4">
          <h2 className="text-[15px] font-semibold text-slate-100">Your tracked deadlines</h2>
          <ul className="mt-2 divide-y divide-white/[0.04]">
            {data.trackedDeadlines.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link
                    to={`/app/opportunities/${item.slug}`}
                    className="truncate text-[13px] text-slate-200 hover:text-accent-200"
                  >
                    {item.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {APPLICATION_STATUS_LABELS[item.status] ?? item.status}
                    {item.deadline ? ` · ${formatDate(item.deadline)}` : ''}
                  </p>
                </div>
                <Badge tone={item.daysLeft !== null && item.daysLeft <= 7 ? 'danger' : 'neutral'}>
                  {item.daysLeft === null
                    ? 'No deadline'
                    : item.daysLeft < 0
                      ? 'Overdue'
                      : `${item.daysLeft}d left`}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
