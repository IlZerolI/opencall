import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleHelp,
  MinusCircle,
  ShieldQuestion,
} from 'lucide-react';
import type { EligibilityResult, RequirementEvaluation } from '../lib/api';
import {
  ELIGIBILITY_LABELS,
  ELIGIBILITY_TONE,
  titleCase,
} from '../lib/format';
import { cn } from '../lib/cn';

const STATUS_ICON = {
  satisfied: CheckCircle2,
  not_satisfied: MinusCircle,
  unknown: CircleHelp,
  ambiguous: ShieldQuestion,
  manual_check: ShieldQuestion,
  preference_conflict: AlertTriangle,
  not_applicable: CircleHelp,
} as const;

const STATUS_TEXT = {
  satisfied: 'Satisfied',
  not_satisfied: 'Not satisfied',
  unknown: 'Needs profile information',
  ambiguous: 'Ambiguous in source',
  manual_check: 'Check manually',
  preference_conflict: 'Preference conflict',
  not_applicable: 'Not applicable',
} as const;

const STATUS_COLOR = {
  satisfied: 'text-success',
  not_satisfied: 'text-danger',
  unknown: 'text-info',
  ambiguous: 'text-warning',
  manual_check: 'text-warning',
  preference_conflict: 'text-warning',
  not_applicable: 'text-slate-500',
} as const;

const MISSING_LABELS: Record<string, string> = {
  age: 'Age',
  country: 'Country',
  educationLevel: 'Education level',
  fieldOfStudy: 'Field of study',
  languages: 'Languages',
  financialConstraint: 'Financial constraints',
};

function RequirementRow({ row }: { row: RequirementEvaluation }) {
  const Icon = STATUS_ICON[row.status] ?? CircleHelp;
  return (
    <li className="border-b border-white/[0.05] py-2.5 last:border-0">
      <div className="flex items-start gap-2.5">
        <Icon size={15} className={cn('mt-0.5 shrink-0', STATUS_COLOR[row.status])} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-[13px] font-medium leading-5 text-slate-200">{row.label}</p>
            <span className="rounded bg-white/[0.04] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-500">
              {row.mandatory ? 'Mandatory' : 'Preference'}
            </span>
            <span className={cn('text-[10px] font-medium uppercase tracking-wide', STATUS_COLOR[row.status])}>
              {STATUS_TEXT[row.status]}
            </span>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-400">{row.detail}</p>
          {row.evidence?.quote && (
            <blockquote className="mt-2 border-l-2 border-accent-500/40 pl-2.5 text-[11px] italic leading-relaxed text-slate-500">
              “{row.evidence.quote.slice(0, 320)}”
              {row.evidence.url && (
                <a
                  href={row.evidence.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="ml-1 not-italic text-accent-300 hover:text-accent-200"
                >
                  source
                </a>
              )}
            </blockquote>
          )}
        </div>
      </div>
    </li>
  );
}

export function EligibilityPanel({
  result,
  profileCompleteness,
  compact = false,
}: {
  result: EligibilityResult;
  profileCompleteness?: number | null;
  compact?: boolean;
}) {
  const tone = ELIGIBILITY_TONE[result.status];
  const groups = [
    { title: 'Not satisfied', rows: result.evaluated.filter((r) => r.status === 'not_satisfied') },
    {
      title: 'Needs your input',
      rows: result.evaluated.filter((r) => r.status === 'unknown'),
    },
    {
      title: 'Ambiguous or manual checks',
      rows: result.evaluated.filter(
        (r) => r.status === 'ambiguous' || r.status === 'manual_check',
      ),
    },
    {
      title: 'Preference notes',
      rows: result.evaluated.filter((r) => r.status === 'preference_conflict'),
    },
    { title: 'Satisfied', rows: result.evaluated.filter((r) => r.status === 'satisfied') },
  ].filter((group) => group.rows.length > 0);

  return (
    <section className={cn('overflow-hidden rounded-xl border', tone.panel)} aria-live="polite">
      <div className="border-b border-white/[0.06] px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide',
              tone.badge,
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} />
            {ELIGIBILITY_LABELS[result.status]}
          </span>
          <span className="text-[11px] text-slate-500">
            {result.counts.total} requirement{result.counts.total === 1 ? '' : 's'} evaluated
            {result.evidenceCoverage !== 'high' && ' · some need your confirmation'}
          </span>
        </div>
        <h3 className="mt-2.5 text-[15px] font-semibold text-slate-100">
          {result.headline} — here is why
        </h3>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-slate-300">{result.summary}</p>

        {result.deadlinePassed && (
          <p className="mt-2 flex items-start gap-1.5 text-[12px] text-warning">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            The published deadline has passed. A new round may be announced on the source.
          </p>
        )}

        {result.missingProfileInfo.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400">Missing from your profile:</span>
            {result.missingProfileInfo.map((field) => (
              <span key={field} className="chip">
                {MISSING_LABELS[field] ?? titleCase(field)}
              </span>
            ))}
            <Link
              to="/app/profile"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-300 hover:text-accent-200"
            >
              Update profile <ArrowRight size={11} />
            </Link>
          </div>
        )}
      </div>

      <div className="px-4 py-1 sm:px-5">
        {groups.map((group) => (
          <div key={group.title} className="border-b border-white/[0.05] py-2 last:border-0">
            <p className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {group.title} ({group.rows.length})
            </p>
            <ul>
              {group.rows.map((row) => (
                <RequirementRow key={row.id} row={row} />
              ))}
            </ul>
          </div>
        ))}
        {!compact && (
          <p className="pb-3 pt-2 text-[11px] leading-relaxed text-slate-500">
            This result is computed by deterministic rules from the requirements recorded for this
            opportunity and the answers in your profile ({profileCompleteness ?? 0}% complete). It is
            not a prediction, and it is not an official decision — the organisation makes that call.
            Requirement quotes link to the original source.
          </p>
        )}
      </div>
    </section>
  );
}

export function EligibilityMiniBadge({ status }: { status: keyof typeof ELIGIBILITY_LABELS }) {
  const tone = ELIGIBILITY_TONE[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium',
        tone.badge,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} />
      {ELIGIBILITY_LABELS[status]}
    </span>
  );
}
