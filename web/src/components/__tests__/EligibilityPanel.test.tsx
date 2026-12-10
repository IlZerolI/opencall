import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EligibilityPanel } from '../EligibilityPanel';
import type { EligibilityResult, RequirementEvaluation } from '../../lib/api';

function evaluation(overrides: Partial<RequirementEvaluation>): RequirementEvaluation {
  return {
    id: 'req-1',
    kind: 'age',
    label: 'Aged 18–25',
    mandatory: true,
    status: 'satisfied',
    detail: 'Your age (20) is within the required range (18–25).',
    source: 'opportunity_field',
    evidence: null,
    ...overrides,
  };
}

function makeResult(status: EligibilityResult['status'], evaluated: RequirementEvaluation[]): EligibilityResult {
  return {
    opportunityId: 'opp-1',
    status,
    headline:
      status === 'eligible'
        ? 'Eligible'
        : status === 'not_eligible'
          ? 'Not eligible'
          : status === 'potentially_eligible'
            ? 'Potentially eligible'
            : 'Insufficient information',
    summary: 'Deterministic summary explaining the outcome.',
    deterministic: true,
    evaluated,
    satisfied: evaluated.filter((row) => row.status === 'satisfied'),
    unsatisfied: evaluated.filter((row) => row.status === 'not_satisfied'),
    missingProfileInfo: [],
    ambiguous: [],
    manualChecks: [],
    counts: {
      total: evaluated.length,
      satisfied: evaluated.filter((row) => row.status === 'satisfied').length,
      notSatisfied: evaluated.filter((row) => row.status === 'not_satisfied').length,
      unknown: evaluated.filter((row) => row.status === 'unknown').length,
    },
    deadlinePassed: false,
    evidenceCoverage: 'high',
    checkedAt: new Date().toISOString(),
  };
}

function renderPanel(result: EligibilityResult, profileCompleteness = 100) {
  return render(
    <MemoryRouter>
      <EligibilityPanel result={result} profileCompleteness={profileCompleteness} />
    </MemoryRouter>,
  );
}

describe('EligibilityPanel', () => {
  it('shows the status, headline and deterministic disclaimer', () => {
    renderPanel(makeResult('eligible', [evaluation({})]));
    expect(screen.getAllByText('Eligible').length).toBeGreaterThan(0);
    expect(screen.getByText(/here is why/i)).toBeInTheDocument();
    expect(screen.getByText(/deterministic rules/i)).toBeInTheDocument();
    expect(screen.getByText(/not an official decision/i)).toBeInTheDocument();
  });

  it('groups not-satisfied mandatory requirements separately', () => {
    renderPanel(
      makeResult('not_eligible', [
        evaluation({
          id: 'req-age',
          status: 'not_satisfied',
          label: 'Aged 13–19',
          detail: 'Applicants must be 13–19 years old; you are 20.',
        }),
        evaluation({ id: 'req-country', kind: 'country', label: 'Open internationally' }),
      ]),
    );
    expect(screen.getByText(/not satisfied \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('Aged 13–19')).toBeInTheDocument();
    expect(screen.getByText(/you are 20/i)).toBeInTheDocument();
  });

  it('lists missing profile information with a link to the profile', () => {
    renderPanel({ ...makeResult('insufficient_information', [evaluation({ status: 'unknown' })]), missingProfileInfo: ['age'] }, 60);
    expect(screen.getByText('Age')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /update profile/i })).toHaveAttribute('href', '/app/profile');
  });

  it('renders source evidence quotes with a link when available', () => {
    renderPanel(
      makeResult('potentially_eligible', [
        evaluation({
          status: 'ambiguous',
          label: 'Demonstrated financial need',
          detail: 'The source wording is ambiguous.',
          evidence: {
            quote: 'Applicants must demonstrate financial need.',
            url: 'https://example.org/source',
          },
        }),
      ]),
    );
    expect(screen.getByText(/applicants must demonstrate financial need/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /source/i })).toHaveAttribute(
      'href',
      'https://example.org/source',
    );
  });

  it('flags a passed deadline without changing the verdict', () => {
    renderPanel({ ...makeResult('eligible', [evaluation({})]), deadlinePassed: true });
    expect(screen.getByText(/published deadline has passed/i)).toBeInTheDocument();
  });
});
