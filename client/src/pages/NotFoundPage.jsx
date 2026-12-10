import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
      <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
      <h1 className="mt-4 text-xl font-semibold text-white">Page Not Found</h1>
      <p className="mt-2 text-sm text-slate-400">
        The requested route does not exist in TrustVault.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center rounded-lg bg-emerald-500/15 px-4 py-2 text-sm font-medium text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25"
      >
        Return to Overview
      </Link>
    </div>
  );
}
