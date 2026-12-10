import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ClipboardList, Clock, ExternalLink, Trash2 } from 'lucide-react';
import { api, errorMessage, type ApplicationEntry } from '../lib/api';
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  CATEGORY_LABELS,
  deadlineLabel,
  formatDate,
  formatDateTime,
} from '../lib/format';
import { cn } from '../lib/cn';
import { useToast } from '../context/ToastContext';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui';

const STATUS_TONE: Record<string, string> = {
  interested: 'text-slate-400 border-white/10 bg-white/[0.04]',
  preparing: 'text-info border-info/30 bg-info/10',
  ready: 'text-accent-200 border-accent-400/30 bg-accent-500/10',
  submitted: 'text-success border-success/30 bg-success/10',
  accepted: 'text-success border-success/40 bg-success/15',
  rejected: 'text-danger border-danger/30 bg-danger/10',
  withdrawn: 'text-slate-500 border-white/10 bg-white/[0.03]',
};

export default function Tracker() {
  const [items, setItems] = useState<ApplicationEntry[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, ApplicationEntry['history']>>({});
  const [removing, setRemoving] = useState<ApplicationEntry | null>(null);
  const [removeLoading, setRemoveLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { notes: string; deadline: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.list<ApplicationEntry>('/api/applications');
      setItems(result.data);
      setCounts((result.meta.counts as Record<string, number>) ?? {});
      const initial: Record<string, { notes: string; deadline: string }> = {};
      for (const item of result.data) {
        initial[item.id] = { notes: item.notes ?? '', deadline: item.personalDeadline ?? '' };
      }
      setDrafts(initial);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const update = async (id: string, patch: Record<string, unknown>) => {
    setBusy(id);
    try {
      const updated = await api.patch<ApplicationEntry>(`/api/applications/${id}`, patch);
      setItems((current) => current.map((item) => (item.id === id ? { ...item, ...updated } : item)));
      if (patch.status) {
        setHistory((current) => ({ ...current, [id]: undefined }));
        toast.success('Status updated', APPLICATION_STATUS_LABELS[String(patch.status)]);
      } else {
        toast.success('Application updated');
      }
    } catch (err) {
      toast.error('Could not update application', errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const toggleHistory = async (id: string) => {
    if (expanded === id) {
      setExpanded(null);
      return;
    }
    setExpanded(id);
    if (!history[id]) {
      try {
        const detail = await api.get<ApplicationEntry>(`/api/applications/${id}`);
        setHistory((current) => ({ ...current, [id]: detail.history ?? [] }));
      } catch (err) {
        toast.error('Could not load history', errorMessage(err));
      }
    }
  };

  const remove = async () => {
    if (!removing) return;
    setRemoveLoading(true);
    try {
      await api.delete(`/api/applications/${removing.id}`);
      setItems((current) => current.filter((item) => item.id !== removing.id));
      setRemoving(null);
      toast.info('Removed from tracker');
    } catch (err) {
      toast.error('Could not remove', errorMessage(err));
    } finally {
      setRemoveLoading(false);
    }
  };

  const filtered = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.status === filter)),
    [items, filter],
  );

  const total = items.length;

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Application tracker</h1>
        <p className="mt-1 text-[13px] text-slate-400">
          Track each opportunity from interest to outcome. OPENCALL never submits applications for you.
        </p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: 'In progress', keys: ['interested', 'preparing', 'ready'] },
          { label: 'Submitted', keys: ['submitted'] },
          { label: 'Accepted', keys: ['accepted'] },
          { label: 'Closed', keys: ['rejected', 'withdrawn'] },
        ].map((group) => {
          const count = group.keys.reduce((sum, key) => sum + (counts[key] ?? 0), 0);
          return (
            <div key={group.label} className="card p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">{group.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-100">{count}</p>
            </div>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={cn(
            'rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors',
            filter === 'all' ? 'bg-white/[0.08] text-slate-100' : 'text-slate-400 hover:bg-white/[0.04]',
          )}
        >
          All ({total})
        </button>
        {APPLICATION_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={cn(
              'rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors',
              filter === status ? 'bg-white/[0.08] text-slate-100' : 'text-slate-400 hover:bg-white/[0.04]',
            )}
          >
            {APPLICATION_STATUS_LABELS[status]} ({counts[status] ?? 0})
          </button>
        ))}
      </div>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={18} />}
          title={filter === 'all' ? 'Your tracker is empty' : 'Nothing in this stage'}
          description="Open an opportunity and choose “Add to tracker” to start following it through preparation, submission and outcome."
          action={
            <Link to="/app/explore" className="btn-primary text-[12px]">
              Find an opportunity
            </Link>
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const deadline = deadlineLabel(item.personalDeadline ?? item.opportunity.applicationDeadline);
            const draft = drafts[item.id] ?? { notes: item.notes ?? '', deadline: item.personalDeadline ?? '' };
            const notesChanged = draft.notes !== (item.notes ?? '');
            const deadlineChanged = draft.deadline !== (item.personalDeadline ?? '');
            return (
              <article key={item.id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">
                        {CATEGORY_LABELS[item.opportunity.category] ?? item.opportunity.category}
                      </Badge>
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[11px] font-medium',
                          STATUS_TONE[item.status] ?? STATUS_TONE.interested,
                        )}
                      >
                        {APPLICATION_STATUS_LABELS[item.status] ?? item.status}
                      </span>
                      <span
                        className={cn(
                          'flex items-center gap-1 text-[11px]',
                          deadline.tone === 'urgent' ? 'text-danger' : 'text-slate-500',
                        )}
                      >
                        <Clock size={11} /> {deadline.text}
                      </span>
                    </div>
                    <h2 className="mt-2 text-[14px] font-semibold text-slate-100">
                      <Link to={`/app/opportunities/${item.opportunity.slug}`} className="hover:text-accent-200">
                        {item.opportunity.title}
                      </Link>
                    </h2>
                    <p className="mt-0.5 text-[12px] text-slate-500">
                      {item.opportunity.organizationName} · added {formatDate(item.createdAt)}
                      {item.submittedAt ? ` · submitted ${formatDate(item.submittedAt)}` : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`status-${item.id}`}>
                      Application status
                    </label>
                    <Select
                      id={`status-${item.id}`}
                      className="w-auto py-1.5 text-[12px]"
                      value={item.status}
                      disabled={busy === item.id}
                      onChange={(event) => void update(item.id, { status: event.target.value })}
                    >
                      {APPLICATION_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {APPLICATION_STATUS_LABELS[status]}
                        </option>
                      ))}
                    </Select>
                    {item.opportunity.applicationUrl && (
                      <a
                        href={item.opportunity.applicationUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="btn-ghost px-2 py-1.5"
                        aria-label="Open application page"
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setRemoving(item)}>
                      <Trash2 size={13} />
                      <span className="sr-only">Remove from tracker</span>
                    </Button>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-[1fr_180px]">
                  <div>
                    <label className="label" htmlFor={`notes-${item.id}`}>
                      Notes
                    </label>
                    <Textarea
                      id={`notes-${item.id}`}
                      className="min-h-[70px] text-[12px]"
                      value={draft.notes}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [item.id]: { ...draft, notes: event.target.value },
                        }))
                      }
                      placeholder="What is left to do?"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor={`deadline-${item.id}`}>
                      Your deadline
                    </label>
                    <Input
                      id={`deadline-${item.id}`}
                      type="date"
                      value={draft.deadline}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [item.id]: { ...draft, deadline: event.target.value },
                        }))
                      }
                    />
                    <p className="hint">Overrides the published date in countdowns.</p>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleHistory(item.id)}
                    className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-300"
                    aria-expanded={expanded === item.id}
                  >
                    <ChevronDown
                      size={12}
                      className={cn('transition-transform', expanded === item.id && 'rotate-180')}
                    />
                    History
                  </button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!notesChanged && !deadlineChanged}
                    loading={busy === item.id}
                    onClick={() =>
                      void update(item.id, {
                        notes: draft.notes,
                        personalDeadline: draft.deadline || null,
                      })
                    }
                  >
                    Save changes
                  </Button>
                </div>

                {expanded === item.id && (
                  <div className="mt-2 rounded-lg border border-white/[0.06] bg-ink-900/50 p-3">
                    {!history[item.id] ? (
                      <p className="text-[11px] text-slate-500">Loading history…</p>
                    ) : history[item.id]!.length === 0 ? (
                      <p className="text-[11px] text-slate-500">No status changes recorded yet.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {history[item.id]!.map((event) => (
                          <li key={event.id} className="flex items-start gap-2 text-[11px] text-slate-400">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent-400" />
                            <span>
                              {event.fromStatus
                                ? `${APPLICATION_STATUS_LABELS[event.fromStatus] ?? event.fromStatus} → `
                                : 'Created as '}
                              <span className="text-slate-200">
                                {APPLICATION_STATUS_LABELS[event.toStatus] ?? event.toStatus}
                              </span>
                              <span className="ml-1.5 text-slate-600">{formatDateTime(event.createdAt)}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title="Remove from tracker?"
        description={
          removing
            ? `“${removing.opportunity.title}” and its status history will be removed from your tracker. The opportunity itself stays in the catalogue.`
            : ''
        }
        confirmLabel="Remove"
        danger
        loading={removeLoading}
      />
    </div>
  );
}
