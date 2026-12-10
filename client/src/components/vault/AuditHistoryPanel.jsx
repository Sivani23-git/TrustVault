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
  DOCUMENT_UPLOAD: 'bg-emerald-500/15 text-emerald-300',
  DOCUMENT_VIEW: 'bg-sky-500/15 text-sky-300',
  DOCUMENT_DOWNLOAD: 'bg-indigo-500/15 text-indigo-300',
  DOCUMENT_SHARE: 'bg-cyan-500/15 text-cyan-300',
  SHARE_REVOKE: 'bg-amber-500/15 text-amber-300',
  DOCUMENT_DELETE: 'bg-rose-500/15 text-rose-300',
  ACCESS_DENIED: 'bg-rose-500/20 text-rose-300',
  LOGIN_SUCCESS: 'bg-emerald-500/15 text-emerald-300',
  LOGIN_FAILURE: 'bg-rose-500/15 text-rose-300',
  LOGOUT: 'bg-slate-700 text-slate-200',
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
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Target Document
          </p>
          <p className="mt-0.5 text-sm font-semibold text-white">
            {docMeta.originalName || documentName || docMeta.id}
          </p>
        </div>

        <button
          type="button"
          onClick={handleVerifyIntegrity}
          disabled={verifying || loading || Boolean(error)}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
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
          className={`rounded-xl border p-4 text-xs ${
            verification.valid
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {verification.valid ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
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
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-rose-300">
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
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{verifyError}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-sm text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
          Loading chronological audit trail...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center">
          <History className="mx-auto h-7 w-7 text-slate-600" />
          <p className="mt-2 text-sm font-medium text-slate-300">No audit events recorded yet</p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/50">
          {logs.map((entry) => {
            const label = ACTION_LABELS[entry.action] || entry.action;
            const badgeClass = ACTION_BADGE_CLASSES[entry.action] || 'bg-slate-800 text-slate-200';
            const actorDisplay = entry.actor
              ? entry.actor.email
                ? `${entry.actor.name} (${entry.actor.email})`
                : entry.actor.id
              : 'System / Anonymous';

            return (
              <li key={entry.id} className="space-y-1.5 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-400">
                      #{entry.sequence}
                    </span>
                    <span className={`rounded px-2 py-0.5 font-semibold ${badgeClass}`}>
                      {label}
                    </span>
                  </div>
                  <span className="text-slate-400">
                    {new Date(entry.timestamp).toLocaleString()}
                  </span>
                </div>

                <p className="text-slate-300">
                  <span className="text-slate-500">Actor:</span> {actorDisplay}
                </p>
                <p className="text-slate-400">
                  <span className="text-slate-500">Document:</span>{' '}
                  {docMeta.originalName || entry.documentId || 'N/A'}
                </p>
                <p className="break-words text-slate-400">
                  <span className="text-slate-500">Details:</span> {formatDetails(entry.details)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
