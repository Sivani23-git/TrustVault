import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  downloadDocumentFile,
  fetchDocumentForView,
  listSharedDocuments,
} from '../api/documentsApi';
import DocumentViewerModal from '../components/vault/DocumentViewerModal';

const MIME_LABELS = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'text/plain': 'TXT',
  'image/png': 'PNG',
};

function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SharedWithMePage() {
  const [sharedItems, setSharedItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);
  const [viewerState, setViewerState] = useState({
    document: null,
    blob: null,
    loading: false,
    error: '',
    allowDownload: false,
  });

  useEffect(() => {
    let active = true;

    listSharedDocuments()
      .then((items) => {
        if (active) {
          setSharedItems(items);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(err.message || 'Unable to load shared documents.');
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
  }, []);

  const refreshShared = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const items = await listSharedDocuments();
      setSharedItems(items);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to refresh shared documents.');
    } finally {
      setLoading(false);
    }
  };

  const handleViewShared = async (item) => {
    setErrorMessage('');
    setViewerState({
      document: item.document,
      blob: null,
      loading: true,
      error: '',
      allowDownload: item.permission === 'download',
    });

    try {
      const { blob } = await fetchDocumentForView(item.document.id);
      setViewerState({
        document: item.document,
        blob,
        loading: false,
        error: '',
        allowDownload: item.permission === 'download',
      });
    } catch (err) {
      setViewerState({
        document: item.document,
        blob: null,
        loading: false,
        error: err.message || 'Access denied or document unavailable.',
        allowDownload: item.permission === 'download',
      });
    }
  };

  const handleDownloadShared = async (doc) => {
    setDownloadingId(doc.id);
    setErrorMessage('');
    try {
      await downloadDocumentFile(doc.id, doc.originalName);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to download document.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCloseViewer = () => {
    setViewerState({
      document: null,
      blob: null,
      loading: false,
      error: '',
      allowDownload: false,
    });
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-white">Shared With Me</h1>
              <p className="text-xs text-slate-400">
                Documents actively shared with your account; permissions are verified on every request
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshShared}
            disabled={loading}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {loading ? (
          <div className="mt-8 flex items-center justify-center py-8 text-sm text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
            Loading shared documents...
          </div>
        ) : sharedItems.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">No documents shared with you</p>
            <p className="mt-1 text-xs text-slate-500">
              When another user shares a document with your email, it will appear here.
            </p>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/50">
            {sharedItems.map((item) => {
              const { document: doc, owner, permission, sharedAt, shareId } = item;
              const isDownloading = downloadingId === doc.id;
              const formatLabel = MIME_LABELS[doc.mimeType] || 'FILE';

              return (
                <li
                  key={shareId}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-sky-400">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-white">
                          {doc.originalName}
                        </p>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-300">
                          {formatLabel}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            permission === 'download'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {permission === 'download' ? 'View & Download' : 'View only'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Shared by {owner.name} ({owner.email}) • {formatFileSize(doc.fileSize)} •{' '}
                        {new Date(sharedAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => handleViewShared(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>

                    {permission === 'download' && (
                      <button
                        type="button"
                        onClick={() => handleDownloadShared(doc)}
                        disabled={isDownloading}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-60"
                      >
                        {isDownloading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        {isDownloading ? 'Downloading...' : 'Download'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <DocumentViewerModal
        document={viewerState.document}
        blob={viewerState.blob}
        loading={viewerState.loading}
        error={viewerState.error}
        allowDownload={viewerState.allowDownload}
        onClose={handleCloseViewer}
        onDownload={handleDownloadShared}
      />
    </div>
  );
}
