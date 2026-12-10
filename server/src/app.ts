import type { Db } from './db.ts';
import {
  ApiError,
  assertSameOrigin,
  checkRateLimit,
  clientIp,
  errorResponse,
  jsonResponse,
  parseCookies,
  type Ctx,
  type Route,
} from './lib/http.ts';
import { getSessionUser } from './auth.ts';
import { authRoutes } from './routes/auth.ts';
import { profileRoutes } from './routes/profile.ts';
import { opportunityRoutes } from './routes/opportunities.ts';
import { savedRoutes } from './routes/saved.ts';
import { applicationRoutes } from './routes/applications.ts';
import { dashboardRoutes } from './routes/dashboard.ts';
import { notificationRoutes } from './routes/notifications.ts';
import { extractRoutes } from './routes/extract.ts';
import { adminRoutes } from './routes/admin.ts';
import { metaRoutes } from './routes/meta.ts';

export function buildRoutes(db: Db): Route[] {
  return [
    ...metaRoutes(db),
    ...authRoutes(db),
    ...profileRoutes(db),
    ...opportunityRoutes(db),
    ...savedRoutes(db),
    ...applicationRoutes(db),
    ...dashboardRoutes(db),
    ...notificationRoutes(db),
    ...extractRoutes(db),
    ...adminRoutes(db),
  ];
}

function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    const patternPart = patternParts[i]!;
    const pathPart = pathParts[i]!;
    if (patternPart.startsWith(':')) {
      params[patternPart.slice(1)] = decodeURIComponent(pathPart);
    } else if (patternPart !== pathPart) {
      return null;
    }
  }
  return params;
}

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export type RequestHandler = (req: Request, ip: string) => Promise<Response>;

export function createApp(db: Db): RequestHandler {
  const routes = buildRoutes(db);

  return async function handle(req: Request, ip: string): Promise<Response> {
    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = req.method.toUpperCase();

    if (!pathname.startsWith('/api/')) {
      return jsonResponse(
        { error: { code: 'not_found', message: 'Not an API route.' } },
        { status: 404 },
      );
    }

    let matched: { route: Route; params: Record<string, string> } | null = null;
    let pathMatched = false;
    for (const candidate of routes) {
      const params = matchPath(candidate.path, pathname);
      if (!params) continue;
      pathMatched = true;
      if (candidate.method !== method) continue;
      matched = { route: candidate, params };
      break;
    }
    if (!matched) {
      return jsonResponse(
        {
          error: {
            code: pathMatched ? 'method_not_allowed' : 'not_found',
            message: pathMatched ? 'Method not allowed for this route.' : 'No such API route.',
          },
        },
        { status: pathMatched ? 405 : 404 },
      );
    }

    const cookies = parseCookies(req.headers.get('cookie'));
    const ctx: Ctx = {
      req,
      url,
      params: matched.params,
      db,
      user: null,
      cookies,
      ip: clientIp(req, ip),
      setCookies: [],
      setCookie(value: string) {
        this.setCookies.push(value);
      },
    };

    try {
      // Authenticate for every route (cheap primary-key lookup).
      ctx.user = getSessionUser(db, cookies);

      const guard = matched.route.guard ?? 'none';
      if (guard === 'auth' || guard === 'admin') {
        if (!ctx.user) throw ApiError.unauthorized();
        if (guard === 'admin' && ctx.user.role !== 'admin') throw ApiError.forbidden();
      }

      if (BODY_METHODS.has(method)) {
        assertSameOrigin(ctx);
      }

      if (matched.route.rateLimit) {
        const { scope, limit, windowMs } = matched.route.rateLimit;
        checkRateLimit(`${ctx.ip}:${scope}`, limit, windowMs);
      }

      const response = await matched.route.handler(ctx);
      for (const cookie of ctx.setCookies) response.headers.append('Set-Cookie', cookie);
      return response;
    } catch (err) {
      const response = errorResponse(err);
      for (const cookie of ctx.setCookies) response.headers.append('Set-Cookie', cookie);
      return response;
    }
  };
}
