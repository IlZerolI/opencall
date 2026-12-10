import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { api, errorMessage, type ListMeta, type OpportunityListItem } from '../lib/api';
import { CATEGORY_LABELS, EDUCATION_LABELS } from '../lib/format';
import { cn } from '../lib/cn';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { OpportunityCard, OpportunityCardSkeleton } from '../components/OpportunityCard';
import { Button, Checkbox, EmptyState, ErrorState, Field, Input, Select } from '../components/ui';

interface Meta {
  categories: { value: string; count: number }[];
  educationLevels: string[];
  countries: string[];
  organizations: string[];
}

interface Filters {
  q: string;
  categories: string[];
  country: string;
  remote: string;
  education: string;
  cost: string;
  paid: string;
  deadlineFrom: string;
  deadlineTo: string;
  closingSoon: boolean;
  verification: string;
  eligibility: string;
  includeSamples: boolean;
  sort: string;
  page: number;
}

function readFilters(params: URLSearchParams): Filters {
  return {
    q: params.get('q') ?? '',
    categories: params.getAll('category'),
    country: params.get('country') ?? '',
    remote: params.get('remote') ?? '',
    education: params.get('education') ?? '',
    cost: params.get('cost') ?? '',
    paid: params.get('paid') ?? '',
    deadlineFrom: params.get('deadlineFrom') ?? '',
    deadlineTo: params.get('deadlineTo') ?? '',
    closingSoon: params.get('closingSoon') === 'true',
    verification: params.get('verification') ?? '',
    eligibility: params.get('eligibility') ?? '',
    includeSamples: params.get('includeSamples') !== 'false',
    sort: params.get('sort') ?? 'deadline_asc',
    page: Math.max(1, Number(params.get('page') ?? 1) || 1),
  };
}

const SORTS = [
  { value: 'deadline_asc', label: 'Deadline — soonest first' },
  { value: 'deadline_desc', label: 'Deadline — latest first' },
  { value: 'newest', label: 'Recently added' },
  { value: 'title', label: 'Title A–Z' },
];

const COSTS = [
  { value: 'free', label: 'Free to apply / participate' },
  { value: 'none', label: 'No cost' },
  { value: 'paid', label: 'Has a fee' },
  { value: 'varies', label: 'Costs vary' },
  { value: 'unknown', label: 'Cost not stated' },
];

export default function Explore() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const [items, setItems] = useState<OpportunityListItem[]>([]);
  const [meta, setMeta] = useState<ListMeta | null>(null);
  const [filterMeta, setFilterMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [searchDraft, setSearchDraft] = useState(filters.q);
  const { user } = useAuth();
  const toast = useToast();

  useEffect(() => {
    api
      .get<Meta>('/api/meta')
      .then(setFilterMeta)
      .catch(() => setFilterMeta(null));
  }, []);

  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    for (const category of filters.categories) params.append('category', category);
    if (filters.country) params.set('country', filters.country);
    if (filters.remote) params.set('remote', filters.remote);
    if (filters.education) params.set('education', filters.education);
    if (filters.cost) params.set('cost', filters.cost);
    if (filters.paid) params.set('paid', filters.paid);
    if (filters.deadlineFrom) params.set('deadlineFrom', filters.deadlineFrom);
    if (filters.deadlineTo) params.set('deadlineTo', filters.deadlineTo);
    if (filters.closingSoon) params.set('closingSoon', 'true');
    if (filters.verification) params.set('verification', filters.verification);
    if (filters.eligibility) params.set('eligibility', filters.eligibility);
    params.set('includeSamples', String(filters.includeSamples));
    params.set('sort', filters.sort);
    params.set('page', String(filters.page));
    params.set('pageSize', '12');
    return params.toString();
  }, [filters]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .list<OpportunityListItem>(`/api/opportunities?${queryString}`)
      .then((result) => {
        if (cancelled) return;
        setItems(result.data);
        setMeta(result.meta);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  const update = (patch: Partial<Filters>, resetPage = true) => {
    const next = { ...filters, ...patch, page: resetPage ? 1 : (patch.page ?? filters.page) };
    const params = new URLSearchParams();
    if (next.q) params.set('q', next.q);
    for (const category of next.categories) params.append('category', category);
    if (next.country) params.set('country', next.country);
    if (next.remote) params.set('remote', next.remote);
    if (next.education) params.set('education', next.education);
    if (next.cost) params.set('cost', next.cost);
    if (next.paid) params.set('paid', next.paid);
    if (next.deadlineFrom) params.set('deadlineFrom', next.deadlineFrom);
    if (next.deadlineTo) params.set('deadlineTo', next.deadlineTo);
    if (next.closingSoon) params.set('closingSoon', 'true');
    if (next.verification) params.set('verification', next.verification);
    if (next.eligibility) params.set('eligibility', next.eligibility);
    if (!next.includeSamples) params.set('includeSamples', 'false');
    if (next.sort !== 'deadline_asc') params.set('sort', next.sort);
    if (next.page > 1) params.set('page', String(next.page));
    setSearchParams(params, { replace: true });
  };

  const toggleSave = async (item: OpportunityListItem) => {
    if (!user) return;
    setSavingId(item.id);
    try {
      if (item.saved) {
        await api.delete(`/api/opportunities/${item.id}/save`);
        toast.info('Removed from saved');
      } else {
        await api.post(`/api/opportunities/${item.id}/save`, {});
        toast.success('Saved to your list');
      }
      setItems((current) =>
        current.map((row) => (row.id === item.id ? { ...row, saved: !row.saved } : row)),
      );
    } catch (err) {
      toast.error('Could not update saved list', errorMessage(err));
    } finally {
      setSavingId(null);
    }
  };

  const activeCount =
    filters.categories.length +
    [filters.country, filters.remote, filters.education, filters.cost, filters.paid, filters.deadlineFrom, filters.deadlineTo, filters.verification, filters.eligibility].filter(
      Boolean,
    ).length +
    (filters.closingSoon ? 1 : 0);

  const categoryCounts = new Map(filterMeta?.categories.map((c) => [c.value, c.count]) ?? []);

  const filterPanel = (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-200">
          <Filter size={13} /> Filters
        </p>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={() => update({ ...readFilters(new URLSearchParams()) })}
            className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
          >
            <RotateCcw size={11} /> Reset
          </button>
        )}
      </div>

      <div>
        <p className="label">Category</p>
        <div className="space-y-1.5">
          {(filterMeta?.categories ?? []).map((category) => (
            <Checkbox
              key={category.value}
              label={`${CATEGORY_LABELS[category.value] ?? category.value} (${category.count})`}
              checked={filters.categories.includes(category.value)}
              onChange={(checked) =>
                update({
                  categories: checked
                    ? [...filters.categories, category.value]
                    : filters.categories.filter((c) => c !== category.value),
                })
              }
            />
          ))}
          {!filterMeta &&
            Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <Checkbox
                key={value}
                label={label}
                checked={filters.categories.includes(value)}
                onChange={(checked) =>
                  update({
                    categories: checked
                      ? [...filters.categories, value]
                      : filters.categories.filter((c) => c !== value),
                  })
                }
              />
            ))}
        </div>
      </div>

      <Field label="Country of residence" htmlFor="filter-country" hint="Includes opportunities open internationally.">
        <Select
          id="filter-country"
          value={filters.country}
          onChange={(event) => update({ country: event.target.value })}
        >
          <option value="">Any country</option>
          {(filterMeta?.countries ?? []).map((country) => (
            <option key={country} value={country}>
              {country}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Participation" htmlFor="filter-remote">
        <Select
          id="filter-remote"
          value={filters.remote}
          onChange={(event) => update({ remote: event.target.value })}
        >
          <option value="">Remote or in person</option>
          <option value="true">Remote only</option>
          <option value="false">In person only</option>
        </Select>
      </Field>

      <Field label="Education level" htmlFor="filter-education">
        <Select
          id="filter-education"
          value={filters.education}
          onChange={(event) => update({ education: event.target.value })}
        >
          <option value="">Any level</option>
          {(filterMeta?.educationLevels ?? ['high_school', 'undergraduate', 'graduate', 'phd']).map((level) => (
            <option key={level} value={level}>
              {EDUCATION_LABELS[level] ?? level}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Cost" htmlFor="filter-cost">
        <Select id="filter-cost" value={filters.cost} onChange={(event) => update({ cost: event.target.value })}>
          <option value="">Any cost</option>
          {COSTS.map((cost) => (
            <option key={cost.value} value={cost.value}>
              {cost.label}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Stipend" htmlFor="filter-paid">
        <Select id="filter-paid" value={filters.paid} onChange={(event) => update({ paid: event.target.value })}>
          <option value="">Any</option>
          <option value="true">Paid / funded</option>
          <option value="false">Unpaid</option>
        </Select>
      </Field>

      <div>
        <p className="label">Application deadline</p>
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="date"
            aria-label="Deadline from"
            value={filters.deadlineFrom}
            onChange={(event) => update({ deadlineFrom: event.target.value })}
          />
          <Input
            type="date"
            aria-label="Deadline to"
            value={filters.deadlineTo}
            onChange={(event) => update({ deadlineTo: event.target.value })}
          />
        </div>
        <div className="mt-2.5">
          <Checkbox
            label="Closing within 30 days"
            checked={filters.closingSoon}
            onChange={(checked) => update({ closingSoon: checked, deadlineFrom: '', deadlineTo: '' })}
          />
        </div>
      </div>

      {user && (
        <Field
          label="Eligibility"
          htmlFor="filter-eligibility"
          hint="Uses your saved student profile."
        >
          <Select
            id="filter-eligibility"
            value={filters.eligibility}
            onChange={(event) => update({ eligibility: event.target.value })}
          >
            <option value="">All opportunities</option>
            <option value="eligible">Eligible</option>
            <option value="potentially_eligible">Potentially eligible</option>
            <option value="insufficient_information">Insufficient information</option>
            <option value="not_eligible">Not eligible</option>
          </Select>
        </Field>
      )}

      <Field label="Verification" htmlFor="filter-verification">
        <Select
          id="filter-verification"
          value={filters.verification}
          onChange={(event) => update({ verification: event.target.value })}
        >
          <option value="">Any status</option>
          <option value="verified">Verified</option>
          <option value="needs_review">Needs review</option>
          <option value="outdated">Outdated</option>
          <option value="source_unavailable">Source unavailable</option>
        </Select>
      </Field>

      <Checkbox
        label="Include sample records"
        description="Development data, clearly labelled where it appears."
        checked={filters.includeSamples}
        onChange={(checked) => update({ includeSamples: checked })}
      />
    </div>
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Explore opportunities</h1>
          <p className="mt-1 text-[13px] text-slate-400">
            {loading
              ? 'Searching…'
              : `${meta?.total ?? 0} ${meta?.total === 1 ? 'opportunity' : 'opportunities'} match your search`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button className="lg:hidden" onClick={() => setShowFilters(true)}>
            <SlidersHorizontal size={14} /> Filters{activeCount ? ` (${activeCount})` : ''}
          </Button>
          <label className="sr-only" htmlFor="sort">
            Sort results
          </label>
          <Select
            id="sort"
            value={filters.sort}
            onChange={(event) => update({ sort: event.target.value })}
            className="w-auto min-w-[13rem]"
          >
            {SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <form
        className="mb-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          update({ q: searchDraft.trim() });
        }}
        role="search"
      >
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="input pl-9"
            placeholder="Search by title, organisation, topic — e.g. “climate grant”, “remote research”"
            aria-label="Search opportunities"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          {searchDraft && (
            <button
              type="button"
              onClick={() => {
                setSearchDraft('');
                update({ q: '' });
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <Button type="submit" variant="primary">
          Search
        </Button>
      </form>

      {activeCount > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          {filters.categories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => update({ categories: filters.categories.filter((c) => c !== category) })}
              className="chip hover:border-white/20"
            >
              {CATEGORY_LABELS[category] ?? category}
              <X size={11} />
            </button>
          ))}
          {filters.country && (
            <button type="button" onClick={() => update({ country: '' })} className="chip hover:border-white/20">
              {filters.country} <X size={11} />
            </button>
          )}
          {filters.remote && (
            <button type="button" onClick={() => update({ remote: '' })} className="chip hover:border-white/20">
              {filters.remote === 'true' ? 'Remote' : 'In person'} <X size={11} />
            </button>
          )}
          {filters.education && (
            <button type="button" onClick={() => update({ education: '' })} className="chip hover:border-white/20">
              {EDUCATION_LABELS[filters.education] ?? filters.education} <X size={11} />
            </button>
          )}
          {filters.cost && (
            <button type="button" onClick={() => update({ cost: '' })} className="chip hover:border-white/20">
              Cost: {COSTS.find((c) => c.value === filters.cost)?.label ?? filters.cost} <X size={11} />
            </button>
          )}
          {filters.paid && (
            <button type="button" onClick={() => update({ paid: '' })} className="chip hover:border-white/20">
              {filters.paid === 'true' ? 'Paid' : 'Unpaid'} <X size={11} />
            </button>
          )}
          {filters.closingSoon && (
            <button type="button" onClick={() => update({ closingSoon: false })} className="chip hover:border-white/20">
              Closing in 30 days <X size={11} />
            </button>
          )}
          {filters.deadlineFrom && (
            <button type="button" onClick={() => update({ deadlineFrom: '' })} className="chip hover:border-white/20">
              From {filters.deadlineFrom} <X size={11} />
            </button>
          )}
          {filters.deadlineTo && (
            <button type="button" onClick={() => update({ deadlineTo: '' })} className="chip hover:border-white/20">
              To {filters.deadlineTo} <X size={11} />
            </button>
          )}
          {filters.eligibility && (
            <button type="button" onClick={() => update({ eligibility: '' })} className="chip hover:border-white/20">
              Eligibility: {filters.eligibility.replace(/_/g, ' ')} <X size={11} />
            </button>
          )}
          {filters.verification && (
            <button type="button" onClick={() => update({ verification: '' })} className="chip hover:border-white/20">
              {filters.verification.replace(/_/g, ' ')} <X size={11} />
            </button>
          )}
          <button
            type="button"
            onClick={() => update(readFilters(new URLSearchParams()))}
            className="ml-1 text-[11px] font-medium text-accent-300 hover:text-accent-200"
          >
            Clear all
          </button>
        </div>
      )}

      <div className="flex gap-6">
        <aside className="hidden w-[236px] shrink-0 lg:block">
          <div className="sticky top-[4.5rem] max-h-[calc(100vh-6rem)] overflow-y-auto rounded-xl border border-white/[0.07] bg-ink-850/50 p-4">
            {filterPanel}
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {error ? (
            <ErrorState message={error} onRetry={() => update({ page: filters.page }, false)} />
          ) : loading ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <OpportunityCardSkeleton key={index} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Search size={18} />}
              title="No opportunities match those filters"
              description="Try removing a filter, broadening the search terms, or including sample records. New opportunities are added regularly."
              action={
                <Button onClick={() => update(readFilters(new URLSearchParams()))}>
                  <RotateCcw size={13} /> Reset filters
                </Button>
              }
            />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => (
                  <OpportunityCard
                    key={item.id}
                    opportunity={item}
                    onToggleSave={user ? toggleSave : undefined}
                    saving={savingId === item.id}
                  />
                ))}
              </div>

              {meta && (meta.totalPages ?? 1) > 1 && (
                <div className="mt-6 flex items-center justify-between">
                  <p className="text-[12px] text-slate-500">
                    Page {meta.page} of {meta.totalPages} · {meta.total} results
                  </p>
                  <div className="flex gap-2">
                    <Button
                      disabled={filters.page <= 1}
                      onClick={() => update({ page: filters.page - 1 }, false)}
                    >
                      Previous
                    </Button>
                    <Button
                      disabled={filters.page >= (meta.totalPages ?? 1)}
                      onClick={() => update({ page: filters.page + 1 }, false)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}

              {categoryCounts.size > 0 && (
                <p className="mt-6 text-[11px] text-slate-600">
                  Showing records from {categoryCounts.size} categories. Eligibility badges use your
                  profile; open an opportunity for the full requirement-by-requirement explanation.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {showFilters && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowFilters(false)} aria-hidden="true" />
          <div
            className={cn(
              'absolute inset-y-0 right-0 w-[86%] max-w-sm animate-slide-in overflow-y-auto border-l border-white/10 bg-ink-900 p-4',
            )}
            role="dialog"
            aria-modal="true"
            aria-label="Filters"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[14px] font-semibold text-slate-100">Filters</p>
              <button
                type="button"
                onClick={() => setShowFilters(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5"
                aria-label="Close filters"
              >
                <X size={17} />
              </button>
            </div>
            {filterPanel}
            <Button variant="primary" className="mt-4 w-full" onClick={() => setShowFilters(false)}>
              Show {meta?.total ?? 0} results
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
