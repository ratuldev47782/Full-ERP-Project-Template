// frontend/app/(CAD-Pages)/cad-tackpack/page.js

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw, Search } from 'lucide-react';
import AppShell, { API_URL } from '../../components/AppShell';
import { fmtSize } from '../../components/TackpackUpload';

/*
 * CAD Tackpack List: the Tackpacks that the R&D Style List sent to CAD.
 * Every row shows the style information, the Tackpack file information and a
 * download action. Search works by style no, model and season.
 */

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls =
  'w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-[13px] text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25';
const btnSecondary = `rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 ${focus}`;
const btnSmall = `inline-block whitespace-nowrap rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 ${focus}`;
const th = 'px-3 py-2.5 font-medium whitespace-nowrap';
const td = 'px-3 py-2 align-top';
const thead = 'sticky top-0 z-10 border-b border-zinc-300 bg-zinc-50 text-zinc-500';

const API = `${API_URL}/api`;
const authHeaders = (user) => ({ 'x-user-id': user?.id || '' });

const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : '—';

const emptyFilters = { styleNo: '', modelCode: '', season: '' };

function CadTackpackList({ user }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(emptyFilters);
  const [message, setMessage] = useState(null);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  const load = useCallback(
    async (u, f) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        Object.entries(f).forEach(([key, value]) => {
          if (String(value).trim()) qs.set(key, String(value).trim());
        });
        const res = await fetch(`${API}/cad/tackpacks?${qs}`, { headers: authHeaders(u) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || data.message || 'Could not load the Tackpacks.');
        setRows(data.tackpacks || []);
        setMessage(null);
      } catch (err) {
        setMessage({ type: 'error', text: err.message });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Debounced search, so the list filters while the user types.
  useEffect(() => {
    const t = setTimeout(() => load(user, filters), 350);
    return () => clearTimeout(t);
  }, [load, user, filters]);

  const clear = () => setFilters(emptyFilters);

  return (
    <div className="text-zinc-900">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-zinc-900">CAD Tackpack List</h2>
          <p className="mt-0.5 text-sm tabular-nums text-zinc-500">
            {loading ? 'Loading…' : `${rows.length} Tackpack${rows.length === 1 ? '' : 's'} sent from R&D`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => load(user, filters)}
          disabled={loading}
          className={btnSecondary}
          title="Reload the list"
        >
          <span className="inline-flex items-center gap-2">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            Refresh
          </span>
        </button>
      </div>

      {message ? (
        <div
          role="status"
          className={`mb-4 rounded-md border border-l-4 border-zinc-300 bg-white px-4 py-2.5 text-sm ${
            message.type === 'ok' ? 'border-l-teal-700 text-zinc-800' : 'border-l-red-700 text-red-700'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <section className="rounded-md border border-zinc-300 bg-white">
        <div className="flex flex-wrap items-end gap-3 border-b border-zinc-200 px-4 py-3">
          <div className="w-full sm:w-40">
            <label className="mb-0.5 block text-xs font-medium text-zinc-700">Style no</label>
            <input value={filters.styleNo} onChange={set('styleNo')} placeholder="e.g. HKD123" className={inputCls} />
          </div>
          <div className="w-full sm:w-40">
            <label className="mb-0.5 block text-xs font-medium text-zinc-700">Model</label>
            <input value={filters.modelCode} onChange={set('modelCode')} placeholder="e.g. M01" className={inputCls} />
          </div>
          <div className="w-full sm:w-40">
            <label className="mb-0.5 block text-xs font-medium text-zinc-700">Season</label>
            <input value={filters.season} onChange={set('season')} placeholder="e.g. SS 2026" className={inputCls} />
          </div>
          <button type="button" onClick={clear} className={btnSmall} disabled={loading}>
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
            </span>
          </button>
        </div>

        <div className="overflow-auto">
          <table className="w-full min-w-[1380px] text-left text-[13px]">
            <thead className={thead}>
              <tr>
                <th className={th}>Style no</th>
                <th className={th}>Model</th>
                <th className={th}>Product description</th>
                <th className={th}>Customer</th>
                <th className={th}>Season</th>
                <th className={th}>Tackpack file name</th>
                <th className={`${th} text-right`}>File size</th>
                <th className={th}>Uploaded date</th>
                <th className={th}>Uploaded by</th>
                <th className={th}>Upload status</th>
                <th className={th}>CAD status</th>
                <th className={th}>Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 tabular-nums text-zinc-800">
              {loading ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-sm text-zinc-500">
                    Loading Tackpacks…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-sm text-zinc-500">
                    No Tackpack found. Send a style from the R&amp;D Style List with Send to CAD.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.styleId} className="hover:bg-zinc-50">
                    <td className={`${td} whitespace-nowrap font-semibold text-zinc-900`}>{r.styleNo}</td>
                    <td className={`${td} whitespace-nowrap font-semibold`}>{r.modelCode}</td>
                    <td className={`${td} min-w-[220px] max-w-[320px] whitespace-pre-wrap text-zinc-700`}>
                      {r.productDescription || '—'}
                    </td>
                    <td className={td}>{r.customer}</td>
                    <td className={`${td} whitespace-nowrap`}>{r.season}</td>
                    <td className={`${td} whitespace-nowrap`}>{r.tackpack?.fileName || '—'}</td>
                    <td className={`${td} whitespace-nowrap text-right`}>{r.tackpack ? fmtSize(r.tackpack.size) : '—'}</td>
                    <td className={`${td} whitespace-nowrap`}>{r.tackpack ? fmtDate(r.tackpack.uploadedAt) : '—'}</td>
                    <td className={`${td} whitespace-nowrap`}>{r.tackpack?.uploadedBy || '—'}</td>
                    <td className={td}>
                      <span
                        className={`inline-block whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-medium ${
                          r.uploadStatus === 'Uploaded'
                            ? 'border-teal-300 bg-teal-50 text-teal-800'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {r.uploadStatus}
                      </span>
                    </td>
                    <td className={td}>
                      {r.tackpackChanged ? (
                        <>
                          <span className="inline-block whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                            Tackpack changed
                          </span>
                          <p className="mt-1 text-[11px] text-zinc-500">
                            New file after send{r.tackpack?.version > 1 ? ` · v${r.tackpack.version}` : ''}
                          </p>
                        </>
                      ) : (
                        <span className="inline-block whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                          New R&amp;D Style
                        </span>
                      )}
                    </td>
                    <td className={td}>
                      {r.tackpack ? (
                        <a href={`${API_URL}${r.tackpack.path}`} className={btnSmall}>
                          <span className="inline-flex items-center gap-1.5">
                            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download
                          </span>
                        </a>
                      ) : (
                        <span className="inline-block cursor-not-allowed whitespace-nowrap rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-400">
                          No file
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function CadTackpackPage() {
  return <AppShell>{({ user }) => <CadTackpackList user={user} />}</AppShell>;
}
