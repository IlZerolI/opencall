import type { Db } from './db.ts';
import { config, nowIso } from './config.ts';
import { hashPassword, uuid } from './lib/crypto.ts';
import type { OpportunityInput } from './lib/schemas.ts';
import { createOpportunity } from './services/opportunity-write.ts';

const SAMPLE_NOTICE =
  'Sample record created for the OPENCALL demonstration build. Always confirm every detail on the organisation’s official page before applying.';

function deadline(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

interface SampleSeed {
  title: string;
  organizationName: string;
  category: OpportunityInput['category'];
  summary: string;
  description: string;
  location: string;
  remote: boolean;
  countries: string[];
  ageMin?: number;
  ageMax?: number;
  education?: OpportunityInput['educationLevels'];
  fields?: string[];
  cost?: OpportunityInput['financialRequirement'];
  participationCost?: string | null;
  requiresTravel?: boolean;
  isPaid?: boolean;
  benefits: string;
  deadlineInDays: number;
  applicationUrl: string;
  sourceUrl: string;
  requirements?: OpportunityInput['requirements'];
  featured?: boolean;
  draft?: boolean;
}

const SAMPLES: SampleSeed[] = [
  {
    title: 'Global Futures Undergraduate Scholarship',
    organizationName: 'Global Futures Foundation',
    category: 'scholarship',
    summary:
      'A tuition scholarship for undergraduate students from any country who can show strong academic results and community involvement.',
    description:
      'The Global Futures Scholarship supports undergraduate students who are the first in their family to attend university or who have demonstrated sustained community leadership.\n\nThe award covers tuition for one academic year and includes a mentor from the foundation’s alumni network. Applicants submit an academic transcript, two references and a short essay describing the change they want to create in their community.\n\n' +
      SAMPLE_NOTICE,
    location: 'Remote application; study at your own institution',
    remote: true,
    countries: ['*'],
    ageMin: 17,
    ageMax: 25,
    education: ['undergraduate'],
    cost: 'free',
    isPaid: true,
    benefits:
      'Up to USD 8,000 towards tuition, alumni mentor, and an invitation to the annual scholars’ summit (travel covered).',
    deadlineInDays: 44,
    applicationUrl: 'https://example.org/global-futures/apply',
    sourceUrl: 'https://example.org/global-futures/scholarship',
    featured: true,
    requirements: [
      {
        kind: 'other',
        mandatory: true,
        operator: 'equals',
        value: true,
        label: 'First-generation student or documented community leadership',
        ambiguous: false,
        evidenceQuote: null,
      },
      {
        kind: 'language',
        mandatory: true,
        operator: 'in',
        value: ['English'],
        label: 'Application submitted in English',
        ambiguous: false,
      },
    ],
  },
  {
    title: 'Summer Research Fellowship in Applied AI',
    organizationName: 'Institute for Applied Computing',
    category: 'research',
    summary:
      'An eight-week paid research fellowship for undergraduates working on applied machine learning with a faculty mentor.',
    description:
      'Fellows join a research group for eight weeks, working on a defined project in applied machine learning, data systems or human-computer interaction. The programme is open to undergraduate students from any country and can be completed remotely.\n\nEach fellow receives a stipend, compute credits and weekly supervision. A short technical report and a final presentation are required.\n\n' +
      SAMPLE_NOTICE,
    location: 'Remote or on campus',
    remote: true,
    countries: ['*'],
    education: ['undergraduate', 'graduate'],
    fields: ['Computer Science', 'Data Science', 'Mathematics', 'Engineering'],
    cost: 'none',
    isPaid: true,
    benefits: 'USD 3,500 stipend, compute credits, mentorship and a public project page.',
    deadlineInDays: 26,
    applicationUrl: 'https://example.org/iac/fellowship/apply',
    sourceUrl: 'https://example.org/iac/fellowship',
    featured: true,
    requirements: [
      {
        kind: 'education',
        mandatory: true,
        operator: 'in',
        value: ['undergraduate', 'graduate'],
        label: 'Currently enrolled undergraduate or master’s student',
        ambiguous: false,
      },
    ],
  },
  {
    title: 'Open Source Mentorship Programme',
    organizationName: 'Open Source Collective',
    category: 'student_programme',
    summary:
      'A twelve-week remote mentorship where students contribute to real open-source projects with a dedicated mentor.',
    description:
      'Participants are matched with an open-source project and a mentor for twelve weeks. The programme is fully remote, runs twice a year and pays a completion stipend.\n\nApplicants should be comfortable with at least one programming language and able to commit around ten hours a week. No prior open-source contribution is required.\n\n' +
      SAMPLE_NOTICE,
    location: 'Fully remote',
    remote: true,
    countries: ['*'],
    ageMin: 16,
    cost: 'none',
    isPaid: true,
    benefits: 'USD 1,500 completion stipend, mentor, and a public contributor profile.',
    deadlineInDays: 61,
    applicationUrl: 'https://example.org/oss-mentorship/apply',
    sourceUrl: 'https://example.org/oss-mentorship',
  },
  {
    title: 'International Coding Hackathon 2026',
    organizationName: 'Builders League',
    category: 'hackathon',
    summary:
      'A 48-hour online hackathon for teams of up to four students, with tracks in climate, education and accessibility.',
    description:
      'Teams build a working prototype in 48 hours against one of three tracks. The event runs entirely online with mentor hours, workshops and a judged final.\n\nParticipation is free. Teams may include students from different institutions and countries.\n\n' +
      SAMPLE_NOTICE,
    location: 'Online',
    remote: true,
    countries: ['*'],
    ageMin: 15,
    education: ['high_school', 'undergraduate', 'graduate'],
    cost: 'free',
    isPaid: true,
    benefits: 'Prize pool of USD 10,000, cloud credits for finalists, and recruiter introductions.',
    deadlineInDays: 12,
    applicationUrl: 'https://example.org/hackathon/register',
    sourceUrl: 'https://example.org/hackathon',
    featured: true,
    requirements: [
      {
        kind: 'other',
        mandatory: true,
        operator: 'equals',
        value: true,
        label: 'Team of 1–4 currently enrolled students',
        ambiguous: false,
      },
    ],
  },
  {
    title: 'Young Scientists Research Competition',
    organizationName: 'National Science Academy',
    category: 'competition',
    summary:
      'A research competition for high-school students aged 14–19, judged on originality, method and communication.',
    description:
      'Students submit an independent research project in any scientific discipline. Finalists present their work to a panel of researchers and receive feedback before the awards ceremony.\n\nThe competition is open to high-school students worldwide and requires a supervising teacher.\n\n' +
      SAMPLE_NOTICE,
    location: 'Hybrid — online submission, in-person finals',
    remote: false,
    countries: ['*'],
    ageMin: 14,
    ageMax: 19,
    education: ['high_school'],
    cost: 'free',
    isPaid: true,
    benefits: 'Medals, lab visits, and a small project grant for the top three entries.',
    deadlineInDays: 73,
    applicationUrl: 'https://example.org/young-scientists/submit',
    sourceUrl: 'https://example.org/young-scientists',
    requirements: [
      {
        kind: 'location',
        mandatory: false,
        operator: 'equals',
        value: true,
        label: 'Finalists travel to the awards week (travel bursaries available)',
        ambiguous: false,
      },
    ],
  },
  {
    title: 'Climate Action Micro-Grant',
    organizationName: 'Green Futures Network',
    category: 'grant',
    summary:
      'Small grants of up to USD 2,000 for student-led climate projects in low- and middle-income countries.',
    description:
      'The micro-grant supports student-led projects that reduce emissions, restore ecosystems or build climate resilience in their own community. Grants can cover materials, training and modest volunteer costs.\n\nApplicants must be enrolled students and apply as a team of at least two people, with a named community partner.\n\n' +
      SAMPLE_NOTICE,
    location: 'Community based',
    remote: false,
    countries: ['English', 'Kenya', 'Nigeria', 'Bangladesh', 'Brazil', 'Indonesia', 'South Africa', 'Philippines'],
    education: ['undergraduate', 'graduate'],
    cost: 'free',
    isPaid: true,
    benefits: 'Grants of USD 500–2,000, project mentoring, and a reporting toolkit.',
    deadlineInDays: 88,
    applicationUrl: 'https://example.org/green-grants/apply',
    sourceUrl: 'https://example.org/green-grants',
  },
  {
    title: 'Public Policy Fellowship for Graduates',
    organizationName: 'Civic Institute',
    category: 'fellowship',
    summary:
      'A funded nine-month fellowship placing master’s graduates in government and non-profit policy teams.',
    description:
      'Fellows work full-time with a host policy team for nine months, with a monthly stipend and structured training in policy analysis, data literacy and public communication.\n\nApplicants must have completed or be completing a master’s degree. The fellowship currently places fellows in the United Kingdom, Belgium and the United States.\n\n' +
      SAMPLE_NOTICE,
    location: 'London, Brussels or Washington DC',
    remote: false,
    countries: ['United Kingdom', 'Belgium', 'United States'],
    education: ['graduate', 'phd'],
    fields: ['Public Policy', 'Economics', 'Political Science', 'Law', 'Sociology'],
    cost: 'free',
    isPaid: true,
    benefits: 'Monthly stipend, training programme, and a policy mentor.',
    deadlineInDays: 19,
    applicationUrl: 'https://example.org/civic-fellowship/apply',
    sourceUrl: 'https://example.org/civic-fellowship',
    requirements: [
      {
        kind: 'other',
        mandatory: true,
        operator: 'equals',
        value: true,
        label: 'Available to work full-time for nine months from September',
        ambiguous: false,
      },
      {
        kind: 'location',
        mandatory: true,
        operator: 'equals',
        value: 'relocate',
        label: 'Willing to relocate to a host city',
        ambiguous: false,
      },
    ],
  },
  {
    title: 'Women in STEM Scholarship',
    organizationName: 'Advance STEM Trust',
    category: 'scholarship',
    summary:
      'A needs-based scholarship for women studying engineering, computing or physical sciences in their first degree.',
    description:
      'The scholarship covers tuition and a study allowance for women in the first three years of an undergraduate STEM degree, with priority for applicants who could not otherwise afford to continue.\n\nApplicants submit transcripts, a statement of financial need and one academic reference.\n\n' +
      SAMPLE_NOTICE,
    location: 'At your own institution',
    remote: true,
    countries: ['English', 'Nigeria', 'Kenya', 'Pakistan', 'Bangladesh', 'Ghana', 'Egypt', 'South Africa'],
    education: ['undergraduate'],
    fields: ['Engineering', 'Computer Science', 'Physics', 'Chemistry', 'Mathematics'],
    cost: 'free',
    isPaid: true,
    benefits: 'Full tuition plus an annual USD 1,200 study allowance.',
    deadlineInDays: 37,
    applicationUrl: 'https://example.org/women-stem/apply',
    sourceUrl: 'https://example.org/women-stem',
    featured: true,
    requirements: [
      {
        kind: 'financial',
        mandatory: true,
        operator: 'equals',
        value: 'free',
        label: 'Demonstrated financial need — you must be able to fully fund your studies',
        ambiguous: true,
        ambiguityNote:
          'The source does not explain what “demonstrated financial need” requires, and the wording about fully funding studies is contradictory.',
      },
    ],
  },
  {
    title: 'Remote Data Science Internship',
    organizationName: 'Northwind Analytics',
    category: 'internship',
    summary:
      'A paid ten-week remote internship building dashboards and models with a small data team.',
    description:
      'Interns work on a single data project end to end: scoping, cleaning, modelling and presenting results to the team. The internship is fully remote with flexible hours.\n\nApplicants should have working knowledge of Python and SQL. Students from any country are eligible; the team works across European and Asian time zones.\n\n' +
      SAMPLE_NOTICE,
    location: 'Remote',
    remote: true,
    countries: ['*'],
    ageMin: 18,
    education: ['undergraduate', 'graduate'],
    fields: ['Data Science', 'Computer Science', 'Statistics', 'Mathematics'],
    cost: 'none',
    isPaid: true,
    benefits: 'Monthly stipend, real project ownership, and a written reference.',
    deadlineInDays: 9,
    applicationUrl: 'https://example.org/northwind/internships',
    sourceUrl: 'https://example.org/northwind/internships',
  },
  {
    title: 'Berlin Summer School: Responsible Technology',
    organizationName: 'Technische Hochschule Berlin',
    category: 'education',
    summary:
      'A three-week in-person summer school on ethics, regulation and design of emerging technology.',
    description:
      'The summer school combines lectures, studio work and site visits in Berlin. Participants complete a group project on a real policy question and present it at the closing symposium.\n\nMost participants are undergraduate or master’s students from any country. A programme fee covers tuition and some meals; a small number of fee waivers are available.\n\n' +
      SAMPLE_NOTICE,
    location: 'Berlin, Germany',
    remote: false,
    countries: ['*'],
    education: ['undergraduate', 'graduate'],
    cost: 'paid',
    participationCost: 'EUR 650 programme fee; limited fee waivers available',
    isPaid: false,
    benefits: 'Certificate of completion, studio mentoring and site visits.',
    deadlineInDays: 120,
    applicationUrl: 'https://example.org/berlin-summer/apply',
    sourceUrl: 'https://example.org/berlin-summer',
    requirements: [
      {
        kind: 'language',
        mandatory: true,
        operator: 'in',
        value: ['English'],
        label: 'Teaching is in English',
        ambiguous: false,
      },
    ],
  },
  {
    title: 'National Robotics Challenge',
    organizationName: 'Robotics Society',
    category: 'competition',
    summary:
      'A two-day robotics competition for high-school teams, with a beginner track and an advanced track.',
    description:
      'Teams design, build and program a robot for a surprise arena challenge. Equipment kits are provided for teams that need them.\n\nThe competition is held in person and is limited to teams from schools that register. Each team needs a teacher supervisor.\n\n' +
      SAMPLE_NOTICE,
    location: 'In person — host city announced to teams',
    remote: false,
    countries: ['English'],
    ageMin: 13,
    ageMax: 19,
    education: ['high_school'],
    cost: 'free',
    isPaid: true,
    requiresTravel: true,
    benefits: 'Trophies, kit sponsorships for top teams, and mentoring sessions.',
    deadlineInDays: 4,
    applicationUrl: 'https://example.org/robotics/register',
    sourceUrl: 'https://example.org/robotics',
  },
  {
    title: 'Language and Culture Exchange Programme',
    organizationName: 'Bridge Cultures',
    category: 'education',
    summary:
      'A six-week online exchange pairing students from different countries for language practice and joint projects.',
    description:
      'Participants are paired with a partner in another country and take part in weekly structured conversations plus a joint mini-project. The programme moves online and can be completed from anywhere.\n\nAll levels are welcome; no prior language qualification is needed.\n\n' +
      SAMPLE_NOTICE,
    location: 'Online',
    remote: true,
    countries: ['*'],
    ageMin: 16,
    cost: 'free',
    isPaid: false,
    benefits: 'Certificate of participation, partner-matching, and an alumni network.',
    deadlineInDays: 58,
    applicationUrl: 'https://example.org/bridge-cultures/apply',
    sourceUrl: 'https://example.org/bridge-cultures',
  },
  {
    title: 'Social Impact Student Accelerator',
    organizationName: 'Impact Lab',
    category: 'student_programme',
    summary:
      'A part-time accelerator for student founders working on a social impact idea, running alongside study.',
    description:
      'Teams join weekly workshops, get paired with an experienced founder and pitch to a small fund at the end of the programme. It is designed to fit around full-time study.\n\nApplicants must be between 18 and 30 and enrolled at a recognised institution. No registered company is required.\n\n' +
      SAMPLE_NOTICE,
    location: 'Hybrid — online core with optional in-person sessions',
    remote: true,
    countries: ['*'],
    ageMin: 18,
    ageMax: 30,
    education: ['undergraduate', 'graduate', 'phd'],
    cost: 'free',
    isPaid: true,
    benefits: 'USD 5,000 pilot funding for the strongest teams, coaching and legal advice.',
    deadlineInDays: 33,
    applicationUrl: 'https://example.org/impact-lab/apply',
    sourceUrl: 'https://example.org/impact-lab',
  },
  {
    title: 'Doctoral Research Mobility Grant',
    organizationName: 'European Research Consortium',
    category: 'grant',
    summary:
      'Funding for doctoral researchers to spend three to six months in a partner laboratory abroad.',
    description:
      'The mobility grant covers travel, accommodation and a monthly living allowance for doctoral researchers visiting a partner institution. Applications must include a host supervisor’s letter.\n\nApplicants must be enrolled in a doctoral programme at a participating institution.\n\n' +
      SAMPLE_NOTICE,
    location: 'Partner laboratories in Europe',
    remote: false,
    countries: ['Germany', 'France', 'Netherlands', 'Sweden', 'Poland', 'Italy', 'Spain'],
    education: ['phd'],
    fields: ['Engineering', 'Physics', 'Biology', 'Computer Science'],
    cost: 'free',
    isPaid: true,
    benefits: 'Travel costs, accommodation and a monthly living allowance.',
    deadlineInDays: 101,
    applicationUrl: 'https://example.org/erc/mobility',
    sourceUrl: 'https://example.org/erc/mobility',
    requirements: [
      {
        kind: 'other',
        mandatory: true,
        operator: 'equals',
        value: true,
        label: 'Enrolled in a doctoral programme at a participating institution',
        ambiguous: false,
      },
    ],
  },
  {
    title: 'Young Writers Prize',
    organizationName: 'The Page Foundation',
    category: 'competition',
    summary:
      'An international short-story prize for writers aged 16–24, with publication for the shortlist.',
    description:
      'Entrants submit one unpublished short story of up to 3,000 words on any theme. The shortlist is published in the foundation’s annual anthology.\n\nEntry is free and open to writers from any country within the age range.\n\n' +
      SAMPLE_NOTICE,
    location: 'Online',
    remote: true,
    countries: ['*'],
    ageMin: 16,
    ageMax: 24,
    cost: 'free',
    isPaid: true,
    benefits: 'Cash prizes, publication in the anthology, and an editorial mentorship.',
    deadlineInDays: 22,
    applicationUrl: 'https://example.org/young-writers/submit',
    sourceUrl: 'https://example.org/young-writers',
  },
  {
    title: 'Community Health Research Internship',
    organizationName: 'Public Health Institute',
    category: 'internship',
    summary:
      'A field-based research internship for undergraduate students in public health and social sciences.',
    description:
      'Interns support an ongoing community health study: data collection, analysis and community feedback sessions. The internship is in person at the institute’s field sites.\n\nApplicants must be enrolled undergraduates studying a health or social science subject and be able to travel to the field site several days a week.\n\n' +
      SAMPLE_NOTICE,
    location: 'Field sites — English',
    remote: false,
    countries: ['English'],
    education: ['undergraduate'],
    fields: ['Public Health', 'Sociology', 'Psychology', 'Nursing'],
    cost: 'none',
    isPaid: true,
    requiresTravel: true,
    benefits: 'Monthly stipend, field training and co-authorship on the study report.',
    deadlineInDays: 41,
    applicationUrl: 'https://example.org/health-internship/apply',
    sourceUrl: 'https://example.org/health-internship',
    requirements: [
      {
        kind: 'other',
        mandatory: true,
        operator: 'equals',
        value: true,
        label: 'Able to commit to three days a week on site for ten weeks',
        ambiguous: false,
      },
    ],
  },
];

async function ensureUser(
  db: Db,
  email: string,
  password: string,
  displayName: string,
  role: 'student' | 'admin',
): Promise<string> {
  const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email) as
    | { id: string; role: string }
    | undefined;
  if (existing) {
    if (existing.role !== role) {
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, existing.id);
    }
    return existing.id;
  }
  const id = uuid();
  const now = nowIso();
  db.prepare(
    'INSERT INTO users (id, email, password_hash, display_name, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
  ).run(id, email, await hashPassword(password), displayName, role, now, now);
  db.prepare('INSERT INTO profiles (user_id, updated_at) VALUES (?, ?)').run(id, now);
  db.prepare(
    'INSERT INTO reminder_preferences (user_id, email_reminders, in_app_reminders, days_before, updated_at) VALUES (?,0,1,?,?)',
  ).run(id, JSON.stringify([14, 7, 3, 1]), now);
  return id;
}

/**
 * Seeds a development dataset. Every opportunity created here is stored with
 * is_sample = 1 and needs_review verification so the UI can label it clearly.
 * Idempotent: only runs when the opportunities table is empty.
 */
export async function seedIfEmpty(db: Db): Promise<void> {
  if (!config.seedDemoData) return;
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM opportunities').get() as { n: number };
  if (n > 0) return;

  console.log('[opencall] seeding development accounts and sample opportunities…');
  const adminId = await ensureUser(db, config.adminEmail, config.adminPassword, 'OPENCALL Admin', 'admin');
  const studentId = await ensureUser(
    db,
    config.demoStudentEmail,
    config.demoStudentPassword,
    'Demo Student',
    'student',
  );

  db.prepare(
    `UPDATE profiles SET country = ?, age = ?, education_level = ?, field_of_study = ?,
       interests = ?, preferred_categories = ?, remote_preference = ?, languages = ?,
       willing_to_travel = ?, financial_constraint = ?, updated_at = ?
     WHERE user_id = ?`,
  ).run(
    'English',
    20,
    'undergraduate',
    'Computer Science',
    JSON.stringify(['artificial intelligence', 'open source', 'climate', 'design']),
    JSON.stringify(['scholarship', 'internship', 'hackathon', 'fellowship']),
    'either',
    JSON.stringify(['English']),
    0,
    'need_free',
    nowIso(),
    studentId,
  );

  const created: { id: string; title: string; draft: boolean }[] = [];
  for (const sample of SAMPLES) {
    const input: OpportunityInput = {
      title: sample.title,
      organizationName: sample.organizationName,
      category: sample.category,
      summary: sample.summary,
      description: sample.description,
      location: sample.location,
      remote: sample.remote,
      countriesAccepted: sample.countries,
      ageMin: sample.ageMin ?? null,
      ageMax: sample.ageMax ?? null,
      educationLevels: sample.education ?? [],
      fieldsOfStudy: sample.fields ?? [],
      requiresTravel: sample.requiresTravel ?? false,
      financialRequirement: sample.cost ?? 'unknown',
      participationCost: sample.participationCost ?? null,
      isPaid: sample.isPaid ?? null,
      benefits: sample.benefits,
      applicationDeadline: deadline(sample.deadlineInDays),
      deadlineNote: null,
      applicationUrl: sample.applicationUrl,
      applicationInstructions:
        'Apply through the official application link. Prepare your documents before the deadline; late submissions are not accepted.',
      requiredDocuments: ['Academic transcript', 'CV or résumé', 'Short statement of purpose'],
      sourceUrl: sample.sourceUrl,
      sourceOrganization: sample.organizationName,
      verificationStatus: 'needs_review',
      status: sample.draft ? 'draft' : 'published',
      requirements: sample.requirements ?? [],
      evidence: [],
    };
    const id = createOpportunity(db, input, {
      createdBy: adminId,
      status: sample.draft ? 'draft' : 'published',
      isSample: true,
      featured: sample.featured,
    });
    created.push({ id, title: sample.title, draft: Boolean(sample.draft) });
  }

  // A draft awaiting moderation, so the admin review queue is populated.
  const draftId = createOpportunity(
    db,
    {
      title: 'Regional Sustainability Innovation Challenge',
      organizationName: 'Regional Innovation Council',
      category: 'competition',
      summary:
        'A regional challenge inviting student teams to propose sustainability solutions for their campus or neighbourhood.',
      description:
        'Teams submit a two-page concept note describing a sustainability problem and a practical intervention. Shortlisted teams receive mentoring and pitch to a regional panel.\n\nEligibility details are still being confirmed by the source.\n\n' +
        SAMPLE_NOTICE,
      location: 'Regional — hybrid',
      remote: true,
      countriesAccepted: ['English', 'Bangladesh', 'Sri Lanka', 'Nepal'],
      ageMin: null,
      ageMax: null,
      educationLevels: ['undergraduate'],
      fieldsOfStudy: ['Environmental Science', 'Engineering', 'Design'],
      requiresTravel: false,
      financialRequirement: 'unknown',
      participationCost: null,
      isPaid: null,
      benefits: 'Mentoring, pitch day and a small implementation grant.',
      applicationDeadline: deadline(52),
      deadlineNote: null,
      applicationUrl: 'https://example.org/regional-challenge/apply',
      applicationInstructions: 'Submit the concept note through the form linked on the source page.',
      requiredDocuments: ['Concept note (2 pages)', 'Team member list'],
      sourceUrl: 'https://example.org/regional-challenge',
      sourceOrganization: 'Regional Innovation Council',
      verificationStatus: 'needs_review',
      status: 'draft',
      requirements: [
        {
          kind: 'education',
          mandatory: true,
          operator: 'in',
          value: ['undergraduate'],
          label: 'Undergraduate students only',
          ambiguous: false,
        },
        {
          kind: 'other',
          mandatory: true,
          operator: 'equals',
          value: true,
          label: 'Team of 2–4 students from the same institution',
          ambiguous: true,
          ambiguityNote: 'The source does not say whether mixed-institution teams are allowed.',
        },
      ],
      evidence: [],
    },
    { createdBy: studentId, status: 'draft', isSample: true },
  );
  created.push({ id: draftId, title: 'Regional Sustainability Innovation Challenge', draft: true });

  // Seed a saved list and tracker entries so the dashboard is not empty.
  const published = created.filter((c) => !c.draft);
  const saveTargets = [published[0], published[1], published[7]].filter(Boolean);
  for (const target of saveTargets) {
    db.prepare(
      'INSERT INTO saved_opportunities (id, user_id, opportunity_id, notes, folder, created_at) VALUES (?,?,?,?,?,?)',
    ).run(
      uuid(),
      studentId,
      target!.id,
      target === saveTargets[0] ? 'Need to ask my professor for a reference letter.' : null,
      target === saveTargets[1] ? 'Research' : 'General',
      daysAgo(Math.floor(Math.random() * 6) + 1),
    );
  }

  const tracked = [
    { target: published[2], status: 'preparing', deadline: deadline(5), notes: 'Drafting the statement of purpose.' },
    { target: published[3], status: 'interested', deadline: null, notes: null },
    { target: published[8], status: 'submitted', deadline: deadline(9), notes: 'Submitted through the portal.' },
  ];
  for (const entry of tracked) {
    if (!entry.target) continue;
    const appId = uuid();
    const now = nowIso();
    db.prepare(
      `INSERT INTO applications (id, user_id, opportunity_id, status, notes, personal_deadline, submitted_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      appId,
      studentId,
      entry.target.id,
      entry.status,
      entry.notes,
      entry.deadline,
      entry.status === 'submitted' ? now.slice(0, 10) : null,
      now,
      now,
    );
    db.prepare(
      'INSERT INTO application_events (id, application_id, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?)',
    ).run(uuid(), appId, null, entry.status, 'Added to tracker', now);
  }

  db.prepare(
    'INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)',
  ).run(
    uuid(),
    studentId,
    'system',
    'Welcome to OPENCALL',
    'Complete your student profile to unlock eligibility checks across every opportunity.',
    '/app/profile',
    nowIso(),
  );

  console.log(
    `[opencall] seeded ${created.length} sample opportunities. Admin: ${config.adminEmail} · Student: ${config.demoStudentEmail}`,
  );
}
