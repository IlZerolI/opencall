import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateEligibility,
  evaluateRequirement,
  hasMandatoryConflict,
  isOpenCountryToken,
  normalizeCountry,
  type EligibilityOpportunity,
  type EligibilityProfile,
  type StoredRequirement,
} from '../src/services/eligibility.ts';

const baseProfile: EligibilityProfile = {
  country: 'English',
  age: 20,
  educationLevel: 'undergraduate',
  fieldOfStudy: 'Computer Science',
  interests: ['artificial intelligence'],
  languages: ['English'],
  remotePreference: 'either',
  willingToTravel: false,
  financialConstraint: 'need_free',
};

function opportunity(overrides: Partial<EligibilityOpportunity> = {}): EligibilityOpportunity {
  return {
    id: 'opp-1',
    title: 'Test Opportunity',
    remote: false,
    countriesAccepted: [],
    ageMin: null,
    ageMax: null,
    educationLevels: [],
    fieldsOfStudy: [],
    requiresTravel: false,
    financialRequirement: 'unknown',
    isPaid: null,
    applicationDeadline: null,
    location: null,
    requirements: [],
    ...overrides,
  };
}

function requirement(overrides: Partial<StoredRequirement> = {}): StoredRequirement {
  return {
    id: 'req-1',
    kind: 'age',
    mandatory: true,
    operator: 'between',
    value: { min: 18, max: 25 },
    label: 'Aged 18–25',
    ambiguous: false,
    ambiguityNote: null,
    evidenceQuote: null,
    evidenceUrl: null,
    ...overrides,
  };
}

test('eligible when every stated mandatory requirement is satisfied', () => {
  const result = evaluateEligibility(
    opportunity({
      countriesAccepted: ['*'],
      ageMin: 18,
      ageMax: 25,
      educationLevels: ['undergraduate', 'graduate'],
      requirements: [requirement()],
    }),
    baseProfile,
  );
  assert.equal(result.status, 'eligible');
  assert.equal(result.deterministic, true);
  assert.ok(result.satisfied.length >= 1);
  assert.equal(result.unsatisfied.length, 0);
});

test('missing profile data produces insufficient information, never a pass', () => {
  const result = evaluateEligibility(
    opportunity({ countriesAccepted: ['Kenya'], ageMin: 18, ageMax: 25 }),
    { ...baseProfile, country: null },
  );
  assert.equal(result.status, 'insufficient_information');
  assert.deepEqual(result.missingProfileInfo.sort(), ['country']);
  assert.match(result.summary, /missing/i);
});

test('a single failed mandatory requirement makes the student not eligible', () => {
  const result = evaluateEligibility(
    opportunity({ countriesAccepted: ['*'], ageMin: 30, ageMax: 40 }),
    baseProfile,
  );
  assert.equal(result.status, 'not_eligible');
  assert.equal(result.unsatisfied.length, 1);
  assert.match(result.unsatisfied[0]!.detail, /30/);
});

test('an optional failing requirement downgrades to potentially eligible', () => {
  const result = evaluateEligibility(
    opportunity({
      countriesAccepted: ['*'],
      requirements: [
        requirement({
          id: 'req-opt',
          kind: 'financial',
          mandatory: false,
          operator: 'equals',
          value: 'paid',
          label: 'Participation fee of USD 100 is required',
        }),
      ],
      financialRequirement: 'paid',
    }),
    baseProfile,
  );
  assert.equal(result.status, 'potentially_eligible');
  const optionalFailure = result.evaluated.find((row) => row.id === 'req-opt');
  assert.equal(optionalFailure?.status, 'not_satisfied');
  assert.equal(optionalFailure?.mandatory, false);
});

test('ambiguous source wording produces uncertainty rather than a pass', () => {
  const result = evaluateEligibility(
    opportunity({
      countriesAccepted: ['*'],
      requirements: [
        requirement({
          kind: 'other',
          operator: 'equals',
          value: true,
          label: 'Demonstrated financial need',
          ambiguous: true,
          ambiguityNote: 'The source does not define “financial need”.',
        }),
      ],
    }),
    baseProfile,
  );
  assert.equal(result.status, 'potentially_eligible');
  const ambiguous = result.evaluated.find((row) => row.status === 'ambiguous');
  assert.ok(ambiguous);
  assert.match(ambiguous!.detail, /financial need/);
});

test('no recorded requirements yields insufficient information instead of eligible', () => {
  const result = evaluateEligibility(opportunity(), baseProfile);
  assert.equal(result.status, 'insufficient_information');
  assert.match(result.summary, /no recorded requirements/i);
});

test('international token accepts any country and is detected before normalisation', () => {
  assert.equal(isOpenCountryToken('*'), true);
  assert.equal(isOpenCountryToken('Worldwide'), true);
  assert.equal(isOpenCountryToken('English'), false);
  const result = evaluateEligibility(
    opportunity({ countriesAccepted: ['*'] }),
    { ...baseProfile, country: 'Brazil' },
  );
  assert.equal(result.status, 'eligible');
});

test('country exclusion lists work', () => {
  const evaluation = evaluateRequirement(
    requirement({
      kind: 'country',
      operator: 'not_in',
      value: ['English', 'Pakistan'],
      label: 'Not open to applicants from English or Pakistan',
    }),
    baseProfile,
  );
  assert.equal(evaluation.status, 'not_satisfied');
});

test('country name aliases match (US vs United States)', () => {
  const result = evaluateEligibility(
    opportunity({ countriesAccepted: ['United States'] }),
    { ...baseProfile, country: 'USA' },
  );
  assert.equal(result.status, 'eligible');
  assert.equal(normalizeCountry('US'), 'united states');
});

test('education minimum uses gte ordering', () => {
  const evaluation = evaluateRequirement(
    requirement({
      kind: 'education',
      operator: 'gte',
      value: ['graduate'],
      label: "Master's or above",
    }),
    baseProfile,
  );
  assert.equal(evaluation.status, 'not_satisfied');
  assert.match(evaluation.detail, /at least/i);
});

test('field of study matching is tolerant of wording', () => {
  const evaluation = evaluateRequirement(
    requirement({
      kind: 'field_of_study',
      operator: 'in',
      value: ['Computer Engineering', 'Data Science'],
      label: 'Computing fields',
    }),
    baseProfile,
  );
  assert.equal(evaluation.status, 'satisfied');
});

test('expired deadlines are flagged without changing eligibility', () => {
  const result = evaluateEligibility(
    opportunity({ countriesAccepted: ['*'], applicationDeadline: '2020-01-31' }),
    baseProfile,
  );
  assert.equal(result.status, 'eligible');
  assert.equal(result.deadlinePassed, true);
  assert.ok(result.evaluated.length >= 1);
});

test('evidence quotes and links are carried into the result', () => {
  const result = evaluateEligibility(
    opportunity({
      countriesAccepted: ['*'],
      requirements: [
        requirement({
          evidenceQuote: 'Applicants must be between 18 and 25 years old.',
          evidenceUrl: 'https://example.org/source',
        }),
      ],
    }),
    baseProfile,
  );
  const row = result.evaluated.find((item) => item.id === 'req-1');
  assert.ok(row?.evidence?.quote);
  assert.equal(row?.evidence?.url, 'https://example.org/source');
});

test('hasMandatoryConflict only flags not_eligible', () => {
  const result = evaluateEligibility(
    opportunity({ countriesAccepted: ['Kenya'] }),
    { ...baseProfile, country: 'Peru' },
  );
  assert.equal(result.status, 'not_eligible');
  assert.equal(hasMandatoryConflict(result), true);
});

test('age range with only a maximum is enforced', () => {
  const result = evaluateEligibility(
    opportunity({ countriesAccepted: ['*'], ageMax: 18 }),
    baseProfile,
  );
  assert.equal(result.status, 'not_eligible');
  assert.equal(result.evaluated.find((row) => row.kind === 'age')?.status, 'not_satisfied');
});

test('remote-only preference conflicts with an in-person mandatory requirement', () => {
  const result = evaluateEligibility(
    opportunity({
      countriesAccepted: ['*'],
      remote: false,
      requiresTravel: true,
    }),
    { ...baseProfile, remotePreference: 'remote' },
  );
  // Requires travel is a preference (not mandatory), so the result must be
  // potentially eligible rather than a hard rejection.
  assert.equal(result.status, 'potentially_eligible');
});
