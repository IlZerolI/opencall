import { Link } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Building2, CalendarClock, MapPin, Wifi } from 'lucide-react';
import type { OpportunityListItem } from '../lib/api';
import {
  CATEGORY_LABELS,
  ELIGIBILITY_LABELS,
  ELIGIBILITY_TONE,
  deadlineLabel,
} from '../lib/format';
import { cn } from '../lib/cn';
import { Badge } from './ui';

const TONE_COLOR: Record<string, string> = {
  calm: 'text-slate-400',
  soon: 'text-warning',
  urgent: 'text-danger',
  passed: 'text-slate-600',
  unknown: 'text-slate-500',
};

export function OpportunityCard({
  opportunity,
  onToggleSave,
  saving = false,
}: {
  opportunity: OpportunityListItem;
  onToggleSave?: (opportunity: OpportunityListItem) => void;
  saving?: boolean;
}) {
  const deadline = deadlineLabel(opportunity.applicationDeadline);
  const eligibility = opportunity.eligibility;
  const tone = eligibility ? ELIGIBILITY_TONE[eligibility.status] : null;

  return (
    <article className="group relative flex h-full flex-col rounded-xl border border-white/[0.07] bg-ink-850/70 p-4 transition-colors hover:border-white/[0.14] hover:bg-ink-800/60">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent">{CATEGORY_LABELS[opportunity.category] ?? opportunity.category}</Badge>
          {opportunity.remote && (
            <Badge>
              <Wifi size={10} /> Remote
            </Badge>
          )}
          {opportunity.isSample && (
            <Badge tone="info" className="border-info/20 bg-info/[0.07]">
              Sample
            </Badge>
          )}
        </div>
        {onToggleSave && (
          <button
            type="button"
            disabled={saving}
            onClick={() => onToggleSave(opportunity)}
            className={cn(
              'shrink-0 rounded-lg border p-1.5 transition-colors',
              opportunity.saved
                ? 'border-accent-400/30 bg-accent-500/10 text-accent-300'
                : 'border-transparent text-slate-500 hover:border-white/10 hover:bg-white/5 hover:text-slate-200',
            )}
            aria-label={opportunity.saved ? 'Remove from saved' : 'Save opportunity'}
            aria-pressed={opportunity.saved}
          >
            {opportunity.saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
          </button>
        )}
      </div>

      <h3 className="text-[15px] font-semibold leading-snug text-slate-100">
        <Link
          to={`/app/opportunities/${opportunity.slug}`}
          className="transition-colors hover:text-accent-200 after:absolute after:inset-0 after:content-['']"
        >
          {opportunity.title}
        </Link>
      </h3>

      <p className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-500">
        <Building2 size={12} className="shrink-0" />
        <span className="truncate">{opportunity.organizationName}</span>
      </p>

      <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-slate-400">
        {opportunity.summary || 'No summary recorded for this opportunity yet.'}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px]">
        <span className={cn('flex items-center gap-1.5', TONE_COLOR[deadline.tone])}>
          <CalendarClock size={12} />
          {deadline.text}
        </span>
        <span className="flex items-center gap-1.5 text-slate-500">
          {opportunity.remote ? <Wifi size={12} /> : <MapPin size={12} />}
          <span className="max-w-[11rem] truncate">
            {opportunity.remote ? 'Online' : (opportunity.location ?? 'Location not listed')}
          </span>
        </span>
      </div>

      <div className="mt-auto flex items-end justify-between gap-2 pt-3">
        {eligibility && tone ? (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium',
              tone.badge,
            )}
            title={eligibility.summary}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} />
            {ELIGIBILITY_LABELS[eligibility.status]}
          </span>
        ) : (
          <span className="text-[11px] text-slate-600">Sign in to check eligibility</span>
        )}
        {opportunity.countriesAccepted?.includes('*') && (
          <span className="text-[11px] text-slate-600">International</span>
        )}
      </div>
    </article>
  );
}

export function OpportunityCardSkeleton() {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-ink-850/70 p-4">
      <div className="flex gap-2">
        <div className="h-4 w-20 animate-pulse rounded bg-ink-800" />
        <div className="h-4 w-14 animate-pulse rounded bg-ink-800" />
      </div>
      <div className="mt-3 h-4 w-4/5 animate-pulse rounded bg-ink-800" />
      <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-ink-800" />
      <div className="mt-3 h-3 w-full animate-pulse rounded bg-ink-800" />
      <div className="mt-1.5 h-3 w-2/3 animate-pulse rounded bg-ink-800" />
      <div className="mt-4 h-5 w-24 animate-pulse rounded bg-ink-800" />
    </div>
  );
}
