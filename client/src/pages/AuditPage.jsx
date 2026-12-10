import { ArrowLeft, History } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AuditHistoryPanel from '../components/vault/AuditHistoryPanel';

export default function AuditPage() {
  const { documentId } = useParams();

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-white">Document Audit History</h1>
              <p className="text-xs text-slate-400">
                Restricted to document owners and authorized administrators
              </p>
            </div>
          </div>

          <Link
            to="/vault"
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Vault
          </Link>
        </div>

        <AuditHistoryPanel documentId={documentId} />
      </section>
    </div>
  );
}
