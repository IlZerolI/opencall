import { z } from 'zod';
import type { Db } from '../db.ts';
import { ApiError, assertSameOrigin, json, jsonList, noContent, readJson, route } from '../lib/http.ts';
import { uuid } from '../lib/crypto.ts';
import { nowIso } from '../lib/utils.ts';
import {
  opportunityInputSchema,
  reportSchema,
  saveSchema,
  savedUpdateSchema,
} from '../lib/schemas.ts';
import { requireAdmin, requireUser, recordAudit } from '../auth.ts';
import {
  computeEligibility,
  getEvidence,
  getOpportunityRow,
  getRequirements,
  listOpportunities,
  mapOpportunity,
  mapRequirement,
  toEligibilityOpportunity,
} from '../services/opportunities.ts';
import { getProfile, toEligibilityProfile } from '../services/profiles.ts';
import { evaluateEligibility } from '../services/eligibility.ts';
import {
  assertCanEdit,
  createOpportunity,
  updateOpportunity,
} from '../services/opportunity-write.ts';
import { checkSourceHealth } from '../services/fetch-url.ts';

function parseBool(value: string | null): boolean | undefined {
  if (value === null || value === '') return undefined;
  if (['true', '1', 'yes'].includes(value.toLowerCase())) return true;
  if (['false', '0', 'no'].includes(value.toLowerCase())) return false;
  return undefined;
}

export function opportunityRoutes(db: Db) {
  return [
    route('GET', '/api/opportunities', (ctx) => {
      const p = ctx.url.searchParams;
      const profile = ctx.user ? getProfile(ctx.db, ctx.user.id) : null;
      const eligibilityProfile =
        profile && profile.useForMatching ? toEligibilityProfile(profile) : null;
      const page = Math.max(1, Number(p.get('page') ?? 1) || 1);
      const pageSize = Math.min(50, Math.max(1, Number(p.get('pageSize') ?? 12) || 12));
      const eligibilityFilter = p.get('eligibility') ?? undefined;
      // Sample records are included (and clearly badged in the UI) so a fresh
      // install has something to explore; `?includeSamples=false` hides them.
      const includeSamples = parseBool(p.get('includeSamples')) ?? true;

      const { rows, total } = listOpportunities(
        ctx.db,
        {
          q: p.get('q') ?? undefined,
          categories: p.getAll('category').filter(Boolean),
          country: p.get('country') ?? undefined,
          remote: parseBool(p.get('remote')),
          educationLevel: p.get('education') ?? undefined,
          deadlineFrom: p.get('deadlineFrom') ?? undefined,
          deadlineTo: p.get('deadlineTo') ?? undefined,
          closingSoon: parseBool(p.get('closingSoon')),
          paid: parseBool(p.get('paid')),
          cost: p.get('cost') ?? undefined,
          organization: p.get('organization') ?? undefined,
          verificationStatus: p.get('verification') ?? undefined,
          includeSamples,
          sort: (p.get('sort') as 'deadline_asc' | 'deadline_newest' | undefined) === 'deadline_newest'
            ? 'newest'
            : ((p.get('sort') as 'deadline_asc' | 'deadline_desc' | 'newest' | 'title') ?? 'deadline_asc'),
          page,
          pageSize,
        },
        { profile: eligibilityProfile, eligibilityFilter },
      );

      const requirementMap = getRequirements(ctx.db, rows.map((r) => r.id));
      const savedSet = ctx.user
        ? new Set(
            (
              ctx.db
                .prepare('SELECT opportunity_id FROM saved_opportunities WHERE user_id = ?')
                .all(ctx.user.id) as { opportunity_id: string }[]
            ).map((r) => r.opportunity_id),
          )
        : new Set<string>();

      const items = rows.map((row) => {
        const dto = mapOpportunity(row);
        const reqs = (requirementMap.get(row.id) ?? []).map(mapRequirement);
        const eligibility = eligibilityProfile
          ? evaluateEligibility(toEligibilityOpportunity(row, reqs), eligibilityProfile)
          : null;
        return {
          ...dto,
          description: undefined,
          requirementCount: reqs.length,
          saved: savedSet.has(row.id),
          eligibility: eligibility
            ? {
                status: eligibility.status,
                headline: eligibility.headline,
                summary: eligibility.summary,
                missingProfileInfo: eligibility.missingProfileInfo,
              }
            : null,
        };
      });

      return jsonList(items, {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        sort: p.get('sort') ?? 'deadline_asc',
      });
    }),

    route('GET', '/api/opportunities/:idOrSlug', (ctx) => {
      const row = getOpportunityRow(ctx.db, ctx.params.idOrSlug!);
      if (!row) throw ApiError.notFound('That opportunity does not exist.');
      const isAdmin = ctx.user?.role === 'admin';
      if (row.status !== 'published' && !isAdmin && row.created_by !== ctx.user?.id) {
        throw ApiError.notFound('That opportunity does not exist.');
      }
      const requirementRows = getRequirements(ctx.db, [row.id]).get(row.id) ?? [];
      const requirements = requirementRows.map(mapRequirement);
      const profile = ctx.user ? getProfile(ctx.db, ctx.user.id) : null;
      const eligibility =
        profile && profile.useForMatching
          ? evaluateEligibility(
              toEligibilityOpportunity(row, requirements),
              toEligibilityProfile(profile),
            )
          : null;
      const saved = ctx.user
        ? Boolean(
            ctx.db
              .prepare('SELECT id FROM saved_opportunities WHERE user_id = ? AND opportunity_id = ?')
              .get(ctx.user.id, row.id),
          )
        : false;
      const application = ctx.user
        ? (ctx.db
            .prepare('SELECT id, status FROM applications WHERE user_id = ? AND opportunity_id = ?')
            .get(ctx.user.id, row.id) as { id: string; status: string } | undefined) ?? null
        : null;

      if (ctx.user) {
        ctx.db
          .prepare(
            `INSERT INTO opportunity_views (user_id, opportunity_id, viewed_at) VALUES (?, ?, ?)
             ON CONFLICT(user_id, opportunity_id) DO UPDATE SET viewed_at = excluded.viewed_at`,
          )
          .run(ctx.user.id, row.id, nowIso());
      }

      return json({
        ...mapOpportunity(row),
        requirements,
        evidence: getEvidence(ctx.db, row.id),
        saved,
        eligibility,
        application,
        profileCompleteness: profile?.completeness ?? null,
      });
    }),

    route(
      'GET',
      '/api/opportunities/:idOrSlug/eligibility',
      (ctx) => {
        const user = requireUser(ctx);
        const row = getOpportunityRow(ctx.db, ctx.params.idOrSlug!);
        if (!row) throw ApiError.notFound('That opportunity does not exist.');
        const requirementRows = getRequirements(ctx.db, [row.id]).get(row.id) ?? [];
        const requirements = requirementRows.map(mapRequirement);
        const profile = getProfile(ctx.db, user.id);
        const result = evaluateEligibility(
          toEligibilityOpportunity(row, requirements),
          toEligibilityProfile(profile),
        );
        return json({
          result,
          profileCompleteness: profile.completeness,
          opportunity: {
            id: row.id,
            slug: row.slug,
            title: row.title,
            organizationName: row.organization_name,
            deadline: row.application_deadline,
          },
        });
      },
      { guard: 'auth' },
    ),

    route(
      'POST',
      '/api/opportunities/:idOrSlug/save',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const row = getOpportunityRow(ctx.db, ctx.params.idOrSlug!);
        if (!row) throw ApiError.notFound('That opportunity does not exist.');
        const body = await readJson(ctx.req, saveSchema);
        const existing = ctx.db
          .prepare('SELECT id FROM saved_opportunities WHERE user_id = ? AND opportunity_id = ?')
          .get(user.id, row.id) as { id: string } | undefined;
        if (existing) {
          ctx.db
            .prepare('UPDATE saved_opportunities SET notes = COALESCE(?, notes), folder = COALESCE(?, folder) WHERE id = ?')
            .run(body.notes ?? null, body.folder ?? null, existing.id);
          return json({ id: existing.id, saved: true });
        }
        const id = uuid();
        ctx.db
          .prepare(
            'INSERT INTO saved_opportunities (id, user_id, opportunity_id, notes, folder, created_at) VALUES (?,?,?,?,?,?)',
          )
          .run(id, user.id, row.id, body.notes ?? null, body.folder ?? 'General', nowIso());
        return json({ id, saved: true }, 201);
      },
      { guard: 'auth' },
    ),

    route(
      'DELETE',
      '/api/opportunities/:idOrSlug/save',
      (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const row = getOpportunityRow(ctx.db, ctx.params.idOrSlug!);
        if (!row) throw ApiError.notFound('That opportunity does not exist.');
        ctx.db
          .prepare('DELETE FROM saved_opportunities WHERE user_id = ? AND opportunity_id = ?')
          .run(user.id, row.id);
        return json({ saved: false });
      },
      { guard: 'auth' },
    ),

    route(
      'PATCH',
      '/api/saved/:id',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(ctx.req, savedUpdateSchema);
        const saved = ctx.db
          .prepare('SELECT id FROM saved_opportunities WHERE id = ? AND user_id = ?')
          .get(ctx.params.id!, user.id) as { id: string } | undefined;
        if (!saved) throw ApiError.notFound('Saved opportunity not found.');
        ctx.db
          .prepare('UPDATE saved_opportunities SET notes = COALESCE(?, notes), folder = COALESCE(?, folder) WHERE id = ?')
          .run(body.notes ?? null, body.folder ?? null, saved.id);
        return json({ id: saved.id });
      },
      { guard: 'auth' },
    ),

    route(
      'DELETE',
      '/api/saved/:id',
      (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        ctx.db
          .prepare('DELETE FROM saved_opportunities WHERE id = ? AND user_id = ?')
          .run(ctx.params.id!, user.id);
        return noContent();
      },
      { guard: 'auth' },
    ),

    route(
      'POST',
      '/api/opportunities/:idOrSlug/report',
      async (ctx) => {
        assertSameOrigin(ctx);
        const row = getOpportunityRow(ctx.db, ctx.params.idOrSlug!);
        if (!row) throw ApiError.notFound('That opportunity does not exist.');
        const body = await readJson(ctx.req, reportSchema);
        const id = uuid();
        ctx.db
          .prepare(
            'INSERT INTO reports (id, opportunity_id, user_id, reason, message, status, created_at) VALUES (?,?,?,?,?,?,?)',
          )
          .run(id, row.id, ctx.user?.id ?? null, body.reason, body.message, 'open', nowIso());
        return json({ id, message: 'Thanks — our team will review this report.' }, 201);
      },
      { rateLimit: { scope: 'report', limit: 20, windowMs: 60 * 60_000 } },
    ),

    route(
      'POST',
      '/api/opportunities',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const raw = await readJson(
          ctx.req,
          opportunityInputSchema.extend({ status: z.enum(['draft', 'published']).default('draft') }),
        );
        const isAdmin = user.role === 'admin';
        const status = isAdmin ? (raw.status ?? 'draft') : 'draft';
        const id = createOpportunity(ctx.db, { ...raw, status }, {
          createdBy: user.id,
          status,
          isSample: false,
        });
        recordAudit(ctx.db, user.id, 'opportunity.create', 'opportunity', id, `status=${status}`);
        const row = getOpportunityRow(ctx.db, id)!;
        return json({ ...mapOpportunity(row), status }, 201);
      },
      { guard: 'auth' },
    ),

    route(
      'PATCH',
      '/api/opportunities/:id',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const id = ctx.params.id!;
        assertCanEdit(ctx.db, id, user);
        const row = getOpportunityRow(ctx.db, id)!;
        const raw = await readJson(ctx.req, opportunityInputSchema);
        const status = user.role === 'admin' ? raw.status : 'draft';
        updateOpportunity(ctx.db, id, { ...raw, status }, { status });
        recordAudit(ctx.db, user.id, 'opportunity.update', 'opportunity', id, `from=${row.status} to=${status}`);
        return json(mapOpportunity(getOpportunityRow(ctx.db, id)!));
      },
      { guard: 'auth' },
    ),

    route(
      'POST',
      '/api/opportunities/:id/verify',
      async (ctx) => {
        assertSameOrigin(ctx);
        const admin = requireAdmin(ctx);
        const row = getOpportunityRow(ctx.db, ctx.params.id!);
        if (!row) throw ApiError.notFound('Opportunity not found.');
        if (!row.source_url) {
          throw ApiError.badRequest('This opportunity has no source URL to verify.');
        }
        const source = await checkSourceHealth(row.source_url);
        const application = row.application_url ? await checkSourceHealth(row.application_url) : null;

        const now = nowIso();
        let status: 'verified' | 'source_unavailable' | 'outdated' | 'needs_review';
        const detail: string[] = [source.detail];
        if (!source.ok) {
          status = 'source_unavailable';
        } else if (row.application_deadline && row.application_deadline < now.slice(0, 10)) {
          status = 'outdated';
          detail.push('The published deadline has passed.');
        } else if (!row.application_url) {
          status = 'needs_review';
          detail.push('No application link is recorded.');
        } else if (application && !application.ok) {
          status = 'needs_review';
          detail.push(`Application link: ${application.detail}`);
        } else {
          status = 'verified';
        }

        ctx.db
          .prepare('UPDATE opportunities SET verification_status = ?, last_verified_at = ?, updated_at = ? WHERE id = ?')
          .run(status, now, now, row.id);
        ctx.db
          .prepare(
            'INSERT INTO verification_history (id, opportunity_id, previous_status, status, http_status, detail, checked_at) VALUES (?,?,?,?,?,?,?)',
          )
          .run(
            uuid(),
            row.id,
            row.verification_status,
            status,
            source.status,
            detail.join(' '),
            now,
          );
        recordAudit(ctx.db, admin.id, 'opportunity.verify', 'opportunity', row.id, status);
        return json({
          status,
          checkedAt: now,
          source,
          application,
          details: detail,
        });
      },
      { guard: 'admin', rateLimit: { scope: 'verify', limit: 30, windowMs: 10 * 60_000 } },
    ),
  ];
}
