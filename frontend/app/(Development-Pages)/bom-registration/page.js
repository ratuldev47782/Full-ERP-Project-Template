'use client';

import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Loader2, Plus, Save, Search, Trash2 } from 'lucide-react';
import AppShell, { API_URL, isAdminUser } from '../../components/AppShell';

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls = 'w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25 disabled:bg-zinc-50';
const btn = `rounded-md border px-3 py-1 text-xs font-medium disabled:opacity-60 ${focus}`;
const btnSecondary = `${btn} border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`;
const btnPrimary = `${btn} border-teal-800 bg-teal-800 text-white hover:bg-teal-900`;
const th = 'border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-center text-[10px] font-medium whitespace-nowrap text-zinc-600';
const td = 'border border-zinc-300 p-0';
const cell = 'block h-5 w-full bg-transparent px-1.5 text-[11px] text-zinc-900 outline-none focus:bg-teal-50 focus:ring-2 focus:ring-inset focus:ring-teal-700 disabled:text-zinc-700';

const API = `${API_URL}/api`;
const CATEGORIES = ['Fabric', 'Accessories', 'Print & Embroidery', 'Packing', 'Others'];
const UNITS = ['Yard', 'Meter', 'Pcs', 'Kg', 'Cone', 'Set', 'Roll', 'Sheet']; // TODO: your real units

// Category is not a column: every category has its own section.
const COLS = [
  { key: 'gmtsModel', label: 'GMTS Model', w: 110 },
  { key: 'materialName', label: 'Material Name', w: 170, required: true },
  { key: 'materialModelCode', label: 'Material Model Code', w: 140 },
  { key: 'materialDescription', label: 'Material Description', w: 220 },
  { key: 'articleCode', label: 'Article Code', w: 110 },
  { key: 'materialColorName', label: 'Material Color Name', w: 140 },
  { key: 'cuttableWidth', label: 'Cuttable Width', w: 110 },
  { key: 'wastage', label: 'Wastage %', type: 'number', w: 85 },
  { key: 'size', label: 'Size', w: 90 },
  { key: 'unit', label: 'Unit', type: 'select', options: UNITS, w: 85, required: true },
  { key: 'supplier', label: 'Supplier', w: 140 },
  { key: 'countryOrigin', label: 'Country Origin', w: 120 },
];

const emptyRow = (category) => ({ category, ...Object.fromEntries(COLS.map((c) => [c.key, c.type === 'number' ? 0 : ''])) });
const authHeaders = (user) => ({ 'x-user-id': user?.id || '' });
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : '—');

// Same fields as the R&D Style List (Image is rendered separately).
const INFO = [
  ['Style no', (s) => s.styleNo], ['Customer', (s) => s.customer], ['Brand', (s) => s.brandName], ['Season', (s) => s.season],
  ['Buyer developer', (s) => s.buyerDeveloper], ['HKD developer', (s) => s.hkdDeveloper], ['Model code', (s) => s.modelCode], ['Color', (s) => s.colorName],
  ['Product type', (s) => s.productType], ['Sample type', (s) => s.sampleType], ['Qty', (s) => s.orderQty], ['Order date', (s) => fmtDate(s.orderDate)],
  ['Submission', (s) => fmtDate(s.submissionDate)], ['Registered by', (s) => s.registeredBy?.username], ['Created', (s) => fmtDate(s.createdAt)],
  [
    'Size breakdown',
    (s) => (s.sizes || []).map((z, i) => (
      <span key={i} className="mr-1 inline-block rounded-md border border-zinc-300 bg-white px-1.5 text-xs">
        {z.size} <span className="text-teal-800">×{z.qty}</span>
      </span>
    )),
  ],
  ['Description', (s) => s.description],
];

function BomRegistration({ user }) {
  const [styles, setStyles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [rows, setRows] = useState([]); // flat list, each row carries its category
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [bomDoc, setBomDoc] = useState(null);
  const [bomLoading, setBomLoading] = useState(false);

  const selected = useMemo(() => styles.find((s) => s.id === selectedId) || null, [styles, selectedId]);
  // New BOM: anyone signed in. Existing BOM: its creator or an admin.
  const canEdit = Boolean(selected) && !bomLoading && (!bomDoc || isAdminUser(user) || String(bomDoc.registeredBy?.userId) === String(user?.id));

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/styles`, { headers: authHeaders(user) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Could not load styles.');
        setStyles(data.styles || []);
      } catch (err) {
        setMessage({ type: 'error', text: err.message });
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const q = query.trim().toLowerCase();
  const results = q
    ? styles.filter((s) => [s.styleNo, s.customer, s.brandName, s.colorName, s.modelCode, s.season].some((v) => (v || '').toLowerCase().includes(q))).slice(0, 8)
    : [];

  const loadRows = (doc) => setRows((doc?.rows || []).map((r) => ({ ...r })));

  const choose = async (s) => {
    if (dirty && !window.confirm('You have unsaved BOM changes. Discard them?')) return;
    setSelectedId(s.id);
    setRows([]);
    setBomDoc(null);
    setDirty(false);
    setMessage(null);
    setQuery('');
    setBomLoading(true);
    try {
      const res = await fetch(`${API}/bom?styleNo=${encodeURIComponent(s.styleNo)}&modelCode=${encodeURIComponent(s.modelCode)}`, { headers: authHeaders(user) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not load the BOM.');
      setBomDoc(data.bom);
      loadRows(data.bom);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBomLoading(false);
    }
  };

  /* ---------- rows ---------- */
  const edit = (fn) => {
    setRows(fn);
    setDirty(true);
  };
  const setCell = (i, key, v) => edit((rs) => rs.map((r, idx) => (idx === i ? { ...r, [key]: v } : r)));
  const addRow = (cat) => edit((rs) => [...rs, emptyRow(cat)]);
  const removeRow = (i) => edit((rs) => rs.filter((_, idx) => idx !== i));
  const revert = () => {
    loadRows(bomDoc);
    setDirty(false);
    setMessage(null);
  };

  /* ---------- Excel behaviour ---------- */
  const onKey = (e, ci, r, c) => {
    const go = (dr) => {
      const el = document.querySelector(`[data-cell="${ci}-${r + dr}-${c}"]`);
      if (!el) return;
      e.preventDefault();
      el.focus();
      el.select?.();
    };
    if (e.key === 'Enter') go(e.shiftKey ? -1 : 1);
    else if (e.target.type === 'text' && e.key === 'ArrowDown') go(1);
    else if (e.target.type === 'text' && e.key === 'ArrowUp') go(-1);
  };

  // Paste a block of cells copied from Excel.
  const onPaste = (e, cat, r, c) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();
    const grid = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    edit((rs) => {
      const next = rs.map((x) => ({ ...x }));
      const idxs = next.map((x, i) => (x.category === cat ? i : -1)).filter((i) => i >= 0);
      grid.forEach((line, dr) => {
        let gi = idxs[r + dr];
        if (gi === undefined) {
          next.push(emptyRow(cat));
          gi = next.length - 1;
          idxs.push(gi);
        }
        line.forEach((val, dc) => {
          const col = COLS[c + dc];
          if (!col) return;
          const v = val.trim();
          next[gi][col.key] = col.type === 'number' ? Number(v) || 0 : col.type === 'select' ? col.options.find((o) => o.toLowerCase() === v.toLowerCase()) || '' : v;
        });
      });
      return next;
    });
  };

  /* ---------- save ---------- */
  const validate = () => {
    for (const cat of CATEGORIES) {
      const list = rows.filter((r) => r.category === cat);
      for (let n = 0; n < list.length; n++) {
        const missing = COLS.find((c) => c.required && !String(list[n][c.key] ?? '').trim());
        if (missing) return `${cat} row ${n + 1}: ${missing.label} is required.`;
        const w = Number(list[n].wastage);
        if (Number.isNaN(w) || w < 0 || w > 100) return `${cat} row ${n + 1}: Wastage % must be between 0 and 100.`;
      }
    }
    return null;
  };

  const save = async () => {
    const problem = validate();
    if (problem) return setMessage({ type: 'error', text: problem });
    setSaving(true);
    setMessage(null);
    try {
      const sorted = rows.map((r) => ({ ...r, wastage: Number(r.wastage) || 0 })).sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
      const res = await fetch(`${API}/bom`, {
        method: 'PUT',
        headers: { ...authHeaders(user), 'Content-Type': 'application/json' },
        body: JSON.stringify({ styleNo: selected.styleNo, modelCode: selected.modelCode, rows: sorted }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not save the BOM.');
      setBomDoc(data.bom);
      loadRows(data.bom);
      setDirty(false);
      setMessage({ type: 'ok', text: `BOM saved for style ${data.bom.styleNo} / model ${data.bom.modelCode}.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };


  return (
    <div className="text-zinc-900">
      <h2 className="text-lg font-semibold">Development BOM Registration</h2>

      {/* Search */}
      <div className="relative my-2 max-w-xl">
        <Search className="absolute left-2.5 top-1.5 h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={loading}
          aria-label="Search development style"
          placeholder={loading ? 'Loading styles…' : 'Search style no, color, customer, brand, model code'}
          className={`${inputCls} pl-8`}
        />
        {q ? (
          <ul className="absolute z-30 mt-1 w-full divide-y divide-zinc-200 rounded-md border border-zinc-300 bg-white shadow-sm">
            {results.length === 0 ? (
              <li className="px-3 py-2 text-xs text-zinc-500">No styles match your search.</li>
            ) : (
              results.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => choose(s)} className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-zinc-50 ${focus}`}>
                    <span className="font-semibold">{s.styleNo} <span className="font-normal text-zinc-600">· {s.colorName}</span></span>
                    <span className="truncate text-zinc-500">{s.customer} · {s.season}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      {message ? (
        <div role="status" className={`mb-3 rounded-md border border-l-4 border-zinc-300 bg-white px-3 py-1.5 text-xs ${message.type === 'ok' ? 'border-l-teal-700' : 'border-l-red-700 text-red-700'}`}>
          {message.text}
        </div>
      ) : null}

      {!selected ? (
        <div className="rounded-md border border-dashed border-zinc-300 bg-white px-4 py-8 text-center text-xs text-zinc-500">
          {loading ? 'Loading styles…' : 'Search and select a development style to start.'}
        </div>
      ) : (
        <>
          {/* R&D info (read-only) */}
          <section className="mb-2 flex gap-2 rounded-md border border-zinc-300 bg-white p-2">
            {selected.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`${API_URL}${selected.image}`} alt={`Style ${selected.styleNo}`} className="h-16 w-16 shrink-0 rounded-md border border-zinc-300 bg-zinc-50 object-contain" />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 text-zinc-400">
                <ImagePlus className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="grid flex-1 grid-cols-2 gap-1 md:grid-cols-4 lg:grid-cols-8">
              {INFO.map(([label, render]) => {
                const wide = label === 'Size breakdown' ? 'col-span-2 lg:col-span-4' : label === 'Description' ? 'col-span-full lg:col-span-4' : '';
                return (
                  <div key={label} className={`min-w-0 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 ${wide}`}>
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-zinc-500">{label}</p>
                    <div className={`text-xs ${wide ? 'whitespace-pre-wrap text-zinc-700' : 'truncate font-semibold text-zinc-900'}`}>{render(selected) || '—'}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Toolbar */}
          <div className="sticky top-0 z-20 mb-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-300 bg-white px-3 py-1">
            <p className="text-xs text-zinc-500">
              <span className="font-semibold text-zinc-900">BOM</span> · style {selected.styleNo} + model {selected.modelCode} · <span className="tabular-nums">{rows.length}</span> rows
              {bomDoc?.registeredBy?.username ? ` · by ${bomDoc.registeredBy.username}` : ''}
              {dirty ? ' · unsaved changes' : ''}
              {!canEdit && !bomLoading ? ' · view only' : ''}
              {canEdit ? ' · Enter/↑↓ move, paste from Excel works' : ''}
            </p>
            {canEdit ? (
              <div className="flex gap-2">
                <button type="button" onClick={revert} disabled={!dirty || saving} className={btnSecondary}>Revert</button>
                <button type="button" onClick={save} disabled={!dirty || saving} className={btnPrimary}>
                  <span className="inline-flex items-center gap-1.5">
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                    {saving ? 'Saving…' : 'Save BOM'}
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          {bomLoading ? (
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading BOM…
            </div>
          ) : (
            <div className="space-y-1.5">
              {CATEGORIES.map((cat, ci) => {
                const items = rows.map((row, i) => ({ row, i })).filter((x) => x.row.category === cat);
                return (
                  <section key={cat} className="rounded-md border border-zinc-300 bg-white">
                    <div className="flex items-center justify-between border-b border-zinc-300 bg-zinc-50 px-2 py-0.5">
                      <h4 className="text-xs font-semibold">
                        {cat} <span className="font-normal tabular-nums text-zinc-500">({items.length})</span>
                      </h4>
                      {canEdit ? (
                        <button type="button" onClick={() => addRow(cat)} className={`${btnSecondary} py-0.5`}>
                          <span className="inline-flex items-center gap-1"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add row</span>
                        </button>
                      ) : null}
                    </div>
                    <div className="overflow-auto">
                      <table className="border-collapse text-left">
                        <thead>
                          <tr>
                            <th className={`${th} w-9`}>SL</th>
                            {COLS.map((c) => (
                              <th key={c.key} className={th} style={{ minWidth: c.w }}>
                                {c.label}{c.required ? <span className="text-red-700"> *</span> : null}
                              </th>
                            ))}
                            {canEdit ? <th className={`${th} w-8`} /> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {items.length === 0 ? (
                            <tr>
                              <td colSpan={COLS.length + 2} className="border border-zinc-300 px-3 py-1 text-center text-xs text-zinc-500">
                                No {cat} rows.{canEdit ? ' Add a row or paste cells from Excel.' : ''}
                              </td>
                            </tr>
                          ) : (
                            items.map(({ row, i }, r) => (
                              <tr key={i}>
                                <td className="border border-zinc-300 bg-zinc-100 text-center text-[11px] tabular-nums text-zinc-500">{r + 1}</td>
                                {COLS.map((c, k) => {
                                  const num = c.type === 'number';
                                  const common = {
                                    'data-cell': `${ci}-${r}-${k}`,
                                    'aria-label': `${c.label} ${cat} row ${r + 1}`,
                                    value: row[c.key] ?? '',
                                    onChange: (e) => setCell(i, c.key, e.target.value),
                                    onKeyDown: (e) => onKey(e, ci, r, k),
                                    disabled: !canEdit,
                                    className: `${cell} ${num ? 'text-right tabular-nums' : ''}`,
                                  };
                                  return (
                                    <td key={c.key} className={td} style={{ minWidth: c.w }}>
                                      {c.type === 'select' ? (
                                        <select {...common}>
                                          <option value="" />
                                          {c.options.map((o) => <option key={o}>{o}</option>)}
                                        </select>
                                      ) : (
                                        <input {...common} type={num ? 'number' : 'text'} min={num ? 0 : undefined} max={num ? 100 : undefined} step={num ? 'any' : undefined} onPaste={(e) => onPaste(e, cat, r, k)} />
                                      )}
                                    </td>
                                  );
                                })}
                                {canEdit ? (
                                  <td className={td}>
                                    <button type="button" onClick={() => removeRow(i)} aria-label={`Delete ${cat} row ${r + 1}`} className={`h-5 w-full text-red-700 hover:bg-red-50 ${focus}`}>
                                      <Trash2 className="mx-auto h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </td>
                                ) : null}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function BomRegistrationPage() {
  return <AppShell>{({ user }) => <BomRegistration user={user} />}</AppShell>;
}