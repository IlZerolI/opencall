import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  CalendarClock,
  CircleHelp,
  Compass,
  FileSearch,
  Link2,
  ShieldCheck,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { CATEGORY_LABELS, pluralize } from '../lib/format';
import { useAuth } from '../context/AuthContext';

interface PublicStats {
  published: number;
  verified: number;
  organizations: number;
  categories: number;
  breakdown: { category: string; count: number }[];
  sampleCount: number;
  sampleDataOnly: boolean;
}

const STEPS = [
  {
    icon: ShapesIcon,
    title: 'Discover',
    body: 'Search one catalogue of scholarships, internships, hackathons, fellowships and more — filtered by country, education level, cost and deadline.',
  },
  {
    icon: Target,
    title: 'Understand eligibility',
    body: 'Your profile is compared against structured requirements. Every result is explained, and missing information stays visible instead of being assumed.',
  },
  {
    icon: ShieldCheck,
    title: 'Verify the source',
    body: 'Each record keeps its original source, the exact passage behind each requirement, and when it was last checked.',
  },
  {
    icon: CalendarClock,
    title: 'Never miss a deadline',
    body: 'Save opportunities, track applications through every stage, and see countdowns that respect your own deadlines.',
  },
];

function ShapesIcon(props: { size?: number; className?: string }) {
  return <Compass {...props} />;
}

const STATUSES = [
  {
    status: 'Eligible',
    tone: 'text-success border-success/30 bg-success/10',
    icon: BadgeCheck,
    body: 'Every recorded mandatory requirement is met, with no ambiguity left open.',
  },
  {
    status: 'Potentially eligible',
    tone: 'text-warning border-warning/30 bg-warning/10',
    icon: CircleHelp,
    body: 'Nothing rules you out, but at least one requirement is ambiguous or written in prose. Confirm it on the source.',
  },
  {
    status: 'Not eligible',
    tone: 'text-danger border-danger/30 bg-danger/10',
    icon: XCircle,
    body: 'A mandatory requirement is clearly not met — for example an age range, country list or education level.',
  },
  {
    status: 'Insufficient information',
    tone: 'text-info border-info/30 bg-info/10',
    icon: FileSearch,
    body: 'We are missing profile details or recorded requirements. We will not guess: the answer is “we do not know yet”.',
  },
];

export default function Landing() {
  const { user } = useAuth();
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    api
      .get<PublicStats>('/api/meta/public')
      .then(setStats)
      .catch(() => setStats(null));
  }, []);

  return (
    <div className="min-h-screen bg-ink-950">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-500 text-[15px] font-bold text-white">
              O
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-slate-100">OPENCALL</span>
          </Link>
          <nav className="hidden items-center gap-6 text-[13px] text-slate-400 sm:flex">
            <a href="#how" className="hover:text-slate-200">How it works</a>
            <a href="#categories" className="hover:text-slate-200">Categories</a>
            <a href="#eligibility" className="hover:text-slate-200">Eligibility</a>
            <a href="#sources" className="hover:text-slate-200">Sources</a>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <Link to="/app" className="btn-primary">
                Open app <ArrowRight size={14} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-ghost hidden sm:inline-flex">
                  Sign in
                </Link>
                <Link to="/signup" className="btn-primary">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="grid-lines pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />
        <div
          className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full opacity-40 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(115,87,239,0.35), transparent 65%)' }}
        />
        <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-accent-400/25 bg-accent-500/10 px-3 py-1 text-[11px] font-medium text-accent-200">
            <Sparkles size={12} /> Built for students who cannot afford to miss out
          </span>
          <h1 className="mt-6 max-w-3xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-slate-50 sm:text-6xl">
            Never miss an opportunity.
          </h1>
          <p className="mt-5 max-w-2xl text-balance text-[15px] leading-relaxed text-slate-400 sm:text-lg">
            OPENCALL brings scholarships, internships, hackathons, fellowships and research
            programmes into one searchable place — then tells you, requirement by requirement,
            whether you actually qualify.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/signup" className="btn-primary px-5 py-2.5 text-[14px]">
              Create your profile <ArrowRight size={15} />
            </Link>
            <Link to="/app/explore" className="btn-secondary px-5 py-2.5 text-[14px]">
              Browse opportunities
            </Link>
          </div>

          {(stats?.published ?? 0) > 0 && (
            <dl className="mt-12 grid max-w-2xl grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
              {[
                { label: 'Opportunities', value: stats!.published },
                { label: 'Organisations', value: stats!.organizations },
                { label: 'Categories', value: stats!.categories },
                { label: 'Sources verified', value: stats!.verified },
              ].map((item) => (
                <div key={item.label}>
                  <dt className="text-[11px] uppercase tracking-wider text-slate-500">{item.label}</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-100">{item.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {stats?.sampleDataOnly && (
            <p className="mt-6 max-w-2xl rounded-lg border border-info/20 bg-info/[0.06] px-3 py-2 text-[12px] leading-relaxed text-info">
              This instance is running on clearly labelled sample records for demonstration. Every
              sample is marked in the app and links back to a source page you must check before
              applying.
            </p>
          )}
        </div>
      </section>

      {/* Problem */}
      <section className="border-b border-white/[0.06] bg-ink-900/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-300">
                The problem
              </p>
              <h2 className="mt-3 text-balance text-2xl font-semibold text-slate-100 sm:text-3xl">
                The information exists. Finding it — and knowing if you qualify — is the hard part.
              </h2>
            </div>
            <div className="space-y-4 text-[14px] leading-relaxed text-slate-400">
              <p>
                Opportunities live across hundreds of university pages, foundation sites, hackathon
                platforms and government portals. Deadlines are buried in paragraphs. Eligibility
                rules are written as prose, and frequently change.
              </p>
              <p>
                Most tools solve this with a search box and confident-sounding recommendations. That
                is not enough — a wrong “you are eligible” wastes weeks of a student’s time and can
                damage their confidence.
              </p>
              <p className="rounded-lg border border-white/[0.07] bg-ink-850/60 p-4 text-slate-300">
                OPENCALL treats every claim as something that must be traceable: structured
                requirements, quoted evidence, and an honest “we do not know” when the source does
                not say.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-b border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold text-slate-100 sm:text-3xl">How OPENCALL works</h2>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-slate-400">
            A focused workflow from “I might be interested” to “submitted, tracked, on time”.
          </p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <div key={step.title} className="rounded-xl border border-white/[0.07] bg-ink-850/60 p-5">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent-400/20 bg-accent-500/10 text-accent-300">
                    <step.icon size={17} />
                  </span>
                  <span className="font-mono text-[11px] text-slate-600">0{index + 1}</span>
                </div>
                <h3 className="mt-4 text-[14px] font-semibold text-slate-100">{step.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Categories */}
      <section id="categories" className="border-b border-white/[0.06] bg-ink-900/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold text-slate-100 sm:text-3xl">One catalogue, every stage</h2>
              <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-slate-400">
                From a first hackathon to a doctoral research grant. Each category is filtered the same
                way: by eligibility, cost, location and deadline.
              </p>
            </div>
            <Link to="/app/explore" className="btn-secondary">
              Explore all <ArrowRight size={14} />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => {
              const count = stats?.breakdown.find((b) => b.category === value)?.count ?? 0;
              return (
                <Link
                  key={value}
                  to={`/app/explore?category=${value}`}
                  className="group rounded-xl border border-white/[0.07] bg-ink-850/60 p-4 transition-colors hover:border-white/[0.15] hover:bg-ink-800/60"
                >
                  <p className="text-[13px] font-medium text-slate-200 group-hover:text-white">{label}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {count} {pluralize(count, 'opportunity', 'opportunities')}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Eligibility */}
      <section id="eligibility" className="border-b border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-300">
                The signature feature
              </p>
              <h2 className="mt-3 text-balance text-2xl font-semibold text-slate-100 sm:text-3xl">
                An eligibility engine that shows its work
              </h2>
              <p className="mt-4 text-[14px] leading-relaxed text-slate-400">
                Requirements are stored as structured rules: age ranges, country lists, education
                levels, fields of study, cost constraints. The engine evaluates them deterministically
                against your profile and returns exactly four possible answers.
              </p>
              <ul className="mt-6 space-y-2.5 text-[13px] text-slate-400">
                {[
                  'Missing information never counts as satisfied.',
                  'A single failed mandatory rule means not eligible.',
                  'Ambiguous wording produces uncertainty, not a pass.',
                  'Every requirement links to its source passage.',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <BadgeCheck size={15} className="mt-0.5 shrink-0 text-accent-400" />
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {STATUSES.map((item) => (
                <div key={item.status} className="rounded-xl border border-white/[0.07] bg-ink-850/60 p-4">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${item.tone}`}
                  >
                    <item.icon size={12} /> {item.status}
                  </span>
                  <p className="mt-2.5 text-[12px] leading-relaxed text-slate-400">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Sources */}
      <section id="sources" className="border-b border-white/[0.06] bg-ink-900/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-300">
                Transparency
              </p>
              <h2 className="mt-3 text-2xl font-semibold text-slate-100 sm:text-3xl">
                Sources you can check yourself
              </h2>
              <p className="mt-4 text-[14px] leading-relaxed text-slate-400">
                Each opportunity carries its original source URL, the organisation behind it, when it
                was last checked and its verification state. Links are tested; passed deadlines are
                flagged, not hidden.
              </p>
              <p className="mt-4 text-[13px] leading-relaxed text-slate-500">
                Information is never labelled “verified” because a model produced it. Verification
                means an actual check of the source.
              </p>
            </div>
            <div className="space-y-3">
              {[
                {
                  icon: Link2,
                  title: 'Original source, always',
                  body: 'The canonical page you should trust is one click away from every field.',
                },
                {
                  icon: FileSearch,
                  title: 'Evidence references',
                  body: 'Requirement quotes are recorded next to the rule they justify.',
                },
                {
                  icon: Bookmark,
                  title: 'Yours to organise',
                  body: 'Save, annotate, track and revisit — your profile and notes stay private to you.',
                },
              ].map((item) => (
                <div key={item.title} className="flex gap-3 rounded-xl border border-white/[0.07] bg-ink-850/60 p-4">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-ink-800 text-slate-400">
                    <item.icon size={15} />
                  </span>
                  <div>
                    <p className="text-[13px] font-medium text-slate-200">{item.title}</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-slate-400">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="relative overflow-hidden">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="relative overflow-hidden rounded-2xl border border-accent-400/20 bg-gradient-to-b from-accent-500/[0.12] to-ink-900 p-8 sm:p-12">
            <div className="grid-lines pointer-events-none absolute inset-0 opacity-30" />
            <div className="relative max-w-2xl">
              <h2 className="text-balance text-2xl font-semibold text-slate-50 sm:text-3xl">
                Build your profile once. Stop starting from zero.
              </h2>
              <p className="mt-3 text-[14px] leading-relaxed text-slate-300">
                OPENCALL is free to use, stores only the details needed for matching, and never shares
                your profile with organisations you have not chosen to apply to.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/signup" className="btn-primary px-5 py-2.5 text-[14px]">
                  Create an account <ArrowRight size={15} />
                </Link>
                <Link to="/login" className="btn-secondary px-5 py-2.5 text-[14px]">
                  I already have one
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/[0.06] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 text-[12px] text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <p>OPENCALL — never miss an opportunity.</p>
          <p>
            Eligibility results are guidance, not official decisions. Always confirm on the
            organisation’s own page.
          </p>
        </div>
      </footer>
    </div>
  );
}
