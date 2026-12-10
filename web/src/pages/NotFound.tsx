import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-[12px] uppercase tracking-widest text-accent-300">404</p>
      <h1 className="mt-3 text-2xl font-semibold text-slate-100">This page does not exist</h1>
      <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-slate-400">
        The link may be out of date, or the page may have moved. Your dashboard is a safe place to
        start again.
      </p>
      <Link to="/app" className="btn-primary mt-6">
        <ArrowLeft size={14} /> Back to OPENCALL
      </Link>
    </div>
  );
}
