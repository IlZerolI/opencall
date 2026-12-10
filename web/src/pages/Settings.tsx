import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Bell, Save, UserRound } from 'lucide-react';
import { api, errorMessage, type Reminders } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Modal,
  Toggle,
} from '../components/ui';

export default function Settings() {
  const { user, refresh, logout } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [savingName, setSavingName] = useState(false);
  const [reminders, setReminders] = useState<Reminders | null>(null);
  const [reminderInfo, setReminderInfo] = useState<{ email: string; inApp: string } | null>(null);
  const [savingReminders, setSavingReminders] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get<{ reminders: Reminders; delivery: { email: string; inApp: string } }>('/api/reminders')
      .then((data) => {
        setReminders(data.reminders);
        setReminderInfo(data.delivery);
      })
      .catch(() => setReminders(null));
  }, []);

  const saveName = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingName(true);
    try {
      await api.patch('/api/auth/me', { displayName: displayName.trim() });
      await refresh();
      toast.success('Name updated');
    } catch (err) {
      toast.error('Could not update name', errorMessage(err));
    } finally {
      setSavingName(false);
    }
  };

  const saveReminders = async () => {
    if (!reminders) return;
    setSavingReminders(true);
    try {
      const result = await api.put<{ reminders: Reminders }>('/api/reminders', {
        emailReminders: reminders.emailReminders,
        inAppReminders: reminders.inAppReminders,
        daysBefore: reminders.daysBefore,
      });
      setReminders(result.reminders);
      toast.success('Reminder preferences saved');
    } catch (err) {
      toast.error('Could not save reminders', errorMessage(err));
    } finally {
      setSavingReminders(false);
    }
  };

  const deleteAccount = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await api.post('/api/auth/account', { password: deletePassword });
      await logout();
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="mb-1">
        <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Settings</h1>
        <p className="mt-1 text-[13px] text-slate-400">Account details, reminders and data.</p>
      </div>

      <section className="card p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-100">
          <UserRound size={15} className="text-slate-500" /> Account
        </h2>
        <form onSubmit={saveName} className="mt-4 space-y-4">
          <Field label="Display name" htmlFor="display-name">
            <Input
              id="display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Your name"
            />
          </Field>
          <Field label="Email" htmlFor="email-readonly" hint="Contact support to change your email.">
            <Input id="email-readonly" value={user?.email ?? ''} readOnly disabled />
          </Field>
          <Button type="submit" variant="primary" loading={savingName} disabled={!displayName.trim()}>
            <Save size={14} /> Save
          </Button>
        </form>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-100">
          <Bell size={15} className="text-slate-500" /> Deadline reminders
        </h2>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
          Reminders are opt-in. We never send anything unless you enable it here.
        </p>

        {!reminders ? (
          <p className="mt-4 text-[12px] text-slate-500">Loading preferences…</p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[13px] font-medium text-slate-200">In-app reminders</p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
                  Generated when you open notifications, for saved and tracked opportunities.
                </p>
              </div>
              <Toggle
                checked={reminders.inAppReminders}
                onChange={(value) => setReminders({ ...reminders, inAppReminders: value })}
                label="In-app reminders"
              />
            </div>

            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[13px] font-medium text-slate-200">Email reminders</p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
                  {reminderInfo?.email ??
                    'Email delivery requires a transactional email provider (not configured in this environment).'}
                </p>
              </div>
              <Toggle
                checked={reminders.emailReminders}
                onChange={(value) => setReminders({ ...reminders, emailReminders: value })}
                label="Email reminders"
              />
            </div>

            <div>
              <p className="label">Remind me this many days before a deadline</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {[14, 7, 3, 1, 0].map((day) => (
                  <Checkbox
                    key={day}
                    label={day === 0 ? 'On the day' : `${day} days`}
                    checked={reminders.daysBefore.includes(day)}
                    onChange={(checked) =>
                      setReminders({
                        ...reminders,
                        daysBefore: checked
                          ? [...reminders.daysBefore, day].sort((a, b) => b - a)
                          : reminders.daysBefore.filter((value) => value !== day),
                      })
                    }
                  />
                ))}
              </div>
            </div>

            <Button variant="primary" onClick={saveReminders} loading={savingReminders}>
              <Save size={14} /> Save reminders
            </Button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-danger/25 bg-danger/[0.05] p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-danger">
          <AlertTriangle size={15} /> Delete account
        </h2>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
          This permanently deletes your account, profile, saved opportunities, application tracker,
          notes and notifications. It cannot be undone.
        </p>
        <Button variant="danger" className="mt-3" onClick={() => setDeleteOpen(true)}>
          Delete my account
        </Button>
      </section>

      <Modal
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false);
          setDeletePassword('');
          setDeleteError(null);
        }}
        title="Delete your account?"
        description="Everything associated with your account will be permanently removed."
        size="sm"
        footer={
          <>
            <Button
              onClick={() => {
                setDeleteOpen(false);
                setDeletePassword('');
              }}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={deleteAccount}
              loading={deleting}
              disabled={deletePassword.length === 0}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Confirm your password" htmlFor="delete-password">
            <Input
              id="delete-password"
              type="password"
              autoComplete="current-password"
              value={deletePassword}
              onChange={(event) => setDeletePassword(event.target.value)}
            />
          </Field>
          {deleteError && (
            <p role="alert" className="text-[12px] text-danger">
              {deleteError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
