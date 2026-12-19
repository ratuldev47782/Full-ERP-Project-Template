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
// header-block fields of a shipment column (compact)
const hIn = 'block h-5 w-full min-w-0 rounded border border-zinc-300 bg-white px-0.5 text-[10px] font-normal text-zinc-900 outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700/30 disabled:bg-zinc-50 disabled:text-zinc-500';
const qtyIn = 'block h-5 w-full rounded border border-transparent bg-transparent px-1 text-right text-[11px] tabular-nums outline-none focus:border-teal-700 focus:bg-teal-50';
// Excel row 13: the five sections of the sheet
const BANDS = [
  'bg-zinc-200 text-zinc-800', // 1. Material
  'bg-teal-100 text-teal-900', // 2. Requirement
  'bg-zinc-200 text-zinc-800', // 3. Purchase (PO)
  'bg-teal-100 text-teal-900', // 4. Shipment and receive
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
const W_SHIP = 150;
const W_RECV = 145; // one read-only column per receiving entry (Material Receiving Store)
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

// label on the left, field on the right, so the shipment header stays short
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
  const [data, setData] = useState(null); // { bom, rows, pos, shipments }
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [drafts, setDrafts] = useState({}); // shipmentId -> { h: header edits, q: qty edits }
  const [newShips, setNewShips] = useState([]); // shipment columns not saved yet
  const [busy, setBusy] = useState(null); // shipmentId being saved / deleted
  const [recvDrafts, setRecvDrafts] = useState({}); // receiving column key -> { etd, eta, ata, awb, labDipStatus }
  const [recvBusy, setRecvBusy] = useState(null); // receiving column key being saved

  const call = useCallback(
    async (url, opts = {}) => {
      const res = await fetch(`${API}${url}`, { ...opts, headers: { ...authHeaders(user), ...(opts.headers || {}) } });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || body.message || 'Request failed.');
      return body;
    },
    [user]
  );

  const hasUnsaved = Object.keys(drafts).length > 0 || newShips.length > 0 || Object.keys(recvDrafts).length > 0;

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
    if (hasUnsaved && !window.confirm('You have unsaved shipment changes. Discard them?')) return;
    setSel(b);
    setData(null);
    setDrafts({});
    setNewShips([]);
    setRecvDrafts({});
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

  /* ---------- shipment columns (saved + new) ---------- */
  const savedShips = data?.shipments || [];
  const ships = useMemo(
    () => [...savedShips, ...newShips.map((n, i) => ({ ...n, no: savedShips.length + i + 1, isNew: true }))],
    [savedShips, newShips]
  );

  const head = (s) => ({ ...s, ...(drafts[s.shipmentId]?.h || {}) });
  const qtyOf = (s, rowId) => {
    const d = drafts[s.shipmentId]?.q;
    if (d && rowId in d) return d[rowId];
    const v = s.qtys?.[rowId];
    return v === undefined ? '' : String(v);
  };
  const setHead = (sid, key, val) =>
    setDrafts((d) => ({ ...d, [sid]: { h: { ...(d[sid]?.h || {}), [key]: val }, q: d[sid]?.q || {} } }));
  const setQty = (sid, rowId, val) =>
    setDrafts((d) => ({ ...d, [sid]: { h: d[sid]?.h || {}, q: { ...(d[sid]?.q || {}), [rowId]: val } } }));
  const dropDraft = (sid) =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[sid];
      return next;
    });

  // receiving column header fields (ETD, ETA, ATA, AWB, Lab Dip Status)
  const recvHead = (rc) => ({ ...rc, ...(recvDrafts[rc.key] || {}) });
  const setRecvHead = (key, field, val) => setRecvDrafts((d) => ({ ...d, [key]: { ...(d[key] || {}), [field]: val } }));
  const dropRecvDraft = (key) =>
    setRecvDrafts((d) => {
      const next = { ...d };
      delete next[key];
      return next;
    });

  const addShipment = () => {
    const id = `new-${Date.now()}`;
    setNewShips((n) => [...n, { shipmentId: id, poId: '', poNo: '', shipType: '', port: '', blNo: '', pkg: '', atd: '', eta: '', inDate: '', invoiceNo: '', qtys: {}, otherQty: 0 }]);
  };

  // total qty of a BOM row on shipments of one PO, drafts included
  const recvByPo = (row, poId) => ships.reduce((n, s) => (head(s).poId === poId ? n + (Number(qtyOf(s, row.rowId)) || 0) : n), 0);

  const ports = useMemo(() => [...new Set(savedShips.map((s) => s.port).filter(Boolean))].sort(), [savedShips]);

  /* ---------- per material: the right-hand side of the Excel sheet ---------- */
  const calc = (row) => {
    // Received = valid (not voided) entries of the Material Receiving Store.
    // Shipments stay separate and only carry the logistics information.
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
    [data, drafts, newShips]
  );

  // Receiving entries of the Material Receiving Store, one column per receiving entry
  // (one PO + supplier invoice + in date submission). Shown inside "4. Shipment & receive".
  const receivingCols = useMemo(() => {
    const map = new Map();
    for (const r of data?.receipts || []) {
      const key = r.batchId || `${r.poId}|${r.supplierInvoiceNo}|${toInput(r.inDate)}`;
      let c = map.get(key);
      if (!c) {
        c = {
          key,
          poId: r.poId,
          poNo: r.poNo,
          invoiceNo: r.supplierInvoiceNo,
          inDate: r.inDate,
          etd: r.etd || '',
          eta: r.eta || '',
          ata: r.ata || '',
          awb: r.awb || '',
          labDipStatus: r.labDipStatus || '',
          receiptIds: [],
          hasValid: false,
          lines: {},
          allVoided: true,
          createdAt: r.createdAt,
        };
        map.set(key, c);
      }
      if (!r.voided) {
        c.receiptIds.push(r.receiptId);
        if (!c.hasValid) {
          c.hasValid = true;
          c.etd = r.etd || '';
          c.eta = r.eta || '';
          c.ata = r.ata || '';
          c.awb = r.awb || '';
          c.labDipStatus = r.labDipStatus || '';
        }
      }
      const prev = c.lines[r.rowId];
      if (prev) {
        prev.qty = round3(prev.qty + (Number(r.qty) || 0));
        prev.overQty = round3((prev.overQty || 0) + (r.overQty || 0));
      } else {
        c.lines[r.rowId] = { receiptId: r.receiptId, qty: Number(r.qty) || 0, overQty: r.overQty || 0, poQty: r.poQty || 0, voided: Boolean(r.voided), voidReason: r.voidReason || '' };
      }
      if (!r.voided) c.allVoided = false;
      if (new Date(r.inDate) > new Date(c.inDate)) c.inDate = r.inDate;
    }
    return [...map.values()].sort(
      (a, b) => new Date(a.inDate) - new Date(b.inDate) || new Date(a.createdAt) - new Date(b.createdAt)
    );
  }, [data]);

  const totalValue = [...calcs.values()].reduce((n, c) => n + c.value, 0);
  const statusCount = useMemo(() => {
    const m = {};
    calcs.forEach((c) => {
      m[c.status] = (m[c.status] || 0) + 1;
    });
    return m;
  }, [calcs]);

  /* ---------- save / delete a shipment ---------- */
  const saveShip = async (s) => {
    const h = head(s);
    if (!h.poId) return setMessage({ type: 'error', text: `Shipment ${s.no}: select the PO of this shipment.` });
    const rowsOfPo = data.rows.filter((r) => r.pos.some((p) => p.poId === h.poId));
    for (const r of rowsOfPo) {
      const total = recvByPo(r, h.poId);
      const poQty = r.pos.find((p) => p.poId === h.poId).qty;
      if (total > poQty + EPS) return setMessage({ type: 'error', text: `${r.materialName}: shipped ${fmtQty(total)} is more than the PO qty ${fmtQty(poQty)}.` });
    }
    if (h.atd && h.eta && h.eta < h.atd) return setMessage({ type: 'error', text: `Shipment ${s.no}: ETA cannot be before the ATD.` });
    if (h.atd && h.inDate && h.inDate < h.atd) return setMessage({ type: 'error', text: `Shipment ${s.no}: In Date cannot be before the ATD.` });

    setBusy(s.shipmentId);
    setMessage(null);
    try {
      await call('/tracking/shipment', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poId: h.poId,
          shipmentId: s.isNew ? undefined : s.shipmentId,
          shipType: h.shipType || '',
          port: h.port || '',
          blNo: h.blNo || '',
          pkg: h.pkg || '',
          atd: toInput(h.atd) || null,
          eta: toInput(h.eta) || null,
          inDate: toInput(h.inDate) || null,
          invoiceNo: h.invoiceNo || '',
          lines: rowsOfPo.map((r) => ({ rowId: r.rowId, qty: Number(qtyOf(s, r.rowId)) || 0 })),
        }),
      });
      dropDraft(s.shipmentId);
      if (s.isNew) setNewShips((n) => n.filter((x) => x.shipmentId !== s.shipmentId));
      setMessage({ type: 'ok', text: `Shipment saved (${h.poNo || data.pos.find((p) => p.poId === h.poId)?.poNo}).` });
      await load(sel);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  const saveReceiving = async (rc) => {
    if (!rc.receiptIds?.length) return setMessage({ type: 'error', text: 'No valid receiving entry to update.' });
    const h = recvHead(rc);
    setRecvBusy(rc.key);
    setMessage(null);
    try {
      await call('/tracking/receipt', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poId: rc.poId,
          receiptIds: rc.receiptIds,
          etd: toInput(h.etd) || null,
          eta: toInput(h.eta) || null,
          ata: toInput(h.ata) || null,
          awb: h.awb || '',
          labDipStatus: h.labDipStatus || '',
        }),
      });
      dropRecvDraft(rc.key);
      setMessage({ type: 'ok', text: `Receiving details saved (${rc.poNo} · Invoice ${rc.invoiceNo || '—'}).` });
      await load(sel);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setRecvBusy(null);
    }
  };

  const removeShip = async (s) => {
    if (s.isNew) {
      setNewShips((n) => n.filter((x) => x.shipmentId !== s.shipmentId));
      dropDraft(s.shipmentId);
      return;
    }
    if (!window.confirm(`Delete Shipment ${s.no} (${s.poNo})?\n\nIts received quantities are removed. This cannot be undone.`)) return;
    setBusy(s.shipmentId);
    setMessage(null);
    try {
      await call(`/tracking/shipment/${s.poId}/${s.shipmentId}`, { method: 'DELETE' });
      dropDraft(s.shipmentId);
      setMessage({ type: 'ok', text: `Shipment ${s.no} deleted.` });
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
    wFixed.reduce((n, w) => n + w, 0) + W_PO.reduce((n, w) => n + w, 0) + poNos.length * W_PONO + ships.length * W_SHIP + receivingCols.length * W_RECV + W_ADD;
  const totalCols = wFixed.length + W_PO.length + poNos.length + ships.length + receivingCols.length + 1;
  const b = data?.bom;

  return (
    <div className="text-zinc-900">
      <h2 className="text-lg font-semibold">Development Order Tracking</h2>
      <p className="text-xs text-zinc-500">
        Full BOM with purchase orders, shipments and receiving. Stock and PO quantities are managed on{' '}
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
              <span className="font-semibold text-zinc-900">Tracking</span> · <span className="tabular-nums">{rows.length}</span> materials · <span className="tabular-nums">{ships.length}</span> shipment{ships.length === 1 ? '' : 's'}
              {hasUnsaved ? ' · unsaved shipment changes (use Save on the shipment column)' : ''}
            </p>
            <button type="button" onClick={addShipment} disabled={data.pos.length === 0} title={data.pos.length === 0 ? 'No purchase order for this BOM yet' : undefined} className={btnSecondary}>
              <span className="inline-flex items-center gap-1"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add shipment</span>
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
                  {ships.map((s) => <col key={s.shipmentId} style={{ width: W_SHIP }} />)}
                  {receivingCols.map((rc) => <col key={rc.key} style={{ width: W_RECV }} />)}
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
                    <th colSpan={ships.length + receivingCols.length + 1} className={`${th} ${BANDS[3]} !text-xs`}>4. Shipment &amp; receive</th>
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

                    {ships.map((s) => {
                      const h = head(s);
                      const sid = s.shipmentId;
                      const dirty = s.isNew || Boolean(drafts[sid]);
                      const poLocked = !s.isNew;
                      return (
                        <th key={sid} className={`border border-zinc-300 p-1 text-left align-top font-normal ${dirty ? 'bg-amber-50' : 'bg-teal-50'}`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className="whitespace-nowrap text-[11px] font-bold text-teal-900">Shipment {s.no}</span>
                            <span className="truncate text-[9px] font-bold text-zinc-600">{h.poId ? data.pos.find((p) => p.poId === h.poId)?.poNo : ''}</span>
                          </div>
                          <HF label="Invoice / PO">
                            <div className="min-w-0 space-y-0.5">
                              <select value={h.poId || ''} onChange={(e) => setHead(sid, 'poId', e.target.value)} disabled={poLocked} aria-label="PO" className={hIn}>
                                <option value="">Select PO</option>
                                {data.pos.map((p) => <option key={p.poId} value={p.poId}>{p.poNo} · {p.supplier}</option>)}
                              </select>
                              <input value={h.invoiceNo || ''} onChange={(e) => setHead(sid, 'invoiceNo', e.target.value)} aria-label="Invoice no" placeholder="Invoice no" className={hIn} />
                            </div>
                          </HF>
                          <HF label="Type" title="How it came">
                            <select value={h.shipType || ''} onChange={(e) => setHead(sid, 'shipType', e.target.value)} className={hIn}>
                              <option value="" />
                              {SHIP_TYPES.map((t) => <option key={t}>{t}</option>)}
                            </select>
                          </HF>
                          <HF label="Port" title="From where">
                            <input list="ports" value={h.port || ''} onChange={(e) => setHead(sid, 'port', e.target.value)} className={hIn} />
                          </HF>
                          <HF label="BL / AWB" title="BL / AWB No">
                            <input value={h.blNo || ''} onChange={(e) => setHead(sid, 'blNo', e.target.value)} className={hIn} />
                          </HF>
                          <HF label="PKG" title="Packets / rolls">
                            <input value={h.pkg || ''} onChange={(e) => setHead(sid, 'pkg', e.target.value)} placeholder="e.g. 40 Rolls" className={hIn} />
                          </HF>
                          <HF label="ATD" title="Actual departure">
                            <input type="date" value={toInput(h.atd)} onChange={(e) => setHead(sid, 'atd', e.target.value)} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="ETA" title="Expected arrival">
                            <input type="date" min={toInput(h.atd) || undefined} value={toInput(h.eta)} onChange={(e) => setHead(sid, 'eta', e.target.value)} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="In Date" title="Arrived at factory">
                            <input type="date" min={toInput(h.atd) || undefined} value={toInput(h.inDate)} onChange={(e) => setHead(sid, 'inDate', e.target.value)} className={`${hIn} tabular-nums`} />
                          </HF>
                          {s.otherQty > 0 ? <p className="mt-0.5 text-[9px] text-zinc-500">+{fmtQty(s.otherQty)} for other styles</p> : null}
                          <div className="mt-1 flex gap-1">
                            <button type="button" onClick={() => saveShip(s)} disabled={!dirty || busy === sid} className={`${btnPrimary} flex-1 !py-0.5 !text-[10px] !font-bold`}>
                              <span className="inline-flex items-center gap-1">
                                {busy === sid ? <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save className="h-3 w-3" aria-hidden="true" />}
                                Save
                              </span>
                            </button>
                            <button type="button" onClick={() => removeShip(s)} disabled={busy === sid} aria-label={s.isNew ? `Discard shipment ${s.no}` : `Delete shipment ${s.no}`} className={`${btnDanger} !px-1.5 !py-0.5`}>
                              {s.isNew ? <X className="h-3 w-3" aria-hidden="true" /> : <Trash2 className="h-3 w-3" aria-hidden="true" />}
                            </button>
                          </div>
                        </th>
                      );
                    })}
                    {receivingCols.map((rc, i) => {
                      const h = recvHead(rc);
                      const dirty = Boolean(recvDrafts[rc.key]);
                      const locked = rc.allVoided || !rc.receiptIds?.length;
                      return (
                        <th key={rc.key} className={`border border-zinc-300 p-1 text-left align-top font-normal ${rc.allVoided ? 'bg-zinc-100' : dirty ? 'bg-amber-50' : 'bg-amber-50'}`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className={`whitespace-nowrap text-[11px] font-bold ${rc.allVoided ? 'text-zinc-500 line-through' : 'text-amber-900'}`}>Receiving {i + 1}</span>
                            {rc.allVoided ? <span className="text-[9px] font-bold text-zinc-500">Voided</span> : null}
                          </div>
                          <p className="mt-0.5 truncate text-[9px] leading-tight text-zinc-700" title={rc.poNo}><span className="font-bold">PO</span> {rc.poNo}</p>
                          <p className="truncate text-[9px] leading-tight text-zinc-700" title={rc.invoiceNo}><span className="font-bold">Invoice</span> {rc.invoiceNo || '—'}</p>
                          <HF label="ETD" title="Estimated departure">
                            <input type="date" value={toInput(h.etd)} disabled={locked} onChange={(e) => setRecvHead(rc.key, 'etd', e.target.value)} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="ETA" title="Estimated arrival">
                            <input type="date" value={toInput(h.eta)} disabled={locked} onChange={(e) => setRecvHead(rc.key, 'eta', e.target.value)} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="ATA" title="Actual arrival">
                            <input type="date" value={toInput(h.ata)} disabled={locked} onChange={(e) => setRecvHead(rc.key, 'ata', e.target.value)} className={`${hIn} tabular-nums`} />
                          </HF>
                          <HF label="AWB" title="AWB No">
                            <input value={h.awb || ''} disabled={locked} onChange={(e) => setRecvHead(rc.key, 'awb', e.target.value)} className={hIn} />
                          </HF>
                          <HF label="Lab Dip" title="Lab Dip Status">
                            <select value={h.labDipStatus || ''} disabled={locked} onChange={(e) => setRecvHead(rc.key, 'labDipStatus', e.target.value)} className={hIn} aria-label="Lab Dip Status">
                              <option value="" />
                              {LAB_DIP_STATUSES.map((s) => <option key={s}>{s}</option>)}
                            </select>
                          </HF>
                          <p className="whitespace-nowrap text-[9px] leading-tight text-zinc-700 tabular-nums"><span className="font-bold">In Date</span> {fmtDate(rc.inDate)}</p>
                          {!locked ? (
                            <div className="mt-1 flex gap-1">
                              <button type="button" onClick={() => saveReceiving(rc)} disabled={!dirty || recvBusy === rc.key} className={`${btnPrimary} flex-1 !py-0.5 !text-[10px] !font-bold`}>
                                <span className="inline-flex items-center gap-1">
                                  {recvBusy === rc.key ? <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Save className="h-3 w-3" aria-hidden="true" />}
                                  Save
                                </span>
                              </button>
                              {dirty ? (
                                <button type="button" onClick={() => dropRecvDraft(rc.key)} disabled={recvBusy === rc.key} aria-label={`Discard changes of receiving ${i + 1}`} className={`${btnDanger} !px-1.5 !py-0.5`}>
                                  <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </th>
                      );
                    })}
                    <th className="border border-zinc-300 bg-teal-50 p-1 align-top">
                      <button type="button" onClick={addShipment} disabled={data.pos.length === 0} className={`${btnSecondary} w-full !px-1 !py-0.5 !text-[10px] !font-bold`}>
                        <span className="inline-flex items-center gap-0.5"><Plus className="h-3 w-3" aria-hidden="true" /> Shipment</span>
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

                            {ships.map((s) => {
                              const h = head(s);
                              const poQty = r.pos.find((p) => p.poId === h.poId)?.qty;
                              if (!h.poId || poQty === undefined) {
                                return <td key={s.shipmentId} className={`${td} bg-zinc-50 text-center text-zinc-300`}>–</td>;
                              }
                              const over = recvByPo(r, h.poId) > poQty + EPS;
                              return (
                                <td key={s.shipmentId} className={`${td} p-0 ${over ? 'bg-red-50' : ''}`}>
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={qtyOf(s, r.rowId)}
                                    onChange={(e) => setQty(s.shipmentId, r.rowId, e.target.value)}
                                    aria-label={`Shipment ${s.no} qty of ${r.materialName}`}
                                    title={`PO qty ${fmtQty(poQty)}${over ? ' · more than the PO qty' : ''}`}
                                    placeholder="0"
                                    className={`${qtyIn} ${over ? 'text-red-700' : ''}`}
                                  />
                                </td>
                              );
                            })}
                            {receivingCols.map((rc) => {
                              const e = rc.lines[r.rowId];
                              if (!e) return <td key={rc.key} className={`${td} bg-zinc-50 text-center text-zinc-300`}>–</td>;
                              const over = !e.voided && e.overQty > EPS;
                              return (
                                <td
                                  key={rc.key}
                                  className={`${num} ${e.voided ? 'text-zinc-400' : over ? 'font-semibold text-red-700' : 'font-semibold text-amber-900'}`}
                                  title={e.voided ? `Voided${e.voidReason ? `: ${e.voidReason}` : ''}` : `${rc.poNo} · Invoice ${rc.invoiceNo} · PO qty ${fmtQty(e.poQty)}`}
                                >
                                  <span className={e.voided ? 'line-through' : ''}>{fmtQty(e.qty)} {r.unit}</span>
                                  {over ? <span className="block text-[9px] font-semibold text-red-700">Over +{fmtQty(e.overQty)}</span> : null}
                                  {e.voided ? <span className="block text-[9px] text-zinc-500">Voided</span> : null}
                                </td>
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