import type { Db } from '../db.ts';
import {
  ApiError,
  assertSameOrigin,
  json,
  jsonList,
  noContent,
  readJson,
  route,
} from '../lib/http.ts';
import { uuid } from '../lib/crypto.ts';
import { nowIso } from '../lib/utils.ts';
import { applicationCreateSchema, applicationUpdateSchema } from '../lib/schemas.ts';
import { requireUser } from '../auth.ts';
import { getOpportunityRow } from '../services/opportunities.ts';

interface ApplicationRow {
  id: string;
  opportunity_id: string;
  status: string;
  notes: string | null;
  personal_deadline: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  title: string;
  slug: string;
  organization_name: string;
  category: string;
  application_deadline: string | null;
  source_url: string | null;
  application_url: string | null;
  verification_status: string;
}

const SELECT_APPLICATION = `
  SELECT a.*, o.title, o.slug, o.organization_name, o.category, o.application_deadline,
         o.source_url, o.application_url, o.verification_status
    FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
`;

function serialize(row: ApplicationRow) {
  return {
    id: row.id,
    opportunityId: row.opportunity_id,
    status: row.status,
    notes: row.notes,
    personalDeadline: row.personal_deadline,
    submittedAt: row.submitted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    opportunity: {
      id: row.opportunity_id,
      title: row.title,
      slug: row.slug,
      organizationName: row.organization_name,
      category: row.category,
      applicationDeadline: row.application_deadline,
      sourceUrl: row.source_url,
      applicationUrl: row.application_url,
      verificationStatus: row.verification_status,
    },
  };
}

export function applicationRoutes(db: Db) {
  return [
    route(
      'GET',
      '/api/applications',
      (ctx) => {
        const user = requireUser(ctx);
        const rows = ctx.db
          .prepare(`${SELECT_APPLICATION} WHERE a.user_id = ? ORDER BY a.updated_at DESC`)
          .all(user.id) as unknown as ApplicationRow[];
        const counts: Record<string, number> = {
          interested: 0,
          preparing: 0,
          ready: 0,
          submitted: 0,
          accepted: 0,
          rejected: 0,
          withdrawn: 0,
        };
        for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
        return jsonList(rows.map(serialize), { total: rows.length, counts });
      },
      { guard: 'auth' },
    ),

    route(
      'GET',
      '/api/applications/:id',
      (ctx) => {
        const user = requireUser(ctx);
        const row = ctx.db
          .prepare(`${SELECT_APPLICATION} WHERE a.id = ? AND a.user_id = ?`)
          .get(ctx.params.id!, user.id) as unknown as ApplicationRow | undefined;
        if (!row) throw ApiError.notFound('Application not found.');
        const events = ctx.db
          .prepare(
            'SELECT id, from_status, to_status, note, created_at FROM application_events WHERE application_id = ? ORDER BY created_at DESC',
          )
          .all(row.id) as {
          id: string;
          from_status: string | null;
          to_status: string;
          note: string | null;
          created_at: string;
        }[];
        return json({
          ...serialize(row),
          history: events.map((e) => ({
            id: e.id,
            fromStatus: e.from_status,
            toStatus: e.to_status,
            note: e.note,
            createdAt: e.created_at,
          })),
        });
      },
      { guard: 'auth' },
    ),

    route(
      'POST',
      '/api/applications',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(ctx.req, applicationCreateSchema);
        const opportunity = getOpportunityRow(ctx.db, body.opportunityId);
        if (!opportunity) throw ApiError.notFound('Opportunity not found.');
        const existing = ctx.db
          .prepare('SELECT id FROM applications WHERE user_id = ? AND opportunity_id = ?')
          .get(user.id, opportunity.id) as { id: string } | undefined;
        if (existing) throw ApiError.conflict('This opportunity is already in your tracker.');
        const id = uuid();
        const now = nowIso();
        const status = body.status ?? 'interested';
        ctx.db
          .prepare(
            `INSERT INTO applications (id, user_id, opportunity_id, status, notes, personal_deadline,
              submitted_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
          )
          .run(
            id,
            user.id,
            opportunity.id,
            status,
            body.notes ?? null,
            body.personalDeadline ?? null,
            body.submittedAt ?? (status === 'submitted' ? now.slice(0, 10) : null),
            now,
            now,
          );
        ctx.db
          .prepare(
            'INSERT INTO application_events (id, application_id, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?)',
          )
          .run(uuid(), id, null, status, 'Added to tracker', now);
        const row = ctx.db
          .prepare(`${SELECT_APPLICATION} WHERE a.id = ?`)
          .get(id) as unknown as ApplicationRow;
        return json(serialize(row), 201);
      },
      { guard: 'auth' },
    ),

    route(
      'PATCH',
      '/api/applications/:id',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(ctx.req, applicationUpdateSchema);
        const row = ctx.db
          .prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?')
          .get(ctx.params.id!, user.id) as (ApplicationRow & { user_id: string }) | undefined;
        if (!row) throw ApiError.notFound('Application not found.');
        const status = body.status ?? row.status;
        const notes = body.notes !== undefined ? body.notes : row.notes;
        const personalDeadline =
          body.personalDeadline !== undefined ? body.personalDeadline : row.personal_deadline;
        const submittedAt =
          body.submittedAt !== undefined
            ? body.submittedAt
            : status === 'submitted' && !row.submitted_at
              ? nowIso().slice(0, 10)
              : row.submitted_at;
        const now = nowIso();
        ctx.db
          .prepare(
            'UPDATE applications SET status = ?, notes = ?, personal_deadline = ?, submitted_at = ?, updated_at = ? WHERE id = ?',
          )
          .run(status, notes ?? null, personalDeadline ?? null, submittedAt ?? null, now, row.id);
        if (status !== row.status) {
          ctx.db
            .prepare(
              'INSERT INTO application_events (id, application_id, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?)',
            )
            .run(uuid(), row.id, row.status, status, null, now);
        }
        const updated = ctx.db
          .prepare(`${SELECT_APPLICATION} WHERE a.id = ?`)
          .get(row.id) as unknown as ApplicationRow;
        return json(serialize(updated));
      },
      { guard: 'auth' },
    ),

    route(
      'DELETE',
      '/api/applications/:id',
      (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const result = ctx.db
          .prepare('DELETE FROM applications WHERE id = ? AND user_id = ?')
          .run(ctx.params.id!, user.id);
        if (!result.changes) throw ApiError.notFound('Application not found.');
        return noContent();
      },
      { guard: 'auth' },
    ),
  ];
}
