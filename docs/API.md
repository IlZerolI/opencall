# API reference

Base URL: `/api` on the same origin as the web app (development: `http://127.0.0.1:8787`, proxied by Vite at `http://127.0.0.1:5173`).

## Conventions

- **Content type:** `application/json` for all bodies.
- **Success:** `{ "data": … }`, or `{ "data": [...], "meta": { … } }` for lists.
- **Error:** `{ "error": { "code": "…", "message": "…", "details"?: … } }` with a matching HTTP status.
- **Auth:** a session cookie (`oc_session`, HttpOnly, SameSite=Lax). Send `credentials: 'same-origin'` (the web client does).
- **CSRF:** `POST`, `PUT`, `PATCH`, `DELETE` require an `Origin` (or `Referer`) header matching the configured app origin. Requests from `curl` must set it explicitly.
- **Rate limiting:** exceeded limits return `429 rate_limited` with a human-readable retry hint.

Common error codes: `unauthorized`, `forbidden`, `not_found`, `validation_error`, `rate_limited`, `conflict`, `unsupported_media_type`, `payload_too_large`, `internal_error`.

### Typical request

```bash
curl -s http://127.0.0.1:8787/api/auth/login \
  -H 'content-type: application/json' \
  -H 'origin: http://127.0.0.1:8787' \
  -c cookies.txt \
  -d '{"email":"student@opencall.dev","password":"student12345"}'
```

## Authentication

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | public | Create an account. Body: `email`, `password` (min 10), `displayName?`. Rate limited. |
| POST | `/auth/login` | public | Sign in; sets the session cookie. Rate limited. |
| POST | `/auth/logout` | public | Revoke the current session and clear the cookie. |
| GET | `/auth/me` | optional | Current user, profile and unread notification count, or `null`. |
| PATCH | `/auth/me` | auth | Update display name and session-scoped preferences. |
| POST | `/auth/account` | auth | Delete the account and all associated personal data. Body: `password`. Rate limited. |

## Profile

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/profile` | auth | Full profile with a computed `completeness` and missing-field list. |
| PUT | `/profile` | auth | Replace profile fields. Unknown keys are rejected. |
| GET | `/profile/recommendations` | auth | Ranked recommendations with per-item reasons. |

Profile fields include `country`, `birthYear`/`age`, `educationLevel`, `fieldOfStudy`, `interests`, `preferredCategories`, `remotePreference` (`remote`/`in_person`/`either`), `languages`, `willingToTravel`, `financialConstraint` (`need_free`/`partial`/`none`), and `useForMatching`. Only `useForMatching` data is used by matching; profiles are never exposed to other users.

## Opportunities

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/opportunities` | optional | Search/filter with pagination. |
| GET | `/opportunities/:idOrSlug` | optional | Full record: requirements, evidence, source, verification, eligibility (when signed in). |
| GET | `/opportunities/:idOrSlug/eligibility` | auth | Eligibility verdict for the signed-in student. |
| POST | `/opportunities/:idOrSlug/save` | auth | Save (idempotent). |
| DELETE | `/opportunities/:idOrSlug/save` | auth | Unsave (idempotent). |
| POST | `/opportunities/:idOrSlug/report` | auth | Report incorrect information. Body: `reason`, `details?`. Rate limited. |
| POST | `/opportunities` | auth | Create a record. Students create drafts; admins may publish. |
| PATCH | `/opportunities/:id` | auth | Edit a record the caller owns, or any record as admin. |
| POST | `/opportunities/:id/verify` | admin | Run a live source health check and record the outcome. |

### List query parameters

| Parameter | Type | Notes |
| --- | --- | --- |
| `q` | string | Full-text search (title, summary, organisation, tags). |
| `category` | repeatable | `scholarship`, `internship`, `hackathon`, `competition`, `research`, `grant`, `student_programme`, `fellowship`, `education`, `other`. |
| `country` | string | Country of residence; includes records open internationally. |
| `remote` | boolean | Remote participation. |
| `education` | string | Minimum/compatible education level. |
| `cost` | string | `free` or `paid` participation. |
| `paid` | boolean | Stipend/paid opportunity. |
| `deadlineFrom`, `deadlineTo` | ISO date | Deadline window. |
| `closingSoon` | boolean | Closing within 30 days. |
| `organization` | string | Organisation name. |
| `verification` | string | `verified`, `needs_review`, `outdated`, `source_unavailable`. |
| `eligibility` | string | Filter by the caller's verdict. Requires a profile. |
| `includeSamples` | boolean | Defaults to `true`; set `false` to exclude sample records. |
| `sort` | string | `deadline_asc` (default), `deadline_desc`, `newest`, `title`. |
| `page`, `pageSize` | number | `pageSize` max 50, default 12. |

List `meta`: `{ total, page, pageSize, totalPages, sort }`.

## Saved opportunities

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/saved` | auth | Saved list with notes, personal deadlines and eligibility. |
| PATCH | `/saved/:id` | auth | Update `notes` / personal `deadline`. |
| DELETE | `/saved/:id` | auth | Remove from saved (by saved-row id). |

## Applications

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/applications` | auth | Tracker rows with status history. |
| GET | `/applications/:id` | auth | One application with its event history. |
| POST | `/applications` | auth | Start tracking an opportunity. Body: `opportunityId`, `status?`, `notes?`, `deadline?`. |
| PATCH | `/applications/:id` | auth | Update `status`, `notes`, `submittedAt`, `deadline`. Status changes append history. |
| DELETE | `/applications/:id` | auth | Remove the tracker row. |

Statuses: `interested`, `preparing`, `ready`, `submitted`, `accepted`, `rejected`, `withdrawn`. OPENCALL never submits an application; `submittedAt` is user-recorded.

## Dashboard, deadlines, notifications

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/dashboard` | auth | Aggregated stats, recommendations, recent additions, deadlines, saved items, pipeline counts, recently viewed. All values are computed from stored data. |
| GET | `/notifications` | auth | In-app notifications. |
| POST | `/notifications/read-all` | auth | Mark all read. |
| PATCH | `/notifications/:id/read` | auth | Mark one read. |
| DELETE | `/notifications/:id` | auth | Dismiss one. |
| GET | `/reminders` | auth | Reminder preferences. |
| PUT | `/reminders` | auth | Update reminder preferences (opt-in). |

## Extraction and ingestion

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/extract` | auth | Extract from pasted text or a URL. Body: `text?`, `url?`, `title?`. Rate limited. |
| POST | `/extract/file` | auth | Extract from an uploaded `.txt`/`.pdf` (multipart or raw body). Rate limited, size/type checked. |
| GET | `/extract` | auth | The caller's extraction jobs (admins see all). |
| GET | `/extract/:id` | auth | One job with its extracted draft and per-field sources. |
| POST | `/extract/:id/publish` | auth | Publish a reviewed draft (requires a source URL; duplicate-checked). |
| DELETE | `/extract/:id` | auth | Discard a job. |

Extracted values that cannot be supported by a verbatim source quote are omitted; `missing` lists the fields that stayed unknown.

## Administration

All routes require `role = admin`, enforced server-side.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/admin/overview` | Counts, pending reviews, open reports, recent activity. |
| GET | `/admin/opportunities` | Review queue with filters. |
| GET | `/admin/opportunities/:id` | Full record for review. |
| POST | `/admin/opportunities/:id/review` | Approve/publish, reject, or request changes. Body: `action`, `note?`. |
| GET | `/admin/reports` | User reports. |
| POST | `/admin/reports/:id/resolve` | Resolve/dismiss a report. |
| GET | `/admin/extractions` | Ingestion jobs and failures. |
| GET | `/admin/organizations` | Organisation list. |
| GET | `/admin/sources` | Source health history. |
| POST | `/admin/run-verification` | Re-check sources in bulk (rate limited). |
| GET | `/admin/audit` | Audit log. |

## Meta

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/health` | public | Status, database connectivity, whether AI assist is configured. |
| GET | `/meta` | optional | Filter vocabularies, category counts, organisations, countries. |
| GET | `/meta/public` | public | Landing-page statistics (published counts only). |

## Example: eligibility result

```json
{
  "data": {
    "opportunityId": "…",
    "status": "potentially_eligible",
    "headline": "Potentially eligible",
    "summary": "No requirement clearly rules you out, but 1 requirement is ambiguous or written in prose, so you must confirm on the source.",
    "deterministic": true,
    "evaluated": [
      {
        "id": "req-financial",
        "kind": "financial",
        "label": "Demonstrated financial need",
        "mandatory": true,
        "status": "ambiguous",
        "detail": "The source does not explain what 'demonstrated financial need' requires.",
        "evidence": { "quote": "…", "url": "https://…" }
      }
    ],
    "missingProfileInfo": [],
    "counts": { "total": 5, "satisfied": 4, "notSatisfied": 0, "unknown": 0 },
    "deadlinePassed": false,
    "evidenceCoverage": "high",
    "checkedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

Verdict precedence: any failed mandatory rule ⇒ `not_eligible`; missing mandatory data ⇒ `insufficient_information`; ambiguity or a failed preference ⇒ `potentially_eligible`; no recorded requirements ⇒ `insufficient_information`; otherwise `eligible`.
