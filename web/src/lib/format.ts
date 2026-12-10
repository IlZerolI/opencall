import type { EligibilityStatus } from './api';

export const CATEGORY_LABELS: Record<string, string> = {
  scholarship: 'Scholarship',
  internship: 'Internship',
  hackathon: 'Hackathon',
  competition: 'Competition',
  research: 'Research',
  grant: 'Grant',
  student_programme: 'Student programme',
  fellowship: 'Fellowship',
  education: 'Education',
  other: 'Other',
};

export const EDUCATION_LABELS: Record<string, string> = {
  high_school: 'High school',
  undergraduate: 'Undergraduate',
  graduate: 'Master’s / graduate',
  phd: 'PhD / doctoral',
  other: 'Other',
};

export const APPLICATION_STATUSES = [
  'interested',
  'preparing',
  'ready',
  'submitted',
  'accepted',
  'rejected',
  'withdrawn',
] as const;

export const APPLICATION_STATUS_LABELS: Record<string, string> = {
  interested: 'Interested',
  preparing: 'Preparing',
  ready: 'Ready to apply',
  submitted: 'Submitted',
  accepted: 'Accepted',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const VERIFICATION_LABELS: Record<string, string> = {
  verified: 'Verified source',
  needs_review: 'Needs review',
  outdated: 'Outdated',
  source_unavailable: 'Source unavailable',
};

export const ELIGIBILITY_LABELS: Record<EligibilityStatus, string> = {
  eligible: 'Eligible',
  potentially_eligible: 'Potentially eligible',
  not_eligible: 'Not eligible',
  insufficient_information: 'Insufficient information',
};

export const ELIGIBILITY_TONE: Record<
  EligibilityStatus,
  { badge: string; dot: string; panel: string; text: string }
> = {
  eligible: {
    badge: 'border-success/30 bg-success/10 text-success',
    dot: 'bg-success',
    panel: 'border-success/25 bg-success/[0.06]',
    text: 'text-success',
  },
  potentially_eligible: {
    badge: 'border-warning/30 bg-warning/10 text-warning',
    dot: 'bg-warning',
    panel: 'border-warning/25 bg-warning/[0.06]',
    text: 'text-warning',
  },
  not_eligible: {
    badge: 'border-danger/30 bg-danger/10 text-danger',
    dot: 'bg-danger',
    panel: 'border-danger/25 bg-danger/[0.06]',
    text: 'text-danger',
  },
  insufficient_information: {
    badge: 'border-info/30 bg-info/10 text-info',
    dot: 'bg-info',
    panel: 'border-info/25 bg-info/[0.06]',
    text: 'text-info',
  },
};

export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value.length <= 10 ? `${value}T23:59:59Z` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return 'No deadline listed';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return '—';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function daysUntil(value: string | null | undefined): number | null {
  const date = parseDate(value);
  if (!date) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const targetUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function deadlineLabel(value: string | null | undefined): {
  text: string;
  tone: 'calm' | 'soon' | 'urgent' | 'passed' | 'unknown';
} {
  const days = daysUntil(value);
  if (days === null) return { text: 'Deadline not listed', tone: 'unknown' };
  if (days < 0) return { text: `Closed ${Math.abs(days)}d ago`, tone: 'passed' };
  if (days === 0) return { text: 'Closes today', tone: 'urgent' };
  if (days === 1) return { text: 'Closes tomorrow', tone: 'urgent' };
  if (days <= 7) return { text: `${days} days left`, tone: 'urgent' };
  if (days <= 30) return { text: `${days} days left`, tone: 'soon' };
  return { text: formatDate(value), tone: 'calm' };
}

export function relativeTime(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return '—';
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000_000],
    ['month', 2_592_000_000],
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
  ];
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  for (const [unit, ms] of units) {
    if (abs >= ms) return formatter.format(Math.round(diff / ms), unit);
  }
  return 'just now';
}

export function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function initials(value: string | null | undefined): string {
  if (!value) return 'OC';
  const parts = value.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || 'OC';
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}
