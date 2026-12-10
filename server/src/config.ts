import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** Repository root (this file lives in server/src). */
export const ROOT_DIR = path.resolve(import.meta.dirname, '..', '..');

let envLoaded = false;

/** Minimal .env loader — avoids a dependency and keeps secrets out of code. */
export function loadEnv(file = path.join(ROOT_DIR, '.env')): void {
  if (envLoaded) return;
  envLoaded = true;
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length > 1) ||
      (value.startsWith("'") && value.endsWith("'") && value.length > 1)
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv();

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function int(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

const isProd = (process.env.NODE_ENV ?? 'development') === 'production';

/**
 * In development we derive a stable local secret so sessions survive restarts.
 * In production a real SESSION_SECRET is mandatory and startup fails without it.
 */
function resolveSessionSecret(): string {
  const provided = process.env.SESSION_SECRET;
  if (provided && provided.length >= 16) return provided;
  if (isProd) {
    throw new Error('SESSION_SECRET must be set (>= 16 chars) when NODE_ENV=production');
  }
  const seed = `${ROOT_DIR}|opencall-dev-secret`;
  const derived = crypto.createHash('sha256').update(seed).digest('hex');
  console.warn(
    '[opencall] SESSION_SECRET not set — using a derived development secret. Set it in .env before deploying.',
  );
  return derived;
}

export const config = {
  isProd,
  // Deliberately not reading the generic PORT variable: hosting sandboxes often
  // set it for their own purposes and OPENCALL's port must stay predictable.
  port: int(process.env.OPENCALL_PORT, 8787),
  host: process.env.HOST || '127.0.0.1',
  appOrigin: (process.env.APP_ORIGIN || '').replace(/\/$/, ''),
  databasePath: path.resolve(ROOT_DIR, process.env.DATABASE_PATH || 'data/opencall.db'),
  sessionSecret: resolveSessionSecret(),
  sessionTtlDays: 30,
  seedDemoData: bool(process.env.SEED_DEMO_DATA, true),
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@opencall.dev').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'admin12345',
  demoStudentEmail: (process.env.DEMO_STUDENT_EMAIL || 'student@opencall.dev').toLowerCase(),
  demoStudentPassword: process.env.DEMO_STUDENT_PASSWORD || 'student12345',
  ai: {
    apiKey: process.env.AI_OPENAI_API_KEY || '',
    baseUrl: (process.env.AI_OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: process.env.AI_MODEL || 'gpt-4o-mini',
  },
  fetch: {
    timeoutMs: int(process.env.FETCH_TIMEOUT_MS, 8000),
    maxBytes: int(process.env.FETCH_MAX_BYTES, 2 * 1024 * 1024),
    maxRedirects: int(process.env.FETCH_MAX_REDIRECTS, 3),
    userAgent:
      process.env.FETCH_USER_AGENT ||
      'OPENCALLBot/1.0 (+source verification; contact: admin@opencall.dev)',
  },
  webDist: path.join(ROOT_DIR, 'web', 'dist'),
};

export const nowIso = (): string => new Date().toISOString();
