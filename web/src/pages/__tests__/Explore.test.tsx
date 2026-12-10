import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { OpportunityListItem } from '../../lib/api';

const listMock = vi.fn();
const getMock = vi.fn();

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return {
    ...actual,
    api: {
      list: (...args: unknown[]) => listMock(...args),
      get: (...args: unknown[]) => getMock(...args),
      post: vi.fn(),
      delete: vi.fn(),
    },
  };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'a@b.dev', role: 'student' }, profile: null }),
}));

const { default: Explore } = await import('../Explore');
const { ToastProvider } = await import('../../context/ToastContext');

function item(overrides: Partial<OpportunityListItem>): OpportunityListItem {
  return {
    id: 'opp-1',
    slug: 'sample-opp',
    title: 'Sample Opportunity',
    organizationId: null,
    organizationName: 'Sample Org',
    category: 'scholarship',
    summary: 'A sample summary.',
    location: 'Remote',
    remote: true,
    countriesAccepted: ['*'],
    ageMin: null,
    ageMax: null,
    educationLevels: [],
    fieldsOfStudy: [],
    requiresTravel: false,
    financialRequirement: 'free',
    participationCost: null,
    isPaid: null,
    benefits: null,
    applicationDeadline: '2030-01-01',
    deadlineNote: null,
    applicationUrl: null,
    applicationInstructions: null,
    requiredDocuments: [],
    sourceUrl: 'https://example.org',
    sourceOrganization: 'Sample Org',
    lastVerifiedAt: null,
    verificationStatus: 'needs_review',
    status: 'published',
    isSample: true,
    featured: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    eligibility: null,
    ...overrides,
  };
}

function renderExplore() {
  return render(
    <MemoryRouter initialEntries={['/app/explore']}>
      <ToastProvider>
        <Explore />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Explore page', () => {
  beforeEach(() => {
    listMock.mockReset();
    getMock.mockReset();
    getMock.mockResolvedValue({
      categories: [
        { value: 'scholarship', count: 2 },
        { value: 'internship', count: 1 },
      ],
      educationLevels: ['high_school', 'undergraduate'],
      countries: ['English', 'Kenya'],
      organizations: ['Sample Org'],
      fieldsOfStudy: [],
      internationalCount: 1,
      totalPublished: 3,
    });
    listMock.mockResolvedValue({
      data: [
        item({ id: 'a', slug: 'a', title: 'Climate Action Grant', category: 'grant' }),
        item({ id: 'b', slug: 'b', title: 'Machine Learning Internship', category: 'internship' }),
      ],
      meta: { total: 2, page: 1, pageSize: 12, totalPages: 1 },
    });
  });

  it('loads results and shows the count', async () => {
    renderExplore();
    expect(await screen.findByText('Climate Action Grant')).toBeInTheDocument();
    expect(screen.getByText('Machine Learning Internship')).toBeInTheDocument();
    expect(screen.getByText('2 opportunities match your search')).toBeInTheDocument();
    expect(screen.getAllByText('Sample').length).toBeGreaterThan(0);
  });

  it('sends the search term to the API when the form is submitted', async () => {
    renderExplore();
    await screen.findByText('Climate Action Grant');
    const input = screen.getByLabelText(/search opportunities/i);
    await userEvent.type(input, 'climate');
    await userEvent.click(screen.getByRole('button', { name: /^search$/i }));
    await waitFor(() => {
      const lastCall = listMock.mock.calls.at(-1)?.[0] as string;
      expect(lastCall).toContain('q=climate');
    });
  });

  it('adds a category filter to the request when a category is selected', async () => {
    renderExplore();
    await screen.findByText('Climate Action Grant');
    await userEvent.click(screen.getByLabelText(/internship \(1\)/i));
    await waitFor(() => {
      const lastCall = listMock.mock.calls.at(-1)?.[0] as string;
      expect(lastCall).toContain('category=internship');
      expect(lastCall).toContain('page=1');
    });
  });

  it('renders an empty state with a reset action when nothing matches', async () => {
    listMock.mockResolvedValue({ data: [], meta: { total: 0, page: 1, pageSize: 12, totalPages: 1 } });
    renderExplore();
    expect(await screen.findByText(/no opportunities match those filters/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reset filters/i })).toBeInTheDocument();
  });

  it('shows sorting options and updates the request', async () => {
    renderExplore();
    await screen.findByText('Climate Action Grant');
    await userEvent.selectOptions(screen.getByLabelText(/sort results/i), 'newest');
    await waitFor(() => {
      const lastCall = listMock.mock.calls.at(-1)?.[0] as string;
      expect(lastCall).toContain('sort=newest');
    });
  });
});
