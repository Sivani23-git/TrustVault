import { History, X } from 'lucide-react';
import AuditHistoryPanel from './AuditHistoryPanel';

export default function AuditHistoryModal({ document: doc, onClose }) {
  if (!doc) return null;

  return (
    <div
      className="pastel-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Audit history for ${doc.originalName}`}
    >
      <div className="pastel-modal-panel flex max-h-[90vh] max-w-3xl flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-[#E8DDF5] bg-[#FBF9F7] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]">
              <History className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-[#594568]">
                Audit History — &ldquo;{doc.originalName}&rdquo;
              </h3>
              <p className="text-xs text-[#6B5F75]">
                Append-only HMAC-SHA256 tamper-evident activity trail
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit history dialog"
            className="rounded-xl border border-[#E4D9C8] bg-white p-1.5 text-[#594568] transition hover:bg-[#F3EBDD]"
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
