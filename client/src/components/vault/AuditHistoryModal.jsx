import { History, X } from 'lucide-react';
import AuditHistoryPanel from './AuditHistoryPanel';

export default function AuditHistoryModal({ document: doc, onClose }) {
  if (!doc) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Audit history for ${doc.originalName}`}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <History className="h-5 w-5 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white">
                Audit History — &ldquo;{doc.originalName}&rdquo;
              </h3>
              <p className="text-xs text-slate-400">
                Append-only HMAC-SHA256 tamper-evident activity trail
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit history dialog"
            className="rounded-lg border border-slate-700 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <AuditHistoryPanel documentId={doc.id} documentName={doc.originalName} />
        </div>
      </div>
    </div>
  );
}
