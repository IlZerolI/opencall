# Contributing to OPENCALL

Thanks for taking the time to improve a tool students rely on. This guide is short on ceremony and specific about the things that matter here: correctness of eligibility claims, traceability of data, and keeping the project runnable for one person on a laptop.

## Getting set up

```bash
npm install
cp .env.example .env      # optional in development
npm run db:migrate
npm run db:seed
npm run dev               # API :8787, web :5173
```

Requirements: Node ≥ 22.6 (Node 24 recommended). No Docker, database server or API key is required.

Before opening a pull request:

```bash
npm run typecheck
npm run test:all
npm run build
```

All three must pass. If a test fails, fix the cause — do not relax the assertion, skip the test or silence the type error. If you believe a test encodes the wrong expectation, explain why in the pull request and change it deliberately, with reasoning.

## Project layout

```
server/src
  app.ts            route table, guards, error handling
  routes/           HTTP handlers (thin; validation + service calls)
  services/         eligibility, opportunities, extraction, verification, recommendations
  lib/              http helpers, crypto, zod schemas, utils
  migrations/       forward-only SQL
  seed.ts           demo accounts + clearly labelled sample records
web/src
  pages/            route-level screens
  components/       AppShell, UI kit, OpportunityCard, EligibilityPanel, forms
  context/          Auth, Toast
  lib/              api client, formatting helpers
docs/               API reference, screenshots
```

## Rules that are not negotiable

1. **Never invent data.** No fabricated opportunities, deadlines, amounts, eligibility rules or application URLs in code, seeds, tests or documentation. Unknown is represented as `null`/absent and surfaced as unknown.
2. **Sample data stays labelled.** Anything seeded for demonstration must have `is_sample = 1`, a description that says it is a sample, and `verification_status = 'needs_review'`. It must never be presented as live.
3. **Missing information never counts as satisfied.** If you touch the eligibility engine, preserve the precedence rules and add a test for the case you changed.
4. **Eligibility stays deterministic.** AI may help extract or interpret source text, but a verdict must never depend on a model score or a model's opinion. Any AI-provided value needs a verbatim quote that is verified against the source, or it is dropped.
5. **Verification means an actual check.** Do not label a record verified because it was generated, imported or looked plausible.
6. **Authorisation is enforced on the server.** Hiding a button is not access control.
7. **No new dependency without a reason.** Prefer the standard library and what the project already uses. The server intentionally has a single runtime dependency (`zod`).

## Making changes

### Backend

- Add or change a route in `server/src/routes/*.ts`, with a zod schema for its body/query and an explicit `guard`.
- Put business logic in `server/src/services`, not in handlers, so it can be tested without HTTP.
- New tables or columns: add `server/migrations/00N_name.sql` (forward-only, transactional) and run `npm run db:migrate`. Never edit an applied migration.
- Use bound parameters for every query; build dynamic `WHERE` clauses only from whitelisted fragments.
- Do not log request bodies, credentials, tokens or profile values.

### Frontend

- Reuse `src/components/ui.tsx` primitives rather than adding ad-hoc styles; keep to the existing colour/spacing tokens.
- Every interactive control needs an accessible name, keyboard operation and a visible focus state. Dialogs must trap focus and close on `Escape`.
- Use `src/lib/api.ts` for all requests. Surface failures as a toast or an inline error state — never fail silently.
- New screens must handle loading, empty and error states.

### Eligibility changes

`server/src/services/eligibility.ts` is a pure function. When you add a rule kind or change precedence:

1. Cover all four verdicts and the missing-data path in `server/test/eligibility.test.ts`.
2. Keep `detail` strings user-facing and specific ("Your age (20) is outside the required range (13–19)", not "rule failed").
3. Preserve `evidence` on the evaluation so the UI can link to the source.

### Extraction changes

Add a focused test to `server/test/extract.test.ts`. Extraction should prefer leaving a field unknown over guessing; if a heuristic gets more aggressive, document the false-positive risk in the pull request.

## Tests

- Backend: `npm test` — `node:test`, real SQLite in a temp file, real router, no network.
- Frontend: `npm run test:web` — Vitest + Testing Library, API mocked at the module boundary.
- Both: `npm run test:all`.

Please include tests with behaviour changes, and mention in the pull request what you actually ran.

## Commit and pull request style

- Explain *why* in the commit subject; keep it to one imperative sentence.
- One logical change per pull request. Refactors and features in separate pull requests.
- In the pull request description: what changed, why, how you verified it, and anything you could not verify.
- Screenshots are welcome for UI changes and should come from the running app.

## Reporting security issues

Please do not open a public issue for a vulnerability. Open a private security advisory on the repository (or contact the maintainers directly) with reproduction steps and impact. We will acknowledge and coordinate a fix before disclosure.

## Reporting data problems

If an opportunity record is wrong or the source has changed, use **Report an issue** on the opportunity page — that routes to the moderation queue. Do not edit seeded sample records to look real.
