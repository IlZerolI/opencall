import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileSearch,
  Flag,
  Pencil,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { api, errorMessage, type Opportunity, type Requirement } from '../lib/api';
import {
  CATEGORY_LABELS,
  VERIFICATION_LABELS,
  formatDate,
  formatDateTime,
  relativeTime,
} from '../lib/format';
import { cn } from '../lib/cn';
import { useToast } from '../context/ToastContext';
import {
  OpportunityForm,
  formToPayload,
  type OpportunityFormValues,
  emptyForm,
} from '../components/OpportunityForm';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  Skeleton,
  Textarea,
} from '../components/ui';

interface Overview {
  users: number;
  opportunities: number;
  published: number;
  drafts: number;
  openReports: number;
  pendingExtractions: number;
  sourcesUnavailable: number;
  opportunityStatuses: { status: string; count: number }[];
  verification: { verification_status: string; count: number }[];
  categories: { category: string; count: number }[];
  recentAudit: {
    id: string;
    action: string;
    targetType: string | null;
    targetId: string | null;
    detail: string | null;
    createdAt: string;
    actor: string | null;
  }[];
  aiAssist: boolean;
}

interface AdminOpportunity {
  id: string;
  slug: string;
  title: string;
  organizationName: string;
  category: string;
  status: string;
  verificationStatus: string;
  applicationDeadline: string | null;
  sourceUrl: string | null;
  requirementCount?: number;
  isSample: boolean;
  createdAt: string;
}

interface Report {
  id: string;
  opportunityTitle: string;
  opportunitySlug: string;
  sourceUrl: string | null;
  reason: string;
  message: string;
  createdAt: string;
  reporter: string | null;
}

interface SourceRow {
  id: string;
  title: string;
  slug: string;
  organizationName: string;
  sourceUrl: string | null;
  applicationUrl: string | null;
  verificationStatus: string;
  lastVerifiedAt: string | null;
  deadline: string | null;
  status: string;
}

interface ExtractionRow {
  id: string;
  inputType: string;
  sourceUrl: string | null;
  status: string;
  error: string | null;
  engine: string;
  createdAt: string;
  submittedBy: string | null;
  opportunityId: string | null;
  inputExcerpt: string | null;
}

interface OrganizationRow {
  id: string;
  name: string;
  slug: string;
  website: string | null;
  opportunityCount: number;
}

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'review', label: 'Review queue' },
  { value: 'reports', label: 'Reports' },
  { value: 'sources', label: 'Sources' },
  { value: 'extractions', label: 'Extractions' },
  { value: 'organizations', label: 'Organisations' },
] as const;

type Tab = (typeof TABS)[number]['value'];

function valuesFromOpportunity(opportunity: Opportunity): OpportunityFormValues {
  const requirementDrafts = (opportunity.requirements ?? []).map((requirement: Requirement) => {
    let valueText = '';
    const value = requirement.value;
    if (requirement.kind === 'age' && value && typeof value === 'object') {
      const record = value as { min?: number; max?: number };
      valueText = [record.min, record.max].filter((n) => n !== undefined).join('-');
    } else if (Array.isArray(value)) {
      valueText = value.join(', ');
    } else if (typeof value === 'boolean') {
      valueText = value ? 'yes' : 'no';
    } else if (value !== null && value !== undefined) {
      valueText = String(value);
    }
    return {
      kind: requirement.kind,
      mandatory: requirement.mandatory,
      label: requirement.label,
      operator: requirement.operator,
      valueText,
      ambiguous: requirement.ambiguous,
      ambiguityNote: requirement.ambiguityNote ?? '',
      evidenceQuote: requirement.evidenceQuote ?? '',
    };
  });

  return {
    ...emptyForm,
    title: opportunity.title,
    organizationName: opportunity.organizationName,
    category: opportunity.category,
    summary: opportunity.summary ?? '',
    description: opportunity.description ?? '',
    location: opportunity.location ?? '',
    remote: opportunity.remote,
    countriesAccepted: opportunity.countriesAccepted.join(', '),
    ageMin: opportunity.ageMin !== null ? String(opportunity.ageMin) : '',
    ageMax: opportunity.ageMax !== null ? String(opportunity.ageMax) : '',
    educationLevels: opportunity.educationLevels,
    fieldsOfStudy: opportunity.fieldsOfStudy.join(', '),
    requiresTravel: opportunity.requiresTravel,
    financialRequirement: opportunity.financialRequirement,
    participationCost: opportunity.participationCost ?? '',
    isPaid: opportunity.isPaid === true ? 'yes' : opportunity.isPaid === false ? 'no' : 'unknown',
    benefits: opportunity.benefits ?? '',
    applicationDeadline: opportunity.applicationDeadline ?? '',
    deadlineNote: opportunity.deadlineNote ?? '',
    applicationUrl: opportunity.applicationUrl ?? '',
    applicationInstructions: opportunity.applicationInstructions ?? '',
    requiredDocuments: opportunity.requiredDocuments.join(', '),
    sourceUrl: opportunity.sourceUrl ?? '',
    sourceOrganization: opportunity.sourceOrganization ?? '',
    requirements: requirementDrafts,
  };
}

export default function Admin() {
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [review, setReview] = useState<AdminOpportunity[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [extractions, setExtractions] = useState<ExtractionRow[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<Report | null>(null);
  const [resolveStatus, setResolveStatus] = useState<'resolved' | 'dismissed'>('resolved');
  const [resolveNote, setResolveNote] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<OpportunityFormValues>(emptyForm);
  const [editOpen, setEditOpen] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const toast = useToast();

  const loadOverview = async () => {
    setOverview(await api.get<Overview>('/api/admin/overview'));
  };

  const loadTab = async (target: Tab) => {
    setLoading(true);
    setError(null);
    try {
      if (target === 'overview') await loadOverview();
      if (target === 'review') {
        const result = await api.list<AdminOpportunity>('/api/admin/opportunities?status=draft');
        setReview(result.data);
      }
      if (target === 'reports') {
        const result = await api.list<Report>('/api/admin/reports?status=open');
        setReports(result.data);
      }
      if (target === 'sources') {
        const data = await api.get<{ sources: SourceRow[] }>('/api/admin/sources');
        setSources(data.sources);
      }
      if (target === 'extractions') {
        const result = await api.list<ExtractionRow>('/api/admin/extractions');
        setExtractions(result.data);
      }
      if (target === 'organizations') {
        const result = await api.list<OrganizationRow>('/api/admin/organizations');
        setOrganizations(result.data);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const reviewAction = async (id: string, action: string) => {
    setBusyId(id);
    try {
      await api.post(`/api/admin/opportunities/${id}/review`, { action });
      toast.success(
        action === 'reject' ? 'Submission rejected' : action === 'mark_outdated' ? 'Marked outdated' : 'Opportunity published',
      );
      await loadTab('review');
    } catch (err) {
      toast.error('Action failed', errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const openEditor = async (id: string) => {
    setBusyId(id);
    try {
      const record = await api.get<Opportunity>(`/api/admin/opportunities/${id}`);
      setEditValues(valuesFromOpportunity(record));
      setEditId(id);
      setEditOpen(true);
    } catch (err) {
      toast.error('Could not load record', errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const saveEdit = async (status: 'draft' | 'published') => {
    if (!editId) return;
    setSavingEdit(true);
    try {
      const payload = formToPayload(editValues, status);
      await api.patch(`/api/opportunities/${editId}`, payload);
      toast.success('Opportunity updated');
      setEditOpen(false);
      setEditId(null);
      await loadTab(tab);
    } catch (err) {
      toast.error('Could not save', errorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const verifyOne = async (id: string) => {
    setBusyId(id);
    try {
      const result = await api.post<{ status: string; details: string[] }>(
        `/api/opportunities/${id}/verify`,
      );
      toast.success(`Verification: ${result.status.replace(/_/g, ' ')}`, result.details.join(' '));
      await loadTab('sources');
    } catch (err) {
      toast.error('Verification failed', errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const runBatch = async () => {
    setLoading(true);
    try {
      const result = await api.post<{ checked: number }>('/api/admin/run-verification', { limit: 5 });
      toast.success(`Checked ${result.checked} sources`);
      await loadTab('sources');
    } catch (err) {
      toast.error('Batch verification failed', errorMessage(err));
      setLoading(false);
    }
  };

  const resolveReport = async () => {
    if (!resolveTarget) return;
    try {
      await api.post(`/api/admin/reports/${resolveTarget.id}/resolve`, {
        status: resolveStatus,
        resolution: resolveNote.trim() || undefined,
      });
      toast.success(`Report ${resolveStatus}`);
      setResolveTarget(null);
      setResolveNote('');
      await loadTab('reports');
    } catch (err) {
      toast.error('Could not resolve report', errorMessage(err));
    }
  };

  return (
    <div>
      <div className="mb-5">
        <div className="flex items-center gap-2">
          <ShieldCheck size={17} className="text-accent-300" />
          <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Admin console</h1>
        </div>
        <p className="mt-1 text-[13px] text-slate-400">
          Review submissions, resolve reports, verify sources and inspect ingestion failures. All
          actions are authorised by the API, not just hidden in the interface.
        </p>
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-white/[0.07] no-scrollbar">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setTab(item.value)}
            className={cn(
              'shrink-0 border-b-2 px-3 py-2 text-[13px] font-medium transition-colors',
              tab === item.value
                ? 'border-accent-400 text-slate-100'
                : 'border-transparent text-slate-500 hover:text-slate-300',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <ErrorState message={error} onRetry={() => loadTab(tab)} />}

      {loading && !error && (
        <div className="space-y-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      )}

      {!loading && !error && tab === 'overview' && overview && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Users', value: overview.users },
              { label: 'Published', value: overview.published },
              { label: 'Drafts', value: overview.drafts },
              { label: 'Open reports', value: overview.openReports },
              { label: 'Extraction jobs', value: overview.pendingExtractions },
              { label: 'Sources unavailable', value: overview.sourcesUnavailable },
              { label: 'Total opportunities', value: overview.opportunities },
              { label: 'AI assist', value: overview.aiAssist ? 'On' : 'Off' },
            ].map((item) => (
              <div key={item.label} className="card p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">{item.label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-100">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card p-4">
              <h2 className="text-[15px] font-semibold text-slate-100">Verification status</h2>
              <ul className="mt-3 space-y-2">
                {overview.verification.map((row) => (
                  <li key={row.verification_status} className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-400">
                      {VERIFICATION_LABELS[row.verification_status] ?? row.verification_status}
                    </span>
                    <span className="tabular-nums text-slate-200">{row.count}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card p-4">
              <h2 className="text-[15px] font-semibold text-slate-100">Categories</h2>
              <ul className="mt-3 space-y-2">
                {overview.categories.map((row) => (
                  <li key={row.category} className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-400">{CATEGORY_LABELS[row.category] ?? row.category}</span>
                    <span className="tabular-nums text-slate-200">{row.count}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="card p-4">
            <h2 className="text-[15px] font-semibold text-slate-100">Recent moderation activity</h2>
            {overview.recentAudit.length === 0 ? (
              <p className="mt-2 text-[12px] text-slate-500">No actions recorded yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {overview.recentAudit.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[12px]">
                    <span className="text-slate-300">
                      <span className="font-medium text-slate-200">{row.action}</span>
                      {row.detail ? ` — ${row.detail}` : ''}
                    </span>
                    <span className="text-[11px] text-slate-600">
                      {row.actor ?? 'system'} · {relativeTime(row.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {!loading && !error && tab === 'review' && (
        <div className="space-y-2.5">
          {review.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck size={18} />}
              title="Nothing waiting for review"
              description="Draft submissions from students and imports will appear here for approval."
            />
          ) : (
            review.map((item) => (
              <article key={item.id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{CATEGORY_LABELS[item.category] ?? item.category}</Badge>
                      <Badge tone="warning">Draft</Badge>
                      {item.isSample && <Badge tone="info">Sample</Badge>}
                      {item.requirementCount === 0 && <Badge tone="danger">No requirements</Badge>}
                    </div>
                    <h3 className="mt-1.5 text-[14px] font-semibold text-slate-100">{item.title}</h3>
                    <p className="mt-0.5 text-[12px] text-slate-500">
                      {item.organizationName} · deadline {formatDate(item.applicationDeadline)} · created{' '}
                      {formatDate(item.createdAt)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Source: {item.sourceUrl ?? 'missing'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Link to={`/app/opportunities/${item.slug}`} className="btn-secondary text-[12px]">
                      Open
                    </Link>
                    <Button size="sm" onClick={() => void openEditor(item.id)} loading={busyId === item.id}>
                      <Pencil size={12} /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void reviewAction(item.id, 'publish')}
                      disabled={busyId === item.id || !item.sourceUrl}
                    >
                      <CheckCircle2 size={12} /> Publish
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void reviewAction(item.id, 'reject')}
                      disabled={busyId === item.id}
                    >
                      <XCircle size={12} /> Reject
                    </Button>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {!loading && !error && tab === 'reports' && (
        <div className="space-y-2.5">
          {reports.length === 0 ? (
            <EmptyState
              icon={<Flag size={18} />}
              title="No open reports"
              description="Reports about incorrect deadlines, links or eligibility will appear here."
            />
          ) : (
            reports.map((report) => (
              <article key={report.id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="warning">{report.reason}</Badge>
                      <span className="text-[11px] text-slate-600">{relativeTime(report.createdAt)}</span>
                    </div>
                    <h3 className="mt-1.5 text-[14px] font-semibold text-slate-100">
                      {report.opportunityTitle}
                    </h3>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-slate-400">{report.message}</p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Reported by {report.reporter ?? 'anonymous'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Link
                      to={`/app/opportunities/${report.opportunitySlug}`}
                      className="btn-secondary text-[12px]"
                    >
                      Open <ExternalLink size={11} />
                    </Link>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setResolveTarget(report);
                        setResolveStatus('resolved');
                        setResolveNote('');
                      }}
                    >
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setResolveTarget(report);
                        setResolveStatus('dismissed');
                        setResolveNote('');
                      }}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {!loading && !error && tab === 'sources' && (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] text-slate-500">
              Checks fetch the source and application URLs. Private network addresses are blocked.
            </p>
            <Button onClick={runBatch} loading={loading}>
              <RefreshCw size={13} /> Check 5 oldest sources
            </Button>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[12px]">
              <thead className="border-b border-white/[0.07] text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Opportunity</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Last checked</th>
                  <th className="px-3 py-2.5 font-medium">Deadline</th>
                  <th className="px-3 py-2.5 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {sources.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2.5">
                      <Link to={`/app/opportunities/${row.slug}`} className="text-slate-200 hover:text-accent-200">
                        {row.title}
                      </Link>
                      <p className="text-[10px] text-slate-600">{row.organizationName}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        tone={
                          row.verificationStatus === 'verified'
                            ? 'success'
                            : row.verificationStatus === 'source_unavailable'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {VERIFICATION_LABELS[row.verificationStatus] ?? row.verificationStatus}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-slate-400">
                      {row.lastVerifiedAt ? relativeTime(row.lastVerifiedAt) : 'Never'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-400">{formatDate(row.deadline)}</td>
                    <td className="px-3 py-2.5">
                      <Button
                        size="sm"
                        onClick={() => void verifyOne(row.id)}
                        loading={busyId === row.id}
                        disabled={!row.sourceUrl}
                      >
                        Check now
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && !error && tab === 'extractions' && (
        <div className="space-y-2.5">
          {extractions.length === 0 ? (
            <EmptyState
              icon={<FileSearch size={18} />}
              title="No extraction jobs"
              description="URL, text and file imports will be listed here with their outcome."
            />
          ) : (
            extractions.map((job) => (
              <article key={job.id} className="card p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        tone={
                          job.status === 'failed'
                            ? 'danger'
                            : job.status === 'published'
                              ? 'success'
                              : job.status === 'completed'
                                ? 'info'
                                : 'warning'
                        }
                      >
                        {job.status}
                      </Badge>
                      <Badge>{job.inputType}</Badge>
                      <Badge tone="accent">{job.engine}</Badge>
                    </div>
                    <p className="mt-1.5 truncate text-[12px] text-slate-300">
                      {job.sourceUrl ?? job.inputExcerpt ?? '(no excerpt)'}
                    </p>
                    {job.error && <p className="mt-1 text-[11px] text-danger">{job.error}</p>}
                    <p className="mt-1 text-[10px] text-slate-600">
                      {job.submittedBy ?? 'unknown'} · {formatDateTime(job.createdAt)}
                    </p>
                  </div>
                  {job.opportunityId && (
                    <Link to="/app/admin" className="text-[11px] text-accent-300">
                      Published
                    </Link>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {!loading && !error && tab === 'organizations' && (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[12px]">
            <thead className="border-b border-white/[0.07] text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2.5 font-medium">Organisation</th>
                <th className="px-3 py-2.5 font-medium">Slug</th>
                <th className="px-3 py-2.5 font-medium">Opportunities</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {organizations.map((org) => (
                <tr key={org.id}>
                  <td className="px-3 py-2.5 text-slate-200">{org.name}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">{org.slug}</td>
                  <td className="px-3 py-2.5 text-slate-400">{org.opportunityCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title={resolveStatus === 'resolved' ? 'Resolve report' : 'Dismiss report'}
        description={resolveTarget?.opportunityTitle}
        footer={
          <>
            <Button onClick={() => setResolveTarget(null)}>Cancel</Button>
            <Button variant="primary" onClick={resolveReport}>
              {resolveStatus === 'resolved' ? 'Mark resolved' : 'Dismiss'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="rounded-lg border border-white/[0.06] bg-ink-900/50 p-2.5 text-[12px] text-slate-400">
            {resolveTarget?.message}
          </p>
          <Field label="Resolution note" htmlFor="resolution" hint="Optional, stored in the audit trail.">
            <Textarea
              id="resolution"
              value={resolveNote}
              onChange={(event) => setResolveNote(event.target.value)}
              placeholder="Checked source — deadline updated to 30 June."
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit opportunity"
        description="Changes are validated server-side. Publishing requires a source URL."
        size="lg"
      >
        <OpportunityForm
          values={editValues}
          onChange={setEditValues}
          onSubmit={saveEdit}
          submitting={savingEdit}
          isAdmin
          submitLabel="Save & publish"
          secondaryLabel="Close"
          onSecondary={() => setEditOpen(false)}
          notice={<ErrorState message="Editing replaces the structured requirements with the rows below." />}
        />
      </Modal>

      <p className="mt-6 flex items-center gap-1.5 text-[11px] text-slate-600">
        <TriangleAlert size={12} /> Verification is a real HTTP check of the recorded source — never an
        AI confidence score.
      </p>
    </div>
  );
}
