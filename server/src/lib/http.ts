import type { z, ZodTypeAny } from 'zod';
import type { Db } from '../db.ts';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  role: 'student' | 'admin';
}

export interface Ctx {
  req: Request;
  url: URL;
  params: Record<string, string>;
  db: Db;
  user: AuthUser | null;
  cookies: Record<string, string>;
  ip: string;
  /** Collects Set-Cookie headers for the final response. */
  setCookies: string[];
  setCookie: (serialized: string) => void;
}

export type Handler = (ctx: Ctx) => Promise<Response> | Response;

export type Guard = 'none' | 'optional' | 'auth' | 'admin';

export interface Route {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  handler: Handler;
  guard?: Guard;
  rateLimit?: { scope: string; limit: number; windowMs: number };
}

export function route(
  method: Route['method'],
  path: string,
  handler: Handler,
  options: { guard?: Guard; rateLimit?: Route['rateLimit'] } = {},
): Route {
  return { method, path, handler, guard: options.guard ?? 'none', rateLimit: options.rateLimit };
}

/** Typed application error. Message is safe to show to clients. */
export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message: string, details?: unknown): ApiError {
    return new ApiError(400, 'bad_request', message, details);
  }
  static unauthorized(message = 'You need to sign in to do that.'): ApiError {
    return new ApiError(401, 'unauthorized', message);
  }
  static forbidden(message = 'You do not have access to this resource.'): ApiError {
    return new ApiError(403, 'forbidden', message);
  }
  static notFound(message = 'Not found.'): ApiError {
    return new ApiError(404, 'not_found', message);
  }
  static conflict(message: string): ApiError {
    return new ApiError(409, 'conflict', message);
  }
  static unprocessable(message: string): ApiError {
    return new ApiError(422, 'unprocessable', message);
  }
  static tooMany(message = 'Too many requests. Please slow down.'): ApiError {
    return new ApiError(429, 'rate_limited', message);
  }
  static validation(message: string, details?: unknown): ApiError {
    return new ApiError(422, 'validation_error', message, details);
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

export function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function json(data: unknown, status = 200): Response {
  return jsonResponse({ data }, { status });
}

export function jsonList(
  data: unknown[],
  meta: Record<string, unknown>,
  status = 200,
): Response {
  return jsonResponse({ data, meta }, { status });
}

export function noContent(): Response {
  const headers = new Headers(SECURITY_HEADERS);
  return new Response(null, { status: 204, headers });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return jsonResponse(
      { error: { code: err.code, message: err.message, details: err.details ?? null } },
      { status: err.status },
    );
  }
  // Unexpected errors must not leak internals to the client.
  console.error('[opencall] unhandled error:', err);
  return jsonResponse(
    { error: { code: 'internal_error', message: 'Something went wrong on our side.' } },
    { status: 500 },
  );
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function serializeCookie(
  name: string,
  value: string,
  options: { maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: 'Lax' | 'Strict' } = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/'];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`);
  return parts.join('; ');
}

/** Read and validate a JSON body against a zod schema. */
export async function readJson<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw ApiError.badRequest('Expected an application/json request body.');
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw ApiError.badRequest('Request body is not valid JSON.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw ApiError.validation(
      'Some fields need attention.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

// ── Rate limiting (in-process token window) ──────────────────
interface Bucket {
  count: number;
  resetAt: number;
}
const buckets = new Map<string, Bucket>();

export function checkRateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    const seconds = Math.ceil((bucket.resetAt - now) / 1000);
    throw new ApiError(429, 'rate_limited', `Too many attempts. Try again in ${seconds}s.`);
  }
}

export function resetRateLimits(): void {
  buckets.clear();
}

/**
 * CSRF defence: state-changing requests must come from our own origin.
 * Combined with SameSite=Lax session cookies this blocks cross-site writes.
 */
export function assertSameOrigin(ctx: Ctx): void {
  if (ctx.req.method === 'GET' || ctx.req.method === 'HEAD') return;
  const origin = ctx.req.headers.get('origin');
  if (!origin) {
    throw ApiError.forbidden('Missing Origin header on a state-changing request.');
  }
  const allowed = new Set<string>([ctx.url.origin]);
  const configured = process.env.APP_ORIGIN?.replace(/\/$/, '');
  if (configured) allowed.add(configured);
  if (allowed.has(origin)) return;

  // Local development runs the Vite server on another loopback port and
  // proxies /api, so the Origin is a loopback origin, not the API origin.
  if (process.env.NODE_ENV !== 'production') {
    try {
      const parsed = new URL(origin);
      const loopback = (host: string) =>
        host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
      if (loopback(parsed.hostname) && loopback(ctx.url.hostname)) return;
    } catch {
      /* fall through to rejection */
    }
  }
  throw ApiError.forbidden('Cross-origin requests are not allowed.');
}

export function clientIp(req: Request, fallback: string): string {
  // Only trust forwarding headers when explicitly configured behind a proxy.
  if (process.env.TRUST_PROXY === 'true') {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0]!.trim();
  }
  return fallback;
}
