/**
 * OPENCALL eligibility engine.
 *
 * Design rules (enforced by tests):
 *  - Deterministic: same profile + same opportunity => same result, no model calls.
 *  - Missing data never silently counts as satisfied.
 *  - A single failing *mandatory* requirement makes the student NOT eligible.
 *  - Ambiguous wording produces uncertainty, not a pass.
 *  - No requirements recorded => INSUFFICIENT INFORMATION (we cannot audit nothing).
 *  - Every evaluation carries the reason and, when available, the source quote.
 */

export type EligibilityStatus =
  | 'eligible'
  | 'potentially_eligible'
  | 'not_eligible'
  | 'insufficient_information';

export type RequirementStatus =
  | 'satisfied'
  | 'not_satisfied'
  | 'unknown'
  | 'ambiguous'
  | 'manual_check'
  | 'preference_conflict'
  | 'not_applicable';

export type RequirementKind =
  | 'age'
  | 'country'
  | 'education'
  | 'field_of_study'
  | 'location'
  | 'remote'
  | 'financial'
  | 'language'
  | 'other';

export interface StoredRequirement {
  id: string;
  kind: RequirementKind;
  mandatory: boolean;
  operator: string;
  value: unknown;
  label: string;
  ambiguous: boolean;
  ambiguityNote: string | null;
  evidenceQuote: string | null;
  evidenceUrl: string | null;
}

export interface EligibilityProfile {
  country: string | null;
  age: number | null;
  educationLevel: string | null;
  fieldOfStudy: string | null;
  interests: string[];
  languages: string[];
  remotePreference: 'remote' | 'in_person' | 'either';
  willingToTravel: boolean;
  financialConstraint: 'can_pay' | 'need_free' | 'unknown';
}

export interface EligibilityOpportunity {
  id: string;
  title: string;
  remote: boolean;
  countriesAccepted: string[];
  ageMin: number | null;
  ageMax: number | null;
  educationLevels: string[];
  fieldsOfStudy: string[];
  requiresTravel: boolean;
  financialRequirement: string;
  isPaid: boolean | null;
  applicationDeadline: string | null;
  location: string | null;
  requirements: StoredRequirement[];
}

export interface RequirementEvaluation {
  id: string;
  kind: RequirementKind;
  label: string;
  mandatory: boolean;
  status: RequirementStatus;
  detail: string;
  source: 'requirement' | 'opportunity_field';
  evidence: { quote: string | null; url: string | null } | null;
  /** Which profile field is missing, when status === 'unknown'. */
  missingInfo?: string | null;
}

export interface EligibilityResult {
  opportunityId: string;
  status: EligibilityStatus;
  headline: string;
  summary: string;
  deterministic: true;
  evaluated: RequirementEvaluation[];
  satisfied: RequirementEvaluation[];
  unsatisfied: RequirementEvaluation[];
  missingProfileInfo: string[];
  ambiguous: RequirementEvaluation[];
  manualChecks: RequirementEvaluation[];
  counts: { total: number; satisfied: number; notSatisfied: number; unknown: number };
  deadlinePassed: boolean;
  /** Deterministic coverage, NOT a probability. */
  evidenceCoverage: 'high' | 'medium' | 'low';
  checkedAt: string;
}

const STATUS_LABEL: Record<EligibilityStatus, string> = {
  eligible: 'Eligible',
  potentially_eligible: 'Potentially eligible',
  not_eligible: 'Not eligible',
  insufficient_information: 'Insufficient information',
};

export const eligibilityLabel = (status: EligibilityStatus): string => STATUS_LABEL[status];

// ── Country handling ─────────────────────────────────────────
const COUNTRY_CODES: Record<string, string> = {
  us: 'united states',
  usa: 'united states',
  'united states of america': 'united states',
  uk: 'united kingdom',
  gb: 'united kingdom',
  'great britain': 'united kingdom',
  england: 'united kingdom',
  in: 'english',
  ca: 'canada',
  au: 'australia',
  de: 'germany',
  fr: 'france',
  nl: 'netherlands',
  se: 'sweden',
  no: 'norway',
  dk: 'denmark',
  fi: 'finland',
  ch: 'switzerland',
  at: 'austria',
  be: 'belgium',
  ie: 'ireland',
  it: 'italy',
  es: 'spain',
  pt: 'portugal',
  pl: 'poland',
  cz: 'czechia',
  gr: 'greece',
  tr: 'turkiye',
  ru: 'russia',
  ua: 'ukraine',
  ng: 'nigeria',
  ke: 'kenya',
  za: 'south africa',
  gh: 'ghana',
  eg: 'egypt',
  ma: 'morocco',
  et: 'ethiopia',
  tz: 'tanzania',
  ug: 'uganda',
  rw: 'rwanda',
  bd: 'bangladesh',
  pk: 'pakistan',
  lk: 'sri lanka',
  np: 'nepal',
  cn: 'china',
  jp: 'japan',
  kr: 'south korea',
  sg: 'singapore',
  my: 'malaysia',
  id: 'indonesia',
  ph: 'philippines',
  vn: 'vietnam',
  th: 'thailand',
  tw: 'taiwan',
  hk: 'hong kong',
  ae: 'united arab emirates',
  sa: 'saudi arabia',
  qa: 'qatar',
  il: 'israel',
  jo: 'jordan',
  lb: 'lebanon',
  ir: 'iran',
  iq: 'iraq',
  mx: 'mexico',
  br: 'brazil',
  ar: 'argentina',
  cl: 'chile',
  co: 'colombia',
  pe: 'peru',
  ve: 'venezuela',
  ec: 'ecuador',
  nz: 'new zealand',
  kz: 'kazakhstan',
  uz: 'uzbekistan',
  am: 'armenia',
  ge: 'georgia',
  rs: 'serbia',
  hr: 'croatia',
  ro: 'romania',
  bg: 'bulgaria',
  hu: 'hungary',
  sk: 'slovakia',
  si: 'slovenia',
  lt: 'lithuania',
  lv: 'latvia',
  ee: 'estonia',
  md: 'moldova',
  by: 'belarus',
};

const OPEN_COUNTRY_TOKENS = new Set([
  '*',
  'all',
  'any',
  'worldwide',
  'world',
  'global',
  'international',
  'all countries',
  'any country',
  'open worldwide',
  'everywhere',
]);

/** True when a country list entry means "open to everyone". */
export function isOpenCountryToken(value: string): boolean {
  return OPEN_COUNTRY_TOKENS.has(value.toLowerCase().trim().replace(/\s+/g, ' '));
}

export function normalizeCountry(value: string): string {
  const base = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return COUNTRY_CODES[base] ?? base;
}

export function countriesOverlap(a: string, b: string): boolean {
  const left = normalizeCountry(a);
  const right = normalizeCountry(b);
  if (!left || !right) return false;
  if (left === right) return true;
  // Handle "United States" vs "US" style partial matches carefully.
  return left.includes(right) || right.includes(left);
}

// ── Education ordering ───────────────────────────────────────
const EDUCATION_ORDER: Record<string, number> = {
  high_school: 1,
  undergraduate: 2,
  graduate: 3,
  phd: 4,
};

const EDUCATION_LABEL: Record<string, string> = {
  high_school: 'high school',
  undergraduate: 'undergraduate',
  graduate: "master's / graduate",
  phd: 'PhD / doctoral',
  other: 'other',
};

// ── Text matching for fields of study ────────────────────────
const GENERAL_FIELD_TOKENS = new Set([
  'any',
  'all',
  'any field',
  'open to all fields',
  'all fields',
  'all disciplines',
  'any discipline',
  'other',
]);

function fieldMatches(profileField: string, allowed: string[]): boolean | null {
  if (!allowed.length) return null;
  const profile = profileField.toLowerCase().trim();
  if (!profile) return null;
  for (const entry of allowed) {
    const value = entry.toLowerCase().trim();
    if (!value) continue;
    if (GENERAL_FIELD_TOKENS.has(value)) return true;
    if (value === profile) return true;
    if (profile.includes(value) || value.includes(profile)) return true;
    // Token overlap: "computer science" vs "computer engineering" shares "computer".
    const profileTokens = profile.split(/[^a-z0-9]+/).filter((t) => t.length > 3);
    const valueTokens = value.split(/[^a-z0-9]+/).filter((t) => t.length > 3);
    if (profileTokens.some((t) => valueTokens.includes(t))) return true;
  }
  return false;
}

function languagesSatisfied(required: string[], profileLanguages: string[]): boolean | null {
  if (!required.length) return null;
  if (!profileLanguages.length) return null;
  const have = profileLanguages.map((l) => l.toLowerCase().trim());
  return required.some((req) => {
    const value = req.toLowerCase().trim();
    return have.some((h) => h === value || h.startsWith(value) || value.startsWith(h));
  });
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asStringArray(value: unknown): string[] {
  return asArray(value).filter((v): v is string => typeof v === 'string');
}

function evalFromOperator(
  requirement: StoredRequirement,
  satisfied: boolean | null,
  satisfiedDetail: string,
  failedDetail: string,
  missingDetail: string,
  missing: string | null,
): RequirementEvaluation {
  const base = {
    id: requirement.id,
    kind: requirement.kind,
    label: requirement.label,
    mandatory: requirement.mandatory,
    source: (requirement.evidenceQuote ? 'requirement' : 'requirement') as 'requirement',
    evidence: requirement.evidenceQuote
      ? { quote: requirement.evidenceQuote, url: requirement.evidenceUrl }
      : null,
  };
  if (satisfied === null) {
    return {
      ...base,
      status: 'unknown',
      detail: missingDetail,
      missingInfo: missing,
    } as RequirementEvaluation & { missingInfo?: string | null };
  }
  return {
    ...base,
    status: satisfied ? 'satisfied' : 'not_satisfied',
    detail: satisfied ? satisfiedDetail : failedDetail,
  };
}

/** Evaluate a single stored requirement against a profile. */
export function evaluateRequirement(
  requirement: StoredRequirement,
  profile: EligibilityProfile,
): RequirementEvaluation {
  const base = {
    id: requirement.id,
    kind: requirement.kind,
    label: requirement.label,
    mandatory: requirement.mandatory,
    source: 'requirement' as const,
    evidence: requirement.evidenceQuote
      ? { quote: requirement.evidenceQuote, url: requirement.evidenceUrl }
      : null,
    missingInfo: null as string | null,
  };

  if (requirement.ambiguous) {
    return {
      ...base,
      status: 'ambiguous',
      detail:
        requirement.ambiguityNote ??
        'The source wording for this requirement is ambiguous, so it cannot be verified automatically.',
    };
  }

  switch (requirement.kind) {
    case 'age': {
      const value = requirement.value;
      if (profile.age === null) {
        return {
          ...base,
          status: 'unknown',
          detail: 'We need your age to check this requirement.',
          missingInfo: 'age',
        };
      }
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        const min = Number((value as Record<string, unknown>).min);
        const max = Number((value as Record<string, unknown>).max);
        const hasMin = Number.isFinite(min);
        const hasMax = Number.isFinite(max);
        const ok = (!hasMin || profile.age >= min) && (!hasMax || profile.age <= max);
        const range = `${hasMin ? min : 'no minimum'}–${hasMax ? max : 'no maximum'}`;
        return {
          ...base,
          status: ok ? 'satisfied' : 'not_satisfied',
          detail: ok
            ? `Your age (${profile.age}) is within the required range (${range}).`
            : `Your age (${profile.age}) is outside the required range (${range}).`,
        };
      }
      return {
        ...base,
        status: 'manual_check',
        detail: 'This age requirement is described in prose and must be read on the source.',
      };
    }

    case 'country': {
      const allowed = asStringArray(requirement.value);
      if (!allowed.length) {
        return {
          ...base,
          status: 'manual_check',
          detail: 'No eligible countries are recorded for this opportunity.',
        };
      }
      const open = allowed.some(isOpenCountryToken);
      if (open) {
        return {
          ...base,
          status: 'satisfied',
          detail: 'This opportunity is open to applicants from any country.',
        };
      }
      if (!profile.country) {
        return {
          ...base,
          status: 'unknown',
          detail: 'We need your country of residence to check this requirement.',
          missingInfo: 'country',
        };
      }
      const isIn = allowed.some((c) => countriesOverlap(c, profile.country!));
      const excluded = requirement.operator === 'not_in';
      const ok = excluded ? !isIn : isIn;
      return {
        ...base,
        status: ok ? 'satisfied' : 'not_satisfied',
        detail: excluded
          ? ok
            ? `Your country (${profile.country}) is not on the excluded list.`
            : `This opportunity is not open to applicants from ${profile.country}.`
          : ok
            ? `Your country (${profile.country}) is on the eligible list.`
            : `This opportunity is limited to: ${allowed.slice(0, 6).join(', ')}${allowed.length > 6 ? '…' : ''}.`,
      };
    }

    case 'education': {
      const allowed = asStringArray(requirement.value);
      if (!allowed.length || allowed.some((v) => v === 'any')) {
        return {
          ...base,
          status: 'satisfied',
          detail: 'No specific education level is required.',
        };
      }
      if (!profile.educationLevel) {
        return {
          ...base,
          status: 'unknown',
          detail: 'We need your current education level to check this requirement.',
          missingInfo: 'educationLevel',
        };
      }
      if (requirement.operator === 'gte') {
        const min = EDUCATION_ORDER[allowed[0]!] ?? 0;
        const mine = EDUCATION_ORDER[profile.educationLevel] ?? 0;
        const ok = mine >= min;
        return {
          ...base,
          status: ok ? 'satisfied' : 'not_satisfied',
          detail: ok
            ? `Your level (${EDUCATION_LABEL[profile.educationLevel] ?? profile.educationLevel}) meets the minimum (${EDUCATION_LABEL[allowed[0]!] ?? allowed[0]}).`
            : `This requires at least ${EDUCATION_LABEL[allowed[0]!] ?? allowed[0]}; you selected ${EDUCATION_LABEL[profile.educationLevel] ?? profile.educationLevel}.`,
        };
      }
      const ok = allowed.includes(profile.educationLevel) || allowed.includes('all');
      return {
        ...base,
        status: ok ? 'satisfied' : 'not_satisfied',
        detail: ok
          ? `Your level (${EDUCATION_LABEL[profile.educationLevel] ?? profile.educationLevel}) is accepted.`
          : `This opportunity accepts: ${allowed.map((a) => EDUCATION_LABEL[a] ?? a).join(', ')}.`,
      };
    }

    case 'field_of_study': {
      const allowed = asStringArray(requirement.value);
      if (!allowed.length) {
        return { ...base, status: 'manual_check', detail: 'No eligible fields are recorded.' };
      }
      const match = fieldMatches(profile.fieldOfStudy ?? '', allowed);
      if (match === null) {
        return {
          ...base,
          status: 'unknown',
          detail: 'We need your field of study to check this requirement.',
          missingInfo: 'fieldOfStudy',
        };
      }
      return {
        ...base,
        status: match ? 'satisfied' : 'not_satisfied',
        detail: match
          ? `Your field (${profile.fieldOfStudy}) is accepted.`
          : `This opportunity is limited to: ${allowed.slice(0, 6).join(', ')}.`,
      };
    }

    case 'financial': {
      const value = requirement.value;
      const cost =
        typeof value === 'string'
          ? value
          : typeof value === 'object' && value !== null
            ? String((value as Record<string, unknown>).requirement ?? 'unknown')
            : 'unknown';
      if (cost === 'free' || cost === 'none') {
        return { ...base, status: 'satisfied', detail: 'There is no participation fee.' };
      }
      if (cost === 'unknown') {
        return {
          ...base,
          status: 'manual_check',
          detail: 'The cost of participating is not stated in the source.',
        };
      }
      if (profile.financialConstraint === 'unknown') {
        return {
          ...base,
          status: 'unknown',
          detail: 'We need to know whether you can cover participation costs.',
          missingInfo: 'financialConstraint',
        };
      }
      if (profile.financialConstraint === 'can_pay') {
        return {
          ...base,
          status: 'satisfied',
          detail: 'You indicated you can cover participation costs.',
        };
      }
      return {
        ...base,
        status: 'not_satisfied',
        detail:
          'This opportunity involves a participation cost, and you indicated you need fully funded opportunities.',
      };
    }

    case 'language': {
      const allowed = asStringArray(requirement.value);
      const ok = languagesSatisfied(allowed, profile.languages);
      if (ok === null) {
        return {
          ...base,
          status: 'unknown',
          detail: 'We need your languages to check this requirement.',
          missingInfo: 'languages',
        };
      }
      return {
        ...base,
        status: ok ? 'satisfied' : 'not_satisfied',
        detail: ok
          ? 'You listed a language that satisfies this requirement.'
          : `This requires one of: ${allowed.join(', ')}.`,
      };
    }

    case 'remote': {
      const requiresRemote = requirement.value === true || requirement.value === 'remote';
      if (!requiresRemote) {
        if (profile.remotePreference === 'remote' && requirement.mandatory) {
          return {
            ...base,
            status: 'not_satisfied',
            detail: 'This opportunity is in person, and you selected remote-only participation.',
          };
        }
        return {
          ...base,
          status: 'satisfied',
          detail: 'In-person participation is compatible with your preferences.',
        };
      }
      return {
        ...base,
        status: profile.remotePreference === 'in_person' ? 'preference_conflict' : 'satisfied',
        detail:
          profile.remotePreference === 'in_person'
            ? 'This opportunity is remote-only, and you selected in-person.'
            : 'This opportunity supports remote participation.',
      };
    }

    case 'location':
    case 'other':
    default:
      return {
        ...base,
        status: 'manual_check',
        detail:
          requirement.ambiguityNote ??
          'This requirement is described in prose. Check it on the original source before applying.',
      };
  }
}

/** Build evaluations from the opportunity's structured columns. */
function derivedEvaluations(
  opportunity: EligibilityOpportunity,
  profile: EligibilityProfile,
  covered: Set<RequirementKind>,
): RequirementEvaluation[] {
  const out: RequirementEvaluation[] = [];

  if (!covered.has('age') && (opportunity.ageMin !== null || opportunity.ageMax !== null)) {
    const min = opportunity.ageMin;
    const max = opportunity.ageMax;
    const label = `Age ${min !== null ? min : 'any'}–${max !== null ? max : 'any'}`;
    if (profile.age === null) {
      out.push({
        id: 'field:age',
        kind: 'age',
        label,
        mandatory: true,
        status: 'unknown',
        detail: 'We need your age to check this requirement.',
        source: 'opportunity_field',
        evidence: null,
      });
    } else {
      const ok = (min === null || profile.age >= min) && (max === null || profile.age <= max);
      out.push({
        id: 'field:age',
        kind: 'age',
        label,
        mandatory: true,
        status: ok ? 'satisfied' : 'not_satisfied',
        detail: ok
          ? `Your age (${profile.age}) fits the stated range.`
          : `Applicants must be ${min ?? 'any'}–${max ?? 'any'} years old; you are ${profile.age}.`,
        source: 'opportunity_field',
        evidence: null,
      });
    }
  }

  if (!covered.has('country') && opportunity.countriesAccepted.length) {
    const open = opportunity.countriesAccepted.some(isOpenCountryToken);
    const label = open
      ? 'Open internationally'
      : `Eligible countries: ${opportunity.countriesAccepted.slice(0, 4).join(', ')}`;
    if (open) {
      out.push({
        id: 'field:countries',
        kind: 'country',
        label,
        mandatory: true,
        status: 'satisfied',
        detail: 'Applicants from any country are accepted.',
        source: 'opportunity_field',
        evidence: null,
      });
    } else if (!profile.country) {
      out.push({
        id: 'field:countries',
        kind: 'country',
        label,
        mandatory: true,
        status: 'unknown',
        detail: 'We need your country of residence to check this requirement.',
        source: 'opportunity_field',
        evidence: null,
      });
    } else {
      const ok = opportunity.countriesAccepted.some((c) => countriesOverlap(c, profile.country!));
      out.push({
        id: 'field:countries',
        kind: 'country',
        label,
        mandatory: true,
        status: ok ? 'satisfied' : 'not_satisfied',
        detail: ok
          ? `Your country (${profile.country}) is on the eligible list.`
          : `This opportunity is restricted to ${opportunity.countriesAccepted.slice(0, 6).join(', ')}.`,
        source: 'opportunity_field',
        evidence: null,
      });
    }
  }

  if (!covered.has('education') && opportunity.educationLevels.length) {
    const label = `Education: ${opportunity.educationLevels.map((e) => EDUCATION_LABEL[e] ?? e).join(', ')}`;
    if (!profile.educationLevel) {
      out.push({
        id: 'field:education',
        kind: 'education',
        label,
        mandatory: true,
        status: 'unknown',
        detail: 'We need your education level to check this requirement.',
        source: 'opportunity_field',
        evidence: null,
      });
    } else {
      const ok = opportunity.educationLevels.includes(profile.educationLevel);
      out.push({
        id: 'field:education',
        kind: 'education',
        label,
        mandatory: true,
        status: ok ? 'satisfied' : 'not_satisfied',
        detail: ok
          ? 'Your education level is accepted.'
          : `This opportunity accepts ${opportunity.educationLevels.map((e) => EDUCATION_LABEL[e] ?? e).join(', ')}.`,
        source: 'opportunity_field',
        evidence: null,
      });
    }
  }

  if (!covered.has('field_of_study') && opportunity.fieldsOfStudy.length) {
    const match = fieldMatches(profile.fieldOfStudy ?? '', opportunity.fieldsOfStudy);
    const label = `Fields: ${opportunity.fieldsOfStudy.slice(0, 4).join(', ')}`;
    if (match === null) {
      out.push({
        id: 'field:fields',
        kind: 'field_of_study',
        label,
        mandatory: true,
        status: 'unknown',
        detail: 'We need your field of study to check this requirement.',
        source: 'opportunity_field',
        evidence: null,
      });
    } else {
      out.push({
        id: 'field:fields',
        kind: 'field_of_study',
        label,
        mandatory: true,
        status: match ? 'satisfied' : 'not_satisfied',
        detail: match
          ? 'Your field of study is accepted.'
          : 'Your field of study is not in the stated list.',
        source: 'opportunity_field',
        evidence: null,
      });
    }
  }

  if (!covered.has('financial') && ['paid', 'varies'].includes(opportunity.financialRequirement)) {
    const label = 'Participation cost';
    if (profile.financialConstraint === 'need_free') {
      out.push({
        id: 'field:financial',
        kind: 'financial',
        label,
        mandatory: false,
        status: 'preference_conflict',
        detail:
          opportunity.financialRequirement === 'paid'
            ? 'This opportunity has a participation fee, and you need fully funded options.'
            : 'Costs vary for this opportunity, and you need fully funded options.',
        source: 'opportunity_field',
        evidence: null,
      });
    } else {
      out.push({
        id: 'field:financial',
        kind: 'financial',
        label,
        mandatory: false,
        status: 'satisfied',
        detail: 'No cost conflict with your stated constraints.',
        source: 'opportunity_field',
        evidence: null,
      });
    }
  }

  if (!covered.has('remote') && opportunity.remote) {
    out.push({
      id: 'field:remote',
      kind: 'remote',
      label: 'Remote participation',
      mandatory: false,
      status: profile.remotePreference === 'in_person' ? 'preference_conflict' : 'satisfied',
      detail:
        profile.remotePreference === 'in_person'
          ? 'This opportunity is remote-only, and you prefer in-person.'
          : 'This opportunity can be done remotely.',
      source: 'opportunity_field',
      evidence: null,
    });
  }

  if (
    !covered.has('location') &&
    !opportunity.remote &&
    opportunity.requiresTravel &&
    profile.remotePreference === 'remote'
  ) {
    out.push({
      id: 'field:location',
      kind: 'location',
      label: 'Travel required',
      mandatory: false,
      status: 'preference_conflict',
      detail: 'This opportunity requires travel, and you selected remote-only participation.',
      source: 'opportunity_field',
      evidence: null,
    });
  }

  return out;
}

const STATUS_ORDER: Record<RequirementStatus, number> = {
  not_satisfied: 0,
  ambiguous: 1,
  manual_check: 2,
  unknown: 3,
  preference_conflict: 4,
  satisfied: 5,
  not_applicable: 6,
};

/** Evaluate a student profile against one opportunity. Pure and deterministic. */
export function evaluateEligibility(
  opportunity: EligibilityOpportunity,
  profile: EligibilityProfile,
  options: { now?: Date } = {},
): EligibilityResult {
  const now = options.now ?? new Date();
  const covered = new Set<RequirementKind>(opportunity.requirements.map((r) => r.kind));

  const evaluations: RequirementEvaluation[] = [
    ...opportunity.requirements.map((r) => evaluateRequirement(r, profile)),
    ...derivedEvaluations(opportunity, profile, covered),
  ].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);

  const satisfied = evaluations.filter((e) => e.status === 'satisfied');
  const unsatisfied = evaluations.filter((e) => e.status === 'not_satisfied');
  const unknown = evaluations.filter((e) => e.status === 'unknown');
  const ambiguous = evaluations.filter(
    (e) => e.status === 'ambiguous' || e.status === 'manual_check',
  );
  const preferenceConflicts = evaluations.filter((e) => e.status === 'preference_conflict');

  const missingFields = new Set<string>();
  for (const row of evaluations) {
    const missing = (row as RequirementEvaluation & { missingInfo?: string | null }).missingInfo;
    if (missing) missingFields.add(missing);
  }
  // Derive missing-profile hints from the status details as a safe fallback.
  for (const row of unknown) {
    if (row.kind === 'age') missingFields.add('age');
    if (row.kind === 'country') missingFields.add('country');
    if (row.kind === 'education') missingFields.add('educationLevel');
    if (row.kind === 'field_of_study') missingFields.add('fieldOfStudy');
    if (row.kind === 'financial') missingFields.add('financialConstraint');
    if (row.kind === 'language') missingFields.add('languages');
  }

  const mandatoryUnsatisfied = unsatisfied.filter((e) => e.mandatory);
  const mandatoryUnknown = unknown.filter((e) => e.mandatory);
  const mandatoryUncertain = ambiguous.filter((e) => e.mandatory);
  const optionalConflicts = [
    ...preferenceConflicts,
    ...unsatisfied.filter((e) => !e.mandatory),
    ...ambiguous.filter((e) => !e.mandatory),
  ];

  let status: EligibilityStatus;
  const notes: string[] = [];

  if (!evaluations.length) {
    status = 'insufficient_information';
    notes.push(
      'No structured requirements have been recorded for this opportunity yet, so eligibility cannot be verified.',
    );
  } else if (mandatoryUnsatisfied.length) {
    status = 'not_eligible';
  } else if (mandatoryUnknown.length) {
    status = 'insufficient_information';
  } else if (mandatoryUncertain.length) {
    status = 'potentially_eligible';
  } else if (optionalConflicts.length) {
    status = 'potentially_eligible';
  } else {
    status = 'eligible';
  }

  // A closed deadline does not change eligibility, but must be surfaced.
  const deadlinePassed = (() => {
    if (!opportunity.applicationDeadline) return false;
    const target = new Date(
      opportunity.applicationDeadline.length <= 10
        ? `${opportunity.applicationDeadline}T23:59:59Z`
        : opportunity.applicationDeadline,
    );
    return !Number.isNaN(target.getTime()) && target.getTime() < now.getTime();
  })();
  if (deadlinePassed) notes.push('The published deadline has passed. The source may announce a new round.');

  const deterministicallyChecked = evaluations.filter(
    (e) => e.status === 'satisfied' || e.status === 'not_satisfied',
  ).length;
  const evidenceCoverage: 'high' | 'medium' | 'low' =
    evaluations.length && deterministicallyChecked === evaluations.length
      ? 'high'
      : deterministicallyChecked >= Math.ceil(evaluations.length / 2)
        ? 'medium'
        : 'low';

  const headline = eligibilityLabel(status);
  const summary = buildSummary(status, {
    opportunity,
    mandatoryUnsatisfied,
    mandatoryUnknown,
    mandatoryUncertain,
    optionalConflicts,
    missingFields,
    deadlinePassed,
    total: evaluations.length,
  });

  return {
    opportunityId: opportunity.id,
    status,
    headline,
    summary,
    deterministic: true,
    evaluated: evaluations,
    satisfied,
    unsatisfied,
    missingProfileInfo: [...missingFields],
    ambiguous,
    manualChecks: ambiguous,
    counts: {
      total: evaluations.length,
      satisfied: satisfied.length,
      notSatisfied: unsatisfied.length,
      unknown: unknown.length,
    },
    deadlinePassed,
    evidenceCoverage,
    checkedAt: now.toISOString(),
  };
}

function buildSummary(
  status: EligibilityStatus,
  ctx: {
    opportunity: EligibilityOpportunity;
    mandatoryUnsatisfied: RequirementEvaluation[];
    mandatoryUnknown: RequirementEvaluation[];
    mandatoryUncertain: RequirementEvaluation[];
    optionalConflicts: RequirementEvaluation[];
    missingFields: Set<string>;
    deadlinePassed: boolean;
    total: number;
  },
): string {
  switch (status) {
    case 'not_eligible':
      return `You do not meet ${ctx.mandatoryUnsatisfied.length} mandatory requirement${
        ctx.mandatoryUnsatisfied.length === 1 ? '' : 's'
      }: ${ctx.mandatoryUnsatisfied.map((r) => r.label).join('; ')}.`;
    case 'insufficient_information':
      if (!ctx.total) {
        return 'This opportunity has no recorded requirements yet, so we cannot verify eligibility. Check the original source.';
      }
      return `We cannot decide yet. We are missing profile information for ${ctx.mandatoryUnknown
        .map((r) => r.label)
        .join('; ')}${ctx.missingFields.size ? ` (missing: ${[...ctx.missingFields].join(', ')})` : ''}.`;
    case 'potentially_eligible':
      if (ctx.mandatoryUncertain.length) {
        return `No requirement clearly rules you out, but ${ctx.mandatoryUncertain.length} requirement${
          ctx.mandatoryUncertain.length === 1 ? ' is' : 's are'
        } ambiguous or written in prose, so you must confirm on the source.`;
      }
      return `You meet the mandatory requirements, but ${ctx.optionalConflicts.length} preference or optional condition${
        ctx.optionalConflicts.length === 1 ? '' : 's'
      } may still matter: ${ctx.optionalConflicts.map((c) => c.label).join('; ')}.`;
    case 'eligible':
      return `You meet every recorded mandatory requirement (${
        ctx.total
      } checked${ctx.deadlinePassed ? ', but the deadline has passed' : ''}).`;
    default:
      return 'Eligibility could not be evaluated.';
  }
}

/** Convenience for recommendation filtering — a known conflict disqualifies. */
export function hasMandatoryConflict(result: EligibilityResult): boolean {
  return result.status === 'not_eligible';
}
