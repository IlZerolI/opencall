import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  Link2,
  Loader2,
  PencilLine,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api, errorMessage, type ExtractionJob } from '../lib/api';
import { cn } from '../lib/cn';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  OpportunityForm,
  emptyForm,
  formToPayload,
  valuesFromExtraction,
  type OpportunityFormValues,
} from '../components/OpportunityForm';
import { Badge, Button, ErrorState, Field, Input, Textarea } from '../components/ui';

type Mode = 'url' | 'text' | 'file' | 'manual';

const MODES: { value: Mode; label: string; icon: typeof Link2; hint: string }[] = [
  { value: 'url', label: 'From a URL', icon: Link2, hint: 'Fetch a public announcement page.' },
  { value: 'text', label: 'Paste text', icon: FileText, hint: 'Use the announcement copy.' },
  { value: 'file', label: 'Upload a file', icon: Upload, hint: 'PDF or .txt, up to 5 MB.' },
  { value: 'manual', label: 'Manual entry', icon: PencilLine, hint: 'Type everything yourself.' },
];

export default function ImportOpportunity() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';

  const [mode, setMode] = useState<Mode>('url');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<ExtractionJob | null>(null);
  const [values, setValues] = useState<OpportunityFormValues>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const extracted = job?.fields
    ? Object.fromEntries(
        Object.entries(job.fields).map(([key, value]) => [
          key,
          { confidence: value.confidence, evidence: value.evidence },
        ]),
      )
    : undefined;

  const reset = () => {
    setJob(null);
    setShowForm(false);
    setValues(emptyForm);
    setError(null);
  };

  const runExtraction = async () => {
    setError(null);
    if (mode === 'manual') {
      setValues(emptyForm);
      setShowForm(true);
      return;
    }
    if (mode === 'url' && !/^https?:\/\/\S+\.\S+/.test(url.trim())) {
      setError('Enter a full public URL including https://');
      return;
    }
    if (mode === 'text' && text.trim().length < 60) {
      setError('Paste at least a few sentences of the announcement.');
      return;
    }
    if (mode === 'file' && !file) {
      setError('Choose a PDF or text file.');
      return;
    }

    setExtracting(true);
    try {
      let result: { job: ExtractionJob };
      if (mode === 'file' && file) {
        result = await api.upload<{ job: ExtractionJob }>('/api/extract/file', file);
      } else {
        result = await api.post<{ job: ExtractionJob }>('/api/extract', {
          inputType: mode,
          url: mode === 'url' ? url.trim() : undefined,
          text: mode === 'text' ? text : undefined,
        });
      }
      setJob(result.job);
      const next = valuesFromExtraction(result.job.fields as never);
      next.sourceUrl = result.job.sourceUrl ?? (mode === 'url' ? url.trim() : '');
      setValues(next);
      setShowForm(true);
      toast.success(
        'Extraction complete',
        `${Object.keys(result.job.fields).length} fields found using ${result.job.engine === 'rules+ai' ? 'rules + AI review' : 'deterministic rules'}.`,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setExtracting(false);
    }
  };

  const submit = async (status: 'draft' | 'published') => {
    setSubmitting(true);
    setError(null);
    try {
      const payload = formToPayload(values, status);
      payload.evidence = Object.entries(job?.fields ?? {})
        .filter(([, field]) => Boolean(field.evidence))
        .slice(0, 20)
        .map(([field, value]) => ({
          field,
          quote: String(value.evidence),
          sourceUrl: values.sourceUrl || null,
          confidence: value.confidence,
        }));

      const created = job
        ? await api.post<{ slug: string }>(`/api/extract/${job.id}/publish`, payload)
        : await api.post<{ slug: string }>('/api/opportunities', payload);

      toast.success(
        isAdmin ? 'Opportunity saved' : 'Submitted for review',
        isAdmin
          ? 'You can run a source verification check in the admin console.'
          : 'An administrator will check it against the source before it is published.',
      );
      navigate(`/app/opportunities/${created.slug}`);
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Add an opportunity</h1>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-400">
          Extract a structured record from a public announcement, then review every field before it is
          saved. Nothing is invented: unknown stays unknown.
        </p>
      </div>

      {!showForm && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {MODES.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setMode(item.value);
                  setError(null);
                }}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  mode === item.value
                    ? 'border-accent-400/50 bg-accent-500/[0.08]'
                    : 'border-white/[0.07] bg-ink-850/60 hover:border-white/15',
                )}
                aria-pressed={mode === item.value}
              >
                <item.icon size={15} className={mode === item.value ? 'text-accent-300' : 'text-slate-500'} />
                <p className="mt-2 text-[12px] font-medium text-slate-200">{item.label}</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{item.hint}</p>
              </button>
            ))}
          </div>

          <div className="card space-y-4 p-4 sm:p-5">
            {error && (
              <div role="alert" className="rounded-lg border border-danger/25 bg-danger/[0.07] px-3 py-2.5 text-[13px] text-danger">
                {error}
              </div>
            )}

            {mode === 'url' && (
              <Field
                label="Public announcement URL"
                htmlFor="extract-url"
                hint="Only public http(s) pages on the open internet. Local and private addresses are blocked."
              >
                <Input
                  id="extract-url"
                  type="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://organisation.org/opportunities/summer-programme"
                />
              </Field>
            )}

            {mode === 'text' && (
              <Field
                label="Announcement text"
                htmlFor="extract-text"
                hint="Paste the full announcement. Dates labelled as deadlines are extracted with a supporting quote."
              >
                <Textarea
                  id="extract-text"
                  className="min-h-[220px]"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Applications are open to undergraduate students worldwide…"
                />
              </Field>
            )}

            {mode === 'file' && (
              <Field label="PDF or text file" htmlFor="extract-file" hint="Maximum 5 MB. Scanned PDFs without text need pasting instead.">
                <input
                  id="extract-file"
                  type="file"
                  accept=".pdf,.txt,.md,text/plain,application/pdf"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  className="block w-full cursor-pointer rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-[13px] text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-ink-700 file:px-2.5 file:py-1.5 file:text-[12px] file:text-slate-200"
                />
              </Field>
            )}

            {mode === 'manual' && (
              <p className="text-[13px] leading-relaxed text-slate-400">
                You will get a blank structured form. Use this for opportunities you already know, and
                always add the original source URL so others can check it.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
                <Sparkles size={12} className="mt-0.5 shrink-0" />
                Deterministic extraction always runs. If an AI assist is configured, it may only fill
                fields that carry a verbatim quote from the source — otherwise the value is dropped.
              </p>
              <Button variant="primary" onClick={runExtraction} loading={extracting}>
                {extracting && <Loader2 size={14} className="animate-spin" />}
                {mode === 'manual' ? 'Open blank form' : 'Extract details'}
              </Button>
            </div>
          </div>
        </>
      )}

      {showForm && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={reset}>
              <ArrowLeft size={14} /> Start over
            </Button>
            {job && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="accent">
                  {job.engine === 'rules+ai' ? 'Rules + AI review' : 'Deterministic rules'}
                </Badge>
                <Badge>{Object.keys(job.fields).length} fields extracted</Badge>
                {job.missing.length > 0 && <Badge tone="warning">{job.missing.length} not found</Badge>}
              </div>
            )}
          </div>

          {job && job.warnings.length > 0 && (
            <details className="mb-4 rounded-xl border border-warning/25 bg-warning/[0.06] p-3.5">
              <summary className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-warning">
                <AlertTriangle size={13} /> {job.warnings.length} extraction notes — review before saving
              </summary>
              <ul className="mt-2 space-y-1">
                {job.warnings.slice(0, 12).map((warning, index) => (
                  <li key={index} className="text-[11px] leading-relaxed text-slate-400">
                    · {warning}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <OpportunityForm
            values={values}
            onChange={setValues}
            onSubmit={submit}
            submitting={submitting}
            isAdmin={isAdmin}
            extracted={extracted}
            submitLabel={isAdmin ? 'Publish opportunity' : 'Submit for review'}
            notice={
              error ? (
                <ErrorState message={error} />
              ) : (
                <div className="rounded-xl border border-white/[0.07] bg-ink-900/40 px-3.5 py-2.5">
                  <p className="text-[12px] leading-relaxed text-slate-400">
                    Review every field. Anything extracted without a quote should be confirmed against
                    the source before publishing.
                  </p>
                </div>
              )
            }
          />
        </>
      )}
    </div>
  );
}
