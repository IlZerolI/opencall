import type { Db } from '../db.ts';
import { jsonList, route } from '../lib/http.ts';
import { requireUser } from '../auth.ts';
import {
  getRequirements,
  mapOpportunity,
  mapRequirement,
  toEligibilityOpportunity,
} from '../services/opportunities.ts';
import { getProfile, toEligibilityProfile } from '../services/profiles.ts';
import { evaluateEligibility } from '../services/eligibility.ts';
import type { OpportunityRow } from '../services/opportunities.ts';

export function savedRoutes(db: Db) {
  return [
    route(
      'GET',
      '/api/saved',
      (ctx) => {
        const user = requireUser(ctx);
        const sort = ctx.url.searchParams.get('sort') ?? 'saved';
        const order =
          sort === 'deadline'
            ? 'ORDER BY (o.application_deadline IS NULL), o.application_deadline ASC'
            : 'ORDER BY s.created_at DESC';
        const rows = ctx.db
          .prepare(
            `SELECT s.id AS saved_id, s.notes, s.folder, s.created_at AS saved_at, o.*
               FROM saved_opportunities s JOIN opportunities o ON o.id = s.opportunity_id
              WHERE s.user_id = ? ${order}`,
          )
          .all(user.id) as unknown as (OpportunityRow & {
          saved_id: string;
          notes: string | null;
          folder: string;
          saved_at: string;
        })[];

        const profile = getProfile(ctx.db, user.id);
        const eligibilityProfile = profile.useForMatching ? toEligibilityProfile(profile) : null;
        const requirementMap = getRequirements(ctx.db, rows.map((r) => r.id));

        const items = rows.map((row) => {
          const reqs = (requirementMap.get(row.id) ?? []).map(mapRequirement);
          const eligibility = eligibilityProfile
            ? evaluateEligibility(toEligibilityOpportunity(row, reqs), eligibilityProfile)
            : null;
          return {
            ...mapOpportunity(row),
            description: undefined,
            savedId: row.saved_id,
            notes: row.notes,
            folder: row.folder,
            savedAt: row.saved_at,
            eligibility: eligibility
              ? { status: eligibility.status, headline: eligibility.headline, summary: eligibility.summary }
              : null,
          };
        });

        const folders = [...new Set(items.map((i) => i.folder))].sort();
        return jsonList(items, { total: items.length, folders });
      },
      { guard: 'auth' },
    ),
  ];
}
