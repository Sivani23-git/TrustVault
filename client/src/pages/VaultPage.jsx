import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FolderLock,
  History,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  deleteDocument,
  downloadDocumentFile,
  fetchDocumentForView,
  listOwnedDocuments,
  uploadDocument,
} from '../api/documentsApi';
import DocumentViewerModal from '../components/vault/DocumentViewerModal';
import ShareModal from '../components/vault/ShareModal';
import AuditHistoryModal from '../components/vault/AuditHistoryModal';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.png'];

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

function getFileExtension(name) {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

export default function VaultPage() {
  const { user } = useAuth();
  const fileInputRef = useRef(null);

  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [confirmingId, setConfirmingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });

  const [viewerState, setViewerState] = useState({
    document: null,
    blob: null,
    loading: false,
    error: '',
  });
  const [sharingDoc, setSharingDoc] = useState(null);
  const [auditDoc, setAuditDoc] = useState(null);

  useEffect(() => {
    let active = true;

    listOwnedDocuments()
      .then((docs) => {
        if (active) {
          setDocuments(docs);
        }
      })
      .catch((err) => {
        if (active) {
          setStatusMessage({
            type: 'error',
            text: err.message || 'Failed to load your documents.',
          });
        }
      })
      .finally(() => {
        if (active) {
          setLoadingDocs(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const refreshDocuments = async () => {
    setLoadingDocs(true);
    try {
      const docs = await listOwnedDocuments();
      setDocuments(docs);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Failed to refresh documents.',
      });
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    setStatusMessage({ type: '', text: '' });

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const ext = getFileExtension(file.name);
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setSelectedFile(null);
      event.target.value = '';
      setStatusMessage({
        type: 'error',
        text: 'Unsupported file format. Please select a PDF, DOCX, TXT, or PNG file.',
      });
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      event.target.value = '';
      setStatusMessage({
        type: 'error',
        text: 'The selected file is empty.',
      });
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setSelectedFile(null);
      event.target.value = '';
      setStatusMessage({
        type: 'error',
        text: 'File exceeds the 10 MB upload limit.',
      });
      return;
    }

    setSelectedFile(file);
  };

  const handleUploadSubmit = async (event) => {
    event.preventDefault();
    if (!selectedFile) {
      setStatusMessage({
        type: 'error',
        text: 'Please choose a PDF, DOCX, TXT, or PNG file to upload.',
      });
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setStatusMessage({ type: '', text: '' });

    try {
      const uploaded = await uploadDocument(selectedFile, (percent) => {
        setUploadProgress(percent);
      });
      setDocuments((prev) => [uploaded, ...prev]);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setStatusMessage({
        type: 'success',
        text: `"${uploaded.originalName}" was uploaded privately to your vault.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Document upload failed.',
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleViewDocument = async (doc) => {
    setStatusMessage({ type: '', text: '' });
    setViewerState({
      document: doc,
      blob: null,
      loading: true,
      error: '',
    });

    try {
      const { blob } = await fetchDocumentForView(doc.id);
      setViewerState({
        document: doc,
        blob,
        loading: false,
        error: '',
      });
    } catch (err) {
      setViewerState({
        document: doc,
        blob: null,
        loading: false,
        error: err.message || 'Unable to view document.',
      });
    }
  };

  const handleCloseViewer = () => {
    setViewerState({
      document: null,
      blob: null,
      loading: false,
      error: '',
    });
  };

  const handleDownloadDocument = async (doc) => {
    setDownloadingId(doc.id);
    setStatusMessage({ type: '', text: '' });

    try {
      await downloadDocumentFile(doc.id, doc.originalName);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Unable to download document.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteConfirmed = async (doc) => {
    setDeletingId(doc.id);
    setStatusMessage({ type: '', text: '' });

    try {
      await deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      setConfirmingId(null);
      if (viewerState.document?.id === doc.id) {
        handleCloseViewer();
      }
      setStatusMessage({
        type: 'success',
        text: `"${doc.originalName}" was permanently deleted.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Unable to delete document.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <FolderLock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-white">Document Vault</h1>
              <p className="text-xs text-slate-400">
                Private GridFS document storage restricted to your account
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/25">
            <ShieldCheck className="h-3.5 w-3.5" />
            Session Active
          </span>
        </div>

        {user && (
          <div className="mt-6 grid gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:grid-cols-3">
            <div className="flex items-center gap-2.5 text-sm">
              <User className="h-4 w-4 text-emerald-400" />
              <div>
                <p className="text-xs text-slate-400">Account</p>
                <p className="font-medium text-white">{user.name}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 text-sm">
              <Mail className="h-4 w-4 text-emerald-400" />
              <div>
                <p className="text-xs text-slate-400">Email</p>
                <p className="font-medium text-white">{user.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 text-sm">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <div>
                <p className="text-xs text-slate-400">Role</p>
                <p className="font-medium capitalize text-white">{user.role}</p>
              </div>
            </div>
          </div>
        )}
      </section>

      {statusMessage.text && (
        <div
          role={statusMessage.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            statusMessage.type === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {statusMessage.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <Upload className="h-5 w-5 text-emerald-400" />
          <h2 className="text-lg font-semibold text-white">Upload Private Document</h2>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Accepted formats: PDF, DOCX, TXT, PNG (max 10 MB). Files are stored privately in
          MongoDB GridFS with no public URLs.
        </p>

        <form onSubmit={handleUploadSubmit} className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.png"
              onChange={handleFileChange}
              disabled={uploading}
              aria-label="Select document to upload"
              className="block w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 text-sm text-slate-300 file:mr-4 file:cursor-pointer file:border-0 file:bg-slate-800 file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-emerald-300 hover:file:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {uploading ? 'Uploading...' : 'Upload'}
            </button>
          </div>

          {selectedFile && !uploading && (
            <p className="text-xs text-slate-400">
              Selected: <span className="font-medium text-slate-200">{selectedFile.name}</span> (
              {formatFileSize(selectedFile.size)})
            </p>
          )}

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Uploading securely to GridFS...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </form>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Your Private Documents</h2>
            <p className="text-xs text-slate-400">
              Only documents owned by your account are listed here
            </p>
          </div>

          <button
            type="button"
            onClick={refreshDocuments}
            disabled={loadingDocs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingDocs ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loadingDocs ? (
          <div className="mt-6 flex items-center justify-center py-8 text-sm text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
            Loading your documents...
          </div>
        ) : documents.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">No documents uploaded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a PDF, DOCX, TXT, or PNG document above to store it privately in your vault.
            </p>
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/50">
            {documents.map((doc) => {
              const isConfirming = confirmingId === doc.id;
              const isDeleting = deletingId === doc.id;
              const isDownloading = downloadingId === doc.id;
              const formatLabel = MIME_LABELS[doc.mimeType] || 'FILE';

              return (
                <li
                  key={doc.id}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-emerald-400">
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
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300">
                          <Lock className="h-3 w-3" />
                          Private
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {formatFileSize(doc.fileSize)} • Uploaded{' '}
                        {new Date(doc.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap shrink-0 items-center gap-2 self-end sm:self-center">
                    {!isConfirming && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleViewDocument(doc)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadDocument(doc)}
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
                        <button
                          type="button"
                          onClick={() => setSharingDoc(doc)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Share
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuditDoc(doc)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
                        >
                          <History className="h-3.5 w-3.5" />
                          Audit
                        </button>
                      </>
                    )}

                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDeleteConfirmed(doc)}
                          disabled={isDeleting}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-60"
                        >
                          {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingId(null)}
                          disabled={isDeleting}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingId(doc.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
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
        onClose={handleCloseViewer}
        onDownload={handleDownloadDocument}
      />

      {sharingDoc && (
        <ShareModal
          key={sharingDoc.id}
          document={sharingDoc}
          onClose={() => setSharingDoc(null)}
        />
      )}

      {auditDoc && (
        <AuditHistoryModal
          key={auditDoc.id}
          document={auditDoc}
          onClose={() => setAuditDoc(null)}
        />
      )}
    </div>
  );
}
