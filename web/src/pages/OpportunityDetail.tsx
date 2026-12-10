import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  Globe2,
  GraduationCap,
  Link2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wifi,
  Wallet,
} from 'lucide-react';
import { api, errorMessage, type Opportunity } from '../lib/api';
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  CATEGORY_LABELS,
  ELIGIBILITY_TONE,
  EDUCATION_LABELS,
  VERIFICATION_LABELS,
  deadlineLabel,
  formatDate,
  formatDateTime,
  relativeTime,
} from '../lib/format';
import { cn } from '../lib/cn';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EligibilityPanel } from '../components/EligibilityPanel';
import {
  Badge,
  Button,
  ErrorState,
  Field,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui';

const REPORT_REASONS = [
  { value: 'deadline', label: 'Deadline looks wrong' },
  { value: 'eligibility', label: 'Eligibility requirement is wrong' },
  { value: 'link', label: 'Application or source link is broken' },
  { value: 'amount', label: 'Funding amount or cost is wrong' },
  { value: 'outdated', label: 'Information looks outdated' },
  { value: 'other', label: 'Something else' },
];

function Fact({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof MapPin;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2.5 py-2">
      <Icon size={14} className="mt-0.5 shrink-0 text-slate-500" />
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wider text-slate-600">{label}</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-300">{value}</p>
      </div>
    </div>
  );
}

export default function OpportunityDetail() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<Opportunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('deadline');
  const [reportMessage, setReportMessage] = useState('');
  const [reportSending, setReportSending] = useState(false);
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const load = async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api.get<Opportunity>(`/api/opportunities/${encodeURIComponent(slug)}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const toggleSave = async () => {
    if (!data) return;
    setSaving(true);
    try {
      if (data.saved) {
        await api.delete(`/api/opportunities/${data.id}/save`);
        setData({ ...data, saved: false });
        toast.info('Removed from saved');
      } else {
        await api.post(`/api/opportunities/${data.id}/save`, {});
        setData({ ...data, saved: true });
        toast.success('Saved', 'You will see its deadline on your dashboard.');
      }
    } catch (err) {
      toast.error('Could not update saved list', errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const addToTracker = async () => {
    if (!data) return;
    setTracking(true);
    try {
      const application = await api.post<{ id: string; status: string }>('/api/applications', {
        opportunityId: data.id,
      });
      setData({ ...data, application });
      toast.success('Added to your tracker', 'Change the status as you prepare and apply.');
    } catch (err) {
      toast.error('Could not add to tracker', errorMessage(err));
    } finally {
      setTracking(false);
    }
  };

  const updateApplicationStatus = async (status: string) => {
    if (!data?.application) return;
    try {
      await api.patch(`/api/applications/${data.application.id}`, { status });
      setData({ ...data, application: { ...data.application, status } });
      toast.success('Status updated', APPLICATION_STATUS_LABELS[status]);
    } catch (err) {
      toast.error('Could not update status', errorMessage(err));
    }
  };

  const submitReport = async () => {
    if (!data) return;
    if (reportMessage.trim().length < 5) {
      toast.error('Add a little more detail', 'Tell us what looks wrong so we can check it.');
      return;
    }
    setReportSending(true);
    try {
      await api.post(`/api/opportunities/${data.id}/report`, {
        opportunityId: data.id,
        reason: reportReason,
        message: reportMessage.trim(),
      });
      setReportOpen(false);
      setReportMessage('');
      toast.success('Report submitted', 'An administrator will review it against the source.');
    } catch (err) {
      toast.error('Could not submit report', errorMessage(err));
    } finally {
      setReportSending(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-2/3" />
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Skeleton className="h-48 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link to="/app/explore" className="inline-flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-slate-200">
          <ArrowLeft size={13} /> Back to explore
        </Link>
        <ErrorState message={error ?? 'That opportunity could not be found.'} onRetry={load} />
      </div>
    );
  }

  const deadline = deadlineLabel(data.applicationDeadline);
  const verificationTone =
    data.verificationStatus === 'verified'
      ? 'success'
      : data.verificationStatus === 'source_unavailable'
        ? 'danger'
        : data.verificationStatus === 'outdated'
          ? 'warning'
          : 'info';

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link
          to="/app/explore"
          className="inline-flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-slate-200"
        >
          <ArrowLeft size={13} /> Explore
        </Link>
        <span className="text-slate-700">/</span>
        <span className="truncate text-[12px] text-slate-500">{CATEGORY_LABELS[data.category] ?? data.category}</span>
      </div>

      {data.isSample && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/[0.06] px-3.5 py-2.5">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-info" />
          <p className="text-[12px] leading-relaxed text-info">
            <span className="font-semibold">Sample record.</span> This opportunity was created for the
            demonstration build and is not a live listing. Every detail must be verified on the
            organisation’s source page before you act on it.
          </p>
        </div>
      )}

      <header className="mb-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent">{CATEGORY_LABELS[data.category] ?? data.category}</Badge>
          <Badge tone={verificationTone as 'success' | 'warning' | 'danger' | 'info'}>
            <ShieldCheck size={10} /> {VERIFICATION_LABELS[data.verificationStatus] ?? data.verificationStatus}
          </Badge>
          {data.remote && (
            <Badge>
              <Wifi size={10} /> Remote
            </Badge>
          )}
          {data.status !== 'published' && <Badge tone="warning">Not published</Badge>}
        </div>

        <h1 className="mt-3 text-balance text-2xl font-semibold leading-tight text-slate-50 sm:text-[28px]">
          {data.title}
        </h1>
        <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-slate-400">
          <Building2 size={13} />
          {data.organizationName}
          {data.location && (
            <>
              <span className="text-slate-700">·</span>
              <MapPin size={13} />
              {data.location}
            </>
          )}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant={data.saved ? 'primary' : 'secondary'} onClick={toggleSave} loading={saving}>
            {data.saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
            {data.saved ? 'Saved' : 'Save'}
          </Button>

          {data.application ? (
            <div className="flex items-center gap-2">
              <Select
                aria-label="Application status"
                className="w-auto py-1.5 text-[12px]"
                value={data.application.status}
                onChange={(event) => void updateApplicationStatus(event.target.value)}
              >
                {APPLICATION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {APPLICATION_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
              <Link to="/app/tracker" className="btn-ghost text-[12px]">
                Open tracker
              </Link>
            </div>
          ) : (
            <Button onClick={addToTracker} loading={tracking} disabled={!user}>
              <ClipboardList size={14} /> Add to tracker
            </Button>
          )}

          {data.applicationUrl && (
            <a
              href={data.applicationUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="btn-secondary"
            >
              Official application <ExternalLink size={13} />
            </a>
          )}

          <Button variant="ghost" onClick={() => setReportOpen(true)}>
            <AlertTriangle size={13} /> Report an issue
          </Button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {data.eligibility ? (
            <EligibilityPanel
              result={data.eligibility}
              profileCompleteness={data.profileCompleteness}
            />
          ) : (
            <section className="rounded-xl border border-white/[0.08] bg-ink-850/60 p-4">
              <h2 className="text-[15px] font-semibold text-slate-100">Check your eligibility</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-slate-400">
                {user
                  ? 'Eligibility matching is turned off in your profile. Enable it to see a requirement-by-requirement explanation.'
                  : 'Sign in and complete your student profile to see whether you meet each requirement.'}
              </p>
              <Link to={user ? '/app/profile' : '/login'} className="btn-primary mt-3 text-[12px]">
                {user ? 'Open profile settings' : 'Sign in'}
              </Link>
            </section>
          )}

          <section className="card p-4 sm:p-5">
            <h2 className="text-[15px] font-semibold text-slate-100">About this opportunity</h2>
            <div className="mt-2 space-y-3 text-[13.5px] leading-relaxed text-slate-300">
              {(data.description || data.summary || 'No description has been recorded yet.')
                .split('\n')
                .filter(Boolean)
                .map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
            </div>

            {data.benefits && (
              <div className="mt-5 rounded-lg border border-white/[0.07] bg-ink-900/50 p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <Sparkles size={12} /> What you get
                </p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">{data.benefits}</p>
              </div>
            )}
          </section>

          <section className="card p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-slate-100">Recorded requirements</h2>
              <span className="text-[11px] text-slate-500">
                {data.requirements?.length ?? 0} explicit rule{(data.requirements?.length ?? 0) === 1 ? '' : 's'}
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
              These are the rules taken from the source. Fields below (age, country, education) are
              also evaluated by the engine even when no explicit rule is listed.
            </p>

            {!data.requirements?.length ? (
              <p className="mt-3 rounded-lg border border-white/[0.06] bg-ink-900/40 px-3 py-2.5 text-[12px] text-slate-500">
                No explicit structured requirements are recorded. The eligibility result above is based
                on the profile fields in this listing only.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {data.requirements.map((requirement) => (
                  <li key={requirement.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CheckCircle2 size={13} className="text-accent-400" />
                      <p className="text-[13px] font-medium text-slate-200">{requirement.label}</p>
                      <Badge>{requirement.mandatory ? 'Mandatory' : 'Preference'}</Badge>
                      {requirement.ambiguous && <Badge tone="warning">Ambiguous</Badge>}
                    </div>
                    {requirement.ambiguityNote && (
                      <p className="mt-1.5 text-[12px] leading-relaxed text-warning/90">
                        {requirement.ambiguityNote}
                      </p>
                    )}
                    {requirement.evidenceQuote && (
                      <blockquote className="mt-2 border-l-2 border-white/10 pl-2.5 text-[11px] italic leading-relaxed text-slate-500">
                        “{requirement.evidenceQuote}”
                      </blockquote>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-4 sm:p-5">
            <h2 className="text-[15px] font-semibold text-slate-100">How to apply</h2>
            <div className="mt-2 space-y-3">
              <p className="text-[13px] leading-relaxed text-slate-300">
                {data.applicationInstructions ||
                  'The source does not describe the application process in detail. Open the official page for instructions.'}
              </p>

              {data.requiredDocuments.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Documents to prepare
                  </p>
                  <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
                    {data.requiredDocuments.map((document) => (
                      <li key={document} className="flex items-start gap-1.5 text-[12.5px] text-slate-300">
                        <FileText size={12} className="mt-0.5 shrink-0 text-slate-500" />
                        {document}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {data.applicationUrl && (
                  <a
                    href={data.applicationUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="btn-primary text-[12px]"
                  >
                    Open application <ExternalLink size={12} />
                  </a>
                )}
                {data.sourceUrl && (
                  <a
                    href={data.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="btn-secondary text-[12px]"
                  >
                    <Link2 size={12} /> Original source
                  </a>
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                OPENCALL never submits applications for you. Links open the organisation’s own site.
              </p>
            </div>
          </section>

          <section className="card p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-slate-100">Source &amp; verification</h2>
              <Badge tone={verificationTone as 'success' | 'warning' | 'danger' | 'info'}>
                {VERIFICATION_LABELS[data.verificationStatus] ?? data.verificationStatus}
              </Badge>
            </div>

            <dl className="mt-3 divide-y divide-white/[0.05] text-[12.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-slate-500">Source organisation</dt>
                <dd className="text-slate-300">{data.sourceOrganization ?? data.organizationName}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-slate-500">Source URL</dt>
                <dd className="max-w-[70%] truncate">
                  {data.sourceUrl ? (
                    <a
                      href={data.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-accent-300 hover:text-accent-200"
                    >
                      {data.sourceUrl}
                    </a>
                  ) : (
                    <span className="text-warning">Not recorded</span>
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-slate-500">Last checked</dt>
                <dd className="text-slate-300">
                  {data.lastVerifiedAt ? (
                    <span title={formatDateTime(data.lastVerifiedAt)}>
                      {relativeTime(data.lastVerifiedAt)}
                    </span>
                  ) : (
                    <span className="text-warning">Never — needs review</span>
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-slate-500">Last updated</dt>
                <dd className="text-slate-300">{formatDate(data.updatedAt)}</dd>
              </div>
            </dl>

            {data.evidence && data.evidence.length > 0 && (
              <div className="mt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Evidence extracted from the source
                </p>
                <ul className="mt-2 space-y-2">
                  {data.evidence.map((item) => (
                    <li key={item.id} className="rounded-lg border border-white/[0.06] bg-ink-900/50 p-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-slate-600">{item.field}</p>
                      <p className="mt-1 text-[12px] italic leading-relaxed text-slate-400">
                        “{item.quote}”
                      </p>
                      <p className="mt-1 text-[10px] text-slate-600">
                        Confidence: {item.confidence} · {item.sourceUrl ? 'linked source' : 'no link'}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
              “Verified” means the source link responded and the recorded application details were
              checked. It is never applied because an AI model produced the text.
            </p>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="text-[15px] font-semibold text-slate-100">Key facts</h2>
            <div className="mt-2 divide-y divide-white/[0.05]">
              <Fact
                icon={CalendarClock}
                label="Application deadline"
                value={`${formatDate(data.applicationDeadline)}${
                  deadline.tone === 'passed' ? ' (passed)' : deadline.text.includes('left') ? ` — ${deadline.text}` : ''
                }`}
              />
              {data.deadlineNote && <Fact icon={AlertTriangle} label="Deadline note" value={data.deadlineNote} />}
              <Fact icon={MapPin} label="Location" value={data.location ?? 'Not stated'} />
              <Fact icon={Wifi} label="Participation" value={data.remote ? 'Remote available' : 'In person'} />
              <Fact
                icon={Globe2}
                label="Eligible countries"
                value={
                  data.countriesAccepted.length === 0
                    ? 'Not stated in the source'
                    : data.countriesAccepted.includes('*')
                      ? 'Open internationally'
                      : data.countriesAccepted.join(', ')
                }
              />
              <Fact
                icon={GraduationCap}
                label="Education level"
                value={
                  data.educationLevels.length
                    ? data.educationLevels.map((level) => EDUCATION_LABELS[level] ?? level).join(', ')
                    : 'No specific level stated'
                }
              />
              <Fact
                icon={CheckCircle2}
                label="Age"
                value={
                  data.ageMin !== null || data.ageMax !== null
                    ? `${data.ageMin ?? 'Any'} – ${data.ageMax ?? 'Any'} years`
                    : 'No age restriction stated'
                }
              />
              <Fact
                icon={Wallet}
                label="Cost & funding"
                value={[
                  data.financialRequirement === 'free' || data.financialRequirement === 'none'
                    ? 'No participation fee'
                    : data.financialRequirement === 'paid'
                      ? 'Participation fee applies'
                      : data.financialRequirement === 'varies'
                        ? 'Costs vary'
                        : 'Cost not stated',
                  data.participationCost,
                  data.isPaid ? 'Stipend or prize offered' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
              {data.fieldsOfStudy.length > 0 && (
                <Fact icon={FileText} label="Fields of study" value={data.fieldsOfStudy.join(', ')} />
              )}
            </div>
          </section>

          <section className="card p-4">
            <h2 className="text-[15px] font-semibold text-slate-100">Your status</h2>
            {data.eligibility ? (
              <div className="mt-3">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                    ELIGIBILITY_TONE[data.eligibility.status].badge,
                  )}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', ELIGIBILITY_TONE[data.eligibility.status].dot)} />
                  {data.eligibility.headline}
                </span>
                <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
                  {data.eligibility.summary}
                </p>
                <p className="mt-2 text-[11px] text-slate-600">
                  Checked {relativeTime(data.eligibility.checkedAt)} · deterministic result
                </p>
              </div>
            ) : (
              <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
                Eligibility is not available. Sign in and enable matching in your profile.
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2 border-t border-white/[0.06] pt-3">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-slate-500">Saved</span>
                <span className="text-slate-300">{data.saved ? 'Yes' : 'No'}</span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-slate-500">In tracker</span>
                <span className="text-slate-300">
                  {data.application
                    ? (APPLICATION_STATUS_LABELS[data.application.status] ?? data.application.status)
                    : 'Not added'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-slate-500">Requirements</span>
                <span className="text-slate-300">{data.requirements?.length ?? 0} recorded</span>
              </div>
            </div>
          </section>

          {user?.role === 'admin' && (
            <section className="card p-4">
              <h2 className="text-[15px] font-semibold text-slate-100">Administrator</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
                Review, verify or edit this record from the admin console.
              </p>
              <Button className="mt-3 w-full" onClick={() => navigate('/app/admin')}>
                <ShieldCheck size={13} /> Open admin console
              </Button>
            </section>
          )}

          <section className="rounded-xl border border-white/[0.07] bg-ink-900/40 p-4">
            <p className="text-[11px] leading-relaxed text-slate-500">
              Eligibility is guidance, not an official decision. Requirements change — always confirm
              on the organisation’s page before applying.
            </p>
          </section>
        </aside>
      </div>

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report incorrect information"
        description="Tell us what looks wrong. Reports are checked against the original source by an administrator."
        footer={
          <>
            <Button onClick={() => setReportOpen(false)} disabled={reportSending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submitReport} loading={reportSending}>
              Submit report
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="What is wrong?" htmlFor="report-reason">
            <Select
              id="report-reason"
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
            >
              {REPORT_REASONS.map((reason) => (
                <option key={reason.value} value={reason.value}>
                  {reason.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Details" htmlFor="report-message" hint="Include what you saw and, if possible, where.">
            <Textarea
              id="report-message"
              value={reportMessage}
              onChange={(event) => setReportMessage(event.target.value)}
              placeholder="The deadline shown is 12 May but the source now says 30 June…"
            />
          </Field>
          <p className="text-[11px] leading-relaxed text-slate-500">
            Your report is stored with your account reference. It is used only to correct this listing.
          </p>
        </div>
      </Modal>
    </div>
  );
}
