# Architecture

This document explains how OPENCALL is put together, why the main decisions were made, and where the trade-offs are. It is meant to be read before changing the backend.

## System shape

```
┌──────────────────────────────┐        ┌───────────────────────────────────────┐
│ Browser (React SPA)          │        │ Node HTTP server (single process)     │
│  · React Router routes       │ fetch  │  · router + guards + zod validation    │
│  · AuthContext / ToastContext│───────►│  · services (eligibility, extraction,  │
│  · api.ts single client      │  /api  │    verification, recommendations)      │
└──────────────────────────────┘        │  · node:sqlite (WAL, FTS5)             │
                                        │  · static file serving of web/dist     │
                                        └───────────────────────────────────────┘
                                                     │
                                        data/opencall.db  (SQLite file)
```

In development Vite serves the SPA on `:5173` and proxies `/api` to `:8787`, so cookies stay same-origin. In production one process serves both the API and the built SPA from `:8787`.

### Technology choices

| Choice | Reason |
| --- | --- |
| **Node 24 + native type stripping** | Runs `.ts` directly, so server code has no build step and no stale `dist`. Removes a whole class of "works in dev, fails after build" bugs. `erasableSyntaxOnly` in `tsconfig.json` keeps the source compatible (no enums, no parameter properties). |
| **`node:sqlite`** | Built-in, synchronous, transactional, supports FTS5 and constraints. A student-run deployment has no database server to operate. |
| **Small custom router over `node:http`** | The API is ~55 routes with uniform auth, validation and error handling. A framework would add dependency weight without removing real work. |
| **zod at the boundary** | Every request body and query is parsed into a typed value; handlers never see unvalidated input. |
| **React + Vite + Tailwind** | Fast dev loop, small bundle, and a design system expressed as tokens/`cn()` helpers instead of a component library that dictates the look. |
| **SQL migrations** | Forward-only SQL files applied in order and recorded in `_migrations`, so schema history is explicit and reviewable. |

## Request lifecycle

1. `server/src/app.ts` matches method + path. Unknown `/api/*` paths return a structured 404; anything else falls through to static SPA serving with `index.html`.
2. For unsafe methods (`POST`/`PUT`/`PATCH`/`DELETE`), `assertSameOrigin` compares the `Origin`/`Referer` header against `APP_ORIGIN` (plus loopback dev origins when `NODE_ENV !== 'production'`). A missing/mismatched origin is a 403.
3. Guards run: `none`, `optional`, `auth`, `admin`. `admin` re-reads the role from the database on each request — a stale UI cannot grant access.
4. Per-route rate limits are applied to a key of `ip:scope` using an in-process window counter.
5. The handler reads `ctx` (db, user, params, parsed body) and returns a `Response`. Errors are thrown as `ApiError(status, code, message)` and serialised centrally; unexpected errors are logged server-side and returned as a generic 500 without internals.

Response envelopes:

```json
{ "data": { }, "meta": { } }          // success
{ "error": { "code": "not_found", "message": "…", "details": [] } }  // failure
```

## Data model

18 tables, defined in `server/migrations/001_init.sql` (views in `002_views.sql`):

| Table | Purpose |
| --- | --- |
| `users` | Account, scrypt password hash, role (`student`/`admin`), timestamps. |
| `sessions` | SHA-256 hash of the session token, expiry, revocation. |
| `profiles` | One row per user: country, birth year/age, education level, field, interests, preferences, privacy flags. |
| `organizations` | Canonical organisation records. |
| `opportunities` | The catalogue record: identity, category, location, remote/travel, cost, benefits, deadline, application URL, source URL/org, verification state, `is_sample`, `status`. |
| `requirements` | Structured eligibility rules per opportunity: `kind` (age/country/education/field/financial/other), `mandatory`, `operator`, `value` (JSON), `label`, `ambiguous`, `ambiguity_note`. |
| `evidence` | Verbatim quotes tied to a requirement or field, with the source URL and capture time. |
| `saved_opportunities` | Per-user saves with private notes and personal deadline. |
| `applications` | Tracker rows: status, notes, submitted date, personal deadline. |
| `application_events` | Append-only status history with timestamps. |
| `reports` | User-submitted "this is wrong" reports and resolution state. |
| `notifications` | In-app notifications with read state. |
| `reminder_preferences` | Opt-in reminder settings (in-app only today). |
| `extraction_jobs` | Ingestion attempts: source type, input, extracted draft, status, errors. |
| `verification_history` | Each source check: when, HTTP status, outcome, notes. |
| `audit_log` | Administrative and security-relevant actions. |
| `opportunity_views` | Recently viewed records per user. |
| `_migrations` | Applied migration filenames. |

Indexes cover the query patterns actually used: published + deadline, category, organisation, `is_sample`, FTS joins, per-user saved/applications, session token hash, notification read state. `opportunities_fts` (FTS5) is kept in sync by triggers on insert/update/delete.

Deleting a user cascades to sessions, profile, saves, applications, events, notifications, reminders, views and reports. Extraction jobs and audit entries are retained but de-identified (user reference nulled) — see `routes/auth.ts`.

## Eligibility engine

`server/src/services/eligibility.ts` is a pure function — no database, no network, no model:

```
evaluateEligibility(opportunity, profile) → EligibilityResult
```

1. **Collect requirements.** Structured `requirements` rows plus derived rules from opportunity fields (country list, age range, education, field, location/remote/travel, cost) that are not already covered by an explicit row.
2. **Evaluate each rule** into `satisfied` / `not_satisfied` / `unknown` / `ambiguous` / `preference_conflict`, with a human-readable `detail` and the supporting `evidence`.
3. **Missing data is never a pass.** If a mandatory rule needs a profile field that is absent, it becomes `unknown` and the field is listed in `missingProfileInfo`.
4. **Ambiguity is uncertainty.** A rule flagged `ambiguous` (prose such as "demonstrated financial need") becomes `ambiguous` and is surfaced as a manual check.
5. **Verdict:**
   - no requirements → `insufficient_information`
   - any mandatory `not_satisfied` → `not_eligible`
   - any mandatory `unknown` → `insufficient_information`
   - any mandatory `ambiguous` or a failed preference → `potentially_eligible`
   - otherwise → `eligible`

The result also reports `counts`, `evidenceCoverage`, `deadlinePassed` (informational only — a passed deadline never changes the verdict) and `checkedAt`. The same function is used by the detail page, the explorer cards, recommendations and the dashboard, so a verdict cannot disagree with itself across screens.

Country handling has explicit normalisation (`US`, `USA`, `United States`, aliases) and a wildcard token (`*`, "international", "worldwide") that matches any country. Exclusion lists ("open to all countries except X") are evaluated as exclusions rather than as an allow-list.

## Extraction pipeline

`server/src/services/extract.ts`:

1. **Normalise input** — HTML → text (entities, scripts/styles stripped), or plain text; optional PDF text extraction (`services/pdf.ts`).
2. **Deterministic pass** — JSON-LD first (schema.org `JobPosting`/`Event`/`Scholarship` where present), then regex/heuristic extraction of dates, deadline labels, countries, education levels, fees, documents, URLs. Dates are parsed only when unambiguous; numeric `03/04/2026` is refused rather than guessed. Each field carries `{ value, confidence, evidence: { quote, url } }` when a quote is available, and unknown fields are listed in `missing`, never invented.
3. **Optional AI pass** — only if `AI_OPENAI_API_KEY` is set. The model receives the source text and must return values *with a verbatim quote*. `quoteSupported()` verifies each quote is a real substring of the source (normalised whitespace, minimum length); anything unsupported is discarded. The model never overrides a deterministic value.
4. **Review** — the result is stored as an `extraction_job` with `status = 'pending_review'`. Publishing requires an explicit admin action, a source URL, and runs the same validation/duplicate check as manual creation.

Because step 2 is independent of any external service, the ingestion UI, review flow and manual entry all work with no keys configured.

## Verification

Verification is evidence of an actual check, never a model's confidence:

- `POST /api/opportunities/:id/verify` and the admin "run verification" action call `checkSourceHealth`, which performs a GET with our declared user-agent, records HTTP status and timestamp, and updates `verification_status` (`verified`, `needs_review`, `outdated`, `source_unavailable`) plus a `verification_history` row.
- Passed deadlines are computed from the record, not stored by the check; the UI flags them without altering eligibility.
- Source fetching is SSRF-guarded (`validateUrl` → DNS resolution → private/link-local/metadata rejection → redirect re-validation), size- and time-capped, throttled to one request per host per second, and refuses paths disallowed by the host's `robots.txt`.
- Checks never bypass authentication, paywalls or access controls: anything requiring a session or returning a non-public status is recorded as unavailable.

## Security model

| Area | Implementation |
| --- | --- |
| Password storage | `scrypt` with per-password random salt, constant-time comparison, format `scrypt$N$salt$hash`. |
| Sessions | 32-byte random token in an HttpOnly cookie; only its SHA-256 hash is stored; `SameSite=Lax`; `Secure` in production; 30-day TTL; deletion on logout and account deletion. |
| CSRF | Origin/Referer allow-list on all unsafe methods, plus SameSite cookies. |
| Authorisation | Backend guards on every route; ownership checks for saves, applications, notes and extraction jobs; admin role verified server-side. |
| Input validation | zod schemas for every body/query; explicit length caps; enum/whitelist validation for statuses, categories and sort orders. |
| SQL injection | Every query uses bound parameters. FTS input is tokenised and quoted. |
| XSS | React escapes by default; no `dangerouslySetInnerHTML` anywhere; user-supplied URLs are rendered as links only after `http(s)` validation. |
| SSRF | See verification above; DNS is resolved and every address checked, including redirect targets. |
| Rate limiting | Login (10/10 min), registration (10/15 min), account deletion (5/10 min), extraction (12/10 min, 10/10 min for files), reports (20/hour), admin verification (30/10 min, 10/10 min for the batch run). |
| Uploads | `.txt`/`.pdf` only, type sniffing, 2 MiB cap, parsed in memory, never written to a public path. |
| Errors/logging | Stable error codes with safe messages; stack traces logged server-side only; no passwords, tokens or profile values in logs. |
| Secrets | Environment only; `.env` git-ignored; no secrets shipped to the client. |

## Frontend architecture

- `src/lib/api.ts` — one fetch wrapper: JSON in/out, `credentials: 'same-origin'`, typed helpers, `ApiError` normalisation, and a single place to handle 401s.
- `src/context/AuthContext.tsx` — session bootstrap (`GET /api/auth/me`), login/register/logout, profile refresh.
- `src/context/ToastContext.tsx` — accessible toasts (aria-live, dismissal, auto-expiry).
- `src/components/ui.tsx` — the design system: buttons, inputs, select, badges, cards, dialog, empty/error/loading states, skeleton.
- `src/components/AppShell.tsx` — sidebar + mobile drawer, global search, notification menu, user menu, keyboard-accessible skip link and focus management.
- Pages are route-level: Landing (public), Login/Signup (public), Dashboard, Explore, OpportunityDetail, Saved, Tracker, Deadlines, Profile, Settings, Admin, Import, NotFound.
- Eligibility rendering lives in `EligibilityPanel`, used identically on the detail page and in the dashboard's snapshot, so the explanation never diverges from the engine.

## Testing strategy

- **Pure engine tests** (`eligibility.test.ts`) cover the four verdicts and their precedence, wildcard countries, aliases, exclusions, partial age ranges, ambiguity, evidence propagation and deadline expiry.
- **Extraction tests** cover date formats, ambiguous numeric dates, deadline-labelled dates, open-to-all detection, JSON-LD, unknown-field reporting, quote verification and PDF rejection.
- **Security tests** cover private/reserved IP ranges (IPv4, IPv6, mapped), URL scheme/credential/port rejection, robots.txt evaluation, scrypt behaviour, and cookie serialisation.
- **API tests** exercise the real router against a real temporary SQLite database: registration, login, profile, search/filters, detail, eligibility, saves, tracker transitions, reports, admin authorisation, extraction, publish guard, SSRF rejection and account deletion.
- **Frontend tests** run components against a mocked API module: card content/save action/sample badge, eligibility panel grouping/evidence/deadline flag, and explorer search/filter/sort/empty state.

## Trade-offs and known limits

- **SQLite** limits us to one writer process and no horizontal scaling. The repository layer is small and parameterised, so a PostgreSQL adapter is the natural next step; FTS5 would become `tsvector`.
- **In-process rate limiting and robots cache** reset on restart and do not coordinate across processes. Acceptable for a single-node deployment; a Redis-backed limiter is needed before multi-instance.
- **Verification is shallow by design.** It records reachability and status, not a semantic diff. Content change detection needs scheduled jobs and snapshot storage.
- **No email provider** is wired in; reminders are in-app and email flows (verification, reset) are documented as future work rather than half-implemented.
- **Extraction is heuristic.** Deterministic rules favour precision over recall: it is expected to leave fields unknown, which is the intended behaviour.
