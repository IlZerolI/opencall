import type { Db } from '../db.ts';
import { uuid } from '../lib/crypto.ts';
import { nowIso } from '../lib/utils.ts';

interface DeadlineCandidate {
  title: string;
  slug: string;
  deadline: string;
  source: 'saved' | 'application';
}

/**
 * Materialise in-app deadline reminders. Only runs when the student has
 * explicitly left in-app reminders enabled; no email is ever sent here.
 * One notification per (opportunity, deadline, threshold) via link dedupe.
 */
export function generateDeadlineNotifications(db: Db, userId: string): void {
  const prefs = db
    .prepare('SELECT in_app_reminders, days_before FROM reminder_preferences WHERE user_id = ?')
    .get(userId) as { in_app_reminders: number; days_before: string } | undefined;
  if (!prefs || prefs.in_app_reminders !== 1) return;

  let thresholds: number[] = [14, 7, 3, 1];
  try {
    const parsed = JSON.parse(prefs.days_before);
    if (Array.isArray(parsed)) thresholds = parsed.filter((n) => typeof n === 'number');
  } catch {
    /* defaults */
  }

  const candidates: DeadlineCandidate[] = [];
  const saved = db
    .prepare(
      `SELECT o.title, o.slug, o.application_deadline AS deadline
         FROM saved_opportunities s JOIN opportunities o ON o.id = s.opportunity_id
        WHERE s.user_id = ? AND o.application_deadline IS NOT NULL`,
    )
    .all(userId) as unknown as DeadlineCandidate[];
  candidates.push(...saved.map((s) => ({ ...s, source: 'saved' as const })));

  const tracked = db
    .prepare(
      `SELECT o.title, o.slug, COALESCE(a.personal_deadline, o.application_deadline) AS deadline
         FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
        WHERE a.user_id = ?
          AND COALESCE(a.personal_deadline, o.application_deadline) IS NOT NULL
          AND a.status NOT IN ('accepted','rejected','withdrawn')`,
    )
    .all(userId) as unknown as DeadlineCandidate[];
  candidates.push(...tracked.map((s) => ({ ...s, source: 'application' as const })));

  const now = Date.now();
  const insert = db.prepare(
    'INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)',
  );
  const exists = db.prepare('SELECT id FROM notifications WHERE user_id = ? AND link = ?');

  for (const candidate of candidates) {
    const target = new Date(`${candidate.deadline}T23:59:59Z`).getTime();
    if (Number.isNaN(target)) continue;
    const days = Math.ceil((target - now) / 86_400_000);
    if (days < 0) continue;
    if (!thresholds.includes(days)) continue;
    const link = `/app/opportunities/${candidate.slug}#deadline-${candidate.deadline}`;
    if (exists.get(userId, link)) continue;
    insert.run(
      uuid(),
      userId,
      'deadline',
      days === 0 ? `${candidate.title} closes today` : `${candidate.title} closes in ${days} day${days === 1 ? '' : 's'}`,
      candidate.source === 'application'
        ? 'This is in your application tracker.'
        : 'This is in your saved opportunities.',
      link,
      nowIso(),
    );
  }
}

export function listNotifications(db: Db, userId: string, limit = 30) {
  const rows = db
    .prepare(
      'SELECT id, kind, title, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
    )
    .all(userId, limit) as {
    id: string;
    kind: string;
    title: string;
    body: string;
    link: string | null;
    read_at: string | null;
    created_at: string;
  }[];
  const unread = (
    db
      .prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL')
      .get(userId) as { n: number }
  ).n;
  return {
    notifications: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      link: r.link,
      readAt: r.read_at,
      createdAt: r.created_at,
    })),
    unread,
  };
}
