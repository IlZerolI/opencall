import type { Db } from '../db.ts';
import { json, route } from '../lib/http.ts';
import { daysUntil } from '../lib/utils.ts';
import { requireUser } from '../auth.ts';
import { getProfile, toEligibilityProfile } from '../services/profiles.ts';
import {
  getRequirements,
  mapOpportunity,
  mapRequirement,
  recommendOpportunities,
  toEligibilityOpportunity,
} from '../services/opportunities.ts';
import { evaluateEligibility } from '../services/eligibility.ts';
import type { OpportunityRow } from '../services/opportunities.ts';

const COMPACT = (row: OpportunityRow) => {
  const dto = mapOpportunity(row);
  return {
    id: dto.id,
    slug: dto.slug,
    title: dto.title,
    organizationName: dto.organizationName,
    category: dto.category,
    summary: dto.summary,
    location: dto.location,
    remote: dto.remote,
    applicationDeadline: dto.applicationDeadline,
    verificationStatus: dto.verificationStatus,
    isSample: dto.isSample,
    daysLeft: daysUntil(dto.applicationDeadline),
  };
};

export function dashboardRoutes(db: Db) {
  return [
    route(
      'GET',
      '/api/dashboard',
      (ctx) => {
        const user = requireUser(ctx);
        const profile = getProfile(ctx.db, user.id);
        const eligibilityProfile = profile.useForMatching ? toEligibilityProfile(profile) : null;
        const today = new Date().toISOString().slice(0, 10);

        const published = ctx.db
          .prepare(
            `SELECT * FROM opportunities WHERE status = 'published'               ORDER BY created_at DESC LIMIT 200`,
          )
          .all() as unknown as OpportunityRow[];

        const requirementMap = getRequirements(ctx.db, published.map((r) => r.id));
        const eligibilityByOpportunity = new Map<string, ReturnType<typeof evaluateEligibility>>();
        if (eligibilityProfile) {
          for (const row of published) {
            const reqs = (requirementMap.get(row.id) ?? []).map(mapRequirement);
            eligibilityByOpportunity.set(
              row.id,
              evaluateEligibility(toEligibilityOpportunity(row, reqs), eligibilityProfile),
            );
          }
        }

        const eligibilityDistribution = { eligible: 0, potentially_eligible: 0, not_eligible: 0, insufficient_information: 0 };
        for (const result of eligibilityByOpportunity.values()) {
          eligibilityDistribution[result.status] += 1;
        }

        const categoryRows = ctx.db
          .prepare(
            `SELECT category, COUNT(*) AS count FROM opportunities
              WHERE status = 'published' GROUP BY category ORDER BY count DESC`,
          )
          .all() as { category: string; count: number }[];

        const recent = published.slice(0, 5).map((row) => ({
          ...COMPACT(row),
          eligibility: eligibilityByOpportunity.get(row.id)?.status ?? null,
        }));

        const upcoming = ctx.db
          .prepare(
            `SELECT * FROM opportunities
              WHERE status = 'published'                 AND application_deadline IS NOT NULL AND application_deadline >= ?
              ORDER BY application_deadline ASC LIMIT 6`,
          )
          .all(today) as unknown as OpportunityRow[];

        const savedRows = ctx.db
          .prepare(
            `SELECT o.* FROM saved_opportunities s JOIN opportunities o ON o.id = s.opportunity_id
              WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 4`,
          )
          .all(user.id) as unknown as OpportunityRow[];
        const savedCount = (
          ctx.db
            .prepare('SELECT COUNT(*) AS n FROM saved_opportunities WHERE user_id = ?')
            .get(user.id) as { n: number }
        ).n;

        const applicationCounts = {
          interested: 0,
          preparing: 0,
          ready: 0,
          submitted: 0,
          accepted: 0,
          rejected: 0,
          withdrawn: 0,
        } as Record<string, number>;
        const applicationRows = ctx.db
          .prepare('SELECT status FROM applications WHERE user_id = ?')
          .all(user.id) as { status: string }[];
        for (const row of applicationRows) {
          applicationCounts[row.status] = (applicationCounts[row.status] ?? 0) + 1;
        }

        const trackedDeadlines = ctx.db
          .prepare(
            `SELECT a.id, a.status, a.personal_deadline, o.title, o.slug,
                    o.application_deadline
               FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
              WHERE a.user_id = ? AND a.status NOT IN ('accepted','rejected','withdrawn')
              ORDER BY (COALESCE(a.personal_deadline, o.application_deadline) IS NULL),
                       COALESCE(a.personal_deadline, o.application_deadline) ASC
              LIMIT 6`,
          )
          .all(user.id) as {
          id: string;
          status: string;
          personal_deadline: string | null;
          title: string;
          slug: string;
          application_deadline: string | null;
        }[];

        const recentlyViewed = (
          ctx.db
            .prepare(
              `SELECT o.*, v.viewed_at FROM opportunity_views v
                 JOIN opportunities o ON o.id = v.opportunity_id
                WHERE v.user_id = ? AND o.status = 'published'
                ORDER BY v.viewed_at DESC LIMIT 4`,
            )
            .all(user.id) as unknown as (OpportunityRow & { viewed_at: string })[]
        ).map((row) => ({ ...COMPACT(row), viewedAt: row.viewed_at }));

        const recommendations = recommendOpportunities(
          ctx.db,
          eligibilityProfile,
          { limit: 4, preferredCategories: profile.preferredCategories, includeSamples: true },
        );

        return json({
          profile,
          stats: {
            publishedCount: published.length,
            sampleCount: published.filter((row) => row.is_sample === 1).length,
            savedCount,
            trackedCount: applicationRows.length,
            dueSoonCount: upcoming.filter((row) => {
              const d = daysUntil(row.application_deadline);
              return d !== null && d <= 30;
            }).length,
          },
          recommendations: recommendations.map((r) => ({
            ...r.opportunity,
            description: undefined,
            score: r.score,
            reasons: r.reasons,
            eligibility: r.eligibility
              ? {
                  status: r.eligibility.status,
                  headline: r.eligibility.headline,
                  summary: r.eligibility.summary,
                }
              : null,
          })),
          recent,
          upcoming: upcoming.map(COMPACT),
          saved: savedRows.map(COMPACT),
          savedCount,
          applications: { counts: applicationCounts, total: applicationRows.length },
          trackedDeadlines: trackedDeadlines.map((row) => ({
            id: row.id,
            status: row.status,
            title: row.title,
            slug: row.slug,
            deadline: row.personal_deadline ?? row.application_deadline,
            daysLeft: daysUntil(row.personal_deadline ?? row.application_deadline),
          })),
          categoryDistribution: categoryRows,
          eligibilityDistribution,
          recentlyViewed,
        });
      },
      { guard: 'auth' },
    ),
  ];
}
