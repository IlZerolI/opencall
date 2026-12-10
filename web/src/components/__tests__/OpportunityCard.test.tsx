import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { OpportunityCard } from '../OpportunityCard';
import type { OpportunityListItem } from '../../lib/api';

function makeOpportunity(overrides: Partial<OpportunityListItem> = {}): OpportunityListItem {
  return {
    id: 'opp-1',
    slug: 'global-futures-scholarship',
    title: 'Global Futures Undergraduate Scholarship',
    organizationId: null,
    organizationName: 'Global Futures Foundation',
    category: 'scholarship',
    summary: 'Tuition support for first-generation undergraduate students.',
    location: 'Remote',
    remote: true,
    countriesAccepted: ['*'],
    ageMin: 17,
    ageMax: 25,
    educationLevels: ['undergraduate'],
    fieldsOfStudy: [],
    requiresTravel: false,
    financialRequirement: 'free',
    participationCost: null,
    isPaid: true,
    benefits: null,
    applicationDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
    deadlineNote: null,
    applicationUrl: 'https://example.org/apply',
    applicationInstructions: null,
    requiredDocuments: [],
    sourceUrl: 'https://example.org/source',
    sourceOrganization: 'Global Futures Foundation',
    lastVerifiedAt: null,
    verificationStatus: 'needs_review',
    status: 'published',
    isSample: false,
    featured: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    eligibility: {
      status: 'eligible',
      headline: 'Eligible',
      summary: 'You meet every recorded mandatory requirement.',
      missingProfileInfo: [],
    },
    ...overrides,
  };
}

function renderCard(opportunity: OpportunityListItem, onToggleSave?: (item: OpportunityListItem) => void) {
  return render(
    <MemoryRouter>
      <OpportunityCard opportunity={opportunity} onToggleSave={onToggleSave} />
    </MemoryRouter>,
  );
}

describe('OpportunityCard', () => {
  it('renders the essential information without overwhelming the card', () => {
    renderCard(makeOpportunity());
    expect(screen.getByRole('heading', { name: /global futures undergraduate scholarship/i })).toBeInTheDocument();
    expect(screen.getByText('Global Futures Foundation')).toBeInTheDocument();
    expect(screen.getByText('Scholarship')).toBeInTheDocument();
    expect(screen.getByText(/remote/i)).toBeInTheDocument();
    expect(screen.getByText('Eligible')).toBeInTheDocument();
    expect(screen.getByText(/days left/i)).toBeInTheDocument();
  });

  it('links to the detail page', () => {
    renderCard(makeOpportunity());
    const link = screen.getByRole('link', { name: /global futures undergraduate scholarship/i });
    expect(link).toHaveAttribute('href', '/app/opportunities/global-futures-scholarship');
  });

  it('shows a sample badge only for sample records', () => {
    const { rerender } = renderCard(makeOpportunity());
    expect(screen.queryByText('Sample')).not.toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <OpportunityCard opportunity={makeOpportunity({ isSample: true })} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Sample')).toBeInTheDocument();
  });

  it('calls the save handler with the opportunity and reflects saved state', async () => {
    const onToggleSave = vi.fn();
    renderCard(makeOpportunity({ saved: false }), onToggleSave);
    const button = screen.getByRole('button', { name: /save opportunity/i });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(button);
    expect(onToggleSave).toHaveBeenCalledTimes(1);
    expect(onToggleSave.mock.calls[0][0].id).toBe('opp-1');
  });

  it('renders a not-eligible status distinctly and explains it via title text', () => {
    renderCard(
      makeOpportunity({
        eligibility: {
          status: 'not_eligible',
          headline: 'Not eligible',
          summary: 'You do not meet 1 mandatory requirement: Age 13–19.',
          missingProfileInfo: [],
        },
      }),
    );
    const badge = screen.getByText('Not eligible');
    expect(badge.closest('span')).toHaveAttribute(
      'title',
      'You do not meet 1 mandatory requirement: Age 13–19.',
    );
  });

  it('shows a passable deadline label when no deadline exists', () => {
    renderCard(makeOpportunity({ applicationDeadline: null }));
    expect(screen.getByText(/deadline not listed/i)).toBeInTheDocument();
  });
});
