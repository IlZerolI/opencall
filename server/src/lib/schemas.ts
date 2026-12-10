import { z } from 'zod';

export const CATEGORIES = [
  'scholarship',
  'internship',
  'hackathon',
  'competition',
  'research',
  'grant',
  'student_programme',
  'fellowship',
  'education',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const EDUCATION_LEVELS = ['high_school', 'undergraduate', 'graduate', 'phd', 'other'] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const REQUIREMENT_KINDS = [
  'age',
  'country',
  'education',
  'field_of_study',
  'location',
  'remote',
  'financial',
  'language',
  'other',
] as const;

export const VERIFICATION_STATUSES = [
  'verified',
  'needs_review',
  'outdated',
  'source_unavailable',
] as const;

export const APPLICATION_STATUSES = [
  'interested',
  'preparing',
  'ready',
  'submitted',
  'accepted',
  'rejected',
  'withdrawn',
] as const;

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(254)
  .email('Enter a valid email address.')
  .transform((v) => v.toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(200, 'That password is too long.');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(80).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

export const profileSchema = z.object({
  country: z.string().trim().max(80).nullable().optional(),
  age: z.number().int().min(10).max(100).nullable().optional(),
  educationLevel: z.enum(EDUCATION_LEVELS).nullable().optional(),
  fieldOfStudy: z.string().trim().max(120).nullable().optional(),
  interests: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  preferredCategories: z.array(z.enum(CATEGORIES)).max(10).optional(),
  remotePreference: z.enum(['remote', 'in_person', 'either']).optional(),
  languages: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  willingToTravel: z.boolean().optional(),
  financialConstraint: z.enum(['can_pay', 'need_free', 'unknown']).optional(),
  useForMatching: z.boolean().optional(),
});

export const requirementInputSchema = z.object({
  kind: z.enum(REQUIREMENT_KINDS),
  mandatory: z.boolean().default(true),
  operator: z.enum(['in', 'not_in', 'between', 'gte', 'lte', 'equals', 'any_of']),
  value: z.unknown(),
  label: z.string().trim().min(1).max(240),
  ambiguous: z.boolean().default(false),
  ambiguityNote: z.string().trim().max(500).nullable().optional(),
  evidenceQuote: z.string().trim().max(1000).nullable().optional(),
  evidenceUrl: z.string().trim().max(2000).nullable().optional(),
});

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD format.')
  .nullable()
  .optional();

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .url('Enter a full URL including https://')
  .optional()
  .nullable();

export const opportunityInputSchema = z.object({
  title: z.string().trim().min(3, 'Add a title.').max(200),
  organizationName: z.string().trim().min(2, 'Add the organization.').max(160),
  category: z.enum(CATEGORIES),
  summary: z.string().trim().max(400).default(''),
  description: z.string().trim().max(20000).default(''),
  location: z.string().trim().max(160).nullable().optional(),
  remote: z.boolean().default(false),
  countriesAccepted: z.array(z.string().trim().min(1).max(80)).max(250).default([]),
  ageMin: z.number().int().min(5).max(100).nullable().optional(),
  ageMax: z.number().int().min(5).max(100).nullable().optional(),
  educationLevels: z.array(z.enum(EDUCATION_LEVELS)).default([]),
  fieldsOfStudy: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  requiresTravel: z.boolean().default(false),
  financialRequirement: z.enum(['none', 'free', 'paid', 'varies', 'unknown']).default('unknown'),
  participationCost: z.string().trim().max(200).nullable().optional(),
  isPaid: z.boolean().nullable().optional(),
  benefits: z.string().trim().max(4000).nullable().optional(),
  applicationDeadline: isoDate,
  deadlineNote: z.string().trim().max(200).nullable().optional(),
  applicationUrl: httpUrl,
  applicationInstructions: z.string().trim().max(5000).nullable().optional(),
  requiredDocuments: z.array(z.string().trim().min(1).max(160)).max(30).default([]),
  sourceUrl: httpUrl,
  sourceOrganization: z.string().trim().max(160).nullable().optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).default('needs_review'),
  status: z.enum(['draft', 'published', 'rejected', 'archived']).default('draft'),
  requirements: z.array(requirementInputSchema).max(40).default([]),
  evidence: z
    .array(
      z.object({
        field: z.string().trim().min(1).max(60),
        quote: z.string().trim().min(1).max(2000),
        sourceUrl: z.string().trim().max(2000).nullable().optional(),
        confidence: z.enum(['high', 'medium', 'low']).default('medium'),
      }),
    )
    .max(60)
    .default([]),
});

export type OpportunityInput = z.infer<typeof opportunityInputSchema>;
export type RequirementInput = z.infer<typeof requirementInputSchema>;

export const saveSchema = z.object({
  notes: z.string().trim().max(2000).nullable().optional(),
  folder: z.string().trim().min(1).max(60).optional(),
});

export const savedUpdateSchema = z.object({
  notes: z.string().trim().max(2000).nullable().optional(),
  folder: z.string().trim().min(1).max(60).optional(),
});

export const applicationCreateSchema = z.object({
  opportunityId: z.string().uuid(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  personalDeadline: isoDate,
  submittedAt: isoDate,
});

export const applicationUpdateSchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  personalDeadline: isoDate,
  submittedAt: isoDate,
});

export const reportSchema = z.object({
  opportunityId: z.string().uuid(),
  reason: z.enum(['deadline', 'eligibility', 'link', 'amount', 'outdated', 'other']),
  message: z.string().trim().min(5, 'Tell us what looks wrong.').max(2000),
});

export const extractSchema = z
  .object({
    inputType: z.enum(['url', 'text']),
    url: z.string().trim().max(2000).optional(),
    text: z.string().trim().max(200_000).optional(),
  })
  .refine((v) => (v.inputType === 'url' ? !!v.url : !!v.text), {
    message: 'Provide a URL or pasted text.',
  });

export const reviewSchema = z.object({
  action: z.enum(['approve', 'reject', 'publish', 'unpublish', 'mark_outdated']),
  note: z.string().trim().max(1000).optional(),
});

export const reportResolveSchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
  resolution: z.string().trim().max(1000).optional(),
});

export const reminderSchema = z.object({
  emailReminders: z.boolean().optional(),
  inAppReminders: z.boolean().optional(),
  daysBefore: z.array(z.number().int().min(0).max(60)).max(6).optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});
