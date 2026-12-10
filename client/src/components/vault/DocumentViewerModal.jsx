import { useEffect, useState } from 'react';
import { AlertCircle, Download, FileText, Loader2, X } from 'lucide-react';

export default function DocumentViewerModal({
  document: doc,
  blob,
  loading,
  error,
  allowDownload = true,
  onClose,
  onDownload,
}) {
  const [objectUrl, setObjectUrl] = useState('');
  const [textContent, setTextContent] = useState('');

  useEffect(() => {
    if (!blob || !doc) {
      return undefined;
    }

    if (doc.mimeType === 'text/plain') {
      let active = true;
      blob.text().then((text) => {
        if (active) {
          setTextContent(text);
        }
      });
      return () => {
        active = false;
        setTextContent('');
      };
    }

    const url = URL.createObjectURL(blob);
    const frameId = requestAnimationFrame(() => {
      setObjectUrl(url);
    });

    return () => {
      cancelAnimationFrame(frameId);
      setObjectUrl('');
      URL.revokeObjectURL(url);
    };
  }, [blob, doc]);

  if (!doc) return null;

  return (
    <div
      className="pastel-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${doc.originalName}`}
    >
      <div className="pastel-modal-panel flex max-h-[90vh] max-w-4xl flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-[#E8DDF5] bg-[#FBF9F7] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#BDD7F2] bg-[#DCEBFA] text-[#2E4C6B]">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-[#594568]">{doc.originalName}</h3>
              <p className="text-xs text-[#6B5F75]">
                Authenticated private stream • Never exposed via public URL
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {allowDownload && (
              <button
                type="button"
                onClick={() => onDownload(doc)}
                className="pastel-btn-primary px-3 py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="rounded-xl border border-[#E4D9C8] bg-white p-1.5 text-[#594568] transition hover:bg-[#F3EBDD]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#FBF9F7]/50 p-5">
          {loading && (
            <div className="flex min-h-72 items-center justify-center text-sm text-[#594568]">
              <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-[#594568]" />
              Streaming document securely...
            </div>
          )}

          {!loading && error && (
            <div className="pastel-alert-error mx-auto max-w-lg p-5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="space-y-3">
                <p>{error}</p>
                {allowDownload && (
                  <button
                    type="button"
                    onClick={() => onDownload(doc)}
                    className="pastel-btn-primary px-3 py-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Instead
                  </button>
                )}
              </div>
            </div>
          )}

          {!loading && !error && blob && (
            <>
              {doc.mimeType === 'application/pdf' && objectUrl && (
                <iframe
                  title={doc.originalName}
                  src={objectUrl}
                  className="h-[68vh] w-full rounded-xl border border-[#CDBCEB] bg-white shadow-xs"
                />
              )}

              {doc.mimeType === 'image/png' && objectUrl && (
                <div className="flex items-center justify-center rounded-xl border border-[#E8DDF5] bg-white p-4 shadow-xs">
                  <img
                    src={objectUrl}
                    alt={doc.originalName}
                    className="max-h-[66vh] rounded-lg object-contain"
                  />
                </div>
              )}

              {doc.mimeType === 'text/plain' && (
                <pre className="max-h-[68vh] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[#E8DDF5] bg-white p-4 font-mono text-xs leading-relaxed text-[#342D3A] shadow-xs">
                  {textContent}
                </pre>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
