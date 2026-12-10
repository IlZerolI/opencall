import type { Db } from '../db.ts';
import { transaction } from '../db.ts';
import { nowIso, slugify, uniqueStrings } from '../lib/utils.ts';
import { uuid } from '../lib/crypto.ts';
import type { OpportunityInput } from '../lib/schemas.ts';
import { ApiError } from '../lib/http.ts';
import { getOpportunityRow } from './opportunities.ts';

function uniqueSlug(db: Db, title: string, excludeId?: string): string {
  const base = slugify(title);
  let candidate = base;
  let n = 2;
  while (true) {
    const existing = db
      .prepare('SELECT id FROM opportunities WHERE slug = ?')
      .get(candidate) as { id: string } | undefined;
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${base}-${n++}`;
    if (n > 500) return `${base}-${uuid().slice(0, 6)}`;
  }
}

function upsertOrganization(db: Db, name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw ApiError.badRequest('An organization name is required.');
  const existing = db
    .prepare('SELECT id FROM organizations WHERE name = ? COLLATE NOCASE')
    .get(trimmed) as { id: string } | undefined;
  if (existing) return existing.id;
  const id = uuid();
  let slug = slugify(trimmed);
  let n = 2;
  while (db.prepare('SELECT id FROM organizations WHERE slug = ?').get(slug)) {
    slug = `${slugify(trimmed)}-${n++}`;
  }
  db.prepare(
    'INSERT INTO organizations (id, name, slug, website, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, trimmed, slug, null, null, nowIso(), nowIso());
  return id;
}

export interface WriteOptions {
  createdBy: string | null;
  status: OpportunityInput['status'];
  isSample?: boolean;
  featured?: boolean;
}

/** Validate cross-field rules that a schema alone cannot express. */
export function assertPublishable(input: OpportunityInput): void {
  if (input.status !== 'published') return;
  if (!input.sourceUrl) {
    throw ApiError.validation('A published opportunity needs a source URL.', [
      { path: 'sourceUrl', message: 'Required before publishing.' },
    ]);
  }
  if (input.ageMin !== null && input.ageMax !== null && input.ageMin !== undefined && input.ageMax !== undefined) {
    if (input.ageMin > input.ageMax) {
      throw ApiError.validation('Minimum age cannot be greater than maximum age.', [
        { path: 'ageMin', message: 'Must be less than or equal to ageMax.' },
      ]);
    }
  }
}

export function createOpportunity(db: Db, input: OpportunityInput, options: WriteOptions): string {
  assertPublishable(input);
  const id = uuid();
  return transaction(db, () => {
    const organizationId = upsertOrganization(db, input.organizationName);
    const now = nowIso();
    const slug = uniqueSlug(db, input.title);
    db.prepare(
      `INSERT INTO opportunities (
        id, slug, title, organization_id, organization_name, category, summary, description,
        location, remote, countries_accepted, age_min, age_max, education_levels, fields_of_study,
        requires_travel, financial_requirement, participation_cost, is_paid, benefits,
        application_deadline, deadline_note, application_url, application_instructions,
        required_documents, source_url, source_organization, last_verified_at, verification_status,
        status, is_sample, featured, created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      slug,
      input.title,
      organizationId,
      input.organizationName,
      input.category,
      input.summary ?? '',
      input.description ?? '',
      input.location ?? null,
      input.remote ? 1 : 0,
      JSON.stringify(uniqueStrings(input.countriesAccepted ?? [])),
      input.ageMin ?? null,
      input.ageMax ?? null,
      JSON.stringify(input.educationLevels ?? []),
      JSON.stringify(uniqueStrings(input.fieldsOfStudy ?? [])),
      input.requiresTravel ? 1 : 0,
      input.financialRequirement ?? 'unknown',
      input.participationCost ?? null,
      input.isPaid === null || input.isPaid === undefined ? null : input.isPaid ? 1 : 0,
      input.benefits ?? null,
      input.applicationDeadline ?? null,
      input.deadlineNote ?? null,
      input.applicationUrl ?? null,
      input.applicationInstructions ?? null,
      JSON.stringify(input.requiredDocuments ?? []),
      input.sourceUrl ?? null,
      input.sourceOrganization ?? input.organizationName,
      null,
      input.verificationStatus ?? 'needs_review',
      options.status,
      options.isSample ? 1 : 0,
      options.featured ? 1 : 0,
      options.createdBy,
      now,
      now,
    );
    replaceRequirements(db, id, input);
    replaceEvidence(db, id, input);
    return id;
  });
}

export function updateOpportunity(
  db: Db,
  id: string,
  input: OpportunityInput,
  options: { status?: OpportunityInput['status'] },
): void {
  const merged: OpportunityInput = { ...input, status: options.status ?? input.status };
  assertPublishable(merged);
  transaction(db, () => {
    const organizationId = upsertOrganization(db, input.organizationName);
    const slug = uniqueSlug(db, input.title, id);
    db.prepare(
      `UPDATE opportunities SET
        slug = ?, title = ?, organization_id = ?, organization_name = ?, category = ?, summary = ?,
        description = ?, location = ?, remote = ?, countries_accepted = ?, age_min = ?, age_max = ?,
        education_levels = ?, fields_of_study = ?, requires_travel = ?, financial_requirement = ?,
        participation_cost = ?, is_paid = ?, benefits = ?, application_deadline = ?, deadline_note = ?,
        application_url = ?, application_instructions = ?, required_documents = ?, source_url = ?,
        source_organization = ?, verification_status = ?, status = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      slug,
      input.title,
      organizationId,
      input.organizationName,
      input.category,
      input.summary ?? '',
      input.description ?? '',
      input.location ?? null,
      input.remote ? 1 : 0,
      JSON.stringify(uniqueStrings(input.countriesAccepted ?? [])),
      input.ageMin ?? null,
      input.ageMax ?? null,
      JSON.stringify(input.educationLevels ?? []),
      JSON.stringify(uniqueStrings(input.fieldsOfStudy ?? [])),
      input.requiresTravel ? 1 : 0,
      input.financialRequirement ?? 'unknown',
      input.participationCost ?? null,
      input.isPaid === null || input.isPaid === undefined ? null : input.isPaid ? 1 : 0,
      input.benefits ?? null,
      input.applicationDeadline ?? null,
      input.deadlineNote ?? null,
      input.applicationUrl ?? null,
      input.applicationInstructions ?? null,
      JSON.stringify(input.requiredDocuments ?? []),
      input.sourceUrl ?? null,
      input.sourceOrganization ?? input.organizationName,
      input.verificationStatus ?? 'needs_review',
      merged.status,
      nowIso(),
      id,
    );
    replaceRequirements(db, id, input);
    replaceEvidence(db, id, input);
  });
}

export function replaceRequirements(db: Db, opportunityId: string, input: OpportunityInput): void {
  db.prepare('DELETE FROM requirements WHERE opportunity_id = ?').run(opportunityId);
  input.requirements.forEach((req, index) => {
    db.prepare(
      `INSERT INTO requirements (id, opportunity_id, kind, mandatory, operator, value_json, label,
        ambiguous, ambiguity_note, evidence_quote, evidence_url, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      uuid(),
      opportunityId,
      req.kind,
      req.mandatory ? 1 : 0,
      req.operator,
      JSON.stringify(req.value ?? null),
      req.label,
      req.ambiguous ? 1 : 0,
      req.ambiguityNote ?? null,
      req.evidenceQuote ?? null,
      req.evidenceUrl ?? null,
      index,
    );
  });
}

export function replaceEvidence(db: Db, opportunityId: string, input: OpportunityInput): void {
  db.prepare('DELETE FROM evidence WHERE opportunity_id = ?').run(opportunityId);
  for (const item of input.evidence ?? []) {
    db.prepare(
      'INSERT INTO evidence (id, opportunity_id, field, quote, source_url, confidence, created_at) VALUES (?,?,?,?,?,?,?)',
    ).run(
      uuid(),
      opportunityId,
      item.field,
      item.quote,
      item.sourceUrl ?? input.sourceUrl ?? null,
      item.confidence,
      nowIso(),
    );
  }
}

/** Convert the extractor's partial output into form defaults for review. */
export function extractionToOpportunityInput(fields: Record<string, { value: unknown }>): Partial<OpportunityInput> {
  const pick = <T>(key: string): T | undefined => {
    const raw = fields[key]?.value;
    return raw as T | undefined;
  };
  return {
    title: (pick<string>('title') ?? '').slice(0, 200),
    organizationName: (pick<string>('organizationName') ?? '').slice(0, 160),
    category: (pick<string>('category') ?? 'other') as OpportunityInput['category'],
    summary: (pick<string>('summary') ?? '').slice(0, 400),
    description: (pick<string>('description') ?? '').slice(0, 20000),
    location: pick<string>('location') ?? null,
    remote: Boolean(pick<boolean>('remote')),
    countriesAccepted: pick<string[]>('countriesAccepted') ?? [],
    ageMin: pick<number>('ageMin') ?? null,
    ageMax: pick<number>('ageMax') ?? null,
    educationLevels: (pick<string[]>('educationLevels') ?? []) as OpportunityInput['educationLevels'],
    fieldsOfStudy: pick<string[]>('fieldsOfStudy') ?? [],
    financialRequirement: (pick<string>('financialRequirement') ?? 'unknown') as OpportunityInput['financialRequirement'],
    benefits: pick<string>('benefits') ?? null,
    applicationDeadline: pick<string>('applicationDeadline') ?? null,
    applicationInstructions: pick<string>('applicationInstructions') ?? null,
    requiredDocuments: pick<string[]>('requiredDocuments') ?? [],
    applicationUrl: pick<string>('applicationUrl') ?? null,
    sourceUrl: pick<string>('sourceUrl') ?? null,
  };
}

export function assertCanEdit(db: Db, id: string, user: { id: string; role: string }): void {
  const row = getOpportunityRow(db, id);
  if (!row) throw ApiError.notFound('Opportunity not found.');
  if (user.role === 'admin') return;
  if (row.created_by !== user.id || row.status !== 'draft') {
    throw ApiError.forbidden('You can only edit your own drafts.');
  }
}
