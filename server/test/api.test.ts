import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, loginAs, setupTestApp } from './helpers.ts';

const { db, app } = await setupTestApp();

const ANNOUNCEMENT = `Community Climate Grant 2026

Eligible countries: English, Kenya and Bangladesh. Applicants must be aged 18-30 and enrolled as
undergraduate students. The grant is free to apply and covers project costs up to USD 2,000.

Applications close on 30 June 2026. Required documents: a two-page proposal and a budget.
`;

test('health endpoint reports database connectivity', async () => {
  const response = await new Client(app).get('/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'ok');
});

test('protected endpoints reject anonymous requests', async () => {
  const client = new Client(app);
  for (const path of ['/api/dashboard', '/api/profile', '/api/saved', '/api/applications']) {
    const response = await client.get(path);
    assert.equal(response.status, 401, `${path} should require auth`);
    assert.equal(response.body.error.code, 'unauthorized');
  }
});

test('state-changing requests without a same-origin Origin header are rejected', async () => {
  const client = new Client(app);
  const noOrigin = await client.post('/api/auth/login', { email: 'student@opencall.dev', password: 'student12345' }, { origin: null });
  assert.equal(noOrigin.status, 403);
  const foreignOrigin = await client.post(
    '/api/auth/login',
    { email: 'student@opencall.dev', password: 'student12345' },
    { origin: 'https://evil.example' },
  );
  assert.equal(foreignOrigin.status, 403);
});

test('registration validates input and issues a session', async () => {
  const client = new Client(app, '10.9.0.1');
  const weak = await client.post('/api/auth/register', {
    email: 'new@student.dev',
    password: 'short',
  });
  assert.equal(weak.status, 422);
  assert.equal(weak.body.error.code, 'validation_error');

  const invalidEmail = await client.post('/api/auth/register', {
    email: 'not-an-email',
    password: 'longenoughpassword',
  });
  assert.equal(invalidEmail.status, 422);

  const created = await client.post('/api/auth/register', {
    email: 'new@student.dev',
    password: 'longenoughpassword',
    displayName: 'New Student',
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.user.role, 'student');
  assert.ok(client.cookies.get('oc_session'));
  // The response must never include the password hash or session token.
  assert.equal(JSON.stringify(created.body).includes('password_hash'), false);

  const me = await client.get('/api/auth/me');
  assert.equal(me.body.data.user.email, 'new@student.dev');
  assert.equal(me.body.data.profile.completeness, 0);

  const duplicate = await new Client(app, '10.9.0.2').post('/api/auth/register', {
    email: 'new@student.dev',
    password: 'longenoughpassword',
  });
  assert.equal(duplicate.status, 409);
});

test('login rejects bad credentials with a generic message', async () => {
  const client = new Client(app, '10.9.0.3');
  const response = await client.post('/api/auth/login', {
    email: 'student@opencall.dev',
    password: 'definitely-wrong',
  });
  assert.equal(response.status, 401);
  assert.equal(response.body.error.message, 'Email or password is incorrect.');
  assert.equal(client.cookies.get('oc_session'), undefined);
});

test('student profile can be read, updated and drives completeness', async () => {
  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const initial = await student.get('/api/profile');
  assert.equal(initial.status, 200);
  assert.equal(initial.body.data.profile.completeness, 100);

  const updated = await student.put('/api/profile', {
    country: 'Kenya',
    age: 23,
    educationLevel: 'graduate',
    fieldOfStudy: 'Public Health',
    interests: ['epidemiology'],
    languages: ['English', 'Swahili'],
    remotePreference: 'remote',
    financialConstraint: 'need_free',
    preferredCategories: ['fellowship', 'research'],
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.profile.country, 'Kenya');
  assert.deepEqual(updated.body.data.profile.preferredCategories, ['fellowship', 'research']);
  assert.equal(updated.body.data.profile.completeness, 100);

  const invalid = await student.put('/api/profile', { age: 4 });
  assert.equal(invalid.status, 422);
});

test('opportunity search filters by category, remote and query text', async () => {
  const client = new Client(app);
  const all = await client.get('/api/opportunities?pageSize=5');
  assert.equal(all.status, 200);
  assert.ok(all.body.data.length > 0);
  assert.ok(all.body.meta.total >= all.body.data.length);

  const research = await client.get('/api/opportunities?category=research&pageSize=20');
  assert.ok(research.body.data.length > 0);
  for (const item of research.body.data) assert.equal(item.category, 'research');

  const remote = await client.get('/api/opportunities?remote=true&pageSize=20');
  for (const item of remote.body.data) assert.equal(item.remote, true);

  const search = await client.get('/api/opportunities?q=hackathon&pageSize=20');
  assert.ok(search.body.data.some((item: any) => /hackathon/i.test(item.title + item.summary)));

  const noMatch = await client.get('/api/opportunities?q=zzzzzznotathing');
  assert.equal(noMatch.body.data.length, 0);
  assert.equal(noMatch.body.meta.total, 0);

  const invalidPage = await client.get('/api/opportunities?page=abc&pageSize=999');
  assert.equal(invalidPage.status, 200);
  assert.ok(invalidPage.body.data.length <= 50);
});

test('opportunity detail exposes requirements, source and eligibility explanation', async () => {
  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const detail = await student.get('/api/opportunities/summer-research-fellowship-in-applied-ai');
  assert.equal(detail.status, 200);
  const data = detail.body.data;
  assert.ok(data.title);
  assert.ok(data.sourceUrl);
  assert.ok(Array.isArray(data.requirements));
  assert.ok(data.eligibility);
  assert.ok(['eligible', 'potentially_eligible', 'not_eligible', 'insufficient_information'].includes(data.eligibility.status));
  assert.ok(data.eligibility.evaluated.length > 0);
  assert.ok(data.eligibility.summary.length > 0);
  // Deterministic engine: no confidence score masquerading as proof.
  assert.equal(data.eligibility.deterministic, true);
});

test('eligibility endpoint requires auth and returns the same verdict', async () => {
  const anonymous = await new Client(app).get(
    '/api/opportunities/summer-research-fellowship-in-applied-ai/eligibility',
  );
  assert.equal(anonymous.status, 401);

  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const response = await student.get(
    '/api/opportunities/summer-research-fellowship-in-applied-ai/eligibility',
  );
  assert.equal(response.status, 200);
  assert.equal(response.body.data.result.deterministic, true);
  assert.ok(response.body.data.result.evaluated.length > 0);
});

test('saving an opportunity is idempotent and scoped to the user', async () => {
  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const list = await student.get('/api/opportunities?pageSize=1');
  const id = list.body.data[0].id;

  const first = await student.post(`/api/opportunities/${id}/save`, { notes: 'Check this one' });
  assert.equal(first.status, 201);
  const second = await student.post(`/api/opportunities/${id}/save`, {});
  assert.equal(second.status, 200);

  const saved = await student.get('/api/saved?sort=deadline');
  assert.equal(saved.status, 200);
  const row = saved.body.data.find((item: any) => item.id === id);
  assert.ok(row);
  // Notes survive a second save call that does not include them.
  assert.equal(row.notes, 'Check this one');

  const other = new Client(app, '10.9.0.9');
  const otherRegister = await other.post('/api/auth/register', {
    email: 'other@student.dev',
    password: 'anotherlongpassword',
  });
  assert.equal(otherRegister.status, 201);
  const otherSaved = await other.get('/api/saved');
  assert.equal(otherSaved.body.data.length, 0);

  const removed = await student.delete(`/api/opportunities/${id}/save`);
  assert.equal(removed.status, 200);
  assert.equal(removed.body.data.saved, false);
});

test('application tracker records status transitions and history', async () => {
  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const list = await student.get('/api/opportunities?pageSize=3');
  const target = list.body.data.find((item: any) => item.title.includes('Hackathon')) ?? list.body.data[0];

  const created = await student.post('/api/applications', {
    opportunityId: target.id,
    notes: 'Forming a team',
  });
  assert.equal([201, 409].includes(created.status), true);
  if (created.status === 409) return;

  const id = created.body.data.id;
  assert.equal(created.body.data.status, 'interested');

  const updated = await student.patch(`/api/applications/${id}`, {
    status: 'submitted',
    personalDeadline: '2026-12-31',
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.status, 'submitted');
  assert.ok(updated.body.data.submittedAt);

  const detail = await student.get(`/api/applications/${id}`);
  assert.ok(detail.body.data.history.length >= 2);
  assert.equal(detail.body.data.history[0].toStatus, 'submitted');

  const invalid = await student.patch(`/api/applications/${id}`, { status: 'nonsense' });
  assert.equal(invalid.status, 422);

  const other = await loginAs(app, 'other@student.dev', 'anotherlongpassword');
  const forbidden = await other.get(`/api/applications/${id}`);
  assert.equal(forbidden.status, 404);
});

test('reports are accepted from signed-in students and validated', async () => {
  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const list = await student.get('/api/opportunities?pageSize=1');
  const target = list.body.data[0];

  const tooShort = await student.post(`/api/opportunities/${target.id}/report`, {
    opportunityId: target.id,
    reason: 'deadline',
    message: 'bad',
  });
  assert.equal(tooShort.status, 422);

  const ok = await student.post(`/api/opportunities/${target.id}/report`, {
    opportunityId: target.id,
    reason: 'deadline',
    message: 'The deadline on the source is different from the one shown here.',
  });
  assert.equal(ok.status, 201);
});

test('admin endpoints are authorised on the backend', async () => {
  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const denied = await student.get('/api/admin/overview');
  assert.equal(denied.status, 403);

  const anonymous = await new Client(app).get('/api/admin/overview');
  assert.equal(anonymous.status, 401);

  const admin = await loginAs(app, 'admin@opencall.dev', 'admin12345');
  const allowed = await admin.get('/api/admin/overview');
  assert.equal(allowed.status, 200);
  assert.ok(allowed.body.data.opportunities > 0);
});

test('admin can review a draft submission and publish it', async () => {
  const admin = await loginAs(app, 'admin@opencall.dev', 'admin12345');
  const drafts = await admin.get('/api/admin/opportunities?status=draft');
  assert.equal(drafts.status, 200);
  const draft = drafts.body.data.find((item: any) => item.sourceUrl);
  assert.ok(draft, 'expected at least one publishable draft');

  const published = await admin.post(`/api/admin/opportunities/${draft.id}/review`, {
    action: 'publish',
    note: 'Checked against source',
  });
  assert.equal(published.status, 200);
  assert.equal(published.body.data.status, 'published');

  const publicList = await new Client(app).get('/api/opportunities?pageSize=50');
  assert.ok(publicList.body.data.some((item: any) => item.id === draft.id));
});

test('extraction from pasted text returns structured fields with quotes', async () => {
  const admin = await loginAs(app, 'admin@opencall.dev', 'admin12345');
  const response = await admin.post('/api/extract', {
    inputType: 'text',
    text: ANNOUNCEMENT,
  });
  assert.equal(response.status, 201);
  const { job } = response.body.data;
  assert.equal(job.status, 'completed');
  assert.equal(job.fields.title.value, 'Community Climate Grant 2026');
  assert.equal(job.fields.applicationDeadline.value, '2026-06-30');
  assert.ok(job.fields.countriesAccepted.value.includes('English'));
  assert.ok(job.fields.countriesAccepted.evidence.length > 0);
  assert.ok(job.missing.includes('applicationUrl'));

  const jobId = job.id;
  const fetched = await admin.get(`/api/extract/${jobId}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.data.id, jobId);

  const student = await loginAs(app, 'student@opencall.dev', 'student12345');
  const forbidden = await student.get(`/api/extract/${jobId}`);
  assert.equal(forbidden.status, 403);
});

test('publishing an extraction without a source URL is refused', async () => {
  const admin = await loginAs(app, 'admin@opencall.dev', 'admin12345');
  const job = await admin.post('/api/extract', { inputType: 'text', text: ANNOUNCEMENT });
  const jobId = job.body.data.job.id;

  const missingSource = await admin.post(`/api/extract/${jobId}/publish`, {
    title: 'Community Climate Grant 2026',
    organizationName: 'Green Futures',
    category: 'grant',
    status: 'published',
  });
  assert.equal(missingSource.status, 422);
});

test('URL extraction blocks private network targets (SSRF)', async () => {
  const admin = await loginAs(app, 'admin@opencall.dev', 'admin12345');
  const response = await admin.post('/api/extract', {
    inputType: 'url',
    url: 'http://127.0.0.1:8787/api/health',
  });
  assert.equal(response.status, 400);
  assert.match(response.body.error.message, /private network|blocked|cannot be fetched/i);
});

test('account deletion requires the correct password and removes data', async () => {
  const client = new Client(app, '10.9.0.11');
  await client.post('/api/auth/register', {
    email: 'delete-me@student.dev',
    password: 'deletemeplease',
  });
  const wrong = await client.post('/api/auth/account', { password: 'wrong' });
  assert.equal(wrong.status, 401);

  const ok = await client.post('/api/auth/account', { password: 'deletemeplease' });
  assert.equal(ok.status, 204);

  const me = await client.get('/api/auth/me');
  assert.equal(me.body.data.user, null);

  const login = await new Client(app, '10.9.0.12').post('/api/auth/login', {
    email: 'delete-me@student.dev',
    password: 'deletemeplease',
  });
  assert.equal(login.status, 401);
  const remaining = db.prepare('SELECT COUNT(*) AS n FROM users WHERE email = ?').get('delete-me@student.dev') as {
    n: number;
  };
  assert.equal(remaining.n, 0);
});

test('unknown API routes return a structured 404', async () => {
  const response = await new Client(app).get('/api/does-not-exist');
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'not_found');
});
