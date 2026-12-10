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
      <section className="pastel-card p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]">
              <FolderLock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[#594568]">Document Vault</h1>
              <p className="text-xs text-[#6B5F75]">
                Private GridFS document storage restricted to your account
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-[#B9DEC8] bg-[#EAF6EE] px-3 py-1 text-xs font-medium text-[#24563A]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Session Active
          </span>
        </div>

        {user && (
          <div className="pastel-subcard mt-6 grid gap-3 p-4 sm:grid-cols-3">
            <div className="flex items-center gap-2.5 text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]">
                <User className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-[#6B5F75]">Account</p>
                <p className="truncate font-medium text-[#342D3A]">{user.name}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#BDD7F2] bg-[#DCEBFA] text-[#2E4C6B]">
                <Mail className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-[#6B5F75]">Email</p>
                <p className="truncate font-medium text-[#342D3A]">{user.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#EBC1CE] bg-[#F8DDE5] text-[#6C344A]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-[#6B5F75]">Role</p>
                <p className="font-medium capitalize text-[#342D3A]">{user.role}</p>
              </div>
            </div>
          </div>
        )}
      </section>

      {statusMessage.text && (
        <div
          role={statusMessage.type === 'error' ? 'alert' : 'status'}
          className={
            statusMessage.type === 'error' ? 'pastel-alert-error' : 'pastel-alert-success'
          }
        >
          {statusMessage.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <section className="pastel-card p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]">
            <Upload className="h-4 w-4" />
          </div>
          <h2 className="text-lg font-semibold text-[#594568]">Upload Private Document</h2>
        </div>
        <p className="mt-1.5 text-xs text-[#6B5F75]">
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
              className="block w-full cursor-pointer rounded-xl border border-[#CDBCEB] bg-[#FBF9F7] text-sm text-[#594568] transition file:mr-4 file:cursor-pointer file:border-0 file:border-r file:border-[#CDBCEB] file:bg-[#E8DDF5] file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-[#594568] hover:file:bg-[#CDBCEB] disabled:cursor-not-allowed disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="pastel-btn-primary shrink-0 px-5 py-2.5"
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
            <p className="text-xs text-[#6B5F75]">
              Selected: <span className="font-semibold text-[#594568]">{selectedFile.name}</span> (
              {formatFileSize(selectedFile.size)})
            </p>
          )}

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-[#594568]">
                <span>Uploading securely to GridFS...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8DDF5]">
                <div
                  className="h-full rounded-full bg-[#594568] transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </form>
      </section>

      <section className="pastel-card p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#594568]">Your Private Documents</h2>
            <p className="text-xs text-[#6B5F75]">
              Only documents owned by your account are listed here
            </p>
          </div>

          <button
            type="button"
            onClick={refreshDocuments}
            disabled={loadingDocs}
            className="pastel-btn-secondary px-3 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingDocs ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loadingDocs ? (
          <div className="mt-6 flex items-center justify-center py-8 text-sm text-[#594568]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#594568]" />
            Loading your documents...
          </div>
        ) : documents.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-[#CDBCEB] bg-[#FBF9F7] p-8 text-center">
            <FileText className="mx-auto h-8 w-8 text-[#9E8FB2]" />
            <p className="mt-3 text-sm font-medium text-[#594568]">No documents uploaded yet</p>
            <p className="mt-1 text-xs text-[#6B5F75]">
              Upload a PDF, DOCX, TXT, or PNG document above to store it privately in your vault.
            </p>
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-[#EDE5F4] rounded-xl border border-[#E8DDF5] bg-[#FBF9F7]">
            {documents.map((doc) => {
              const isConfirming = confirmingId === doc.id;
              const isDeleting = deletingId === doc.id;
              const isDownloading = downloadingId === doc.id;
              const formatLabel = MIME_LABELS[doc.mimeType] || 'FILE';

              return (
                <li
                  key={doc.id}
                  className="flex flex-col justify-between gap-4 bg-white/80 p-4 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-[#F3EBDD]/40 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#CDBCEB] bg-[#E8DDF5] text-[#594568]">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[#342D3A]">
                          {doc.originalName}
                        </p>
                        <span className="pastel-badge-beige">{formatLabel}</span>
                        <span className="pastel-badge-lilac">
                          <Lock className="h-3 w-3" />
                          Private
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#6B5F75]">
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
                          className="pastel-btn-blue"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadDocument(doc)}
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
                        <button
                          type="button"
                          onClick={() => setSharingDoc(doc)}
                          className="pastel-btn-pink"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Share
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuditDoc(doc)}
                          className="pastel-btn-secondary px-3 py-1.5 text-xs"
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
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D48BA2] bg-[#EA9AB2] px-3 py-1.5 text-xs font-semibold text-[#342D3A] transition hover:bg-[#E187A2] disabled:opacity-60"
                        >
                          {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingId(null)}
                          disabled={isDeleting}
                          className="pastel-btn-secondary px-3 py-1.5 text-xs"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingId(doc.id)}
                        className="pastel-btn-danger"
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
