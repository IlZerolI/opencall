import type { Db } from './db.ts';
import { config, nowIso } from './config.ts';
import { randomToken, sha256 } from './lib/crypto.ts';
import type { AuthUser, Ctx } from './lib/http.ts';
import { ApiError, serializeCookie } from './lib/http.ts';
import { uuid } from './lib/crypto.ts';

export const SESSION_COOKIE = 'oc_session';

interface SessionRow {
  user_id: string;
  expires_at: string;
  email: string;
  display_name: string | null;
  role: 'student' | 'admin';
}

/** Create a session and set the secure cookie on the response. */
export function createSession(ctx: Ctx, userId: string): void {
  const token = randomToken(32);
  const created = new Date();
  const expires = new Date(created.getTime() + config.sessionTtlDays * 86_400_000);
  ctx.db
    .prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, created.toISOString(), expires.toISOString());
  ctx.setCookie(
    serializeCookie(SESSION_COOKIE, token, {
      maxAge: config.sessionTtlDays * 86_400,
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'Lax',
    }),
  );
}

export function destroySession(ctx: Ctx): void {
  const token = ctx.cookies[SESSION_COOKIE];
  if (token) {
    ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }
  ctx.setCookie(
    serializeCookie(SESSION_COOKIE, '', {
      maxAge: 0,
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'Lax',
    }),
  );
}

/** Resolve the current user from the session cookie, expiring stale sessions. */
export function getSessionUser(db: Db, cookies: Record<string, string>): AuthUser | null {
  const token = cookies[SESSION_COOKIE];
  if (!token || token.length > 200) return null;
  const row = db
    .prepare(
      `SELECT s.user_id, s.expires_at, u.email, u.display_name, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`,
    )
    .get(sha256(token)) as SessionRow | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    return null;
  }
  return {
    id: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
  };
}

export function requireUser(ctx: Ctx): AuthUser {
  if (!ctx.user) throw ApiError.unauthorized();
  return ctx.user;
}

export function requireAdmin(ctx: Ctx): AuthUser {
  const user = requireUser(ctx);
  if (user.role !== 'admin') throw ApiError.forbidden('Administrator access required.');
  return user;
}

export function purgeExpiredSessions(db: Db): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso());
}

export function recordAudit(
  db: Db,
  actorId: string | null,
  action: string,
  targetType: string | null,
  targetId: string | null,
  detail?: string | null,
): void {
  db.prepare(
    'INSERT INTO audit_log (id, actor_id, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(uuid(), actorId, action, targetType, targetId, detail ?? null, nowIso());
}
