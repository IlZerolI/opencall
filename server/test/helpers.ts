import { createApp } from '../src/app.ts';
import { createTestDb, type Db } from '../src/db.ts';
import { seedIfEmpty } from '../src/seed.ts';
import { resetRateLimits } from '../src/lib/http.ts';

let ipCounter = 0;

export const BASE = 'http://127.0.0.1:8787';

export async function setupTestApp(): Promise<{
  db: Db;
  app: ReturnType<typeof createApp>;
}> {
  resetRateLimits();
  const db = createTestDb();
  await seedIfEmpty(db);
  const app = createApp(db);
  return { db, app };
}

export interface TestResponse {
  status: number;
  body: any;
  headers: Headers;
}

export class Client {
  cookies = new Map<string, string>();
  ip: string;
  app: ReturnType<typeof createApp>;

  constructor(app: ReturnType<typeof createApp>, ip?: string) {
    this.app = app;
    this.ip = ip ?? `10.0.0.${++ipCounter}`;
  }

  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
  }

  async request(
    method: string,
    path: string,
    options: { body?: unknown; origin?: string | null; headers?: Record<string, string> } = {},
  ): Promise<TestResponse> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    const origin = options.origin === undefined ? BASE : options.origin;
    if (origin !== null && method !== 'GET') headers.origin = origin;
    const cookie = this.cookieHeader();
    if (cookie) headers.cookie = cookie;
    let body: string | undefined;
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    const response = await this.app(new Request(`${BASE}${path}`, { method, headers, body }), this.ip);
    for (const raw of response.headers.getSetCookie()) {
      const [pair] = raw.split(';');
      const index = pair!.indexOf('=');
      const name = pair!.slice(0, index);
      const value = pair!.slice(index + 1);
      if (value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await response.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: response.status, body: parsed, headers: response.headers };
  }

  get(path: string, options?: { origin?: string | null }) {
    return this.request('GET', path, options);
  }
  post(path: string, body?: unknown, options?: { origin?: string | null }) {
    return this.request('POST', path, { body, ...options });
  }
  put(path: string, body?: unknown) {
    return this.request('PUT', path, { body });
  }
  patch(path: string, body?: unknown) {
    return this.request('PATCH', path, { body });
  }
  delete(path: string) {
    return this.request('DELETE', path);
  }
}

export async function loginAs(
  app: ReturnType<typeof createApp>,
  email: string,
  password: string,
): Promise<Client> {
  const client = new Client(app);
  const response = await client.post('/api/auth/login', { email, password });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${email}: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return client;
}
