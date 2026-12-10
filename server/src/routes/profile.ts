import type { Db } from '../db.ts';
import { assertSameOrigin, json, readJson, route } from '../lib/http.ts';
import { nowIso, uniqueStrings } from '../lib/utils.ts';
import { profileSchema } from '../lib/schemas.ts';
import { requireUser } from '../auth.ts';
import { ensureProfile, getProfile } from '../services/profiles.ts';
import { recommendOpportunities } from '../services/opportunities.ts';
import { toEligibilityProfile } from '../services/profiles.ts';

export function profileRoutes(db: Db) {
  return [
    route(
      'GET',
      '/api/profile',
      (ctx) => {
        const user = requireUser(ctx);
        ensureProfile(ctx.db, user.id);
        return json({ profile: getProfile(ctx.db, user.id) });
      },
      { guard: 'auth' },
    ),

    route(
      'PUT',
      '/api/profile',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(ctx.req, profileSchema);
        ensureProfile(ctx.db, user.id);
        const current = getProfile(ctx.db, user.id);

        const next = {
          country: body.country !== undefined ? body.country : current.country,
          age: body.age !== undefined ? body.age : current.age,
          educationLevel:
            body.educationLevel !== undefined ? body.educationLevel : current.educationLevel,
          fieldOfStudy: body.fieldOfStudy !== undefined ? body.fieldOfStudy : current.fieldOfStudy,
          interests: body.interests !== undefined ? uniqueStrings(body.interests) : current.interests,
          preferredCategories:
            body.preferredCategories !== undefined
              ? [...new Set(body.preferredCategories)]
              : current.preferredCategories,
          remotePreference: body.remotePreference ?? current.remotePreference,
          languages: body.languages !== undefined ? uniqueStrings(body.languages) : current.languages,
          willingToTravel: body.willingToTravel ?? current.willingToTravel,
          financialConstraint: body.financialConstraint ?? current.financialConstraint,
          useForMatching: body.useForMatching ?? current.useForMatching,
        };

        ctx.db
          .prepare(
            `UPDATE profiles SET country = ?, age = ?, education_level = ?, field_of_study = ?,
              interests = ?, preferred_categories = ?, remote_preference = ?, languages = ?,
              willing_to_travel = ?, financial_constraint = ?, use_for_matching = ?, updated_at = ?
             WHERE user_id = ?`,
          )
          .run(
            next.country || null,
            next.age ?? null,
            next.educationLevel || null,
            next.fieldOfStudy || null,
            JSON.stringify(next.interests),
            JSON.stringify(next.preferredCategories),
            next.remotePreference,
            JSON.stringify(next.languages),
            next.willingToTravel ? 1 : 0,
            next.financialConstraint,
            next.useForMatching ? 1 : 0,
            nowIso(),
            user.id,
          );

        return json({ profile: getProfile(ctx.db, user.id) });
      },
      { guard: 'auth' },
    ),

    route(
      'GET',
      '/api/profile/recommendations',
      (ctx) => {
        const user = requireUser(ctx);
        const profile = getProfile(ctx.db, user.id);
        const recommendations = recommendOpportunities(ctx.db, toEligibilityProfile(profile), {
          limit: 6,
          preferredCategories: profile.preferredCategories,
        });
        return json({ recommendations, profileCompleteness: profile.completeness });
      },
      { guard: 'auth' },
    ),
  ];
}
