import type { Db } from '../db.ts';
import { json, route } from '../lib/http.ts';
import { CATEGORIES, EDUCATION_LEVELS } from '../lib/schemas.ts';
import { jsonArray } from '../db.ts';
import { config } from '../config.ts';

export function metaRoutes(db: Db) {
  return [
    route('GET', '/api/health', (ctx) => {
      let database = 'ok';
      try {
        ctx.db.prepare('SELECT 1').get();
      } catch {
        database = 'error';
      }
      return json({
        status: database === 'ok' ? 'ok' : 'degraded',
        database,
        aiAssist: config.ai.apiKey ? 'configured' : 'not_configured',
        time: new Date().toISOString(),
      });
    }),

    route('GET', '/api/meta', (ctx) => {
      const rows = ctx.db
        .prepare(
          `SELECT category, countries_accepted, organization_name, fields_of_study
             FROM opportunities WHERE status = 'published'`,
        )
        .all() as {
        category: string;
        countries_accepted: string;
        organization_name: string;
        fields_of_study: string;
      }[];
      const categories = new Map<string, number>();
      for (const row of rows) categories.set(row.category, (categories.get(row.category) ?? 0) + 1);
      const countries = new Set<string>();
      const organizations = new Set<string>();
      const fields = new Set<string>();
      let international = 0;
      for (const row of rows) {
        organizations.add(row.organization_name);
        for (const field of jsonArray(row.fields_of_study)) fields.add(field);
        const list = jsonArray(row.countries_accepted);
        if (list.includes('*')) international += 1;
        for (const country of list) if (country !== '*') countries.add(country);
      }
      return json({
        categories: CATEGORIES.map((category) => ({
          value: category,
          count: categories.get(category) ?? 0,
        })),
        educationLevels: EDUCATION_LEVELS,
        countries: [...countries].sort(),
        organizations: [...organizations].sort(),
        fieldsOfStudy: [...fields].sort(),
        internationalCount: international,
        totalPublished: rows.length,
      });
    }),

    route('GET', '/api/meta/public', (ctx) => {
      const totals = ctx.db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM opportunities WHERE status='published') AS published,
             (SELECT COUNT(*) FROM opportunities WHERE status='published' AND verification_status='verified') AS verified,
             (SELECT COUNT(*) FROM opportunities WHERE status='published' AND is_sample=1) AS sampleCount,
             (SELECT COUNT(*) FROM organizations) AS organizations,
             (SELECT COUNT(DISTINCT category) FROM opportunities WHERE status='published') AS categories`,
        )
        .get() as { published: number; verified: number; sampleCount: number; organizations: number; categories: number };
      const breakdown = ctx.db
        .prepare(
          `SELECT category, COUNT(*) AS count FROM opportunities
            WHERE status='published' GROUP BY category ORDER BY count DESC`,
        )
        .all() as { category: string; count: number }[];
      const recent = ctx.db
        .prepare(
          `SELECT title, organization_name, category, application_deadline, slug
             FROM opportunities WHERE status='published'
            ORDER BY created_at DESC LIMIT 3`,
        )
        .all() as {
        title: string;
        organization_name: string;
        category: string;
        application_deadline: string | null;
        slug: string;
      }[];
      return json({
        ...totals,
        breakdown,
        recent,
        // The landing page uses this to be explicit that records are samples.
        sampleDataOnly: totals.published > 0 && totals.published === totals.sampleCount,
      });
    }),
  ];
}
