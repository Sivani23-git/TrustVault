import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Share2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  createShare,
  listDocumentShares,
  revokeShare,
} from '../../api/sharesApi';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ShareModal({ document: doc, onClose }) {
  const [shares, setShares] = useState([]);
  const [loadingShares, setLoadingShares] = useState(true);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [permission, setPermission] = useState('view');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingShareId, setConfirmingShareId] = useState(null);
  const [revokingShareId, setRevokingShareId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!doc) return undefined;

    let active = true;
    listDocumentShares(doc.id)
      .then((list) => {
        if (active) {
          setShares(list);
        }
      })
      .catch((err) => {
        if (active) {
          setFeedback({
            type: 'error',
            text: err.message || 'Unable to load existing shares.',
          });
        }
      })
      .finally(() => {
        if (active) {
          setLoadingShares(false);
        }
      });

    return () => {
      active = false;
    };
  }, [doc]);

  if (!doc) return null;

  const handleShareSubmit = async (event) => {
    event.preventDefault();
    setFeedback({ type: '', text: '' });

    const normalizedEmail = recipientEmail.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      setFeedback({
        type: 'error',
        text: 'Please enter a valid recipient email address.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await createShare({
        documentId: doc.id,
        recipientEmail: normalizedEmail,
        permission,
      });
      setShares((prev) => [created, ...prev]);
      setRecipientEmail('');
      setPermission('view');
      setFeedback({
        type: 'success',
        text: `Shared with ${created.recipient?.email || normalizedEmail} (${created.permission} permission).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Unable to share document.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeConfirmed = async (share) => {
    setRevokingShareId(share.id);
    setFeedback({ type: '', text: '' });

    try {
      await revokeShare(share.id);
      setShares((prev) => prev.filter((item) => item.id !== share.id));
      setConfirmingShareId(null);
      setFeedback({
        type: 'success',
        text: `Access revoked immediately for ${share.recipient?.email || 'recipient'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Unable to revoke share.',
      });
    } finally {
      setRevokingShareId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage sharing for ${doc.originalName}`}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Share2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white">
                Share &ldquo;{doc.originalName}&rdquo;
              </h3>
              <p className="text-xs text-slate-400">
                Grant or immediately revoke recipient access
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg border border-slate-700 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {feedback.text && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
                feedback.type === 'error'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <form onSubmit={handleShareSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="share-recipient-email"
                className="block text-xs font-medium text-slate-200"
              >
                Recipient Email
              </label>
              <input
                id="share-recipient-email"
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                disabled={submitting}
                placeholder="colleague@example.com"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="share-permission"
                className="block text-xs font-medium text-slate-200"
              >
                Permission Level
              </label>
              <select
                id="share-permission"
                value={permission}
                onChange={(e) => setPermission(e.target.value)}
                disabled={submitting}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-60"
              >
                <option value="view">View only (cannot download)</option>
                <option value="download">View &amp; Download</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
              {submitting ? 'Granting access...' : 'Share Document'}
            </button>
          </form>

          <div className="border-t border-slate-800 pt-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-400" />
              <h4 className="text-sm font-semibold text-white">Active Shares</h4>
            </div>

            {loadingShares ? (
              <div className="mt-4 flex items-center justify-center py-6 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
                Loading active shares...
              </div>
            ) : shares.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-4 text-center text-xs text-slate-400">
                This document has no active shares.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/50">
                {shares.map((share) => {
                  const isConfirming = confirmingShareId === share.id;
                  const isRevoking = revokingShareId === share.id;

                  return (
                    <li
                      key={share.id}
                      className="flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-white">
                            {share.recipient?.name || share.recipient?.email || 'Unknown user'}
                          </p>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                              share.permission === 'download'
                                ? 'bg-sky-500/15 text-sky-300'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {share.permission === 'download' ? 'View & Download' : 'View only'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-400">
                          {share.recipient?.email || 'Deleted account'} • Shared{' '}
                          {new Date(share.createdAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRevokeConfirmed(share)}
                              disabled={isRevoking}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-60"
                            >
                              {isRevoking && <Loader2 className="h-3 w-3 animate-spin" />}
                              {isRevoking ? 'Revoking...' : 'Confirm Revoke'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingShareId(null)}
                              disabled={isRevoking}
                              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-60"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmingShareId(share.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            Revoke
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
