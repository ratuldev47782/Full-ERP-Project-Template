// frontend/app/(Development-Pages)/development-order-tracking/page.js

'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ImagePlus, Loader2, Plus, Save, Search, Trash2, X } from 'lucide-react';
import AppShell, { API_URL } from '../../components/AppShell';

/* ---------- theme constants (Flat Teal & Zinc) ---------- */
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls =
  'w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25 disabled:bg-zinc-50';
const btn = `rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-60 ${focus}`;
const btnSecondary = `${btn} border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`;
const btnDanger = `${btn} border-red-300 bg-white text-red-700 hover:bg-red-50`;
const btnPrimary = `${btn} border-teal-800 bg-teal-800 text-white hover:bg-teal-900`;
const th = 'border border-zinc-300 bg-zinc-100 px-1.5 py-1 text-center align-bottom text-[10px] font-bold leading-tight text-zinc-800';
const td = 'border border-zinc-300 px-1.5 py-0.5 align-top text-[11px]';
const num = `${td} text-right tabular-nums`;
// header-block fields of a receiving column (compact)
const hIn = 'block h-5 w-full min-w-0 rounded border border-zinc-300 bg-white px-0.5 text-[10px] font-normal text-zinc-900 outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700/30 disabled:bg-zinc-50 disabled:text-zinc-500';
// Excel row 13: the five sections of the sheet
const BANDS = [
  'bg-zinc-200 text-zinc-800', // 1. Material
  'bg-teal-100 text-teal-900', // 2. Requirement
  'bg-zinc-200 text-zinc-800', // 3. Purchase (PO)
  'bg-teal-100 text-teal-900', // 4. Receiving
  'bg-zinc-200 text-zinc-800', // 5. Store and result
  'bg-amber-100 text-amber-900', // 2b. Stock
];

const API = `${API_URL}/api`;
const CATEGORIES = ['Fabric', 'Accessories', 'Print & Embroidery', 'Packing', 'Others'];
const SHIP_TYPES = ['LCL', 'FCL', 'AIR', 'COURIER', 'TRUCK']; // TODO: confirm with the backend list in model.js
const LAB_DIP_STATUSES = ['Validated', 'Not Validated', 'N/A', 'Pending'];
const EPS = 0.0005;

// column widths, in the same order as the cells are drawn
const W_MAT = [36, 170, 200, 100, 110, 130, 60]; // SL, Material, Description, Article, Color, Supplier, Unit
const W_REQ = [70, 70, 90, 90]; // Cons, Wastage, Required, Need to order
const W_STOCK = [90]; // Stock Qty (own column), entered on Material Purchase Orders
const W_PONO = 120; // one column per PO number
const W_PO = [90, 100, 100]; // PO qty, Remaining, PO value
const W_RES = [100, 110, 100, 100, 100, 130]; // Total received, Last in-house, Balance, In hand, Gmts possible, Status
const W_EXPECT = 80; // Expected Qty of one receiving entry
const W_ACTUAL = 85; // Actual Receiving Qty beside it (updates material stock and balance)
const W_ADD = 90;

const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
const fmtQty = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 3 });
const fmtMoney = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : '—');
const toInput = (v) => (v ? String(v).slice(0, 10) : ''); // value of <input type="date">
const authHeaders = (user) => ({ 'x-user-id': user?.id || '' });

const STATUS_CLS = {
  Received: 'border-teal-700 bg-teal-50 text-teal-800',
  'In Transit': 'border-zinc-400 bg-white text-zinc-700',
  'PO Pending': 'border-zinc-300 bg-zinc-100 text-zinc-600',
  'From Stock': 'border-zinc-300 bg-white text-zinc-500',
};
const STATUS_HELP = {
  Received: 'All material received',
  'In Transit': 'Material still to come',
  'PO Pending': 'PO is not placed for the full needed qty yet',
  'From Stock': 'Fully covered by stock, nothing to order',
};

// label on the left, field on the right, so the receiving header stays short
function HF({ label, title, children }) {
  return (
    <label title={title} className="mt-0.5 grid grid-cols-[38px_minmax(0,1fr)] items-center gap-1 text-left text-[9px] font-bold leading-tight text-zinc-700">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Tracking({ user }) {
  const [boms, setBoms] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(null); // the BOM summary that was picked
  const [data, setData] = useState(null); // { bom, rows, pos, receipts }
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [drafts, setDrafts] = useState({}); // receiving key -> { h: header edits }
  const [newRecvs, setNewRecvs] = useState([]); // receiving entries not saved yet
  const [busy, setBusy] = useState(null); // receiving key being saved / removed

  const call = useCallback(
    async (url, opts = {}) => {
      const res = await fetch(`${API}${url}`, { ...opts, headers: { ...authHeaders(user), ...(opts.headers || {}) } });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || body.message || 'Request failed.');
      return body;
    },
    [user]
  );

  const hasUnsaved = Object.keys(drafts).length > 0 || newRecvs.length > 0;

  useEffect(() => {
    if (!hasUnsaved) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  /* ---------- BOM list + search ---------- */
  useEffect(() => {
    (async () => {
      try {
        setBoms((await call('/tracking/boms')).boms || []);
      } catch (err) {
        setMessage({ type: 'error', text: err.message });
      } finally {
        setListLoading(false);
      }
    })();
  }, [call]);

  const q = query.trim().toLowerCase();
  // Show the full created-BOM list when nothing is selected yet, so the user can browse and click.
  const results = (q || !sel)
    ? (q
        ? boms.filter((b) => [b.bomNo, b.styleNo, b.modelCode, b.season, b.colorName, b.customer, b.brandName].some((v) => (v || '').toLowerCase().includes(q))).slice(0, 8)
        : boms.slice(0, 50))
    : [];

  const load = useCallback(
    async (b) => {
      setLoading(true);
      try {
        const qs = `styleNo=${encodeURIComponent(b.styleNo)}&modelCode=${encodeURIComponent(b.modelCode)}&season=${encodeURIComponent(b.season)}`;
        setData(await call(`/tracking?${qs}`));
      } catch (err) {
        setMessage({ type: 'error', text: err.message });
      } finally {
        setLoading(false);
      }
    },
    [call]
  );

  const choose = async (b) => {
    if (hasUnsaved && !window.confirm('You have unsaved receiving changes. Discard them?')) return;
    setSel(b);
    setData(null);
    setDrafts({});
    setNewRecvs([]);
    setMessage(null);
    setQuery('');
    await load(b);
  };

  // Deep link: ?styleNo=&modelCode=&season=
  useEffect(() => {
    if (listLoading || boms.length === 0) return;
    const p = new URLSearchParams(window.location.search);
    const styleNo = (p.get('styleNo') || '').toUpperCase();
    if (!styleNo) return;
    const hit = boms.find(
      (b) => b.styleNo === styleNo && (!p.get('modelCode') || b.modelCode === p.get('modelCode').toUpperCase()) && (!p.get('season') || b.season === p.get('season').toUpperCase())
    );
    if (hit) choose(hit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listLoading, boms]);

  /* ---------- receiving entries (saved + new) ---------- */
  // One receiving entry = one PO No. + one Supplier Invoice No.
  const invKey = (v) => String(v || '').trim().toLowerCase();

  const savedRecvs = useMemo(() => {
    const map = new Map();
    for (const r of data?.receipts || []) {
      const key = `${r.poId}|${invKey(r.supplierInvoiceNo)}`;
      let e = map.get(key);
      if (!e) {
        e = {
          key,
          poId: r.poId,
          poNo: r.poNo,
          invoiceNo: r.supplierInvoiceNo || '',
          shipType: '',
          port: '',
          pkg: '',
          atd: '',
          etd: '',
          eta: '',
          ata: '',
          awb: '',
          labDipStatus: '',
          inDate: '',
          receiptIds: [],
          lines: {},
          allVoided: true,
          createdAt: r.createdAt,
        };
        map.set(key, e);
      }
      if (!r.voided) {
        e.receiptIds.push(r.receiptId);
        e.allVoided = false;
        if (!e.shipType) e.shipType = r.shipType || '';
        if (!e.port) e.port = r.port || '';
        if (!e.pkg) e.pkg = r.pkg || '';
        if (!e.atd) e.atd = r.atd || '';
        if (!e.etd) e.etd = r.etd || '';
        if (!e.eta) e.eta = r.eta || '';
        if (!e.ata) e.ata = r.ata || '';
        if (!e.awb) e.awb = r.awb || '';
        if (!e.labDipStatus) e.labDipStatus = r.labDipStatus || '';
        if (r.inDate && (!e.inDate || new Date(r.inDate) > new Date(e.inDate))) e.inDate = r.inDate;
        const prev = e.lines[r.rowId];
        const exp = Number(r.expectedQty) || 0;
        if (prev) {
          prev.qty = round3(prev.qty + (Number(r.qty) || 0));
          prev.expectedQty = Math.max(prev.expectedQty || 0, exp);
          prev.overQty = round3((prev.overQty || 0) + (r.overQty || 0));
        } else {
          e.lines[r.rowId] = { qty: Number(r.qty) || 0, expectedQty: exp, overQty: r.overQty || 0, poQty: r.poQty || 0 };
        }
      }
    }
    return [...map.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }, [data]);

  const recvs = useMemo(() => {
    const saved = savedRecvs.map((e, i) => ({ ...e, no: i + 1, isNew: false }));
    return [...saved, ...newRecvs.map((n, i) => ({ ...n, no: saved.length + i + 1, isNew: true }))];
  }, [savedRecvs, newRecvs]);

  // Expected Qty = PO line qty (auto). Actual Receiving Qty = qty of the saved receipts (auto).
  const head = (e) => ({ ...e, ...(drafts[e.key]?.h || {}) });
  const actualOf = (e, rowId) => Number(e.lines?.[rowId]?.qty) || 0;
  const setHead = (key, field, val) =>
    setDrafts((d) => ({ ...d, [key]: { h: { ...(d[key]?.h || {}), [field]: val } } }));
  const dropDraft = (key) =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[key];
      return next;
    });

  const addReceiving = () => {
    const key = `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setNewRecvs((n) => [
      ...n,
      { key, poId: '', poNo: '', invoiceNo: '', shipType: '', port: '', pkg: '', atd: '', etd: '', eta: '', ata: '', awb: '', labDipStatus: '', inDate: '', lines: {} },
    ]);
  };

  const ports = useMemo(() => [...new Set(savedRecvs.map((e) => e.port).filter(Boolean))].sort(), [savedRecvs]);

  /* ---------- per material: the right-hand side of the Excel sheet ---------- */
  const calc = (row) => {
    // Received = valid (not voided) actual receiving qty of the unified receiving entries.
    let received = 0;
    let lastIn = '';
    (data?.receipts || []).forEach((r) => {
      if (r.rowId !== row.rowId || r.voided) return;
      received += Number(r.qty) || 0;
      const d = toInput(r.inDate);
      if (d && d > lastIn) lastIn = d;
    });
    received = round3(received);
    const balance = round3(Math.max(row.orderedQty - received, 0));
    const inHand = round3(row.stockQty + received);
    const perPc = (Number(row.consumption) || 0) * (1 + (Number(row.wastage) || 0) / 100);
    const gmts = perPc > 0 ? Math.floor((inHand + EPS) / perPc) : null;
    const value = round3(row.pos.reduce((n, p) => n + p.qty * (p.unitPrice || 0), 0));
    let status;
    if (row.orderedQty + EPS < row.needQty) status = 'PO Pending';
    else if (row.needQty <= EPS && row.orderedQty <= EPS) status = 'From Stock';
    else if (balance <= EPS) status = 'Received';
    else status = 'In Transit';
    return { received, lastIn, balance, inHand, gmts, value, status };
  };

  const calcs = useMemo(
    () => new Map((data?.rows || []).map((r) => [r.rowId, calc(r)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, drafts, newRecvs]
  );

  const totalValue = [...calcs.values()].reduce((n, c) => n + c.value, 0);
  const statusCount = useMemo(() => {
    const m = {};
    calcs.forEach((c) => {
      m[c.status] = (m[c.status] || 0) + 1;
    });
    return m;
  }, [calcs]);

  /* ---------- save / remove a receiving entry ---------- */
  const saveRecv = async (e) => {
    const h = head(e);
    if (!h.poId) return setMessage({ type: 'error', text: `Receiving ${e.no}: select the PO of this receiving entry.` });
    if (!String(h.invoiceNo || '').trim()) return setMessage({ type: 'error', text: `Receiving ${e.no}: enter the Supplier Invoice No.` });
    const rowsOfPo = data.rows.filter((r) => r.pos.some((p) => p.poId === h.poId));
    if (h.atd && h.eta && h.eta < h.atd) return setMessage({ type: 'error', text: `Receiving ${e.no}: ETA cannot be before the ATD.` });
    if (h.atd && h.inDate && h.inDate < h.atd) return setMessage({ type: 'error', text: `Receiving ${e.no}: In Date cannot be before the ATD.` });
    const anyActual = rowsOfPo.some((r) => actualOf(e, r.rowId) > 0);
    if (anyActual && !toInput(h.inDate)) return setMessage({ type: 'error', text: `Receiving ${e.no}: enter the In Date of the received material.` });

    setBusy(e.key);
    setMessage(null);
    try {
      await call('/tracking/receiving', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poId: h.poId,
          invoiceNo: String(h.invoiceNo || '').trim(),
          oldInvoiceNo: e.isNew ? undefined : e.invoiceNo,
          shipType: h.shipType || '',
          port: h.port || '',
          pkg: h.pkg || '',
          atd: toInput(h.atd) || null,
          etd: toInput(h.etd) || null,
          eta: toInput(h.eta) || null,
          ata: toInput(h.ata) || null,
          awb: h.awb || '',
          labDipStatus: h.labDipStatus || '',
          inDate: toInput(h.inDate) || null,
          rowIds: rowsOfPo.map((r) => r.rowId),
        }),
      });
      dropDraft(e.key);
      if (e.isNew) setNewRecvs((n) => n.filter((x) => x.key !== e.key));
      setMessage({
        type: 'ok',
        text: `Receiving saved (${data.pos.find((p) => p.poId === h.poId)?.poNo || ''} · Invoice ${String(h.invoiceNo || '').trim()}).`,
      });
      await load(sel);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  const removeRecv = async (e) => {
    if (e.isNew) {
      setNewRecvs((n) => n.filter((x) => x.key !== e.key));
      dropDraft(e.key);
      return;
    }
    if (!window.confirm(`Remove Receiving ${e.no} (${e.poNo} · Invoice ${e.invoiceNo || '—'})?\n\nIts received quantity is removed from material stock. This cannot be undone.`)) return;
    setBusy(e.key);
    setMessage(null);
    try {
      await call(`/tracking/receiving/${e.poId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiptIds: e.receiptIds }),
      });
      dropDraft(e.key);
      setMessage({ type: 'ok', text: `Receiving ${e.no} removed.` });
      await load(sel);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  /* ---------- layout numbers ---------- */
  const rows = data?.rows || [];
  const byCat = CATEGORIES.map((cat) => ({ cat, items: rows.filter((r) => r.category === cat) })).filter((g) => g.items.length);
  const poNos = useMemo(() => [...(data?.pos || [])].sort((a, b) => a.poNo.localeCompare(b.poNo)), [data]);
  const wFixed = [...W_MAT, ...W_REQ, ...W_STOCK, ...W_RES];
  const tableWidth =
    wFixed.reduce((n, w) => n + w, 0) + W_PO.reduce((n, w) => n + w, 0) + poNos.length * W_PONO + recvs.length * (W_EXPECT + W_ACTUAL) + W_ADD;
  const totalCols = wFixed.length + W_PO.length + poNos.length + recvs.length * 2 + 1;
  const b = data?.bom;

  return (
    <div className="text-zinc-900">
      <h2 className="text-lg font-semibold">Development Order Tracking</h2>
      <p className="text-xs text-zinc-500">
        Full BOM with purchase orders and receiving. Stock and PO quantities are managed on{' '}
        <Link href="/purchase-order" className="text-teal-800 hover:underline">Material Purchase Orders</Link>.
      </p>

      {/* Search */}
      <div className="relative my-2 max-w-xl">
        <Search className="absolute left-2.5 top-1.5 h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={listLoading}
          aria-label="Search BOM"
          placeholder={listLoading ? 'Loading BOMs…' : 'Search style no, model, season, BOM no, color, buyer'}
          className={`${inputCls} pl-8`}
        />
        {q ? (
          <ul className="absolute z-40 mt-1 w-full divide-y divide-zinc-200 rounded-md border border-zinc-300 bg-white shadow-sm">
            {results.length === 0 ? (
              <li className="px-3 py-2 text-xs text-zinc-500">{q ? 'No BOM matches your search.' : 'No BOM is registered yet.'}</li>
            ) : (
              results.map((r) => (
                <li key={r.bomNo}>
                  <button type="button" onClick={() => choose(r)} className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-zinc-50 ${focus}`}>
                    <span className="font-semibold">
                      {r.styleNo} <span className="font-normal text-zinc-600">/ {r.modelCode} · {r.season} · {r.colorName}</span>
                    </span>
                    <span className="truncate text-zinc-500">{r.bomNo}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      {message ? (
        <div role="status" className={`mb-2 rounded-md border border-l-4 border-zinc-300 bg-white px-3 py-1.5 text-xs ${message.type === 'ok' ? 'border-l-teal-700' : 'border-l-red-700 text-red-700'}`}>
          {message.text}
        </div>
      ) : null}

      {!sel ? (
        <div className="rounded-md border border-dashed border-zinc-300 bg-white px-4 py-8 text-center text-xs text-zinc-500">
          {listLoading ? 'Loading BOMs…' : boms.length === 0 ? 'No BOM is registered yet.' : 'Search and select a BOM to see its order tracking.'}
        </div>
      ) : loading || !data ? (
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading BOM…
        </div>
      ) : (
        <>
          {/* Info strip (Excel rows 2-3) */}
          <section className="mb-2 flex flex-wrap items-center gap-4 rounded-md border border-zinc-300 bg-white p-3">
            {b.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`${API_URL}${b.image}`} alt={`Style ${b.styleNo}`} className="h-16 w-16 shrink-0 rounded-md border border-zinc-300 object-contain" />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 text-zinc-400">
                <ImagePlus className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-1 text-xs md:grid-cols-4 xl:grid-cols-7">
              {[
                ['BOM no', b.bomNo],
                ['Buyer', b.customer],
                ['Style', b.styleNo],
                ['Model', b.modelCode],
                ['Season', b.season],
                ['Color', b.colorName],
                ['Order qty (pcs)', fmtQty(b.orderQty)],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[11px] text-zinc-500">{label}</dt>
                  <dd className="truncate text-[13px] font-semibold tabular-nums" title={String(value || '')}>{value || '—'}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(statusCount).map(([st, n]) => (
                <span key={st} title={STATUS_HELP[st]} className={`rounded-md border px-1.5 py-0.5 text-[11px] tabular-nums ${STATUS_CLS[st]}`}>
                  {st} · {n}
                </span>
              ))}
            </div>
          </section>

          {/* Toolbar */}
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-300 bg-white px-3 py-1">
            <p className="text-xs text-zinc-500">
              <span className="font-semibold text-zinc-900">Tracking</span> · <span className="tabular-nums">{rows.length}</span> materials · <span className="tabular-nums">{recvs.length}</span> receiving {recvs.length === 1 ? 'entry' : 'entries'}
              {hasUnsaved ? ' · unsaved receiving changes (use Save on the receiving column)' : ''}
            </p>
            <button type="button" onClick={addReceiving} disabled={data.pos.length === 0} title={data.pos.length === 0 ? 'No purchase order for this BOM yet' : undefined} className={btnSecondary}>
              <span className="inline-flex items-center gap-1"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add receiving</span>
            </button>
          </div>

          {rows.length === 0 ? (
            <div className="rounded-md border border-dashed border-zinc-300 bg-white px-4 py-8 text-center text-xs text-zinc-500">This BOM has no material rows.</div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-zinc-300 bg-white">
              <datalist id="ports">{ports.map((p) => <option key={p} value={p} />)}</datalist>
              <table className="table-fixed border-collapse text-left" style={{ width: tableWidth }}>
                <colgroup>
                  {wFixed.slice(0, W_MAT.length + W_REQ.length + W_STOCK.length).map((w, i) => <col key={`a${i}`} style={{ width: w }} />)}
                  {poNos.map((p) => <col key={p.poId} style={{ width: W_PONO }} />)}
                  {W_PO.map((w, i) => <col key={`p${i}`} style={{ width: w }} />)}
                  {recvs.map((e) => (
                    <Fragment key={e.key}>
                      <col style={{ width: W_EXPECT }} />
                      <col style={{ width: W_ACTUAL }} />
                    </Fragment>
                  ))}
                  <col style={{ width: W_ADD }} />
                  {W_RES.map((w, i) => <col key={`r${i}`} style={{ width: w }} />)}
                </colgroup>
                <thead>
                  {/* Excel row 13: the five sections */}
                  <tr>
                    <th colSpan={W_MAT.length} className={`${th} ${BANDS[0]} !text-xs`}>1. Material</th>
                    <th colSpan={W_REQ.length} className={`${th} ${BANDS[1]} !text-xs`}>2. Requirement</th>
                    <th colSpan={W_STOCK.length} className={`${th} ${BANDS[5]} !text-xs`}>Stock</th>
                    <th colSpan={poNos.length + W_PO.length} className={`${th} ${BANDS[2]} !text-xs`}>3. Purchase (PO)</th>
                    <th colSpan={recvs.length * 2 + 1} className={`${th} ${BANDS[3]} !text-xs`}>4. Receiving</th>
                    <th colSpan={W_RES.length} className={`${th} ${BANDS[4]} !text-xs`}>5. Store &amp; result</th>
                  </tr>
                  <tr>
                    <th className={`${th} sticky left-0 z-30`}>SL</th>
                    <th className={`${th} sticky left-[36px] z-30`}>Material</th>
                    {['Description', 'Article code', 'Color', 'Supplier', 'Unit'].map((l) => <th key={l} className={th}>{l}</th>)}
                    {['Cons. / pc', 'Wastage %', 'Required Qty', 'Need to Order'].map((l) => <th key={l} className={th}>{l}</th>)}
                    <th className={th}>Stock Qty</th>
                    {poNos.map((p) => <th key={p.poId} className={th} title={`${p.poNo}${p.supplier ? ` · ${p.supplier}` : ''} (order qty)`}>{p.poNo}</th>)}
                    {['PO Qty', 'Remaining to Order', 'PO Value ($)'].map((l) => <th key={l} className={th}>{l}</th>)}

                    {recvs.map((e) => {
                      const h = head(e);
                      const dirty = e.isNew || Boolean(drafts[e.key]);
                      const voided = !e.isNew && e.allVoided;
                      const locked = Boolean(voided);
                      return (
                        <th key={e.key} colSpan={2} className={`border border-zinc-300 p-1 text-left align-top font-normal ${voided ? 'bg-zinc-100' : dirty ? 'bg-amber-50' : 'bg-teal-50'}`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className={`whitespace-nowrap text-[11px] font-bold ${voided ? 'text-zinc-500 line-through' : 'text-teal-900'}`}>Receiving {e.no}</span>
                            {voided ? <span className="text-[9px] font-bold text-zinc-500">Voided</span> : null}
                          </div>
                          <HF label="PO No." title="Purchase order">
                            <select value={h.poId || ''} onChange={(ev) => setHead(e.key, 'poId', ev.target.value)} disabled={!e.isNew} aria-label="PO No." className={hIn}>
                              <option value="">Select PO</option>
                              {data.pos.map((p) => <option key={p.poId} value={p.poId}>{p.poNo} · {p.supplier}</option>)}
                            </select>
                          </HF>
                          <HF label="Invoice" title="Supplier Invoice No.">
                            <input value={h.invoiceNo || ''} onChange={(ev) => setHead(e.key, 'invoiceNo', ev.target.value)} disabled={locked} aria-label="Supplier Invoice No." placeholder="Supplier invoice no" className={hIn} />
                          </HF>
                          <HF label="Type" title="How it came">
                            <select value={h.shipType || ''} onChange={(ev) => setHead(e.key, 'shipType', ev.target.value)} disabled={locked} className={hIn}>
                              <option value="" />
                              {SHIP_TYPES.map((t) => <option key={t}>{t}</option>)}
                            </select>
                          </HF>
                          <HF label="Port" title="From where">
                            <input list="ports" value={h.port || ''} onChange={(ev) => setHead(e.key, 'port', ev.target.value)} disabled={locked} className={hIn} />
                          </HF>
                          <HF label="BL/AWB" title="BL / AWB No">
                            <input value={h.awb || ''} onChange={(ev) => setHead(e.key, 'awb', ev.target.value)} disabled={locked} className={hIn} />
                          </HF>
                          <HF label="PKG" title="Packets / rolls">
                            <input value={h.pkg || ''} onChange={(ev) => setHead(e.key, 'pkg', ev.target.value)} disabled={locked} placeholder="e.g. 40 Rolls" className={hIn} />
                          </HF>
                          <HF label="ATD" title="Actual departure">
                            <input type="date" value={toInput(h.atd)} onChange={(ev) => setHead(e.key, 'atd', ev.target.value)} disabled={locked} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="ETD" title="Estimated departure">
                            <input type="date" value={toInput(h.etd)} onChange={(ev) => setHead(e.key, 'etd', ev.target.value)} disabled={locked} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="ETA" title="Estimated arrival">
                            <input type="date" min={toInput(h.atd) || undefined} value={toInput(h.eta)} onChange={(ev) => setHead(e.key, 'eta', ev.target.value)} disabled={locked} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="ATA" title="Actual arrival">
                            <input type="date" value={toInput(h.ata)} onChange={(ev) => setHead(e.key, 'ata', ev.target.value)} disabled={locked} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="Lab Dip" title="Lab Dip Status">
                            <select value={h.labDipStatus || ''} onChange={(ev) => setHead(e.key, 'labDipStatus', ev.target.value)} disabled={locked} className={hIn} aria-label="Lab Dip Status">
                              <option value="" />
                              {LAB_DIP_STATUSES.map((t) => <option key={t}>{t}</option>)}
                            </select>
                          </HF>
                          <HF label="In Date" title="Actual date the material arrives at the store">
                            <input type="date" min={toInput(h.atd) || undefined} value={toInput(h.inDate)} onChange={(ev) => setHead(e.key, 'inDate', ev.target.value)} disabled={locked} className={`${hIn} tabular-nums`} />
                          </HF>
                          <div className="mt-1 grid grid-cols-2 gap-1 border-t border-zinc-300 pt-0.5 text-center text-[9px] font-bold leading-tight text-teal-900">
                            <span>Expected Qty</span>
                            <span>Actual Receiving Qty</span>
                          </div>
                          {!locked ? (
                            <div className="mt-1 flex gap-1">
                              <button type="button" onClick={() => saveRecv(e)} disabled={!dirty || busy === e.key} className={`${btnPrimary} flex-1 !py-0.5 !text-[10px] !font-bold`}>
                                <span className="inline-flex items-center gap-1">
                                  {busy === e.key ? <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save className="h-3 w-3" aria-hidden="true" />}
                                  Save
                                </span>
                              </button>
                              <button type="button" onClick={() => removeRecv(e)} disabled={busy === e.key} aria-label={e.isNew ? `Discard receiving ${e.no}` : `Remove receiving ${e.no}`} className={`${btnDanger} !px-1.5 !py-0.5`}>
                                {e.isNew ? <X className="h-3 w-3" aria-hidden="true" /> : <Trash2 className="h-3 w-3" aria-hidden="true" />}
                              </button>
                            </div>
                          ) : null}
                        </th>
                      );
                    })}
                    <th className="border border-zinc-300 bg-teal-50 p-1 align-top">
                      <button type="button" onClick={addReceiving} disabled={data.pos.length === 0} className={`${btnSecondary} w-full !px-1 !py-0.5 !text-[10px] !font-bold`}>
                        <span className="inline-flex items-center gap-0.5"><Plus className="h-3 w-3" aria-hidden="true" /> Receiving</span>
                      </button>
                    </th>

                    {['Total Received', 'Last In-house Date', 'Balance to Receive', 'In Hand (Stock + Received)', 'Gmts Possible (pcs)', 'Status'].map((l) => <th key={l} className={th}>{l}</th>)}
                  </tr>
                </thead>

                <tbody>
                  {byCat.map(({ cat, items }) => (
                    <Fragment key={cat}>
                      <tr>
                        <td colSpan={totalCols} className="border border-zinc-300 bg-zinc-50 py-0.5">
                          <span className="sticky left-2 inline-block px-2 text-xs font-semibold">
                            {cat} <span className="font-normal tabular-nums text-zinc-500">({items.length})</span>
                          </span>
                        </td>
                      </tr>
                      {items.map((r) => {
                        const c = calcs.get(r.rowId) || calc(r);
                        const sl = rows.indexOf(r) + 1;
                        return (
                          <tr key={r.rowId} className="hover:bg-zinc-50/60">
                            <td className={`${td} sticky left-0 z-10 bg-zinc-100 text-center tabular-nums text-zinc-500`}>{sl}</td>
                            <td className={`${td} sticky left-[36px] z-10 bg-white font-medium`}>{r.materialName}</td>
                            <td className={`${td} whitespace-pre-wrap text-zinc-700`}>{r.materialDescription || '—'}</td>
                            <td className={td}>{r.articleCode || '—'}</td>
                            <td className={td}>{r.materialColorName || '—'}</td>
                            <td className={td}>{r.supplier || '—'}</td>
                            <td className={td}>{r.unit}</td>

                            <td className={num}>{fmtQty(r.consumption)}</td>
                            <td className={num}>{fmtQty(r.wastage)}</td>
                            <td className={`${num} font-semibold`}>{fmtQty(r.requiredQty)}</td>
                            <td className={`${num} font-semibold`}>{fmtQty(r.needQty)}</td>
                            <td className={`${num} font-semibold text-amber-900`} title="Stock qty entered on Material Purchase Orders">{fmtQty(r.stockQty)}</td>

                            {poNos.map((po) => {
                              const hit = r.pos.find((p) => p.poId === po.poId);
                              return hit ? (
                                <td key={po.poId} className={`${num} font-semibold text-teal-800`} title={`${po.poNo}: ${fmtQty(hit.qty)} ${r.unit || ''}`}>{fmtQty(hit.qty)}</td>
                              ) : (
                                <td key={po.poId} className={`${td} text-center text-zinc-400`}>-</td>
                              );
                            })}
                            <td className={`${num} font-semibold`}>{fmtQty(r.orderedQty)}</td>
                            <td className={`${num} font-semibold ${r.remainingQty > EPS ? 'text-red-700' : 'text-teal-800'}`}>{fmtQty(r.remainingQty)}</td>
                            <td className={num}>{c.value ? fmtMoney(c.value) : '—'}</td>

                            {recvs.map((e) => {
                              const h = head(e);
                              const poQty = r.pos.find((p) => p.poId === h.poId)?.qty;
                              const voided = !e.isNew && e.allVoided;
                              if (voided || !h.poId || poQty === undefined) {
                                return (
                                  <Fragment key={e.key}>
                                    <td className={`${td} bg-zinc-50 text-center text-zinc-300`}>–</td>
                                    <td className={`${td} bg-zinc-50 text-center text-zinc-300`}>–</td>
                                  </Fragment>
                                );
                              }
                              const act = actualOf(e, r.rowId);
                              return (
                                <Fragment key={e.key}>
                                  <td
                                    className={`${num} font-semibold`}
                                    aria-label={`Receiving ${e.no} expected qty of ${r.materialName}`}
                                    title="Expected qty (auto from PO qty)"
                                  >
                                    {fmtQty(poQty)}
                                  </td>
                                  <td
                                    className={`${num} ${act > 0 ? 'bg-teal-50/50 font-semibold text-teal-800' : 'text-zinc-500'}`}
                                    aria-label={`Receiving ${e.no} actual receiving qty of ${r.materialName}`}
                                    title={`Actual receiving qty (auto from Material Receiving Store)${act > poQty + EPS ? ' · over-delivery' : ''}`}
                                  >
                                    {fmtQty(act)}
                                  </td>
                                </Fragment>
                              );
                            })}
                            <td className={`${td} bg-zinc-50`} />

                            <td className={`${num} font-semibold`}>{fmtQty(c.received)}</td>
                            <td className={`${td} whitespace-nowrap tabular-nums`}>{c.lastIn ? fmtDate(c.lastIn) : ''}</td>
                            <td className={num}>{fmtQty(c.balance)}</td>
                            <td className={num}>{fmtQty(c.inHand)}</td>
                            <td className={num}>{c.gmts === null ? '—' : fmtQty(c.gmts)}</td>
                            <td className={td}>
                              <span title={STATUS_HELP[c.status]} className={`whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] ${STATUS_CLS[c.status]}`}>{c.status}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-zinc-50 font-semibold">
                    <td colSpan={W_MAT.length + W_REQ.length + W_STOCK.length + poNos.length + 2} className={`${td} text-right`}>TOTAL PO Value ($)</td>
                    <td className={num}>{fmtMoney(totalValue)}</td>
                    <td colSpan={totalCols - (W_MAT.length + W_REQ.length + W_STOCK.length + poNos.length + 3)} className={td} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Status legend (Excel rows 39-44) */}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-600">
            {Object.entries(STATUS_HELP).map(([st, help]) => (
              <span key={st}>
                <span className={`mr-1 rounded-md border px-1 py-0.5 ${STATUS_CLS[st]}`}>{st}</span>
                {help}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function DevelopmentOrderTrackingPage() {
  return <AppShell>{({ user }) => <Tracking user={user} />}</AppShell>;
}