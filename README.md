# OPENCALL

**Never miss an opportunity.**

OPENCALL is an opportunity discovery and eligibility platform for students. It brings scholarships, internships, hackathons, competitions, research programmes, grants, fellowships and student programmes into one searchable catalogue — then explains, requirement by requirement, whether a specific student actually qualifies.

It is not a chatbot wrapper and it does not guess. Every recorded fact keeps its source, every eligibility verdict is produced by deterministic rules, and missing information is shown as missing instead of silently treated as a pass.

---

## The problem

Opportunities are scattered across hundreds of university pages, foundation sites, hackathon platforms and government portals. Deadlines are buried in prose, eligibility rules are written ambiguously and change without notice, and comparison across sources is close to impossible. The result is that students miss funding they were fully qualified for — or spend weeks pursuing something they were never eligible for.

Most tools answer this with a search box and confident recommendations. A wrong “you are eligible” is worse than no answer: it costs a student weeks and damages their confidence in the next opportunity.

## What OPENCALL does differently

| Principle | How it is implemented |
| --- | --- |
| Accuracy over quantity | Requirements are stored as structured rows, not free text. Nothing is inferred at query time. |
| Source transparency | Each opportunity keeps its original source URL, source organisation, last-checked timestamp and verification state. Requirement quotes are attached to the rule they justify. |
| Honest uncertainty | Four outcomes only: **ELIGIBLE**, **POTENTIALLY ELIGIBLE**, **NOT ELIGIBLE**, **INSUFFICIENT INFORMATION**. Missing data never counts as satisfied. |
| No paid AI required | The full product works with zero external services. AI extraction is an optional, off-by-default second pass. |
| Privacy | Only the profile fields needed for matching are stored. Profiles are never public. Accounts can be deleted from Settings. |

## Features

**Discovery**
- Full-text search over titles, summaries, organisations and tags (SQLite FTS5), plus filters for category, country, remote participation, education level, cost, stipend, deadline window and eligibility status.
- Sorting by deadline, recency, relevance or title; paginated results with URL-persisted filter state.
- Opportunity detail pages that separate verified facts, extracted values and unknown values, and link every source.

**Eligibility engine** (the signature feature)
- Deterministic evaluation of age, country, education level, field of study, remote/travel preferences, financial constraints and any additional recorded requirement.
- Mandatory vs. preference handling: one failed mandatory rule ⇒ NOT ELIGIBLE; a failed preference or ambiguous rule ⇒ POTENTIALLY ELIGIBLE.
- Every result lists satisfied, unsatisfied and unknown requirements with the reason and the supporting quote, plus which profile fields are missing.

**Personal workflow**
- Save opportunities with private notes and optional personal deadlines.
- Application tracker: Interested → Preparing → Ready to apply → Submitted → Accepted / Rejected / Withdrawn, with notes, submission dates and a status history.
- Deadline calendar (month view, UTC-normalised) with countdowns and opt-in in-app reminders.
- Recommendations ranked by profile fit, with the reason for each match. Opportunities with a known mandatory conflict are excluded.

**Ingestion and moderation**
- Create opportunities by hand, paste announcement text, upload a `.txt`/`.pdf`, or fetch a public URL.
- Extraction review screen: every extracted field shows its supporting quote (or is left blank), and nothing is published until an administrator reviews it.
- Duplicate detection on normalised title + organisation, source health checks and a verification workflow.

## Screenshots

Captured from the running application (development data — all records are labelled samples).

| Landing | Dashboard |
| --- | --- |
| ![Landing page](docs/screenshots/landing.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| Opportunity explorer | Opportunity detail with eligibility explanation |
| --- | --- |
| ![Explorer](docs/screenshots/explore.png) | ![Opportunity detail](docs/screenshots/opportunity-detail.png) |

| Application tracker | Deadline calendar |
| --- | --- |
| ![Tracker](docs/screenshots/tracker.png) | ![Deadlines](docs/screenshots/deadlines.png) |

## Architecture at a glance

```
web/ (React + Vite SPA)
  └── /api/*  ──dev proxy──►  server/ (Node HTTP API + SQLite)
                                ├── routes/      HTTP surface, validation, guards
                                ├── services/    eligibility, extraction, verification, recommendations
                                ├── migrations/  SQL schema (applied in order, recorded in _migrations)
                                └── data/opencall.db  (WAL, FTS5)
```

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS 3, React Router 6, lucide-react.
- **Backend:** Node.js 24 running TypeScript directly (native type stripping — no build step), a small router over `node:http`, zod validation, `node:sqlite` with SQL migrations.
- **Auth:** scrypt password hashing, opaque session tokens stored as SHA-256 hashes, HttpOnly `SameSite=Lax` cookies, backend-enforced roles.
- **Why SQLite:** a single-file, transactional database with FTS5 keeps the whole product runnable with `npm install && npm run dev`, with no external service. The data layer is thin and parameterised; moving to PostgreSQL is a contained change. See [ARCHITECTURE.md](ARCHITECTURE.md) for the reasoning and the trade-offs.

## Getting started

Requirements: **Node.js ≥ 22.6** (Node 24 recommended — the server relies on native TypeScript execution and `node:sqlite`). No database server, Docker or API keys are needed.

```bash
git clone <your-fork-url> opencall
cd opencall
npm install
cp .env.example .env      # optional in development, required in production
npm run db:migrate        # create the schema
npm run db:seed           # seed demo accounts + clearly labelled sample opportunities
npm run dev               # API on :8787 and web on :5173
```

Open <http://127.0.0.1:5173>.

Demo accounts (development only — they are only created when `SEED_DEMO_DATA=true`):

| Role | Email | Password |
| --- | --- | --- |
| Student | `student@opencall.dev` | `student12345` |
| Administrator | `admin@opencall.dev` | `admin12345` |

> **Sample data.** The seed contains 17 records written for this development build, not live listings. Every one is flagged `is_sample`, badged **Sample** in the UI, described as a sample in its body, and set to `needs_review`. Application and source URLs point at real organisations' domains for navigation only — the records themselves are not real opportunities. Never present them as real.

### Production-style single process

The API server also serves the built SPA, so one process can host everything:

```bash
npm run build            # builds web/dist
NODE_ENV=production \
SESSION_SECRET="$(openssl rand -hex 32)" \
APP_ORIGIN="https://your-domain.example" \
npm start                # http://127.0.0.1:8787 serves API + SPA
```

## Environment configuration

All variables are optional for local development. See [`.env.example`](.env.example) for the full annotated list.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENCALL_PORT` | `8787` | API/HTTP port. `PORT` is deliberately ignored to avoid collisions with host-injected values. |
| `HOST` | `127.0.0.1` | Bind address. |
| `NODE_ENV` | `development` | `production` enables `Secure` cookies and strict origin checks. |
| `APP_ORIGIN` | – | Public origin used for CSRF comparison and absolute links. |
| `DATABASE_PATH` | `data/opencall.db` | SQLite file path (relative to repo root). |
| `SESSION_SECRET` | derived in dev | **Required in production.** A warning is printed when derived. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@opencall.dev` / `admin12345` | Seeded administrator. |
| `DEMO_STUDENT_EMAIL` / `DEMO_STUDENT_PASSWORD` | `student@opencall.dev` / `student12345` | Seeded student with profile, saves and applications. |
| `SEED_DEMO_DATA` | `true` | Set `false` to seed no accounts/samples. |
| `AI_OPENAI_API_KEY` | – | Optional. Enables the AI second pass in extraction. |
| `AI_OPENAI_BASE_URL` | `https://api.openai.com/v1` | Any OpenAI-compatible endpoint. |
| `AI_MODEL` | `gpt-4o-mini` | Model used for the optional pass. |
| `FETCH_TIMEOUT_MS` / `FETCH_MAX_BYTES` / `FETCH_MAX_REDIRECTS` | `8000` / `2 MiB` / `3` | Limits for outbound URL ingestion. |
| `FETCH_USER_AGENT` | `OPENCALLBot/1.0 …` | Identifies OPENCALL to servers it fetches. |

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs API (watch mode) and Vite dev server together. |
| `npm run dev:api` / `npm run dev:web` | Run one side only. |
| `npm run build` | Builds the production SPA into `web/dist`. |
| `npm start` | Starts the API server (serves `web/dist` when present). |
| `npm run db:migrate` | Applies pending SQL migrations. |
| `npm run db:reset` | Drops and recreates the schema (destructive, development only). |
| `npm run db:seed` | Idempotently seeds accounts and sample opportunities. |
| `npm test` | Backend test suite (`node:test`). |
| `npm run test:web` | Frontend component/integration tests (Vitest + Testing Library). |
| `npm run test:all` | Both suites. |
| `npm run typecheck` | TypeScript check for server and web. |

### Database migrations

Migrations are plain SQL files in `server/migrations`, applied in filename order, each inside a transaction, and recorded in `_migrations`. To add one:

1. Create `server/migrations/003_my_change.sql` with forward-only SQL.
2. Run `npm run db:migrate`.
3. Never edit an applied migration; add a new file instead.

## Testing

```bash
npm run test:all
```

- Backend (`node:test`): eligibility engine edge cases, extraction/deadline parsing, URL/SSRF guards, crypto and cookies, and full API tests covering registration, login, profile, search/filters, eligibility endpoint, saving, tracker transitions, reports, admin authorisation, extraction and account deletion.
- Frontend (Vitest + Testing Library): opportunity card rendering and save interaction, eligibility panel grouping/evidence/deadline flag, and explorer search/filter/sort/empty-state behaviour against a mocked API.

Both suites are expected to pass on a clean checkout. Results from the last run are recorded in the final delivery report.

## API

REST over JSON, cookie-authenticated. Successful responses are `{ "data": …, "meta"?: … }`; errors are `{ "error": { "code", "message", "details"? } }` with an appropriate status. Full endpoint reference: [docs/API.md](docs/API.md).

## Security notes

- Passwords: scrypt with a per-password salt; session tokens are random 32-byte values stored only as SHA-256 hashes.
- Sessions: HttpOnly, `SameSite=Lax`, `Secure` when `NODE_ENV=production`, 30-day expiry, server-side revocation.
- CSRF: state-changing requests must carry an `Origin`/`Referer` matching the app origin; same-site cookies add a second layer.
- Authorisation is enforced server-side on every route (`auth` / `admin` guards), never by hiding UI.
- Rate limits on login, registration, account deletion, extraction, reports and verification.
- URL ingestion and source checks resolve DNS and reject loopback, private, link-local and metadata addresses, re-validate on redirects, cap size/time and honour `robots.txt` for the OPENCALL user agent.
- All SQL uses bound parameters; FTS queries are sanitised; uploads are limited in size and type and parsed in memory.
- Logs contain request metadata only — never passwords, tokens or profile contents.

## Deployment

No deployment has been performed or is claimed. The repository is deployment-ready for a single-node host:

1. Provision a host with Node 24 and a persistent disk for `data/`.
2. Set `NODE_ENV=production`, `SESSION_SECRET`, `APP_ORIGIN` and (if desired) `SEED_DEMO_DATA=false`.
3. `npm ci && npm run build && npm run db:migrate`, then `npm start` behind a TLS-terminating reverse proxy.

A `Dockerfile` is included for convenience (`docker build -t opencall . && docker run -p 8787:8787 -v opencall-data:/app/data -e SESSION_SECRET=… -e APP_ORIGIN=… opencall`). SQLite means exactly one application process should own the database file.

## Limitations

Known and intentional at this stage:

- **No live opportunity catalogue.** The shipped records are explicitly labelled samples. Real ingestion requires an administrator to review each candidate record; no scraping of third-party sites is included.
- **Email is not wired up.** Verification emails, password reset and email reminders are not implemented. In-app notifications work; reminder preferences and generation exist, but delivery is in-app only.
- **PDF extraction is best-effort.** It handles uncompressed and Flate-compressed text streams in simple PDFs and returns null rather than guessing for scans/encrypted files. Use pasted text for those.
- **AI extraction is optional and quote-gated.** Without a key the deterministic extractor runs alone. With a key, values that cannot be tied to a verbatim source span are discarded.
- **Verification means “we checked”, not “guaranteed current”.** A check records reachability, HTTP status and detected deadline; it does not diff page content semantically.
- **SQLite single node.** No horizontal scaling; one process should own the file.
- **No email verification on signup**, and no password reset flow yet.
- Accessibility was built in (semantic landmarks, labelled controls, visible focus, keyboard-operable dialogs, contrast-checked palette) but has not been audited with automated tooling.

## Roadmap

1. Postgres adapter + connection pooling, keeping the same repository interface.
2. Scheduled verification jobs (source diffing, deadline expiry) with a job queue.
3. Email delivery for reminders and verification, with per-user consent records.
4. Organisation accounts for claiming and maintaining listings.
5. Side-by-side comparison of shortlisted opportunities.
6. Accessibility audit (axe) in CI and a Playwright end-to-end suite.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: please open a private advisory rather than a public issue.

## License

MIT — see [LICENSE](LICENSE).
