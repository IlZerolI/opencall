import { z } from 'zod';
import type { Db } from '../db.ts';
import { ApiError, assertSameOrigin, json, jsonList, readJson, route } from '../lib/http.ts';
import { uuid } from '../lib/crypto.ts';
import { nowIso } from '../lib/utils.ts';
import { reportResolveSchema, reviewSchema } from '../lib/schemas.ts';
import { requireAdmin, recordAudit } from '../auth.ts';
import { mapOpportunity, mapRequirement, getRequirements } from '../services/opportunities.ts';
import { checkSourceHealth } from '../services/fetch-url.ts';
import type { OpportunityRow } from '../services/opportunities.ts';

export function adminRoutes(db: Db) {
  return [
    route(
      'GET',
      '/api/admin/overview',
      (ctx) => {
        requireAdmin(ctx);
        const count = (sql: string, ...params: (string | number)[]) =>
          (ctx.db.prepare(sql).get(...params) as { n: number }).n;
        const opportunityStatuses = ctx.db
          .prepare('SELECT status, COUNT(*) AS count FROM opportunities GROUP BY status')
          .all() as { status: string; count: number }[];
        const verification = ctx.db
          .prepare('SELECT verification_status, COUNT(*) AS count FROM opportunities GROUP BY verification_status')
          .all() as { verification_status: string; count: number }[];
        const categories = ctx.db
          .prepare('SELECT category, COUNT(*) AS count FROM opportunities GROUP BY category ORDER BY count DESC')
          .all() as { category: string; count: number }[];
        const audit = ctx.db
          .prepare(
            `SELECT a.id, a.action, a.target_type, a.target_id, a.detail, a.created_at, u.email
               FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
              ORDER BY a.created_at DESC LIMIT 12`,
          )
          .all() as {
          id: string;
          action: string;
          target_type: string | null;
          target_id: string | null;
          detail: string | null;
          created_at: string;
          email: string | null;
        }[];
        return json({
          users: count('SELECT COUNT(*) AS n FROM users'),
          opportunities: count('SELECT COUNT(*) AS n FROM opportunities'),
          published: count("SELECT COUNT(*) AS n FROM opportunities WHERE status='published'"),
          drafts: count("SELECT COUNT(*) AS n FROM opportunities WHERE status='draft'"),
          openReports: count("SELECT COUNT(*) AS n FROM reports WHERE status='open'"),
          pendingExtractions: count("SELECT COUNT(*) AS n FROM extraction_jobs WHERE status IN ('completed','pending','running')"),
          sourcesUnavailable: count("SELECT COUNT(*) AS n FROM opportunities WHERE verification_status='source_unavailable'"),
          opportunityStatuses,
          verification,
          categories,
          recentAudit: audit.map((a) => ({
            id: a.id,
            action: a.action,
            targetType: a.target_type,
            targetId: a.target_id,
            detail: a.detail,
            createdAt: a.created_at,
            actor: a.email,
          })),
          aiAssist: Boolean(process.env.AI_OPENAI_API_KEY),
        });
      },
      { guard: 'admin' },
    ),

    route(
      'GET',
      '/api/admin/opportunities',
      (ctx) => {
        requireAdmin(ctx);
        const status = ctx.url.searchParams.get('status');
        const q = ctx.url.searchParams.get('q');
        const where: string[] = [];
        const params: string[] = [];
        if (status) {
          where.push('status = ?');
          params.push(status);
        }
        if (q) {
          where.push('(title LIKE ? OR organization_name LIKE ?)');
          params.push(`%${q}%`, `%${q}%`);
        }
        const rows = ctx.db
          .prepare(
            `SELECT * FROM opportunities ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
             ORDER BY created_at DESC LIMIT 200`,
          )
          .all(...params) as unknown as OpportunityRow[];
        const requirementMap = getRequirements(ctx.db, rows.map((r) => r.id));
        return jsonList(
          rows.map((row) => ({
            ...mapOpportunity(row),
            description: undefined,
            requirementCount: (requirementMap.get(row.id) ?? []).length,
          })),
          { total: rows.length },
        );
      },
      { guard: 'admin' },
    ),

    route(
      'GET',
      '/api/admin/opportunities/:id',
      (ctx) => {
        requireAdmin(ctx);
        const row = ctx.db.prepare('SELECT * FROM opportunities WHERE id = ?').get(ctx.params.id!) as
          | OpportunityRow
          | undefined;
        if (!row) throw ApiError.notFound('Opportunity not found.');
        const reqs = getRequirements(ctx.db, [row.id]).get(row.id) ?? [];
        const evidence = ctx.db
          .prepare('SELECT * FROM evidence WHERE opportunity_id = ?')
          .all(row.id) as { id: string; field: string; quote: string; source_url: string | null; confidence: string }[];
        const history = ctx.db
          .prepare('SELECT * FROM verification_history WHERE opportunity_id = ? ORDER BY checked_at DESC LIMIT 20')
          .all(row.id) as {
          id: string;
          previous_status: string | null;
          status: string;
          http_status: number | null;
          detail: string | null;
          checked_at: string;
        }[];
        return json({
          ...mapOpportunity(row),
          requirements: reqs.map(mapRequirement),
          evidence: evidence.map((e) => ({
            id: e.id,
            field: e.field,
            quote: e.quote,
            sourceUrl: e.source_url,
            confidence: e.confidence,
          })),
          verificationHistory: history.map((h) => ({
            id: h.id,
            previousStatus: h.previous_status,
            status: h.status,
            httpStatus: h.http_status,
            detail: h.detail,
            checkedAt: h.checked_at,
          })),
        });
      },
      { guard: 'admin' },
    ),

    route(
      'POST',
      '/api/admin/opportunities/:id/review',
      async (ctx) => {
        assertSameOrigin(ctx);
        const admin = requireAdmin(ctx);
        const body = await readJson(ctx.req, reviewSchema);
        const row = ctx.db.prepare('SELECT * FROM opportunities WHERE id = ?').get(ctx.params.id!) as
          | OpportunityRow
          | undefined;
        if (!row) throw ApiError.notFound('Opportunity not found.');

        let status = row.status;
        let verification = row.verification_status;
        if (body.action === 'approve' || body.action === 'publish') {
          if (!row.source_url) {
            throw ApiError.validation('Cannot publish without a source URL.', [
              { path: 'sourceUrl', message: 'Add the original source before publishing.' },
            ]);
          }
          status = 'published';
          if (verification === 'needs_review' && row.last_verified_at) verification = 'verified';
        } else if (body.action === 'reject') {
          status = 'rejected';
        } else if (body.action === 'unpublish') {
          status = 'draft';
        } else if (body.action === 'mark_outdated') {
          verification = 'outdated';
        }

        const now = nowIso();
        ctx.db
          .prepare('UPDATE opportunities SET status = ?, verification_status = ?, updated_at = ? WHERE id = ?')
          .run(status, verification, now, row.id);
        if (verification !== row.verification_status) {
          ctx.db
            .prepare(
              'INSERT INTO verification_history (id, opportunity_id, previous_status, status, http_status, detail, checked_at) VALUES (?,?,?,?,?,?,?)',
            )
            .run(uuid(), row.id, row.verification_status, verification, null, body.note ?? `Admin ${body.action}`, now);
        }
        recordAudit(ctx.db, admin.id, `admin.${body.action}`, 'opportunity', row.id, body.note ?? null);
        return json({ id: row.id, status, verificationStatus: verification });
      },
      { guard: 'admin' },
    ),

    route(
      'GET',
      '/api/admin/reports',
      (ctx) => {
        requireAdmin(ctx);
        const status = ctx.url.searchParams.get('status') ?? 'open';
        const rows = ctx.db
          .prepare(
            `SELECT r.*, o.title, o.slug, o.source_url, u.email
               FROM reports r JOIN opportunities o ON o.id = r.opportunity_id
               LEFT JOIN users u ON u.id = r.user_id
              WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 100`,
          )
          .all(status) as {
          id: string;
          opportunity_id: string;
          reason: string;
          message: string;
          status: string;
          resolution: string | null;
          created_at: string;
          title: string;
          slug: string;
          source_url: string | null;
          email: string | null;
        }[];
        return jsonList(
          rows.map((r) => ({
            id: r.id,
            opportunityId: r.opportunity_id,
            opportunityTitle: r.title,
            opportunitySlug: r.slug,
            sourceUrl: r.source_url,
            reason: r.reason,
            message: r.message,
            status: r.status,
            resolution: r.resolution,
            createdAt: r.created_at,
            reporter: r.email,
          })),
          { total: rows.length },
        );
      },
      { guard: 'admin' },
    ),

    route(
      'POST',
      '/api/admin/reports/:id/resolve',
      async (ctx) => {
        assertSameOrigin(ctx);
        const admin = requireAdmin(ctx);
        const body = await readJson(ctx.req, reportResolveSchema);
        const report = ctx.db.prepare('SELECT * FROM reports WHERE id = ?').get(ctx.params.id!) as
          | { id: string; opportunity_id: string }
          | undefined;
        if (!report) throw ApiError.notFound('Report not found.');
        ctx.db
          .prepare('UPDATE reports SET status = ?, resolution = ?, resolved_at = ? WHERE id = ?')
          .run(body.status, body.resolution ?? null, nowIso(), report.id);
        recordAudit(ctx.db, admin.id, `report.${body.status}`, 'report', report.id, body.resolution ?? null);
        return json({ id: report.id, status: body.status });
      },
      { guard: 'admin' },
    ),

    route(
      'GET',
      '/api/admin/extractions',
      (ctx) => {
        requireAdmin(ctx);
        const status = ctx.url.searchParams.get('status');
        const rows = ctx.db
          .prepare(
            `SELECT j.*, u.email FROM extraction_jobs j LEFT JOIN users u ON u.id = j.user_id
              ${status ? 'WHERE j.status = ?' : ''} ORDER BY j.created_at DESC LIMIT 100`,
          )
          .all(...(status ? [status] : [])) as {
          id: string;
          input_type: string;
          source_url: string | null;
          status: string;
          error: string | null;
          engine: string;
          created_at: string;
          email: string | null;
          opportunity_id: string | null;
          input_excerpt: string | null;
        }[];
        return jsonList(
          rows.map((r) => ({
            id: r.id,
            inputType: r.input_type,
            sourceUrl: r.source_url,
            status: r.status,
            error: r.error,
            engine: r.engine,
            createdAt: r.created_at,
            submittedBy: r.email,
            opportunityId: r.opportunity_id,
            inputExcerpt: r.input_excerpt,
          })),
          { total: rows.length },
        );
      },
      { guard: 'admin' },
    ),

    route(
      'GET',
      '/api/admin/organizations',
      (ctx) => {
        requireAdmin(ctx);
        const rows = ctx.db
          .prepare(
            `SELECT org.*, (SELECT COUNT(*) FROM opportunities o WHERE o.organization_id = org.id) AS opportunity_count
               FROM organizations org ORDER BY org.name COLLATE NOCASE ASC`,
          )
          .all() as {
          id: string;
          name: string;
          slug: string;
          website: string | null;
          description: string | null;
          created_at: string;
          opportunity_count: number;
        }[];
        return jsonList(
          rows.map((r) => ({
            id: r.id,
            name: r.name,
            slug: r.slug,
            website: r.website,
            description: r.description,
            createdAt: r.created_at,
            opportunityCount: r.opportunity_count,
          })),
          { total: rows.length },
        );
      },
      { guard: 'admin' },
    ),

    route(
      'GET',
      '/api/admin/sources',
      (ctx) => {
        requireAdmin(ctx);
        const rows = ctx.db
          .prepare(
            `SELECT id, title, slug, organization_name, source_url, application_url,
                    verification_status, last_verified_at, application_deadline, status
               FROM opportunities ORDER BY (last_verified_at IS NULL) DESC, last_verified_at ASC LIMIT 200`,
          )
          .all() as {
          id: string;
          title: string;
          slug: string;
          organization_name: string;
          source_url: string | null;
          application_url: string | null;
          verification_status: string;
          last_verified_at: string | null;
          application_deadline: string | null;
          status: string;
        }[];
        const history = ctx.db
          .prepare(
            'SELECT * FROM verification_history ORDER BY checked_at DESC LIMIT 30',
          )
          .all() as {
          id: string;
          opportunity_id: string;
          previous_status: string | null;
          status: string;
          http_status: number | null;
          detail: string | null;
          checked_at: string;
        }[];
        return json({
          sources: rows.map((r) => ({
            id: r.id,
            title: r.title,
            slug: r.slug,
            organizationName: r.organization_name,
            sourceUrl: r.source_url,
            applicationUrl: r.application_url,
            verificationStatus: r.verification_status,
            lastVerifiedAt: r.last_verified_at,
            deadline: r.application_deadline,
            status: r.status,
          })),
          history: history.map((h) => ({
            id: h.id,
            opportunityId: h.opportunity_id,
            previousStatus: h.previous_status,
            status: h.status,
            httpStatus: h.http_status,
            detail: h.detail,
            checkedAt: h.checked_at,
          })),
        });
      },
      { guard: 'admin' },
    ),

    route(
      'POST',
      '/api/admin/run-verification',
      async (ctx) => {
        assertSameOrigin(ctx);
        const admin = requireAdmin(ctx);
        const body = await readJson(
          ctx.req,
          z.object({ limit: z.number().int().min(1).max(10).default(5) }),
        );
        const rows = ctx.db
          .prepare(
            `SELECT * FROM opportunities WHERE source_url IS NOT NULL AND status = 'published'
              ORDER BY (last_verified_at IS NULL) DESC, last_verified_at ASC LIMIT ?`,
          )
          .all(body.limit) as unknown as OpportunityRow[];
        const results: { id: string; title: string; status: string; detail: string }[] = [];
        for (const row of rows) {
          const health = await checkSourceHealth(row.source_url!);
          let status: string;
          if (!health.ok) status = 'source_unavailable';
          else if (row.application_deadline && row.application_deadline < nowIso().slice(0, 10)) status = 'outdated';
          else status = row.verification_status === 'needs_review' ? 'needs_review' : 'verified';
          const now = nowIso();
          ctx.db
            .prepare('UPDATE opportunities SET verification_status = ?, last_verified_at = ?, updated_at = ? WHERE id = ?')
            .run(status, now, now, row.id);
          ctx.db
            .prepare(
              'INSERT INTO verification_history (id, opportunity_id, previous_status, status, http_status, detail, checked_at) VALUES (?,?,?,?,?,?,?)',
            )
            .run(uuid(), row.id, row.verification_status, status, health.status, health.detail, now);
          results.push({ id: row.id, title: row.title, status, detail: health.detail });
        }
        recordAudit(ctx.db, admin.id, 'admin.run_verification', 'source', null, `${results.length} checked`);
        return json({ checked: results.length, results });
      },
      { guard: 'admin', rateLimit: { scope: 'run-verify', limit: 10, windowMs: 10 * 60_000 } },
    ),

    route(
      'GET',
      '/api/admin/audit',
      (ctx) => {
        requireAdmin(ctx);
        const rows = ctx.db
          .prepare(
            `SELECT a.*, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
              ORDER BY a.created_at DESC LIMIT 200`,
          )
          .all() as {
          id: string;
          action: string;
          target_type: string | null;
          target_id: string | null;
          detail: string | null;
          created_at: string;
          email: string | null;
        }[];
        return jsonList(
          rows.map((r) => ({
            id: r.id,
            action: r.action,
            targetType: r.target_type,
            targetId: r.target_id,
            detail: r.detail,
            createdAt: r.created_at,
            actor: r.email,
          })),
          { total: rows.length },
        );
      },
      { guard: 'admin' },
    ),
  ];
}
