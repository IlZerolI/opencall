export class ApiError extends Error {
  status: number;
  code: string;
  details: { path: string; message: string }[] | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details: { path: string; message: string }[] | null = null,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface User {
  id: string;
  email: string;
  displayName: string | null;
  role: 'student' | 'admin';
  createdAt: string;
}

export type EducationLevel = 'high_school' | 'undergraduate' | 'graduate' | 'phd' | 'other';

export interface Profile {
  userId: string;
  country: string | null;
  age: number | null;
  educationLevel: EducationLevel | null;
  fieldOfStudy: string | null;
  interests: string[];
  preferredCategories: string[];
  remotePreference: 'remote' | 'in_person' | 'either';
  languages: string[];
  willingToTravel: boolean;
  financialConstraint: 'can_pay' | 'need_free' | 'unknown';
  useForMatching: boolean;
  updatedAt: string | null;
  completeness: number;
}

export interface Reminders {
  emailReminders: boolean;
  inAppReminders: boolean;
  daysBefore: number[];
  updatedAt: string | null;
}

export type EligibilityStatus =
  | 'eligible'
  | 'potentially_eligible'
  | 'not_eligible'
  | 'insufficient_information';

export interface RequirementEvaluation {
  id: string;
  kind: string;
  label: string;
  mandatory: boolean;
  status:
    | 'satisfied'
    | 'not_satisfied'
    | 'unknown'
    | 'ambiguous'
    | 'manual_check'
    | 'preference_conflict'
    | 'not_applicable';
  detail: string;
  source: 'requirement' | 'opportunity_field';
  evidence: { quote: string | null; url: string | null } | null;
  missingInfo?: string | null;
}

export interface EligibilityResult {
  opportunityId: string;
  status: EligibilityStatus;
  headline: string;
  summary: string;
  deterministic: boolean;
  evaluated: RequirementEvaluation[];
  satisfied: RequirementEvaluation[];
  unsatisfied: RequirementEvaluation[];
  missingProfileInfo: string[];
  ambiguous: RequirementEvaluation[];
  manualChecks: RequirementEvaluation[];
  counts: { total: number; satisfied: number; notSatisfied: number; unknown: number };
  deadlinePassed: boolean;
  evidenceCoverage: 'high' | 'medium' | 'low';
  checkedAt: string;
}

export interface Requirement {
  id: string;
  kind: string;
  mandatory: boolean;
  operator: string;
  value: unknown;
  label: string;
  ambiguous: boolean;
  ambiguityNote: string | null;
  evidenceQuote: string | null;
  evidenceUrl: string | null;
}

export interface Evidence {
  id: string;
  field: string;
  quote: string;
  sourceUrl: string | null;
  confidence: 'high' | 'medium' | 'low';
}

export interface Opportunity {
  id: string;
  slug: string;
  title: string;
  organizationId: string | null;
  organizationName: string;
  category: string;
  summary: string;
  description?: string;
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
  verificationStatus: 'verified' | 'needs_review' | 'outdated' | 'source_unavailable';
  status: string;
  isSample: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
  requirementCount?: number;
  evidenceCount?: number;
  saved?: boolean;
  application?: { id: string; status: string } | null;
  eligibility?: EligibilityResult | null;
  requirements?: Requirement[];
  evidence?: Evidence[];
  profileCompleteness?: number | null;
}

export interface EligibilitySummary {
  status: EligibilityStatus;
  headline: string;
  summary: string;
  missingProfileInfo?: string[];
}

export interface OpportunityListItem extends Omit<Opportunity, 'eligibility'> {
  eligibility: EligibilitySummary | null;
  saved?: boolean;
}

export interface ApplicationEntry {
  id: string;
  opportunityId: string;
  status: string;
  notes: string | null;
  personalDeadline: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  opportunity: {
    id: string;
    title: string;
    slug: string;
    organizationName: string;
    category: string;
    applicationDeadline: string | null;
    sourceUrl: string | null;
    applicationUrl: string | null;
    verificationStatus: string;
  };
  history?: {
    id: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }[];
}

export interface Notification {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ExtractionField {
  value: unknown;
  confidence: 'high' | 'medium' | 'low';
  evidence?: string;
}

export interface ExtractionJob {
  id: string;
  inputType: string;
  sourceUrl: string | null;
  status: string;
  inputExcerpt: string | null;
  fields: Record<string, ExtractionField>;
  missing: string[];
  warnings: string[];
  engine: string;
  error: string | null;
  opportunityId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListMeta {
  total: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  [key: string]: unknown;
}

async function request<T>(
  path: string,
  init: RequestInit & { raw?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type') && !init.raw) {
    headers.set('content-type', 'application/json');
  }
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });
  if (response.status === 204) return undefined as T;
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error = (payload as { error?: { code: string; message: string; details?: { path: string; message: string }[] } })
      ?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'error',
      error?.message ?? `Request failed (${response.status}).`,
      error?.details ?? null,
    );
  }
  return (payload as { data: T }).data;
}

async function requestList<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ data: T[]; meta: ListMeta }> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('content-type', 'application/json');
  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  const payload = (await response.json().catch(() => null)) as
    | { data: T[]; meta: ListMeta; error?: { message: string; code: string } }
    | null;
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'error',
      payload?.error?.message ?? `Request failed (${response.status}).`,
    );
  }
  return { data: payload?.data ?? [], meta: payload?.meta ?? { total: 0 } };
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  list: requestList,
  upload: <T>(path: string, file: File) =>
    request<T>(path, {
      method: 'POST',
      body: file,
      raw: true,
      headers: { 'content-type': file.type || 'application/octet-stream', 'x-filename': file.name },
    }),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong. Please try again.';
}
