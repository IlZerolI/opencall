import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Button, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';

export default function Signup() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (user) return <Navigate to="/app" replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await register(email, password, displayName.trim() || undefined);
      navigate('/app/profile', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-white/[0.06]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-500 text-[15px] font-bold text-white">
              O
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-slate-100">OPENCALL</span>
          </Link>
          <Link to="/login" className="text-[13px] text-slate-400 hover:text-slate-200">
            Sign in
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-[420px]">
          <div className="mb-7">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-300">
              Get started
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-100">Create your account</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
              Two minutes now saves hours of searching later. You can complete your student profile
              after signing up.
            </p>
          </div>

          <form onSubmit={submit} className="card p-5" noValidate>
            {error && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-danger/25 bg-danger/[0.07] px-3 py-2.5 text-[13px] text-danger"
              >
                {error}
              </div>
            )}
            <div className="space-y-4">
              <Field label="Name" htmlFor="name" hint="Shown only to you.">
                <Input
                  id="name"
                  autoComplete="name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Anur K."
                />
              </Field>
              <Field label="Email" htmlFor="email">
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@university.edu"
                />
              </Field>
              <Field label="Password" htmlFor="password" hint="At least 8 characters.">
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                />
              </Field>
              <Field label="Confirm password" htmlFor="confirm">
                <Input
                  id="confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  placeholder="••••••••"
                />
              </Field>
            </div>

            <Button type="submit" variant="primary" className="mt-5 w-full" loading={loading}>
              Create account <ArrowRight size={14} />
            </Button>

            <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <ShieldCheck size={12} className="mt-0.5 shrink-0" />
              We collect only what eligibility matching needs, keep your profile private, and let you
              delete your account and data at any time.
            </p>
          </form>

          <p className="mt-6 text-center text-[13px] text-slate-500">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-accent-300 hover:text-accent-200">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
