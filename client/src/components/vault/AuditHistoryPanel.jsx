import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  History,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  getDocumentAuditLogs,
  verifyDocumentAuditChain,
} from '../../api/auditApi';

const ACTION_LABELS = {
  LOGIN_SUCCESS: 'Sign In Succeeded',
  LOGIN_FAILURE: 'Sign In Failed',
  LOGOUT: 'Signed Out',
  DOCUMENT_UPLOAD: 'Document Uploaded',
  DOCUMENT_DELETE: 'Document Deleted',
  DOCUMENT_VIEW: 'Document Viewed',
  DOCUMENT_DOWNLOAD: 'Document Downloaded',
  DOCUMENT_SHARE: 'Document Shared',
  SHARE_REVOKE: 'Share Revoked',
  ACCESS_DENIED: 'Access Denied',
};

const ACTION_BADGE_CLASSES = {
  DOCUMENT_UPLOAD: 'border border-[#B9DEC8] bg-[#EAF6EE] text-[#24563A]',
  DOCUMENT_VIEW: 'border border-[#BDD7F2] bg-[#DCEBFA] text-[#2E4C6B]',
  DOCUMENT_DOWNLOAD: 'border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]',
  DOCUMENT_SHARE: 'border border-[#B8DFDF] bg-[#E3F4F4] text-[#245357]',
  SHARE_REVOKE: 'border border-[#E8CFA5] bg-[#FAF0DC] text-[#6B4A1B]',
  DOCUMENT_DELETE: 'border border-[#E8B7C5] bg-[#F8DDE5] text-[#7A2E47]',
  ACCESS_DENIED: 'border border-[#DF9EB1] bg-[#F4C8D5] text-[#6E1F39]',
  LOGIN_SUCCESS: 'border border-[#B9DEC8] bg-[#EAF6EE] text-[#24563A]',
  LOGIN_FAILURE: 'border border-[#E8B7C5] bg-[#F8DDE5] text-[#7A2E47]',
  LOGOUT: 'border border-[#E2D6C3] bg-[#F3EBDD] text-[#594568]',
};

function formatDetails(details) {
  if (!details || typeof details !== 'object') return '—';
  const entries = Object.entries(details).filter(
    ([, val]) => val !== null && val !== undefined && val !== ''
  );
  if (entries.length === 0) return '—';
  return entries.map(([key, val]) => `${key}: ${String(val)}`).join(' • ');
}

export default function AuditHistoryPanel({ documentId, documentName = '' }) {
  const [logs, setLogs] = useState([]);
  const [docMeta, setDocMeta] = useState({ id: documentId, originalName: documentName });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState(null);
  const [verifyError, setVerifyError] = useState('');

  useEffect(() => {
    if (!documentId) return undefined;

    let active = true;
    getDocumentAuditLogs(documentId)
      .then((res) => {
        if (active) {
          setLogs(res.logs || []);
          if (res.document) {
            setDocMeta(res.document);
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Unable to load audit history.');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [documentId]);

  const handleVerifyIntegrity = async () => {
    setVerifying(true);
    setVerifyError('');
    setVerification(null);

    try {
      const result = await verifyDocumentAuditChain(documentId);
      setVerification(result);
    } catch (err) {
      setVerifyError(err.message || 'Integrity verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="pastel-subcard flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#6B5F75]">
            Target Document
          </p>
          <p className="mt-0.5 text-sm font-semibold text-[#594568]">
            {docMeta.originalName || documentName || docMeta.id}
          </p>
        </div>

        <button
          type="button"
          onClick={handleVerifyIntegrity}
          disabled={verifying || loading || Boolean(error)}
          className="pastel-btn-primary shrink-0 py-2 text-xs"
        >
          {verifying ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ShieldCheck className="h-4 w-4" />
          )}
          {verifying ? 'Verifying Chain...' : 'Verify Chain Integrity'}
        </button>
      </div>

      {verification && (
        <div
          role="status"
          className={
            verification.valid
              ? 'pastel-alert-success text-xs'
              : 'pastel-alert-error text-xs'
          }
        >
          <div className="flex items-start gap-2.5">
            {verification.valid ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">
                {verification.valid
                  ? 'Audit Hash Chain Verified'
                  : 'Tampering or Chain Break Detected'}
              </p>
              <p>
                Checked {verification.totalEventsChecked} total chain event(s) (
                {verification.documentEventsCount} for this document) at{' '}
                {new Date(verification.verifiedAt).toLocaleString()}.
              </p>
              {!verification.valid && verification.issues?.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[#742942]">
                  {verification.issues.map((issue, idx) => (
                    <li key={`${issue.sequence}-${idx}`}>
                      Sequence #{issue.sequence}: {issue.reason} — {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {verifyError && (
        <div role="alert" className="pastel-alert-error text-xs">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{verifyError}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-sm text-[#594568]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#594568]" />
          Loading chronological audit trail...
        </div>
      ) : error ? (
        <div role="alert" className="pastel-alert-error">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CDBCEB] bg-[#FBF9F7] p-8 text-center">
          <History className="mx-auto h-7 w-7 text-[#9E8FB2]" />
          <p className="mt-2 text-sm font-medium text-[#594568]">No audit events recorded yet</p>
        </div>
      ) : (
        <ul className="divide-y divide-[#EDE5F4] rounded-xl border border-[#E8DDF5] bg-[#FBF9F7]">
          {logs.map((entry) => {
            const label = ACTION_LABELS[entry.action] || entry.action;
            const badgeClass =
              ACTION_BADGE_CLASSES[entry.action] ||
              'border border-[#E2D6C3] bg-[#F3EBDD] text-[#594568]';
            const actorDisplay = entry.actor
              ? entry.actor.email
                ? `${entry.actor.name} (${entry.actor.email})`
                : entry.actor.id
              : 'System / Anonymous';

            return (
              <li
                key={entry.id}
                className="space-y-1.5 bg-white/80 p-4 text-xs first:rounded-t-xl last:rounded-b-xl"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-[#E4D9C8] bg-[#F3EBDD] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#594568]">
                      #{entry.sequence}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 font-semibold ${badgeClass}`}>
                      {label}
                    </span>
                  </div>
                  <span className="text-[#6B5F75]">
                    {new Date(entry.timestamp).toLocaleString()}
                  </span>
                </div>

                <p className="text-[#342D3A]">
                  <span className="font-medium text-[#6B5F75]">Actor:</span> {actorDisplay}
                </p>
                <p className="text-[#5D5366]">
                  <span className="font-medium text-[#6B5F75]">Document:</span>{' '}
                  {docMeta.originalName || entry.documentId || 'N/A'}
                </p>
                <p className="break-words text-[#5D5366]">
                  <span className="font-medium text-[#6B5F75]">Details:</span>{' '}
                  {formatDetails(entry.details)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
