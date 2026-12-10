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
      className="pastel-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage sharing for ${doc.originalName}`}
    >
      <div className="pastel-modal-panel flex max-h-[90vh] max-w-xl flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-[#E8DDF5] bg-[#FBF9F7] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]">
              <Share2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-[#594568]">
                Share &ldquo;{doc.originalName}&rdquo;
              </h3>
              <p className="text-xs text-[#6B5F75]">
                Grant or immediately revoke recipient access
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-xl border border-[#E4D9C8] bg-white p-1.5 text-[#594568] transition hover:bg-[#F3EBDD]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {feedback.text && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={
                feedback.type === 'error'
                  ? 'pastel-alert-error text-xs'
                  : 'pastel-alert-success text-xs'
              }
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
                className="block text-xs font-medium text-[#594568]"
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
                className="pastel-input mt-1.5 py-2 disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="share-permission"
                className="block text-xs font-medium text-[#594568]"
              >
                Permission Level
              </label>
              <select
                id="share-permission"
                value={permission}
                onChange={(e) => setPermission(e.target.value)}
                disabled={submitting}
                className="pastel-input mt-1.5 py-2 disabled:opacity-60"
              >
                <option value="view">View only (cannot download)</option>
                <option value="download">View &amp; Download</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="pastel-btn-primary w-full"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
              {submitting ? 'Granting access...' : 'Share Document'}
            </button>
          </form>

          <div className="border-t border-[#E8DDF5] pt-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#594568]" />
              <h4 className="text-sm font-semibold text-[#594568]">Active Shares</h4>
            </div>

            {loadingShares ? (
              <div className="mt-4 flex items-center justify-center py-6 text-xs text-[#594568]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#594568]" />
                Loading active shares...
              </div>
            ) : shares.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-[#CDBCEB] bg-[#FBF9F7] p-4 text-center text-xs text-[#6B5F75]">
                This document has no active shares.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#EDE5F4] rounded-xl border border-[#E8DDF5] bg-[#FBF9F7]">
                {shares.map((share) => {
                  const isConfirming = confirmingShareId === share.id;
                  const isRevoking = revokingShareId === share.id;

                  return (
                    <li
                      key={share.id}
                      className="flex flex-col justify-between gap-3 bg-white/80 p-3.5 first:rounded-t-xl last:rounded-b-xl sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-[#342D3A]">
                            {share.recipient?.name || share.recipient?.email || 'Unknown user'}
                          </p>
                          <span
                            className={
                              share.permission === 'download'
                                ? 'pastel-badge-blue'
                                : 'pastel-badge-pink'
                            }
                          >
                            {share.permission === 'download' ? 'View & Download' : 'View only'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#6B5F75]">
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
                              className="inline-flex items-center gap-1 rounded-xl border border-[#D48BA2] bg-[#EA9AB2] px-2.5 py-1 text-xs font-semibold text-[#342D3A] transition hover:bg-[#E187A2] disabled:opacity-60"
                            >
                              {isRevoking && <Loader2 className="h-3 w-3 animate-spin" />}
                              {isRevoking ? 'Revoking...' : 'Confirm Revoke'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingShareId(null)}
                              disabled={isRevoking}
                              className="pastel-btn-secondary px-2.5 py-1 text-xs"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmingShareId(share.id)}
                            className="pastel-btn-danger px-2.5 py-1 text-xs"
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
