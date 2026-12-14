// frontend/app/components/TackpackUpload.js

'use client';

import { useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { API_URL } from './AppShell';

/*
 * Tackpack upload / replace dialog for one R&D style.
 *
 * Large files (up to 3GB) go to the API in 8MB chunks, so the browser never
 * sends one huge request. The server joins the chunks and names the file
 * Style-Model-Season (e.g. HKD123-M01-SS2026.pdf). A new upload replaces the
 * old file of that style.
 */

const API = `${API_URL}/api`;
const MAX_SIZE = 3 * 1024 * 1024 * 1024;
const ALLOWED = /\.(pdf|zip|rar|7z)$/i;

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const btnSecondary = `rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 ${focus}`;
const btnPrimary = `rounded-md bg-teal-800 px-4 py-2 text-sm font-medium text-white hover:bg-teal-900 disabled:opacity-60 ${focus}`;

export const fmtSize = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export default function TackpackUpload({ user, style, onClose, onSaved }) {
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const cancelRef = useRef(false);
  const inputRef = useRef(null);

  const headers = { 'x-user-id': user?.id || '' };
  const current = style?.tackpack;

  const pick = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!ALLOWED.test(f.name)) {
      setError('Tackpack must be a PDF, ZIP, RAR or 7Z file.');
      return;
    }
    if (f.size > MAX_SIZE) {
      setError('Tackpack must be 3GB or smaller.');
      return;
    }
    setError(null);
    setFile(f);
  };

  const start = async () => {
    if (!file || !style) return;
    cancelRef.current = false;
    setUploading(true);
    setError(null);
    setProgress(0);
    try {
      // 1) Open the upload and get the chunk size.
      const initRes = await fetch(`${API}/styles/${style.id}/tackpack/init`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, size: file.size, mimeType: file.type }),
      });
      const initData = await initRes.json();
      if (!initRes.ok) throw new Error(initData.error || 'Could not start the upload.');

      const { uploadId, chunkSize } = initData;
      const total = Math.ceil(file.size / chunkSize);

      // 2) Send each part.
      for (let i = 0; i < total; i += 1) {
        if (cancelRef.current) throw new Error('Upload cancelled.');
        const blob = file.slice(i * chunkSize, Math.min(file.size, (i + 1) * chunkSize));
        const res = await fetch(`${API}/styles/${style.id}/tackpack/chunk/${uploadId}/${i}`, {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/octet-stream' },
          body: blob,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Part ${i + 1} of ${total} failed. Try again.`);
        }
        setProgress(Math.round(((i + 1) / total) * 100));
      }

      // 3) Join the parts on the server and save the file information.
      const res = await fetch(`${API}/styles/${style.id}/tackpack/complete`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not finish the upload.');

      onSaved?.(data.tackpack);
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const stop = () => {
    cancelRef.current = true;
    setError('Upload cancelled.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-zinc-900/40 p-3 md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tackpack-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose?.();
      }}
    >
      <div className="w-full max-w-lg rounded-md border border-zinc-300 bg-white">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
          <div>
            <h3 id="tackpack-title" className="text-sm font-semibold text-zinc-900">
              {current ? 'Replace Tackpack' : 'Upload Tackpack'}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Style {style?.styleNo} / {style?.modelCode} · {style?.season}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Close"
            className={`rounded-md p-1.5 text-zinc-500 hover:bg-zinc-50 disabled:opacity-60 ${focus}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 px-4 py-3">
          {current ? (
            <p className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
              Current file: <span className="font-medium">{current.fileName}</span> ({fmtSize(current.size)}). The new
              upload replaces it.
            </p>
          ) : null}

          <input ref={inputRef} type="file" accept=".pdf,.zip,.rar,.7z" onChange={pick} className="hidden" />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className={`flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-sm font-medium text-zinc-700 hover:border-teal-700 hover:text-teal-800 disabled:opacity-60 ${focus}`}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {file ? file.name : 'Choose a PDF, ZIP, RAR or 7Z file'}
          </button>
          <p className="text-[11px] text-zinc-500">
            The file is saved as {style ? `${String(style.styleNo).toUpperCase()}-${String(style.modelCode).toUpperCase()}-${String(style.season).replace(/\s+/g, '').toUpperCase()}` : 'Style-Model-Season'}
            .pdf (or .zip). Maximum size 3GB. Keep this window open until the upload is complete.
          </p>

          {uploading || progress > 0 ? (
            <div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200">
                <div className="h-full bg-teal-800 transition-[width] duration-200" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1 text-xs tabular-nums text-zinc-600">{progress}% uploaded</p>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-md border border-l-4 border-red-300 bg-white px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-200 px-4 py-3">
          {uploading ? (
            <button type="button" onClick={stop} className={btnSecondary}>
              Cancel upload
            </button>
          ) : (
            <button type="button" onClick={onClose} className={btnSecondary}>
              Close
            </button>
          )}
          <button type="button" onClick={start} disabled={!file || uploading} className={btnPrimary}>
            <span className="inline-flex items-center gap-2">
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : null}
              {uploading ? 'Uploading…' : current ? 'Replace file' : 'Upload file'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
