import { useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { CATEGORY_LABELS, EDUCATION_LABELS } from '../lib/format';
import { cn } from '../lib/cn';
import {
  Badge,
  Button,
  Checkbox,
  Field,
  Input,
  Select,
  Textarea,
  Toggle,
} from './ui';

export interface RequirementDraft {
  kind: string;
  mandatory: boolean;
  label: string;
  operator: string;
  valueText: string;
  ambiguous: boolean;
  ambiguityNote: string;
  evidenceQuote: string;
}

export interface OpportunityFormValues {
  title: string;
  organizationName: string;
  category: string;
  summary: string;
  description: string;
  location: string;
  remote: boolean;
  countriesAccepted: string;
  ageMin: string;
  ageMax: string;
  educationLevels: string[];
  fieldsOfStudy: string;
  requiresTravel: boolean;
  financialRequirement: string;
  participationCost: string;
  isPaid: string;
  benefits: string;
  applicationDeadline: string;
  deadlineNote: string;
  applicationUrl: string;
  applicationInstructions: string;
  requiredDocuments: string;
  sourceUrl: string;
  sourceOrganization: string;
  requirements: RequirementDraft[];
}

export const emptyForm: OpportunityFormValues = {
  title: '',
  organizationName: '',
  category: 'scholarship',
  summary: '',
  description: '',
  location: '',
  remote: false,
  countriesAccepted: '',
  ageMin: '',
  ageMax: '',
  educationLevels: [],
  fieldsOfStudy: '',
  requiresTravel: false,
  financialRequirement: 'unknown',
  participationCost: '',
  isPaid: 'unknown',
  benefits: '',
  applicationDeadline: '',
  deadlineNote: '',
  applicationUrl: '',
  applicationInstructions: '',
  requiredDocuments: '',
  sourceUrl: '',
  sourceOrganization: '',
  requirements: [],
};

const REQUIREMENT_KINDS = [
  { value: 'age', label: 'Age' },
  { value: 'country', label: 'Country' },
  { value: 'education', label: 'Education level' },
  { value: 'field_of_study', label: 'Field of study' },
  { value: 'location', label: 'Location / travel' },
  { value: 'remote', label: 'Remote participation' },
  { value: 'financial', label: 'Cost / funding' },
  { value: 'language', label: 'Language' },
  { value: 'other', label: 'Other (manual check)' },
];

const OPERATORS = [
  { value: 'in', label: 'is one of' },
  { value: 'not_in', label: 'is not one of' },
  { value: 'between', label: 'is between' },
  { value: 'gte', label: 'at least' },
  { value: 'lte', label: 'at most' },
  { value: 'equals', label: 'equals' },
];

function serializeValue(draft: RequirementDraft): unknown {
  const raw = draft.valueText.trim();
  switch (draft.kind) {
    case 'age': {
      const range = raw.match(/(\d+)\s*(?:-|–|to|and)\s*(\d+)/);
      if (range) return { min: Number(range[1]), max: Number(range[2]) };
      if (/^\d+$/.test(raw)) return { min: Number(raw) };
      return null;
    }
    case 'country':
    case 'education':
    case 'field_of_study':
    case 'language':
      return raw
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
    case 'remote':
      return raw.toLowerCase() === 'yes' || raw.toLowerCase() === 'true';
    default:
      return raw || null;
  }
}

function placeholderFor(kind: string): string {
  switch (kind) {
    case 'age':
      return '16-25';
    case 'country':
      return 'Canada, Kenya, or * for worldwide';
    case 'education':
      return 'undergraduate, graduate';
    case 'field_of_study':
      return 'Computer Science, Mathematics';
    case 'language':
      return 'English';
    case 'remote':
      return 'yes or no';
    case 'financial':
      return 'free, paid, or varies';
    default:
      return 'Describe the requirement in one line';
  }
}

export function OpportunityForm({
  values,
  onChange,
  onSubmit,
  submitting,
  isAdmin,
  submitLabel,
  secondaryLabel,
  onSecondary,
  extracted,
  notice,
}: {
  values: OpportunityFormValues;
  onChange: (values: OpportunityFormValues) => void;
  onSubmit: (status: 'draft' | 'published') => void;
  submitting: boolean;
  isAdmin: boolean;
  submitLabel?: string;
  secondaryLabel?: string;
  onSecondary?: () => void;
  extracted?: Record<string, { confidence: string; evidence?: string }>;
  notice?: React.ReactNode;
}) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const set = <K extends keyof OpportunityFormValues>(key: K, value: OpportunityFormValues[K]) =>
    onChange({ ...values, [key]: value });

  const setRequirement = (index: number, patch: Partial<RequirementDraft>) => {
    onChange({
      ...values,
      requirements: values.requirements.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    });
  };

  const addRequirement = () =>
    onChange({
      ...values,
      requirements: [
        ...values.requirements,
        {
          kind: 'age',
          mandatory: true,
          label: '',
          operator: 'between',
          valueText: '',
          ambiguous: false,
          ambiguityNote: '',
          evidenceQuote: '',
        },
      ],
    });

  const removeRequirement = (index: number) =>
    onChange({ ...values, requirements: values.requirements.filter((_, i) => i !== index) });

  const confidenceBadge = (field: string) => {
    const info = extracted?.[field];
    if (!info) return null;
    const tone = info.confidence === 'high' ? 'success' : info.confidence === 'medium' ? 'warning' : 'neutral';
    return (
      <Badge tone={tone as 'success' | 'warning' | 'neutral'} className="ml-2 align-middle">
        {info.confidence} confidence
      </Badge>
    );
  };

  const guard = (status: 'draft' | 'published') => {
    setValidationError(null);
    if (values.title.trim().length < 3) {
      setValidationError('Add an opportunity title (at least 3 characters).');
      return;
    }
    if (values.organizationName.trim().length < 2) {
      setValidationError('Add the organisation name.');
      return;
    }
    if (status === 'published' && !values.sourceUrl.trim()) {
      setValidationError('A published opportunity needs the original source URL.');
      return;
    }
    if (values.sourceUrl && !/^https?:\/\//i.test(values.sourceUrl.trim())) {
      setValidationError('Source URL must start with http:// or https://');
      return;
    }
    if (values.applicationUrl && !/^https?:\/\//i.test(values.applicationUrl.trim())) {
      setValidationError('Application URL must start with http:// or https://');
      return;
    }
    if (
      values.ageMin &&
      values.ageMax &&
      Number(values.ageMin) > Number(values.ageMax)
    ) {
      setValidationError('Minimum age cannot be greater than maximum age.');
      return;
    }
    onSubmit(status);
  };

  const splitList = (value: string) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        guard(isAdmin ? 'published' : 'draft');
      }}
      noValidate
    >
      {notice}

      {validationError && (
        <div role="alert" className="rounded-lg border border-danger/25 bg-danger/[0.07] px-3 py-2.5 text-[13px] text-danger">
          {validationError}
        </div>
      )}

      <section className="card p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold text-slate-100">Core details</h2>
        <div className="mt-4 space-y-4">
          <Field label="Title" htmlFor="opp-title" hint="Use the title as it appears on the source.">
            <Input
              id="opp-title"
              value={values.title}
              onChange={(event) => set('title', event.target.value)}
              required
            />
            {confidenceBadge('title')}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organisation" htmlFor="opp-org">
              <Input
                id="opp-org"
                value={values.organizationName}
                onChange={(event) => set('organizationName', event.target.value)}
                required
              />
              {confidenceBadge('organizationName')}
            </Field>
            <Field label="Category" htmlFor="opp-category">
              <Select
                id="opp-category"
                value={values.category}
                onChange={(event) => set('category', event.target.value)}
              >
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Short summary" htmlFor="opp-summary" hint="One or two lines. Keep it factual.">
            <Textarea
              id="opp-summary"
              className="min-h-[70px]"
              value={values.summary}
              onChange={(event) => set('summary', event.target.value)}
              maxLength={400}
            />
          </Field>
          <Field label="Full description" htmlFor="opp-description" hint="Leave blank rather than inventing details.">
            <Textarea
              id="opp-description"
              className="min-h-[150px]"
              value={values.description}
              onChange={(event) => set('description', event.target.value)}
            />
          </Field>
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold text-slate-100">Eligibility fields</h2>
        <p className="mt-0.5 text-[12px] text-slate-500">
          These feed the deterministic engine. Unknown is a valid answer — leave fields empty.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field
            label="Eligible countries"
            htmlFor="opp-countries"
            hint="Comma separated. Use * for open internationally."
          >
            <Input
              id="opp-countries"
              value={values.countriesAccepted}
              onChange={(event) => set('countriesAccepted', event.target.value)}
              placeholder="*, or Canada, Kenya"
            />
          </Field>
          <Field label="Fields of study" htmlFor="opp-fields" hint="Comma separated. Empty = any field.">
            <Input
              id="opp-fields"
              value={values.fieldsOfStudy}
              onChange={(event) => set('fieldsOfStudy', event.target.value)}
              placeholder="Computer Science, Engineering"
            />
          </Field>
          <Field label="Minimum age" htmlFor="opp-age-min">
            <Input
              id="opp-age-min"
              type="number"
              min={5}
              max={100}
              value={values.ageMin}
              onChange={(event) => set('ageMin', event.target.value)}
            />
          </Field>
          <Field label="Maximum age" htmlFor="opp-age-max">
            <Input
              id="opp-age-max"
              type="number"
              min={5}
              max={100}
              value={values.ageMax}
              onChange={(event) => set('ageMax', event.target.value)}
            />
          </Field>
        </div>

        <div className="mt-4">
          <p className="label">Education levels accepted</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(EDUCATION_LABELS).map(([value, label]) => (
              <Checkbox
                key={value}
                label={label}
                checked={values.educationLevels.includes(value)}
                onChange={(checked) =>
                  set(
                    'educationLevels',
                    checked
                      ? [...values.educationLevels, value]
                      : values.educationLevels.filter((level) => level !== value),
                  )
                }
              />
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-slate-300">Remote participation available</span>
              <Toggle checked={values.remote} onChange={(value) => set('remote', value)} label="Remote" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-slate-300">Requires travel</span>
              <Toggle
                checked={values.requiresTravel}
                onChange={(value) => set('requiresTravel', value)}
                label="Requires travel"
              />
            </div>
          </div>
          <div className="grid gap-4">
            <Field label="Participation cost" htmlFor="opp-cost">
              <Select
                id="opp-cost"
                value={values.financialRequirement}
                onChange={(event) => set('financialRequirement', event.target.value)}
              >
                <option value="unknown">Not stated</option>
                <option value="free">Free to participate</option>
                <option value="none">No cost</option>
                <option value="paid">Fee required</option>
                <option value="varies">Costs vary</option>
              </Select>
            </Field>
            <Field label="Cost details" htmlFor="opp-cost-details">
              <Input
                id="opp-cost-details"
                value={values.participationCost}
                onChange={(event) => set('participationCost', event.target.value)}
                placeholder="EUR 650 programme fee"
              />
            </Field>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Stipend, prize or funding" htmlFor="opp-paid">
            <Select id="opp-paid" value={values.isPaid} onChange={(event) => set('isPaid', event.target.value)}>
              <option value="unknown">Not stated</option>
              <option value="yes">Yes — paid or funded</option>
              <option value="no">No — unpaid</option>
            </Select>
          </Field>
          <Field label="Location" htmlFor="opp-location">
            <Input
              id="opp-location"
              value={values.location}
              onChange={(event) => set('location', event.target.value)}
              placeholder="Berlin, Germany"
            />
          </Field>
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold text-slate-100">Application</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Deadline" htmlFor="opp-deadline" hint="Leave blank if the source does not state one.">
            <Input
              id="opp-deadline"
              type="date"
              value={values.applicationDeadline}
              onChange={(event) => set('applicationDeadline', event.target.value)}
            />
          </Field>
          <Field label="Deadline note" htmlFor="opp-deadline-note">
            <Input
              id="opp-deadline-note"
              value={values.deadlineNote}
              onChange={(event) => set('deadlineNote', event.target.value)}
              placeholder="Rolling deadline / second round"
            />
          </Field>
          <Field label="Application URL" htmlFor="opp-apply-url">
            <Input
              id="opp-apply-url"
              type="url"
              value={values.applicationUrl}
              onChange={(event) => set('applicationUrl', event.target.value)}
              placeholder="https://"
            />
          </Field>
          <Field label="Original source URL" htmlFor="opp-source" hint="Required before publishing.">
            <Input
              id="opp-source"
              type="url"
              value={values.sourceUrl}
              onChange={(event) => set('sourceUrl', event.target.value)}
              placeholder="https://"
            />
          </Field>
        </div>
        <div className="mt-4 space-y-4">
          <Field label="Application instructions" htmlFor="opp-instructions">
            <Textarea
              id="opp-instructions"
              value={values.applicationInstructions}
              onChange={(event) => set('applicationInstructions', event.target.value)}
              placeholder="How to apply, as described by the organisation."
            />
          </Field>
          <Field label="Required documents" htmlFor="opp-documents" hint="Comma separated.">
            <Input
              id="opp-documents"
              value={values.requiredDocuments}
              onChange={(event) => set('requiredDocuments', event.target.value)}
              placeholder="Transcript, CV, Reference letter"
            />
          </Field>
          <Field label="Benefits" htmlFor="opp-benefits">
            <Textarea
              id="opp-benefits"
              value={values.benefits}
              onChange={(event) => set('benefits', event.target.value)}
              placeholder="What participants receive."
            />
          </Field>
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-100">Eligibility requirements</h2>
            <p className="mt-0.5 text-[12px] text-slate-500">
              Optional. Add the rules exactly as written, and mark wording that is unclear as ambiguous.
            </p>
          </div>
          <Button type="button" size="sm" onClick={addRequirement}>
            <Plus size={13} /> Add rule
          </Button>
        </div>

        {values.requirements.length === 0 ? (
          <p className="mt-3 rounded-lg border border-white/[0.06] bg-ink-900/40 px-3 py-2.5 text-[12px] text-slate-500">
            No explicit rules yet. The engine still evaluates the structured fields above.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {values.requirements.map((requirement, index) => (
              <div key={index} className="rounded-lg border border-white/[0.07] bg-ink-900/50 p-3">
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
                  <Field label="Requirement text" htmlFor={`req-label-${index}`}>
                    <Input
                      id={`req-label-${index}`}
                      value={requirement.label}
                      onChange={(event) => setRequirement(index, { label: event.target.value })}
                      placeholder="Open to undergraduate students"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Kind" htmlFor={`req-kind-${index}`}>
                      <Select
                        id={`req-kind-${index}`}
                        value={requirement.kind}
                        onChange={(event) => setRequirement(index, { kind: event.target.value })}
                      >
                        {REQUIREMENT_KINDS.map((kind) => (
                          <option key={kind.value} value={kind.value}>
                            {kind.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Operator" htmlFor={`req-op-${index}`}>
                      <Select
                        id={`req-op-${index}`}
                        value={requirement.operator}
                        onChange={(event) => setRequirement(index, { operator: event.target.value })}
                      >
                        {OPERATORS.map((operator) => (
                          <option key={operator.value} value={operator.value}>
                            {operator.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Field label="Value" htmlFor={`req-value-${index}`}>
                    <Input
                      id={`req-value-${index}`}
                      value={requirement.valueText}
                      onChange={(event) => setRequirement(index, { valueText: event.target.value })}
                      placeholder={placeholderFor(requirement.kind)}
                    />
                  </Field>
                  <div className="flex items-end gap-3 pb-1">
                    <Checkbox
                      label="Mandatory"
                      checked={requirement.mandatory}
                      onChange={(checked) => setRequirement(index, { mandatory: checked })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeRequirement(index)}
                      aria-label="Remove requirement"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>

                <div className="mt-2 space-y-2">
                  <Checkbox
                    label="The source wording is ambiguous"
                    description="Produces “potentially eligible” rather than a false pass."
                    checked={requirement.ambiguous}
                    onChange={(checked) => setRequirement(index, { ambiguous: checked })}
                  />
                  {requirement.ambiguous && (
                    <Field label="Why is it ambiguous?" htmlFor={`req-amb-${index}`}>
                      <Input
                        id={`req-amb-${index}`}
                        value={requirement.ambiguityNote}
                        onChange={(event) => setRequirement(index, { ambiguityNote: event.target.value })}
                        placeholder="The source does not explain what counts as financial need."
                      />
                    </Field>
                  )}
                  <Field label="Supporting quote from the source" htmlFor={`req-quote-${index}`}>
                    <Input
                      id={`req-quote-${index}`}
                      value={requirement.evidenceQuote}
                      onChange={(event) => setRequirement(index, { evidenceQuote: event.target.value })}
                      placeholder="Copy the exact sentence from the source."
                    />
                  </Field>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 pb-6">
        <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          {isAdmin
            ? 'Publishing requires a source URL. Records are marked “needs review” until a source check is run.'
            : 'Your submission is saved as a draft and reviewed by an administrator before it appears publicly.'}
        </p>
        <div className="flex gap-2">
          {onSecondary && (
            <Button type="button" onClick={onSecondary} disabled={submitting}>
              {secondaryLabel ?? 'Cancel'}
            </Button>
          )}
          {isAdmin && (
            <Button type="button" onClick={() => guard('draft')} disabled={submitting}>
              Save as draft
            </Button>
          )}
          <Button type="submit" variant="primary" loading={submitting}>
            {submitLabel ?? (isAdmin ? 'Publish opportunity' : 'Submit for review')}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** Convert the form model into the API payload. */
export function formToPayload(values: OpportunityFormValues, status: 'draft' | 'published') {
  const splitList = (value: string) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

  return {
    title: values.title.trim(),
    organizationName: values.organizationName.trim(),
    category: values.category,
    summary: values.summary.trim(),
    description: values.description.trim(),
    location: values.location.trim() || null,
    remote: values.remote,
    countriesAccepted: splitList(values.countriesAccepted),
    ageMin: values.ageMin ? Number(values.ageMin) : null,
    ageMax: values.ageMax ? Number(values.ageMax) : null,
    educationLevels: values.educationLevels,
    fieldsOfStudy: splitList(values.fieldsOfStudy),
    requiresTravel: values.requiresTravel,
    financialRequirement: values.financialRequirement,
    participationCost: values.participationCost.trim() || null,
    isPaid:
      values.isPaid === 'yes' ? true : values.isPaid === 'no' ? false : null,
    benefits: values.benefits.trim() || null,
    applicationDeadline: values.applicationDeadline || null,
    deadlineNote: values.deadlineNote.trim() || null,
    applicationUrl: values.applicationUrl.trim() || null,
    applicationInstructions: values.applicationInstructions.trim() || null,
    requiredDocuments: splitList(values.requiredDocuments),
    sourceUrl: values.sourceUrl.trim() || null,
    sourceOrganization: values.organizationName.trim() || null,
    verificationStatus: 'needs_review',
    status,
    requirements: values.requirements
      .filter((requirement) => requirement.label.trim().length > 0)
      .map((requirement) => ({
        kind: requirement.kind,
        mandatory: requirement.mandatory,
        operator: requirement.operator,
        value: serializeValue(requirement),
        label: requirement.label.trim(),
        ambiguous: requirement.ambiguous,
        ambiguityNote: requirement.ambiguityNote.trim() || null,
        evidenceQuote: requirement.evidenceQuote.trim() || null,
      })),
    evidence: [] as {
      field: string;
      quote: string;
      sourceUrl: string | null;
      confidence: 'high' | 'medium' | 'low';
    }[],
  };
}

export function valuesFromExtraction(
  fields: Record<string, { value: unknown; confidence: string; evidence?: string }>,
): OpportunityFormValues {
  const value = <T,>(key: string): T | undefined => fields[key]?.value as T | undefined;
  const asList = (key: string): string => {
    const list = value<string[]>(key);
    return Array.isArray(list) ? list.join(', ') : '';
  };
  return {
    ...emptyForm,
    title: (value<string>('title') ?? '').slice(0, 200),
    organizationName: (value<string>('organizationName') ?? '').slice(0, 160),
    category: value<string>('category') ?? 'other',
    summary: (value<string>('summary') ?? '').slice(0, 400),
    description: (value<string>('description') ?? '').slice(0, 20000),
    location: value<string>('location') ?? '',
    remote: Boolean(value<boolean>('remote')),
    countriesAccepted: asList('countriesAccepted'),
    ageMin: value<number>('ageMin') !== undefined ? String(value<number>('ageMin')) : '',
    ageMax: value<number>('ageMax') !== undefined ? String(value<number>('ageMax')) : '',
    educationLevels: value<string[]>('educationLevels') ?? [],
    fieldsOfStudy: asList('fieldsOfStudy'),
    financialRequirement: value<string>('financialRequirement') ?? 'unknown',
    isPaid: 'unknown',
    benefits: value<string>('benefits') ?? '',
    applicationDeadline: value<string>('applicationDeadline') ?? '',
    applicationUrl: value<string>('applicationUrl') ?? '',
    applicationInstructions: value<string>('applicationInstructions') ?? '',
    requiredDocuments: asList('requiredDocuments'),
    sourceUrl: value<string>('sourceUrl') ?? '',
    sourceOrganization: value<string>('organizationName') ?? '',
  };
}

export const requirementKindOptions = REQUIREMENT_KINDS.map((kind) => kind.value);
export { cn };
