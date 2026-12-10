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
      <section className="pastel-card p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#BDD7F2] bg-[#DCEBFA] text-[#2E4C6B]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[#594568]">Shared With Me</h1>
              <p className="text-xs text-[#6B5F75]">
                Documents actively shared with your account; permissions are verified on every request
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshShared}
            disabled={loading}
            className="pastel-btn-secondary self-start px-3 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {errorMessage && (
          <div role="alert" className="pastel-alert-error mt-5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {loading ? (
          <div className="mt-8 flex items-center justify-center py-8 text-sm text-[#594568]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#594568]" />
            Loading shared documents...
          </div>
        ) : sharedItems.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-[#CDBCEB] bg-[#FBF9F7] p-8 text-center">
            <Users className="mx-auto h-8 w-8 text-[#9E8FB2]" />
            <p className="mt-3 text-sm font-medium text-[#594568]">No documents shared with you</p>
            <p className="mt-1 text-xs text-[#6B5F75]">
              When another user shares a document with your email, it will appear here.
            </p>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-[#EDE5F4] rounded-xl border border-[#E8DDF5] bg-[#FBF9F7]">
            {sharedItems.map((item) => {
              const { document: doc, owner, permission, sharedAt, shareId } = item;
              const isDownloading = downloadingId === doc.id;
              const formatLabel = MIME_LABELS[doc.mimeType] || 'FILE';

              return (
                <li
                  key={shareId}
                  className="flex flex-col justify-between gap-4 bg-white/75 p-4 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-[#F3EBDD]/40 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#BDD7F2] bg-[#DCEBFA] text-[#2E4C6B]">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[#342D3A]">
                          {doc.originalName}
                        </p>
                        <span className="pastel-badge-beige">{formatLabel}</span>
                        <span
                          className={
                            permission === 'download'
                              ? 'pastel-badge-blue'
                              : 'pastel-badge-pink'
                          }
                        >
                          {permission === 'download' ? 'View & Download' : 'View only'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#6B5F75]">
                        Shared by {owner.name} ({owner.email}) • {formatFileSize(doc.fileSize)} •{' '}
                        {new Date(sharedAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => handleViewShared(item)}
                      className="pastel-btn-blue"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>

                    {permission === 'download' && (
                      <button
                        type="button"
                        onClick={() => handleDownloadShared(doc)}
                        disabled={isDownloading}
                        className="pastel-btn-primary px-3 py-1.5 text-xs"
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
