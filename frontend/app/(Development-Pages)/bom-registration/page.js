// frontend/app/(Development-Pages)/bom-registration/page.js

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2, Plus, Save, Search, Trash2 } from 'lucide-react';
import AppShell, { API_URL, isAdminUser } from '../../components/AppShell';

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls = 'w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25 disabled:bg-zinc-50';
const btn = `rounded-md border px-3 py-1 text-xs font-medium disabled:opacity-60 ${focus}`;
const btnSecondary = `${btn} border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`;
const btnDanger = `${btn} border-red-300 bg-white text-red-700 hover:bg-red-50`;
const btnPrimary = `${btn} border-teal-800 bg-teal-800 text-white hover:bg-teal-900`;
const th = 'border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-center text-[10px] font-medium text-zinc-600';
const td = 'border border-zinc-300 p-0';
const cell = 'block h-5 w-full bg-transparent px-1.5 text-[11px] text-zinc-900 outline-none focus:bg-teal-50 focus:ring-2 focus:ring-inset focus:ring-teal-700 disabled:text-zinc-700';
const calcCell = 'border border-zinc-300 bg-zinc-50 px-1.5 text-right text-[11px] tabular-nums';

const API = `${API_URL}/api`;
const CATEGORIES = ['Fabric', 'Accessories', 'Print & Embroidery', 'Packing', 'Others'];
const UNITS = ['Yard', 'Meter', 'Pcs', 'Kg', 'Cone', 'Set', 'Roll', 'Sheet']; // TODO: your real units

// Category is not a column: every category has its own section.
// Consumption sits right before Wastage %, so Excel pastes must follow this order.
const COLS = [
  { key: 'gmtsModel', label: 'GMTS Model', w: 110 },
  { key: 'materialName', label: 'Material Name', w: 170, required: true },
  { key: 'materialModelCode', label: 'Material Model Code', w: 140 },
  { key: 'materialDescription', label: 'Material Description', w: 220 },
  { key: 'articleCode', label: 'Article Code', w: 110 },
  { key: 'materialColorName', label: 'Material Color Name', w: 140 },
  { key: 'cuttableWidth', label: 'Cuttable Width', w: 110 },
  { key: 'consumption', label: 'Consumption (per pc)', type: 'number', w: 120 },
  { key: 'wastage', label: 'Wastage %', type: 'number', max: 100, w: 85 },
  { key: 'size', label: 'Size', w: 90 },
  { key: 'unit', label: 'Unit', type: 'select', options: UNITS, w: 85, required: true },
  { key: 'supplier', label: 'Supplier', w: 140 },
  { key: 'countryOrigin', label: 'Country Origin', w: 120 },
];

// Calculated, read-only columns shown after the editable ones.
const CALC_COLS = ['Required Qty', 'Ordered Qty', 'Remaining Qty'];
const SL_W = 36;
const CALC_W = 96;
const ACTION_W = 32;

const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
const fmtQty = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 3 });

// rowId is added by the server when the BOM is saved.
const emptyRow = (category) => ({ category, ...Object.fromEntries(COLS.map((c) => [c.key, c.type === 'number' ? 0 : ''])) });
const authHeaders = (user) => ({ 'x-user-id': user?.id || '' });
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : '—');

// A BOM belongs to one style record: style no + model code + season.
const bomQuery = (s) => `styleNo=${encodeURIComponent(s.styleNo)}&modelCode=${encodeURIComponent(s.modelCode)}&season=${encodeURIComponent(s.season)}`;

// Info card content: four groups of label / value rows.
const infoGroups = (s) => [
  {
    title: 'Style',
    rows: [
      ['Customer', s.customer],
      ['Brand', s.brandName],
      ['Season', s.season],
      ['Product type', s.productType],
      ['Sample type', s.sampleType],
    ],
  },
  {
    title: 'Team',
    rows: [
      ['Buyer developer', s.buyerDeveloper],
      ['HKD developer', s.hkdDeveloper],
      ['Registered by', s.registeredBy?.username],
      ['Created', fmtDate(s.createdAt)],
    ],
  },
  {
    title: 'Schedule',
    rows: [
      ['Order date', fmtDate(s.orderDate)],
      ['Submission date', fmtDate(s.submissionDate)],
      ['Model code', s.modelCode],
      ['Color', s.colorName],
    ],
  },
  {
    title: 'Quantity',
    rows: [['Sample qty', `${fmtQty(s.orderQty)} pcs`]],
  },
];

function InfoCard({ style: s }) {
  return (
    <section className="mb-2 overflow-hidden rounded-md border border-zinc-300 bg-white">
      {/* Identity */}
      <div className="flex flex-wrap items-center gap-4 border-b border-zinc-200 bg-zinc-50 p-3">
        {s.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`${API_URL}${s.image}`} alt={`Style ${s.styleNo}`} className="h-20 w-20 shrink-0 rounded-md border border-zinc-300 bg-white object-contain" />
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 text-zinc-400">
            <ImagePlus className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="text-2xl font-semibold tabular-nums text-zinc-900">{s.styleNo}</h3>
            <span className="rounded-md border border-zinc-300 bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-700">Model {s.modelCode}</span>
            <span className="rounded-md border border-teal-700 bg-white px-2 py-0.5 text-xs font-medium text-teal-800">{s.colorName}</span>
          </div>
          <p className="mt-1 text-sm text-zinc-700">
            <span className="font-medium text-zinc-900">{s.customer}</span>
            <span className="mx-2 text-zinc-300">|</span>
            <span>{s.brandName}</span>
            <span className="mx-2 text-zinc-300">|</span>
            <span>{s.season}</span>
          </p>
          {s.description ? <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-zinc-500">{s.description}</p> : null}
        </div>
        <div className="shrink-0 rounded-md border border-teal-700/30 bg-teal-50 px-4 py-2 text-right">
          <p className="text-xs text-teal-800">BOM quantity basis</p>
          <p className="text-2xl font-semibold tabular-nums text-teal-900">{fmtQty(s.orderQty)}</p>
          <p className="text-xs text-zinc-500">pcs, this style record</p>
        </div>
      </div>

      {/* Details */}
      <div className="grid divide-zinc-200 md:grid-cols-2 md:divide-x xl:grid-cols-4">
        {infoGroups(s).map((group) => (
          <div key={group.title} className="px-3 py-2">
            <h4 className="mb-1 text-xs font-semibold text-teal-800">{group.title}</h4>
            <dl className="divide-y divide-zinc-100">
              {group.rows.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 py-1">
                  <dt className="shrink-0 text-xs text-zinc-500">{label}</dt>
                  <dd className="min-w-0 truncate text-right text-[13px] font-medium text-zinc-900" title={String(value ?? '')}>
                    {value || '—'}
                  </dd>
                </div>
              ))}
            </dl>
            {group.title === 'Quantity' ? (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {(s.sizes || []).map((z, i) => (
                  <span key={`${z.size}-${i}`} className="whitespace-nowrap rounded-md border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 text-xs tabular-nums text-zinc-700">
                    {z.size} <span className="text-teal-800">×{z.qty}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function BomRegistration({ user }) {
  const [styles, setStyles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [rows, setRows] = useState([]); // flat list, each row carries its category
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState(null);
  const [bomDoc, setBomDoc] = useState(null);
  const [bomLoading, setBomLoading] = useState(false);
  const autoOpened = useRef(false);

  const selected = useMemo(() => styles.find((s) => s.id === selectedId) || null, [styles, selectedId]);
  const isCreatorOrAdmin = Boolean(bomDoc) && (isAdminUser(user) || String(bomDoc.registeredBy?.userId) === String(user?.id));
  // New BOM: anyone signed in. Existing BOM: its creator or an admin.
  const canEdit = Boolean(selected) && !bomLoading && (!bomDoc || isCreatorOrAdmin);
  const canDelete = Boolean(selected) && !bomLoading && isCreatorOrAdmin;

  // One BOM belongs to one style record (style no + model code + season),
  // so the quantity used for Required Qty is that record's own sample qty.
  const groupQty = selected ? Number(selected.orderQty) || 0 : 0;

  // Required Qty = Consumption x sample qty x (1 + Wastage % / 100). Updates while typing.
  const requiredOf = (row) => round3((Number(row.consumption) || 0) * groupQty * (1 + (Number(row.wastage) || 0) / 100));

  // Every category table has the same fixed width, so one scrollbar moves all of them together.
  const tableWidth = SL_W + COLS.reduce((n, c) => n + c.w, 0) + CALC_COLS.length * CALC_W + (canEdit ? ACTION_W : 0);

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
      const res = await fetch(`${API}/bom?${bomQuery(s)}`, { headers: authHeaders(user) });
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

  // Coming from the R&D Style List (?style=<id>): open that style's BOM automatically.
  useEffect(() => {
    if (autoOpened.current || loading || styles.length === 0) return;
    autoOpened.current = true;
    const id = new URLSearchParams(window.location.search).get('style');
    const s = id ? styles.find((x) => x.id === id) : null;
    if (s) choose(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, styles]);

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
    else if ((e.target.type === 'text' || e.target.type === 'number') && e.key === 'ArrowDown') go(1);
    else if ((e.target.type === 'text' || e.target.type === 'number') && e.key === 'ArrowUp') go(-1);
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
        const k = Number(list[n].consumption);
        if (Number.isNaN(k) || k < 0) return `${cat} row ${n + 1}: Consumption cannot be negative.`;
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
      const sorted = rows
        .map((r) => ({ ...r, wastage: Number(r.wastage) || 0, consumption: Number(r.consumption) || 0 }))
        .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
      const res = await fetch(`${API}/bom`, {
        method: 'PUT',
        headers: { ...authHeaders(user), 'Content-Type': 'application/json' },
        body: JSON.stringify({ styleNo: selected.styleNo, modelCode: selected.modelCode, season: selected.season, rows: sorted }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not save the BOM.');
      setBomDoc(data.bom);
      loadRows(data.bom);
      setDirty(false);
      setMessage({ type: 'ok', text: `BOM saved for style ${data.bom.styleNo} / model ${data.bom.modelCode} / ${data.bom.season}.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  /* ---------- delete the whole BOM ---------- */
  const removeBom = async () => {
    if (!window.confirm(`Delete the whole BOM of style ${selected.styleNo} / ${selected.modelCode} (${selected.season})?\n\nAll its rows will be removed. This cannot be undone.`)) return;
    setDeleting(true);
    setMessage(null);
    try {
      const res = await fetch(`${API}/bom?${bomQuery(selected)}`, { method: 'DELETE', headers: authHeaders(user) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not delete the BOM.');
      setBomDoc(null);
      setRows([]);
      setDirty(false);
      setMessage({ type: 'ok', text: `BOM of style ${selected.styleNo} / ${selected.modelCode} (${selected.season}) deleted. You can delete the style now from the R&D Style List.` });
    } catch (err) {
      window.alert(err.message); // e.g. the style is still on a purchase order
      setMessage({ type: 'error', text: err.message });
    } finally {
      setDeleting(false);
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
          placeholder={loading ? 'Loading styles…' : 'Search style no, model code, season, color, customer, brand'}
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
                    <span className="font-semibold">
                      {s.styleNo} <span className="font-normal text-zinc-600">/ {s.modelCode} · {s.season} · {s.colorName}</span>
                    </span>
                    <span className="truncate text-zinc-500">{s.customer}</span>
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
          <InfoCard style={selected} />

          {/* Toolbar */}
          <div className="sticky top-0 z-20 mb-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-300 bg-white px-3 py-1">
            <p className="text-xs text-zinc-500">
              <span className="font-semibold text-zinc-900">BOM</span> · style {selected.styleNo} + model {selected.modelCode} + {selected.season} · <span className="tabular-nums">{rows.length}</span> rows
              {bomDoc?.registeredBy?.username ? ` · by ${bomDoc.registeredBy.username}` : ''}
              {dirty ? ' · unsaved changes' : ''}
              {!canEdit && !bomLoading ? ' · view only' : ''}
              {canEdit ? ' · Enter/↑↓ move, paste from Excel works' : ''}
            </p>
            {canEdit || canDelete ? (
              <div className="flex gap-2">
                {canDelete ? (
                  <button type="button" onClick={removeBom} disabled={saving || deleting} className={btnDanger}>
                    <span className="inline-flex items-center gap-1.5">
                      {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {deleting ? 'Deleting…' : 'Delete BOM'}
                    </span>
                  </button>
                ) : null}
                {canEdit ? (
                  <>
                    <button type="button" onClick={revert} disabled={!dirty || saving} className={btnSecondary}>Revert</button>
                    <button type="button" onClick={save} disabled={!dirty || saving} className={btnPrimary}>
                      <span className="inline-flex items-center gap-1.5">
                        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                        {saving ? 'Saving…' : 'Save BOM'}
                      </span>
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>

          {bomLoading ? (
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading BOM…
            </div>
          ) : (
            // ONE horizontal scrollbar for every category.
            <div className="overflow-x-auto rounded-md border border-zinc-300 bg-white">
              <div className="w-max min-w-full">
                {CATEGORIES.map((cat, ci) => {
                  const items = rows.map((row, i) => ({ row, i })).filter((x) => x.row.category === cat);
                  return (
                    <section key={cat} className={ci > 0 ? 'border-t border-zinc-300' : ''}>
                      <div className="border-b border-zinc-300 bg-zinc-50 py-0.5">
                        {/* sticky: the title and Add row stay in view while the table scrolls sideways */}
                        <div className="sticky left-0 inline-flex items-center gap-3 px-2">
                          <h4 className="text-xs font-semibold">
                            {cat} <span className="font-normal tabular-nums text-zinc-500">({items.length})</span>
                          </h4>
                          {canEdit ? (
                            <button type="button" onClick={() => addRow(cat)} className={`${btnSecondary} py-0.5`}>
                              <span className="inline-flex items-center gap-1"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add row</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <table className="table-fixed border-collapse text-left" style={{ width: tableWidth }}>
                        <colgroup>
                          <col style={{ width: SL_W }} />
                          {COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}
                          {CALC_COLS.map((label) => <col key={label} style={{ width: CALC_W }} />)}
                          {canEdit ? <col style={{ width: ACTION_W }} /> : null}
                        </colgroup>
                        <thead>
                          <tr>
                            <th className={th}>SL</th>
                            {COLS.map((c) => (
                              <th key={c.key} className={th}>
                                {c.label}{c.required ? <span className="text-red-700"> *</span> : null}
                              </th>
                            ))}
                            {CALC_COLS.map((label) => (
                              <th key={label} className={th}>{label}</th>
                            ))}
                            {canEdit ? <th className={th} /> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {items.length === 0 ? (
                            <tr>
                              <td colSpan={COLS.length + CALC_COLS.length + 1 + (canEdit ? 1 : 0)} className="border border-zinc-300 px-3 py-1 text-xs text-zinc-500">
                                <span className="sticky left-3">No {cat} rows.{canEdit ? ' Add a row or paste cells from Excel.' : ''}</span>
                              </td>
                            </tr>
                          ) : (
                            items.map(({ row, i }, r) => {
                              const required = requiredOf(row);
                              const ordered = Number(row.orderedQty) || 0;
                              const remaining = round3(required - ordered);
                              const locked = ordered > 0; // on a purchase order
                              return (
                                <tr key={row.rowId || `new-${i}`}>
                                  <td className="border border-zinc-300 bg-zinc-100 text-center text-[11px] tabular-nums text-zinc-500">{r + 1}</td>
                                  {COLS.map((c, k) => {
                                    const num = c.type === 'number';
                                    const common = {
                                      'data-cell': `${ci}-${r}-${k}`,
                                      'aria-label': `${c.label} ${cat} row ${r + 1}`,
                                      value: row[c.key] ?? '',
                                      onChange: (e) => setCell(i, c.key, e.target.value),
                                      onKeyDown: (e) => onKey(e, ci, r, k),
                                      // supplier and unit are frozen once the material is on a PO
                                      disabled: !canEdit || (locked && (c.key === 'supplier' || c.key === 'unit')),
                                      className: `${cell} ${num ? 'text-right tabular-nums' : ''}`,
                                    };
                                    return (
                                      <td key={c.key} className={td}>
                                        {c.type === 'select' ? (
                                          <select {...common}>
                                            <option value="" />
                                            {c.options.map((o) => <option key={o}>{o}</option>)}
                                          </select>
                                        ) : (
                                          <input {...common} type={num ? 'number' : 'text'} min={num ? 0 : undefined} max={num ? c.max : undefined} step={num ? 'any' : undefined} onPaste={(e) => onPaste(e, cat, r, k)} />
                                        )}
                                      </td>
                                    );
                                  })}
                                  <td className={`${calcCell} font-semibold text-zinc-900`}>{fmtQty(required)}</td>
                                  <td className={`${calcCell} text-zinc-700`}>{fmtQty(ordered)}</td>
                                  <td className={`${calcCell} font-semibold ${remaining < 0 ? 'text-red-700' : 'text-teal-800'}`}>{fmtQty(remaining)}</td>
                                  {canEdit ? (
                                    <td className={td}>
                                      <button
                                        type="button"
                                        onClick={() => removeRow(i)}
                                        disabled={locked}
                                        title={locked ? 'On a purchase order. Cancel the PO first.' : undefined}
                                        aria-label={`Delete ${cat} row ${r + 1}`}
                                        className={`h-5 w-full text-red-700 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent ${focus}`}
                                      >
                                        <Trash2 className="mx-auto h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </td>
                                  ) : null}
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </section>
                  );
                })}
              </div>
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