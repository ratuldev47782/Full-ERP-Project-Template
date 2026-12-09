// frontend/app/(Sales-Pages)/booking-bom/page.js

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2, Plus, Save, Search, Send, Trash2 } from 'lucide-react';
import AppShell, { API_URL } from '../../components/AppShell';

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls =
  'w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25 disabled:bg-zinc-50 disabled:text-zinc-500';
const btn = `rounded-md border px-3 py-1 text-xs font-medium disabled:opacity-60 ${focus}`;
const btnSecondary = `${btn} border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`;
const btnDanger = `${btn} border-red-300 bg-white text-red-700 hover:bg-red-50`;
const btnPrimary = `${btn} border-teal-800 bg-teal-800 text-white hover:bg-teal-900`;
const th = 'border border-zinc-300 bg-zinc-100 px-1.5 py-1 text-left text-[10px] font-medium text-zinc-600 whitespace-nowrap';
const td = 'border border-zinc-300 p-0';
const cell = 'block h-6 w-full bg-transparent px-1.5 text-[11px] text-zinc-900 outline-none focus:bg-teal-50 focus:ring-2 focus:ring-inset focus:ring-teal-700 disabled:text-zinc-600';
const calcCell = 'border border-zinc-300 bg-zinc-50 px-1.5 py-1 text-right text-[11px] tabular-nums whitespace-nowrap';

const API = `${API_URL}/api`;
const CATEGORIES = ['Fabric', 'Accessories', 'Print & Embroidery', 'Packing', 'Others'];
const UNITS = ['Yard', 'Meter', 'Pcs', 'Kg', 'Cone', 'Set', 'Roll', 'Sheet'];

const COLS = [
  { key: 'materialName', label: 'Material Name', w: 180, required: true },
  { key: 'materialModelCode', label: 'Material Model Code', w: 150 },
  { key: 'materialDescription', label: 'Material Description', w: 210 },
  { key: 'articleCode', label: 'Article Code', w: 110 },
  { key: 'materialColorName', label: 'Material Color Name', w: 140 },
  { key: 'cuttableWidth', label: 'Cuttable Width', w: 110 },
  { key: 'size', label: 'Size', w: 90 },
  { key: 'unit', label: 'Unit', type: 'select', options: UNITS, w: 90, required: true },
  { key: 'supplier', label: 'Supplier', w: 140 },
  { key: 'countryOrigin', label: 'Country Origin', w: 120 },
];

const STATUS_CLS = {
  Sales: 'border-teal-700/30 bg-teal-50 text-teal-800',
  CAD: 'border-amber-300 bg-amber-50 text-amber-800',
  'Sales Review': 'border-indigo-300 bg-indigo-50 text-indigo-800',
};

const fmtMoney = (n) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtQty = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 3 });
const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : '—';
const supplyLabel = (s) => (s.supplyMethod === 'Other' ? s.supplyMethodOther || 'Other' : s.supplyMethod || '—');

const authHeaders = (user) => ({ 'x-user-id': user?.id || '' });

const emptyRow = (category) => ({
  category,
  materialName: '',
  materialModelCode: '',
  materialDescription: '',
  articleCode: '',
  materialColorName: '',
  cuttableWidth: '',
  size: '',
  unit: '',
  supplier: '',
  countryOrigin: '',
  unitPrice: 0,
  consumption: 0,
});

/** Unit Price x (consumption x BOM qty). Before CAD enters consumption: Unit Price x BOM qty. */
const priceOf = (row, bomQty) => {
  const units = Number(row.consumption) > 0 ? Number(row.consumption) * bomQty : bomQty;
  return (Number(row.unitPrice) || 0) * units;
};

function Field({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-zinc-500">{label}</p>
      <p className="truncate text-[13px] font-medium text-zinc-900" title={String(value ?? '')}>
        {value === null || value === undefined || value === '' ? '—' : value}
      </p>
    </div>
  );
}

function BookingBom({ user }) {
  const [styles, setStyles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [styleId, setStyleId] = useState(null);
  const [bomId, setBomId] = useState(null);
  const [rows, setRows] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [query, setQuery] = useState('');
  const [newQty, setNewQty] = useState('');
  const [newBom, setNewBom] = useState(false);
  const openedFromUrl = useRef(false);

  const style = useMemo(() => styles.find((s) => s.id === styleId) || null, [styles, styleId]);
  const bom = useMemo(() => style?.boms.find((b) => b.bomId === bomId) || null, [style, bomId]);
  const canEdit = Boolean(bom) && bom.status !== 'CAD';
  const bomQty = Number(bom?.qty) || 0;

  const totalPrice = useMemo(() => rows.reduce((n, r) => n + priceOf(r, bomQty), 0), [rows, bomQty]);

  /* ---------- load ---------- */
  const fetchStyles = useCallback(async (u) => {
    const res = await fetch(`${API}/sales/booking`, { headers: authHeaders(u) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Could not load styles.');
    return data.styles || [];
  }, []);

  const selectStyle = (list, id) => {
    const s = list.find((x) => x.id === id) || list[0] || null;
    const b = s?.boms[0] || null;
    setStyleId(s ? s.id : null);
    setBomId(b ? b.bomId : null);
    setRows(b ? b.rows.map((r) => ({ ...r })) : []);
    setDirty(false);
  };

  useEffect(() => {
    (async () => {
      try {
        const list = await fetchStyles(user);
        setStyles(list);
        selectStyle(list, new URLSearchParams(window.location.search).get('style'));
        openedFromUrl.current = true;
      } catch (err) {
        setMessage({ type: 'error', text: err.message });
      } finally {
        setLoading(false);
      }
    })();
  }, [fetchStyles, user]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /* ---------- choose ---------- */
  const confirmDiscard = () => !dirty || window.confirm('You have unsaved BOM changes. Discard them?');

  const chooseStyle = (id) => {
    if (id === styleId || !confirmDiscard()) return;
    selectStyle(styles, id);
    setMessage(null);
  };

  const chooseBom = (id) => {
    if (id === bomId || !confirmDiscard()) return;
    const b = style.boms.find((x) => x.bomId === id) || null;
    setBomId(b ? b.bomId : null);
    setRows(b ? b.rows.map((r) => ({ ...r })) : []);
    setDirty(false);
    setMessage(null);
  };

  /* ---------- rows ---------- */
  const edit = (fn) => {
    setRows(fn);
    setDirty(true);
  };
  const setCell = (i, key, value) =>
    edit((rs) => rs.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)));
  const addRow = (cat) => edit((rs) => [...rs, emptyRow(cat)]);
  const removeRow = (i) => edit((rs) => rs.filter((_, idx) => idx !== i));

  /* ---------- save the material rows + unit prices ---------- */
  const save = async () => {
    if (!bom) return;
    const bad = rows.findIndex((r) => !String(r.materialName || '').trim() || !String(r.unit || '').trim());
    if (bad >= 0) return setMessage({ type: 'error', text: `Row ${bad + 1}: material name and unit are required.` });
    if (rows.some((r) => Number(r.unitPrice) < 0)) {
      return setMessage({ type: 'error', text: 'Unit price cannot be negative.' });
    }

    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`${API}/sales/boms/${bom.bomId}`, {
        method: 'PUT',
        headers: { ...authHeaders(user), 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not save the BOM.');

      setStyles((prev) =>
        prev.map((s) =>
          s.id !== style.id ? s : { ...s, boms: s.boms.map((b) => (b.bomId === data.bom.bomId ? data.bom : b)) }
        )
      );
      setRows(data.bom.rows.map((r) => ({ ...r })));
      setDirty(false);
      setMessage({ type: 'ok', text: `${data.bom.bomNo} saved: ${data.bom.rows.length} material rows, total ${fmtMoney(data.bom.totalPrice)}.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  /* ---------- CAD Proceed ---------- */
  const sendToCad = async () => {
    if (!bom) return;
    if (!confirmDiscard()) return;
    if (!rows.length) return setMessage({ type: 'error', text: 'Add at least one material before you send the BOM to CAD.' });
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${API}/sales/boms/${bom.bomId}/cad`, { method: 'PATCH', headers: authHeaders(user) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not send the BOM to CAD.');

      setStyles((prev) =>
        prev.map((s) =>
          s.id !== style.id ? s : { ...s, boms: s.boms.map((b) => (b.bomId === data.bom.bomId ? data.bom : b)) }
        )
      );
      setRows(data.bom.rows.map((r) => ({ ...r })));
      setDirty(false);
      setMessage({ type: 'ok', text: `${data.bom.bomNo} sent to CAD. It is now on the CAD page, and this BOM is locked for Sales.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  /* ---------- create another BOM for the same style ---------- */
  const createBom = async (e) => {
    e.preventDefault();
    if (!style) return;
    const qty = Number(newQty);
    if (!Number.isFinite(qty) || qty < 1) return setMessage({ type: 'error', text: 'BOM quantity must be at least 1.' });
    if (!confirmDiscard()) return;

    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${API}/sales/boms`, {
        method: 'POST',
        headers: { ...authHeaders(user), 'Content-Type': 'application/json' },
        body: JSON.stringify({ styleId: style.id, qty }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not create the BOM.');

      setStyles((prev) => prev.map((s) => (s.id === style.id ? { ...s, boms: [...s.boms, data.bom] } : s)));
      setBomId(data.bom.bomId);
      setRows([]);
      setDirty(false);
      setNewQty('');
      setNewBom(false);
      setMessage({ type: 'ok', text: `${data.bom.bomNo} created with ${fmtQty(data.bom.qty)} pcs. Add the materials now.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  /* ---------- delete a BOM ---------- */
  const deleteBom = async () => {
    if (!bom) return;
    if (!window.confirm(`Delete ${bom.bomNo} (${fmtQty(bom.qty)} pcs)?\n\nAll its materials will be removed. This cannot be undone.`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${API}/sales/boms/${bom.bomId}`, { method: 'DELETE', headers: authHeaders(user) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not delete the BOM.');

      const left = style.boms.filter((b) => b.bomId !== bom.bomId);
      setStyles((prev) => prev.map((s) => (s.id === style.id ? { ...s, boms: left } : s)));
      setBomId(left[0]?.bomId || null);
      setRows(left[0] ? left[0].rows.map((r) => ({ ...r })) : []);
      setDirty(false);
      setMessage({ type: 'ok', text: `${bom.bomNo} deleted.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const q = query.trim().toLowerCase();
  const filtered = styles.filter((s) =>
    [s.styleNo, s.modelCode, s.customer, s.brandName, s.season, s.colorName, s.productType]
      .some((v) => (v || '').toLowerCase().includes(q))
  );

  const tableWidth = 40 + COLS.reduce((n, c) => n + c.w, 0) + 120 + 110 + 110 + (canEdit ? 40 : 0);

  return (
    <div className="text-zinc-900">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Booking / BOM Management</h2>
          <p className="mt-0.5 text-sm text-zinc-500">
            Every registered style appears here. Sales adds the materials and the unit price; CAD adds the consumption.
          </p>
        </div>
      </div>

      {message ? (
        <div
          role="status"
          className={`mb-3 rounded-md border border-l-4 border-zinc-300 bg-white px-3 py-2 text-sm ${
            message.type === 'ok' ? 'border-l-teal-700 text-zinc-800' : 'border-l-red-700 text-red-700'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      {/* Registered styles */}
      <section className="mb-3 rounded-md border border-zinc-300 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-3 py-2">
          <h3 className="text-sm font-semibold">Registered styles</h3>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-1.5 h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search style, model, customer, season" className={`${inputCls} pl-8`} />
          </div>
        </div>

        <div className="max-h-[38vh] overflow-auto">
          <table className="w-full min-w-[1500px] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-zinc-300 bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-2 py-2 font-medium">Image</th>
                <th className="px-2 py-2 font-medium">Style no</th>
                <th className="px-2 py-2 font-medium">Model</th>
                <th className="px-2 py-2 font-medium">Season</th>
                <th className="px-2 py-2 font-medium">Color</th>
                <th className="px-2 py-2 font-medium">Customer</th>
                <th className="px-2 py-2 font-medium">Brand</th>
                <th className="px-2 py-2 font-medium">Product type</th>
                <th className="px-2 py-2 text-right font-medium">Total order qty</th>
                <th className="px-2 py-2 text-right font-medium">FOB</th>
                <th className="px-2 py-2 text-right font-medium">Total FOB</th>
                <th className="px-2 py-2 font-medium">By date</th>
                <th className="px-2 py-2 font-medium">Supply method</th>
                <th className="px-2 py-2 text-center font-medium">BOMs</th>
                <th className="px-2 py-2 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 tabular-nums">
              {loading ? (
                <tr>
                  <td colSpan={15} className="px-3 py-8 text-center text-zinc-500">
                    Loading styles…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-3 py-8 text-center text-zinc-500">
                    {styles.length === 0 ? 'No styles yet. Register a style in the Style List page first.' : 'No styles match your search.'}
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className={s.id === styleId ? 'bg-teal-50/60' : 'hover:bg-zinc-50'}>
                    <td className="px-2 py-1">
                      {s.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`${API_URL}${s.image}`} alt={`Style ${s.styleNo}`} className="h-8 w-8 rounded-md border border-zinc-300 object-cover" />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 text-zinc-400">
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1 font-semibold text-zinc-900">{s.styleNo}</td>
                    <td className="whitespace-nowrap px-2 py-1 font-semibold">{s.modelCode}</td>
                    <td className="whitespace-nowrap px-2 py-1">{s.season}</td>
                    <td className="whitespace-nowrap px-2 py-1">{s.colorName}</td>
                    <td className="whitespace-nowrap px-2 py-1">{s.customer}</td>
                    <td className="whitespace-nowrap px-2 py-1">{s.brandName}</td>
                    <td className="whitespace-nowrap px-2 py-1">{s.productType}</td>
                    <td className="whitespace-nowrap px-2 py-1 text-right font-semibold">{fmtQty(s.totalOrderQty)}</td>
                    <td className="whitespace-nowrap px-2 py-1 text-right">{fmtMoney(s.fob)}</td>
                    <td className="whitespace-nowrap px-2 py-1 text-right font-semibold text-teal-800">{fmtMoney(s.totalFob)}</td>
                    <td className="whitespace-nowrap px-2 py-1">{fmtDate(s.byDate)}</td>
                    <td className="whitespace-nowrap px-2 py-1">{supplyLabel(s)}</td>
                    <td className="whitespace-nowrap px-2 py-1 text-center font-semibold">{s.boms.length}</td>
                    <td className="whitespace-nowrap px-2 py-1">
                      <button
                        type="button"
                        onClick={() => chooseStyle(s.id)}
                        className={s.id === styleId ? `${btnSecondary} border-teal-700 text-teal-800` : btnSecondary}
                        aria-label={`Manage BOMs of style ${s.styleNo} ${s.modelCode}`}
                      >
                        {s.id === styleId ? 'Selected' : 'Manage BOM'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {!style ? (
        <div className="rounded-md border border-dashed border-zinc-300 bg-white px-4 py-10 text-center text-sm text-zinc-500">
          {loading ? 'Loading styles…' : 'Select a style above to start its BOMs.'}
        </div>
      ) : (
        <>
          {/* Style information */}
          <section className="mb-3 rounded-md border border-zinc-300 bg-white">
            <div className="flex flex-wrap items-start gap-4 border-b border-zinc-200 bg-zinc-50 p-3">
              {style.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`${API_URL}${style.image}`} alt={`Style ${style.styleNo}`} className="h-20 w-20 shrink-0 rounded-md border border-zinc-300 bg-white object-contain" />
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 text-zinc-400">
                  <ImagePlus className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold">
                  {style.styleNo} <span className="text-zinc-500">/</span> {style.modelCode}{' '}
                  <span className="text-sm font-normal text-zinc-500">· {style.season} · {style.colorName}</span>
                </p>
                {style.description ? <p className="mt-0.5 whitespace-pre-wrap text-xs text-zinc-600">{style.description}</p> : null}
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-5">
                  <Field label="Customer" value={style.customer} />
                  <Field label="Brand" value={style.brandName} />
                  <Field label="Product type" value={style.productType} />
                  <Field label="Total order qty / CPT booked" value={`${fmtQty(style.totalOrderQty)} pcs`} />
                  <Field label="Registered by" value={style.registeredBy?.username} />
                  <Field label="FOB (per pcs)" value={fmtMoney(style.fob)} />
                  <Field label="Total FOB" value={fmtMoney(style.totalFob)} />
                  <Field label="By date / release date" value={fmtDate(style.byDate)} />
                  <Field label="Selection quantity" value={style.selectionQty ? fmtQty(style.selectionQty) : '—'} />
                  <Field label="Supply method" value={supplyLabel(style)} />
                  <Field
                    label="Component stock qty"
                    value={style.componentStockQty === null || style.componentStockQty === undefined ? '—' : fmtQty(style.componentStockQty)}
                  />
                  <Field label="FG stock qty" value={style.fgStockQty === null || style.fgStockQty === undefined ? '—' : fmtQty(style.fgStockQty)} />
                  <Field label="Size breakdown" value={style.sizes?.length ? style.sizes.map((z) => `${z.size} x${z.qty}`).join(', ') : '—'} />
                </div>
              </div>
            </div>

            {/* BOM list of this style */}
            <div className="p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h4 className="text-xs font-semibold text-zinc-900">BOMs of this style</h4>
                <span className="text-[11px] text-zinc-500">Each BOM has its own number and quantity.</span>
                <button type="button" onClick={() => setNewBom((v) => !v)} className={`${btnSecondary} ml-auto`}>
                  <span className="inline-flex items-center gap-1">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New BOM
                  </span>
                </button>
              </div>

              {newBom ? (
                <form onSubmit={createBom} className="mb-2 flex flex-wrap items-end gap-2 rounded-md border border-zinc-300 bg-zinc-50 p-2">
                  <div>
                    <label className="mb-0.5 block text-[11px] font-medium text-zinc-700">BOM quantity (pcs)</label>
                    <input
                      type="number"
                      min={1}
                      value={newQty}
                      onChange={(e) => setNewQty(e.target.value)}
                      placeholder="e.g. 100000"
                      className={`${inputCls} w-40 tabular-nums`}
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Number is automatic: BOM-{style.styleNo}-{String(style.season || '').replace(/\s+/g, '-')}-NN
                  </p>
                  <div className="ml-auto flex gap-2">
                    <button type="button" onClick={() => setNewBom(false)} className={btnSecondary}>
                      Cancel
                    </button>
                    <button type="submit" disabled={busy} className={btnPrimary}>
                      {busy ? 'Creating…' : 'Create BOM'}
                    </button>
                  </div>
                </form>
              ) : null}

              {style.boms.length === 0 ? (
                <p className="rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-3 py-4 text-center text-xs text-zinc-500">
                  This style has no BOM yet. Select New BOM to add the first one.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {style.boms.map((b) => (
                    <button
                      key={b.bomId}
                      type="button"
                      onClick={() => chooseBom(b.bomId)}
                      aria-pressed={b.bomId === bomId}
                      className={`rounded-md border px-3 py-1.5 text-left text-xs ${
                        b.bomId === bomId ? 'border-teal-700 bg-teal-50' : 'border-zinc-300 bg-white hover:bg-zinc-50'
                      } ${focus}`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-semibold text-zinc-900">{b.bomNo}</span>
                        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_CLS[b.status] || 'border-zinc-300 bg-zinc-50 text-zinc-600'}`}>
                          {b.status}
                        </span>
                      </span>
                      <span className="mt-0.5 block tabular-nums text-zinc-600">
                        {fmtQty(b.qty)} pcs · {b.rows.length} rows · {fmtMoney(b.totalPrice)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* BOM editor */}
          {!bom ? (
            <div className="rounded-md border border-dashed border-zinc-300 bg-white px-4 py-8 text-center text-sm text-zinc-500">
              Create a BOM above to add the materials.
            </div>
          ) : (
            <>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-300 bg-white px-3 py-1.5">
                <p className="text-xs text-zinc-500">
                  <span className="font-semibold text-zinc-900">{bom.bomNo}</span> · <span className="tabular-nums">{fmtQty(bom.qty)}</span> pcs ·{' '}
                  <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_CLS[bom.status]}`}>{bom.status}</span> ·{' '}
                  <span className="tabular-nums">{rows.length}</span> rows · total{' '}
                  <span className="font-semibold tabular-nums text-teal-800">{fmtMoney(totalPrice)}</span>
                  {dirty ? ' · unsaved changes' : ''}
                  {!canEdit ? ' · view only, with CAD' : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  {canEdit ? (
                    <>
                      <button type="button" onClick={deleteBom} disabled={busy || saving} className={btnDanger}>
                        <span className="inline-flex items-center gap-1">
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete BOM
                        </span>
                      </button>
                      <button type="button" onClick={save} disabled={!dirty || saving || busy} className={btnPrimary}>
                        <span className="inline-flex items-center gap-1">
                          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                          {saving ? 'Saving…' : 'Save BOM'}
                        </span>
                      </button>
                      <button type="button" onClick={sendToCad} disabled={saving || busy || !rows.length} className={btnPrimary} title="Send this BOM to the CAD page">
                        <span className="inline-flex items-center gap-1">
                          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
                          CAD Proceed
                        </span>
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-amber-800">This BOM is with CAD. It comes back here after CAD proceeds to Sales.</span>
                  )}
                </div>
              </div>

              <p className="mb-1.5 text-[11px] text-zinc-500">
                Total price = unit price × BOM quantity. After CAD enters the consumption it becomes unit price × consumption × BOM quantity.
                Consumption is read-only here, because the CAD team enters it.
              </p>

              <div className="overflow-auto rounded-md border border-zinc-300 bg-white">
                <div className="w-max min-w-full">
                  {CATEGORIES.map((cat, ci) => {
                    const items = rows.map((row, i) => ({ row, i })).filter((x) => x.row.category === cat);
                    return (
                      <section key={cat} className={ci > 0 ? 'border-t border-zinc-300' : ''}>
                        <div className="flex items-center gap-3 border-b border-zinc-300 bg-zinc-50 px-2 py-1">
                          <h4 className="text-xs font-semibold">
                            {cat} <span className="font-normal tabular-nums text-zinc-500">({items.length})</span>
                          </h4>
                          {canEdit ? (
                            <button type="button" onClick={() => addRow(cat)} className={`${btnSecondary} py-0.5`}>
                              <span className="inline-flex items-center gap-1">
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add row
                              </span>
                            </button>
                          ) : null}
                        </div>
                        <table className="table-fixed border-collapse" style={{ width: tableWidth }}>
                          <colgroup>
                            <col style={{ width: 40 }} />
                            {COLS.map((c) => (
                              <col key={c.key} style={{ width: c.w }} />
                            ))}
                            <col style={{ width: 120 }} />
                            <col style={{ width: 110 }} />
                            <col style={{ width: 110 }} />
                            {canEdit ? <col style={{ width: 40 }} /> : null}
                          </colgroup>
                          <thead>
                            <tr>
                              <th className={th}>SL</th>
                              {COLS.map((c) => (
                                <th key={c.key} className={th}>
                                  {c.label}
                                  {c.required ? <span className="text-red-700"> *</span> : null}
                                </th>
                              ))}
                              <th className={`${th} bg-teal-50 text-right text-teal-800`}>Unit Price ($)</th>
                              <th className={`${th} bg-teal-50 text-right text-teal-800`}>Total Price ($)</th>
                              <th className={`${th} bg-amber-50 text-right text-amber-800`}>Consumption (CAD)</th>
                              {canEdit ? <th className={th} /> : null}
                            </tr>
                          </thead>
                          <tbody>
                            {items.length === 0 ? (
                              <tr>
                                <td colSpan={1 + COLS.length + 3 + (canEdit ? 1 : 0)} className="border border-zinc-300 px-3 py-1.5 text-xs text-zinc-500">
                                  No {cat} rows.{canEdit ? ' Add a row to start.' : ''}
                                </td>
                              </tr>
                            ) : (
                              items.map(({ row, i }, r) => (
                                <tr key={row.rowId || `new-${i}`}>
                                  <td className="border border-zinc-300 bg-zinc-100 text-center text-[11px] tabular-nums text-zinc-500">{r + 1}</td>
                                  {COLS.map((c) => (
                                    <td key={c.key} className={td}>
                                      {c.type === 'select' ? (
                                        <select
                                          value={row[c.key] ?? ''}
                                          onChange={(e) => setCell(i, c.key, e.target.value)}
                                          disabled={!canEdit}
                                          aria-label={`${c.label} ${cat} row ${r + 1}`}
                                          className={cell}
                                        >
                                          <option value="" />
                                          {c.options.map((o) => (
                                            <option key={o}>{o}</option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          value={row[c.key] ?? ''}
                                          onChange={(e) => setCell(i, c.key, e.target.value)}
                                          disabled={!canEdit}
                                          aria-label={`${c.label} ${cat} row ${r + 1}`}
                                          className={cell}
                                        />
                                      )}
                                    </td>
                                  ))}
                                  <td className={td}>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      value={row.unitPrice ?? 0}
                                      onChange={(e) => setCell(i, 'unitPrice', e.target.value)}
                                      disabled={!canEdit}
                                      aria-label={`Unit price ${cat} row ${r + 1}`}
                                      className={`${cell} text-right tabular-nums`}
                                    />
                                  </td>
                                  <td className={`${calcCell} font-semibold text-teal-800`}>{fmtMoney(priceOf(row, bomQty))}</td>
                                  <td className={`${calcCell} ${Number(row.consumption) > 0 ? 'text-zinc-900' : 'text-zinc-400'}`}>
                                    {Number(row.consumption) > 0 ? fmtQty(row.consumption) : '—'}
                                  </td>
                                  {canEdit ? (
                                    <td className={td}>
                                      <button
                                        type="button"
                                        onClick={() => removeRow(i)}
                                        aria-label={`Delete ${cat} row ${r + 1}`}
                                        className={`h-6 w-full text-red-700 hover:bg-red-50 ${focus}`}
                                      >
                                        <Trash2 className="mx-auto h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </td>
                                  ) : null}
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </section>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function BookingBomPage() {
  return <AppShell>{({ user }) => <BookingBom user={user} />}</AppShell>;
}
