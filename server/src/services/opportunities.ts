import type { Db } from '../db.ts';
import { jsonArray } from '../db.ts';
import { parseJson } from '../lib/utils.ts';
import type {
  EligibilityOpportunity,
  EligibilityProfile,
  EligibilityResult,
  StoredRequirement,
} from './eligibility.ts';
import { evaluateEligibility } from './eligibility.ts';

export interface OpportunityRow {
  id: string;
  slug: string;
  title: string;
  organization_id: string | null;
  organization_name: string;
  category: string;
  summary: string;
  description: string;
  location: string | null;
  remote: number;
  countries_accepted: string;
  age_min: number | null;
  age_max: number | null;
  education_levels: string;
  fields_of_study: string;
  requires_travel: number;
  financial_requirement: string;
  participation_cost: string | null;
  is_paid: number | null;
  benefits: string | null;
  application_deadline: string | null;
  deadline_note: string | null;
  application_url: string | null;
  application_instructions: string | null;
  required_documents: string;
  source_url: string | null;
  source_organization: string | null;
  last_verified_at: string | null;
  verification_status: string;
  status: string;
  is_sample: number;
  featured: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RequirementRow {
  id: string;
  kind: string;
  mandatory: number;
  operator: string;
  value_json: string;
  label: string;
  ambiguous: number;
  ambiguity_note: string | null;
  evidence_quote: string | null;
  evidence_url: string | null;
  sort_order: number;
}

export interface RequirementDTO {
  id: string;
  kind: StoredRequirement['kind'];
  mandatory: boolean;
  operator: string;
  value: unknown;
  label: string;
  ambiguous: boolean;
  ambiguityNote: string | null;
  evidenceQuote: string | null;
  evidenceUrl: string | null;
}

export interface EvidenceDTO {
  id: string;
  field: string;
  quote: string;
  sourceUrl: string | null;
  confidence: 'high' | 'medium' | 'low';
}

export interface OpportunityDTO {
  id: string;
  slug: string;
  title: string;
  organizationId: string | null;
  organizationName: string;
  category: string;
  summary: string;
  description: string;
  location: string | null;
  remote: boolean;
  countriesAccepted: string[];
  ageMin: number | null;
  ageMax: number | null;
  educationLevels: string[];
  fieldsOfStudy: string[];
  requiresTravel: boolean;
  financialRequirement: string;
  participationCost: string | null;
  isPaid: boolean | null;
  benefits: string | null;
  applicationDeadline: string | null;
  deadlineNote: string | null;
  applicationUrl: string | null;
  applicationInstructions: string | null;
  requiredDocuments: string[];
  sourceUrl: string | null;
  sourceOrganization: string | null;
  lastVerifiedAt: string | null;
  verificationStatus: string;
  status: string;
  isSample: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
  requirementCount?: number;
  evidenceCount?: number;
}

export interface OpportunityDetailDTO extends OpportunityDTO {
  requirements: RequirementDTO[];
  evidence: EvidenceDTO[];
  saved?: boolean;
  eligibility?: EligibilityResult | null;
  application?: { id: string; status: string } | null;
}

export function mapRequirement(row: RequirementRow): RequirementDTO {
  return {
    id: row.id,
    kind: row.kind as StoredRequirement['kind'],
    mandatory: row.mandatory === 1,
    operator: row.operator,
    value: parseJson<unknown>(row.value_json, null),
    label: row.label,
    ambiguous: row.ambiguous === 1,
    ambiguityNote: row.ambiguity_note,
    evidenceQuote: row.evidence_quote,
    evidenceUrl: row.evidence_url,
  };
}

export function mapOpportunity(row: OpportunityRow): OpportunityDTO {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    category: row.category,
    summary: row.summary,
    description: row.description,
    location: row.location,
    remote: row.remote === 1,
    countriesAccepted: jsonArray(row.countries_accepted),
    ageMin: row.age_min,
    ageMax: row.age_max,
    educationLevels: jsonArray(row.education_levels),
    fieldsOfStudy: jsonArray(row.fields_of_study),
    requiresTravel: row.requires_travel === 1,
    financialRequirement: row.financial_requirement,
    participationCost: row.participation_cost,
    isPaid: row.is_paid === null ? null : row.is_paid === 1,
    benefits: row.benefits,
    applicationDeadline: row.application_deadline,
    deadlineNote: row.deadline_note,
    applicationUrl: row.application_url,
    applicationInstructions: row.application_instructions,
    requiredDocuments: jsonArray(row.required_documents),
    sourceUrl: row.source_url,
    sourceOrganization: row.source_organization,
    lastVerifiedAt: row.last_verified_at,
    verificationStatus: row.verification_status,
    status: row.status,
    isSample: row.is_sample === 1,
    featured: row.featured === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getOpportunityRow(db: Db, idOrSlug: string): OpportunityRow | undefined {
  return db
    .prepare(
      `SELECT * FROM opportunities WHERE id = ? OR slug = ? LIMIT 1`,
    )
    .get(idOrSlug, idOrSlug) as unknown as OpportunityRow | undefined;
}

export function getRequirements(db: Db, opportunityIds: string[]): Map<string, RequirementRow[]> {
  const out = new Map<string, RequirementRow[]>();
  if (!opportunityIds.length) return out;
  const placeholders = opportunityIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT * FROM requirements WHERE opportunity_id IN (${placeholders}) ORDER BY sort_order, rowid`,
    )
    .all(...opportunityIds) as unknown as (RequirementRow & { opportunity_id: string })[];
  for (const row of rows) {
    const list = out.get(row.opportunity_id) ?? [];
    list.push(row);
    out.set(row.opportunity_id, list);
  }
  return out;
}

export function getEvidence(db: Db, opportunityId: string): EvidenceDTO[] {
  const rows = db
    .prepare('SELECT * FROM evidence WHERE opportunity_id = ? ORDER BY field, created_at')
    .all(opportunityId) as {
    id: string;
    field: string;
    quote: string;
    source_url: string | null;
    confidence: 'high' | 'medium' | 'low';
  }[];
  return rows.map((r) => ({
    id: r.id,
    field: r.field,
    quote: r.quote,
    sourceUrl: r.source_url,
    confidence: r.confidence,
  }));
}

export function toEligibilityOpportunity(
  row: OpportunityRow,
  requirements: RequirementDTO[],
): EligibilityOpportunity {
  return {
    id: row.id,
    title: row.title,
    remote: row.remote === 1,
    countriesAccepted: jsonArray(row.countries_accepted),
    ageMin: row.age_min,
    ageMax: row.age_max,
    educationLevels: jsonArray(row.education_levels),
    fieldsOfStudy: jsonArray(row.fields_of_study),
    requiresTravel: row.requires_travel === 1,
    financialRequirement: row.financial_requirement,
    isPaid: row.is_paid === null ? null : row.is_paid === 1,
    applicationDeadline: row.application_deadline,
    location: row.location,
    requirements: requirements.map((r) => ({
      id: r.id,
      kind: r.kind,
      mandatory: r.mandatory,
      operator: r.operator,
      value: r.value,
      label: r.label,
      ambiguous: r.ambiguous,
      ambiguityNote: r.ambiguityNote,
      evidenceQuote: r.evidenceQuote,
      evidenceUrl: r.evidenceUrl,
    })),
  };
}

export function computeEligibility(
  db: Db,
  row: OpportunityRow,
  profile: EligibilityProfile | null,
): EligibilityResult | null {
  if (!profile) return null;
  const requirementRows = getRequirements(db, [row.id]).get(row.id) ?? [];
  const opportunity = toEligibilityOpportunity(row, requirementRows.map(mapRequirement));
  return evaluateEligibility(opportunity, profile);
}

// ── Listing / filtering ─────────────────────────────────────

export interface OpportunityFilters {
  q?: string;
  categories?: string[];
  country?: string;
  remote?: boolean;
  educationLevel?: string;
  deadlineFrom?: string;
  deadlineTo?: string;
  closingSoon?: boolean;
  paid?: boolean;
  cost?: string;
  organization?: string;
  verificationStatus?: string;
  includeSamples?: boolean;
  status?: string;
  sort?: 'deadline_asc' | 'deadline_desc' | 'newest' | 'title';
  page: number;
  pageSize: number;
}

function ftsQuery(raw: string): string | null {
  const terms = raw
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2)
    .slice(0, 8);
  if (!terms.length) return null;
  return terms.map((t) => `"${t}"*`).join(' AND ');
}

export function listOpportunities(
  db: Db,
  filters: OpportunityFilters,
  options: { profile?: EligibilityProfile | null; eligibilityFilter?: string } = {},
): { rows: OpportunityRow[]; total: number } {
  const where: string[] = [];
  const params: (string | number)[] = [];

  where.push('o.status = ?');
  params.push(filters.status ?? 'published');
  if (!filters.includeSamples) where.push('o.is_sample = 0');

  if (filters.q?.trim()) {
    const match = ftsQuery(filters.q);
    if (match) {
      where.push('o.rowid IN (SELECT rowid FROM opportunities_fts WHERE opportunities_fts MATCH ?)');
      params.push(match);
    } else {
      where.push('(o.title LIKE ? OR o.summary LIKE ?)');
      params.push(`%${filters.q.trim()}%`, `%${filters.q.trim()}%`);
    }
  }
  if (filters.categories?.length) {
    where.push(`o.category IN (${filters.categories.map(() => '?').join(',')})`);
    params.push(...filters.categories);
  }
  if (filters.country) {
    const open = ['*', 'international', 'worldwide', 'global'];
    where.push(
      `(o.countries_accepted IN ('["*"]','[]') OR o.countries_accepted LIKE ? OR o.countries_accepted LIKE ? ${open
        .slice(1)
        .map(() => 'OR o.countries_accepted LIKE ?')
        .join(' ')})`,
    );
    params.push(`%"${filters.country}"%`, ...open.slice(1).map((t) => `%"${t}"%`));
  }
  if (filters.remote !== undefined) {
    where.push('o.remote = ?');
    params.push(filters.remote ? 1 : 0);
  }
  if (filters.educationLevel) {
    where.push('o.education_levels LIKE ? OR o.education_levels = \'[]\'');
    params.push(`%"${filters.educationLevel}"%`);
  }
  if (filters.deadlineFrom) {
    where.push('o.application_deadline IS NOT NULL AND o.application_deadline >= ?');
    params.push(filters.deadlineFrom);
  }
  if (filters.deadlineTo) {
    where.push('o.application_deadline IS NOT NULL AND o.application_deadline <= ?');
    params.push(filters.deadlineTo);
  }
  if (filters.closingSoon) {
    const soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    where.push('o.application_deadline IS NOT NULL AND o.application_deadline >= ? AND o.application_deadline <= ?');
    params.push(today, soon);
  }
  if (filters.paid !== undefined) {
    where.push('o.is_paid = ?');
    params.push(filters.paid ? 1 : 0);
  }
  if (filters.cost) {
    where.push('o.financial_requirement = ?');
    params.push(filters.cost);
  }
  if (filters.organization) {
    where.push('o.organization_name LIKE ?');
    params.push(`%${filters.organization}%`);
  }
  if (filters.verificationStatus) {
    where.push('o.verification_status = ?');
    params.push(filters.verificationStatus);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortSql =
    filters.sort === 'newest'
      ? 'ORDER BY o.created_at DESC'
      : filters.sort === 'title'
        ? 'ORDER BY o.title COLLATE NOCASE ASC'
        : filters.sort === 'deadline_desc'
          ? 'ORDER BY (o.application_deadline IS NULL), o.application_deadline DESC'
          : 'ORDER BY (o.application_deadline IS NULL), o.application_deadline ASC';

  const total = (
    db.prepare(`SELECT COUNT(*) AS n FROM opportunities o ${whereSql}`).get(...params) as { n: number }
  ).n;

  // Eligibility filtering needs deterministic evaluation per row, so it is
  // applied to a bounded candidate set before pagination.
  if (options.eligibilityFilter && options.profile) {
    const candidates = db
      .prepare(`SELECT o.* FROM opportunities o ${whereSql} ${sortSql} LIMIT 400`)
      .all(...params) as unknown as OpportunityRow[];
    const requirementMap = getRequirements(db, candidates.map((c) => c.id));
    const filtered = candidates.filter((row) => {
      const reqs = (requirementMap.get(row.id) ?? []).map(mapRequirement);
      const result = evaluateEligibility(toEligibilityOpportunity(row, reqs), options.profile!);
      return result.status === options.eligibilityFilter;
    });
    const start = (filters.page - 1) * filters.pageSize;
    return {
      rows: filtered.slice(start, start + filters.pageSize),
      total: filtered.length,
    };
  }

  const rows = db
    .prepare(`SELECT o.* FROM opportunities o ${whereSql} ${sortSql} LIMIT ? OFFSET ?`)
    .all(...params, filters.pageSize, (filters.page - 1) * filters.pageSize) as unknown as OpportunityRow[];
  return { rows, total };
}

// ── Recommendation scoring ──────────────────────────────────

export interface Recommendation {
  opportunity: OpportunityDTO;
  eligibility: EligibilityResult | null;
  score: number;
  reasons: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'your', 'you', 'are', 'our', 'all',
  'can', 'will', 'have', 'has', 'not', 'but', 'their', 'they', 'them', 'was', 'were', 'into',
  'about', 'more', 'most', 'also', 'who', 'what', 'when', 'where', 'how', 'any', 'may',
]);

function keywordOverlap(a: string, b: string): string[] {
  const tokens = (value: string) =>
    new Set(
      value
        .toLowerCase()
        .split(/[^a-z0-9+#]+/)
        .filter((t) => t.length > 2 && !STOP_WORDS.has(t)),
    );
  const left = tokens(a);
  const right = tokens(b);
  return [...left].filter((t) => right.has(t));
}

/** Rank published opportunities for a student, excluding known conflicts. */
export function recommendOpportunities(
  db: Db,
  profile: EligibilityProfile | null,
  options: {
    limit?: number;
    includeSamples?: boolean;
    preferredCategories?: string[];
  } = {},
): Recommendation[] {
  const limit = options.limit ?? 6;
  const includeSamples = options.includeSamples ?? true;
  const rows = db
    .prepare(
      `SELECT o.* FROM opportunities o
        WHERE o.status = 'published' ${includeSamples ? '' : 'AND o.is_sample = 0'}
        ORDER BY o.created_at DESC LIMIT 200`,
    )
    .all() as unknown as OpportunityRow[];
  if (!rows.length) return [];

  const requirementMap = getRequirements(db, rows.map((r) => r.id));
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  const scored: Recommendation[] = [];
  for (const row of rows) {
    const reqs = (requirementMap.get(row.id) ?? []).map(mapRequirement);
    const eligibility = profile
      ? evaluateEligibility(toEligibilityOpportunity(row, reqs), profile)
      : null;
    if (eligibility && eligibility.status === 'not_eligible') continue;

    const reasons: string[] = [];
    let score = 0;

    if (eligibility?.status === 'eligible') {
      score += 45;
      reasons.push('You meet every recorded mandatory requirement.');
    } else if (eligibility?.status === 'potentially_eligible') {
      score += 22;
      reasons.push('No recorded requirement rules you out, but some details need confirmation.');
    } else if (eligibility?.status === 'insufficient_information' && eligibility.counts.total > 0) {
      score += 10;
      reasons.push('Eligibility is unclear — adding profile details could confirm it.');
    }

    const preferredCategories = options.preferredCategories ?? [];
    if (preferredCategories.includes(row.category)) {
      score += 18;
      reasons.push(`Matches your preferred category (${row.category.replace(/_/g, ' ')}).`);
    }

    const countries = jsonArray(row.countries_accepted);
    if (
      profile?.country &&
      countries.length &&
      (countries.includes('*') ||
        countries.some((c) => c.toLowerCase() === profile.country!.toLowerCase()))
    ) {
      score += 12;
      reasons.push(
        countries.includes('*')
          ? 'Open to applicants from any country.'
          : `Accepts applicants from ${profile.country}.`,
      );
    }

    if (profile?.remotePreference === 'remote' && row.remote === 1) {
      score += 12;
      reasons.push('Supports remote participation.');
    }
    if (profile?.remotePreference === 'in_person' && row.remote === 0) {
      score += 6;
    }

    if (profile?.educationLevel && jsonArray(row.education_levels).includes(profile.educationLevel)) {
      score += 8;
      reasons.push('Your education level is explicitly accepted.');
    }

    if (profile?.interests?.length) {
      const haystack = `${row.title} ${row.summary} ${row.fields_of_study} ${row.description.slice(0, 800)}`;
      const overlap = keywordOverlap(profile.interests.join(' '), haystack);
      if (overlap.length) {
        score += Math.min(15, overlap.length * 5);
        reasons.push(`Matches your interests: ${overlap.slice(0, 3).join(', ')}.`);
      }
    }

    if (row.application_deadline && row.application_deadline >= today) {
      if (row.application_deadline <= soon) {
        score += 10;
        reasons.push('Deadline is approaching.');
      } else {
        score += 3;
      }
    }

    if (row.featured === 1) score += 4;

    if (!reasons.length) reasons.push('Recently added to OPENCALL.');

    scored.push({
      opportunity: mapOpportunity(row),
      eligibility,
      score,
      reasons: reasons.slice(0, 4),
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
