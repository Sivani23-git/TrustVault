import { ArrowLeft, History } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AuditHistoryPanel from '../components/vault/AuditHistoryPanel';

export default function AuditPage() {
  const { documentId } = useParams();

  return (
    <div className="space-y-6">
      <section className="pastel-card p-6 sm:p-8">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[#594568]">Document Audit History</h1>
              <p className="text-xs text-[#6B5F75]">
                Restricted to document owners and authorized administrators
              </p>
            </div>
          </div>

          <Link to="/vault" className="pastel-btn-secondary self-start px-3 py-1.5 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Vault
          </Link>
        </div>

        <AuditHistoryPanel documentId={documentId} />
      </section>
    </div>
  );
}
