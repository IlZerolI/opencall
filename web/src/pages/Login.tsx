import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { Button, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? '/app';

  if (user) return <Navigate to={from} replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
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
          <Link to="/signup" className="text-[13px] text-slate-400 hover:text-slate-200">
            Create an account
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-7">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-300">
              Welcome back
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-100">Sign in to OPENCALL</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
              Your saved opportunities, applications and eligibility checks are waiting.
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
              <Field label="Password" htmlFor="password">
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                />
              </Field>
            </div>

            <Button type="submit" variant="primary" className="mt-5 w-full" loading={loading}>
              Sign in <ArrowRight size={14} />
            </Button>

            <p className="mt-4 flex items-center gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <LockKeyhole size={12} className="shrink-0" />
              Sessions are stored in a secure, http-only cookie. We never log your password.
            </p>
          </form>

          <div className="mt-5 rounded-xl border border-white/[0.07] bg-ink-900/60 p-4">
            <p className="text-[12px] font-medium text-slate-300">Exploring the demo build?</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Development seed accounts are created on first run. Use the buttons below to fill the
              form — change these credentials before any real deployment.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  setEmail('student@opencall.dev');
                  setPassword('student12345');
                }}
              >
                Student demo
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setEmail('admin@opencall.dev');
                  setPassword('admin12345');
                }}
              >
                Admin demo
              </Button>
            </div>
          </div>

          <p className="mt-6 text-center text-[13px] text-slate-500">
            New here?{' '}
            <Link to="/signup" className="font-medium text-accent-300 hover:text-accent-200">
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
