import type { Db } from '../db.ts';
import { assertSameOrigin, json, noContent, readJson, route } from '../lib/http.ts';
import { nowIso } from '../lib/utils.ts';
import { reminderSchema } from '../lib/schemas.ts';
import { requireUser } from '../auth.ts';
import { generateDeadlineNotifications, listNotifications } from '../services/notifications.ts';
import { ensureReminderPrefs, getReminderPrefs } from './auth.ts';

export function notificationRoutes(db: Db) {
  return [
    route(
      'GET',
      '/api/notifications',
      (ctx) => {
        const user = requireUser(ctx);
        generateDeadlineNotifications(ctx.db, user.id);
        return json(listNotifications(ctx.db, user.id));
      },
      { guard: 'auth' },
    ),

    route(
      'POST',
      '/api/notifications/read-all',
      (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        ctx.db
          .prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
          .run(nowIso(), user.id);
        return json({ ok: true });
      },
      { guard: 'auth' },
    ),

    route(
      'PATCH',
      '/api/notifications/:id/read',
      (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        ctx.db
          .prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?')
          .run(nowIso(), ctx.params.id!, user.id);
        return json({ ok: true });
      },
      { guard: 'auth' },
    ),

    route(
      'DELETE',
      '/api/notifications/:id',
      (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        ctx.db
          .prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?')
          .run(ctx.params.id!, user.id);
        return noContent();
      },
      { guard: 'auth' },
    ),

    route(
      'GET',
      '/api/reminders',
      (ctx) => {
        const user = requireUser(ctx);
        ensureReminderPrefs(ctx.db, user.id);
        return json({
          reminders: getReminderPrefs(ctx.db, user.id),
          delivery: {
            inApp: 'Delivered inside OPENCALL. Generated when you open notifications.',
            email:
              'Stored only. Transactional email delivery is not configured in this environment — see README (“Reminders”).',
          },
        });
      },
      { guard: 'auth' },
    ),

    route(
      'PUT',
      '/api/reminders',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(ctx.req, reminderSchema);
        ensureReminderPrefs(ctx.db, user.id);
        const current = getReminderPrefs(ctx.db, user.id);
        const emailReminders = body.emailReminders ?? current.emailReminders;
        const inAppReminders = body.inAppReminders ?? current.inAppReminders;
        const daysBefore = body.daysBefore ?? current.daysBefore;
        ctx.db
          .prepare(
            'UPDATE reminder_preferences SET email_reminders = ?, in_app_reminders = ?, days_before = ?, updated_at = ? WHERE user_id = ?',
          )
          .run(
            emailReminders ? 1 : 0,
            inAppReminders ? 1 : 0,
            JSON.stringify([...new Set(daysBefore)].sort((a, b) => b - a)),
            nowIso(),
            user.id,
          );
        return json({ reminders: getReminderPrefs(ctx.db, user.id) });
      },
      { guard: 'auth' },
    ),
  ];
}
