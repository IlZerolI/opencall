import { z } from 'zod';
import type { Db } from '../db.ts';
import { ApiError, json, noContent, readJson, route, assertSameOrigin } from '../lib/http.ts';
import { hashPassword, uuid, verifyPassword } from '../lib/crypto.ts';
import { nowIso } from '../lib/utils.ts';
import { loginSchema, registerSchema } from '../lib/schemas.ts';
import { createSession, destroySession, requireUser, recordAudit } from '../auth.ts';
import { ensureProfile, getProfile } from '../services/profiles.ts';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string | null;
  role: 'student' | 'admin';
  created_at: string;
}

function publicUser(row: UserRow) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function authRoutes(db: Db) {
  return [
    route(
      'POST',
      '/api/auth/register',
      async (ctx) => {
        assertSameOrigin(ctx);
        const body = await readJson(ctx.req, registerSchema);
        const existing = ctx.db.prepare('SELECT id FROM users WHERE email = ?').get(body.email);
        if (existing) {
          throw ApiError.conflict('An account with that email already exists.');
        }
        const id = uuid();
        const now = nowIso();
        const passwordHash = await hashPassword(body.password);
        ctx.db
          .prepare(
            'INSERT INTO users (id, email, password_hash, display_name, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
          )
          .run(id, body.email, passwordHash, body.displayName ?? null, 'student', now, now);
        ensureProfile(ctx.db, id);
        ensureReminderPrefs(ctx.db, id);
        createSession(ctx, id);
        recordAudit(ctx.db, id, 'user.register', 'user', id);
        const row = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
        return json({ user: publicUser(row), profile: getProfile(ctx.db, id) }, 201);
      },
      { rateLimit: { scope: 'register', limit: 10, windowMs: 15 * 60_000 } },
    ),

    route(
      'POST',
      '/api/auth/login',
      async (ctx) => {
        assertSameOrigin(ctx);
        const body = await readJson(ctx.req, loginSchema);
        const row = ctx.db.prepare('SELECT * FROM users WHERE email = ?').get(body.email) as
          | UserRow
          | undefined;
        // Same response shape/timing for unknown email and wrong password.
        const valid = row ? await verifyPassword(body.password, row.password_hash) : false;
        if (!row || !valid) {
          throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect.');
        }
        ensureProfile(ctx.db, row.id);
        ensureReminderPrefs(ctx.db, row.id);
        createSession(ctx, row.id);
        recordAudit(ctx.db, row.id, 'user.login', 'user', row.id);
        return json({ user: publicUser(row), profile: getProfile(ctx.db, row.id) });
      },
      { rateLimit: { scope: 'login', limit: 10, windowMs: 10 * 60_000 } },
    ),

    route('POST', '/api/auth/logout', (ctx) => {
      assertSameOrigin(ctx);
      destroySession(ctx);
      return noContent();
    }),

    route('GET', '/api/auth/me', (ctx) => {
      if (!ctx.user) return json({ user: null, profile: null });
      ensureProfile(ctx.db, ctx.user.id);
      const row = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id) as unknown as UserRow;
      return json({
        user: publicUser(row),
        profile: getProfile(ctx.db, ctx.user.id),
        reminders: getReminderPrefs(ctx.db, ctx.user.id),
      });
    }),

    route(
      'PATCH',
      '/api/auth/me',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(
          ctx.req,
          z.object({ displayName: z.string().trim().min(1).max(80) }),
        );
        ctx.db
          .prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?')
          .run(body.displayName, nowIso(), user.id);
        const row = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
        return json({ user: publicUser(row) });
      },
      { guard: 'auth' },
    ),

    route(
      'POST',
      '/api/auth/account',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(ctx.req, z.object({ password: z.string().min(1).max(200) }));
        const row = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
        const valid = await verifyPassword(body.password, row.password_hash);
        if (!valid) throw ApiError.unauthorized('Password is incorrect.');
        // Cascades remove profile, sessions, saves, applications, notes, notifications.
        ctx.db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
        destroySession(ctx);
        return noContent();
      },
      { guard: 'auth', rateLimit: { scope: 'delete-account', limit: 5, windowMs: 10 * 60_000 } },
    ),
  ];
}

export function ensureReminderPrefs(db: Db, userId: string): void {
  const existing = db
    .prepare('SELECT user_id FROM reminder_preferences WHERE user_id = ?')
    .get(userId);
  if (existing) return;
  db.prepare(
    'INSERT INTO reminder_preferences (user_id, email_reminders, in_app_reminders, days_before, updated_at) VALUES (?,0,1,?,?)',
  ).run(userId, JSON.stringify([14, 7, 3, 1]), nowIso());
}

export function getReminderPrefs(db: Db, userId: string) {
  const row = db
    .prepare('SELECT * FROM reminder_preferences WHERE user_id = ?')
    .get(userId) as
    | { email_reminders: number; in_app_reminders: number; days_before: string; updated_at: string }
    | undefined;
  if (!row) {
    return {
      emailReminders: false,
      inAppReminders: true,
      daysBefore: [14, 7, 3, 1],
      updatedAt: null,
    };
  }
  let days: number[] = [14, 7, 3, 1];
  try {
    const parsed = JSON.parse(row.days_before);
    if (Array.isArray(parsed)) days = parsed.filter((n) => typeof n === 'number');
  } catch {
    /* keep defaults */
  }
  return {
    emailReminders: row.email_reminders === 1,
    inAppReminders: row.in_app_reminders === 1,
    daysBefore: days,
    updatedAt: row.updated_at,
  };
}
