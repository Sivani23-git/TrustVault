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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${doc.originalName}`}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-5 w-5 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white">{doc.originalName}</h3>
              <p className="text-xs text-slate-400">
                Authenticated private stream • Never exposed via public URL
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {allowDownload && (
              <button
                type="button"
                onClick={() => onDownload(doc)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="rounded-lg border border-slate-700 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5">
          {loading && (
            <div className="flex min-h-72 items-center justify-center text-sm text-slate-300">
              <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-emerald-400" />
              Streaming document securely...
            </div>
          )}

          {!loading && error && (
            <div className="mx-auto max-w-lg rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                <div className="space-y-3">
                  <p>{error}</p>
                  {allowDownload && (
                    <button
                      type="button"
                      onClick={() => onDownload(doc)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Instead
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {!loading && !error && blob && (
            <>
              {doc.mimeType === 'application/pdf' && objectUrl && (
                <iframe
                  title={doc.originalName}
                  src={objectUrl}
                  className="h-[68vh] w-full rounded-lg border border-slate-800 bg-white"
                />
              )}

              {doc.mimeType === 'image/png' && objectUrl && (
                <div className="flex items-center justify-center rounded-lg border border-slate-800 bg-slate-950 p-4">
                  <img
                    src={objectUrl}
                    alt={doc.originalName}
                    className="max-h-[66vh] rounded object-contain"
                  />
                </div>
              )}

              {doc.mimeType === 'text/plain' && (
                <pre className="max-h-[68vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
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
