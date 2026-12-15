// frontend/app/(Sales-Pages)/sales-style-list/page.js

'use client';

import { ImagePlus, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AppShell, { API_URL } from '../../components/AppShell';

/* ---------- theme constants (Flat Teal & Zinc) ---------- */
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls =
  'w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-[13px] text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25 disabled:bg-zinc-50 disabled:text-zinc-500';
const btnSecondary = `rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 ${focus}`;
const btnSmall = `inline-block whitespace-nowrap rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 ${focus}`;
const btnSmallDanger = `inline-block whitespace-nowrap rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 ${focus}`;
const btnDanger = `rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 ${focus}`;
const btnPrimary = `rounded-md bg-teal-800 px-4 py-2 text-sm font-medium text-white hover:bg-teal-900 disabled:opacity-60 ${focus}`;
const th = 'px-3 py-2.5 font-medium whitespace-nowrap';
const td = 'px-3 py-2 align-top whitespace-nowrap';
const thead = 'sticky top-0 z-10 border-b border-zinc-300 bg-zinc-50 text-zinc-500';
const labelCls = 'mb-0.5 block text-xs font-medium text-zinc-700';
const hintCls = 'mt-0.5 text-[11px] text-zinc-500';

/* ---------- config ---------- */
const API = `${API_URL}/api`;
const SEASON_TYPES = ['FW', 'SS', 'AW'];
const PRODUCT_TYPES = ['Jacket', 'Pants', 'Shorts', 'Vest', 'Shirt', 'Base layer', 'Accessory'];
const CUSTOMERS = ['DECATHLON (WOVEN)', 'DECATHLON (KNIT)'];
const SUPPLY_METHODS = ['CPT MAX', 'MTS', 'MTO', 'FULL LEADTIME', 'Other'];
const MAX_IMAGE = 5 * 1024 * 1024;

const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: 6 }, (_, i) => String(thisYear - 1 + i));
const todayISO = () => new Date().toISOString().slice(0, 10);

const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : '—';
const fmtMoney = (n) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtQty = (n) => Number(n || 0).toLocaleString('en-US');
const supplyLabel = (s) => (s.supplyMethod === 'Other' ? s.supplyMethodOther || 'Other' : s.supplyMethod || '—');

const emptyForm = () => ({
  customer: '',
  brandName: '',
  seasonType: '',
  year: '',
  styleNo: '',
  description: '',
  modelCode: '',
  colorName: '',
  productType: '',
  totalOrderQty: '',
  fob: '',
  byDate: todayISO(),
  selectionQty: '',
  componentStockQty: '',
  fgStockQty: '',
  supplyMethod: '',
  supplyMethodOther: '',
  sizes: [{ size: '', qty: '' }],
});

const authHeaders = (user) => ({ 'x-user-id': user?.id || '' });
const norm = (v) => String(v || '').trim().toUpperCase();

// Status text of the R&D lookup and of the duplicate check.
const rdText = ({ status, matches, season }) => {
  if (status === 'checking') return 'Checking the R&D Style List…';
  if (status === 'error') return 'Could not check the R&D Style List. Check the server and try again.';
  if (status === 'found') {
    return `R&D style found (${matches[0].season}). Common info is filled from the R&D Style List and cannot be changed.`;
  }
  if (status === 'none') {
    return `No R&D style for this style no + model in ${season}. Fill the details, or register the style in the R&D Style List first.`;
  }
  return 'Type the style no, the model and the season to fill the common info from the R&D Style List.';
};

function Field({ label, required, hint, children, className = '' }) {
  return (
    <div className={className}>
      <label className={labelCls}>
        {label}
        {required ? <span className="text-red-700"> *</span> : null}
      </label>
      {children}
      {hint ? <p className={hintCls}>{hint}</p> : null}
    </div>
  );
}

function SalesStyleList({ user }) {
  const [styles, setStyles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [existingImage, setExistingImage] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [filters, setFilters] = useState({ styleNo: '', modelCode: '', season: '' }); // list search
  const [rdLookup, setRdLookup] = useState({ status: 'idle', matches: [] }); // R&D style lookup
  const [rdMatch, setRdMatch] = useState(null); // R&D style the info came from
  const [rdImage, setRdImage] = useState(null); // R&D image, used when the user uploads none
  const [rdStyleId, setRdStyleId] = useState(''); // R&D style this new Sales style comes from
  // R&D Style picker: a new Sales style can only come from the R&D Style List.
  const [picker, setPicker] = useState(false);
  const [pickFilters, setPickFilters] = useState({ styleNo: '', modelCode: '', season: '' });
  const [pickRows, setPickRows] = useState([]);
  const [pickLoading, setPickLoading] = useState(false);
  const [dupState, setDupState] = useState({ status: 'idle', count: 0, duplicate: false });
  const filledRef = useRef(''); // style no + model + season already filled, so typing elsewhere keeps the edits

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const season = form.seasonType && form.year ? `${form.seasonType} ${form.year}` : '';
  const totalFob = useMemo(
    () => (Number(form.totalOrderQty) || 0) * (Number(form.fob) || 0),
    [form.totalOrderQty, form.fob]
  );
  const lockKey = Boolean(editing) && (editing.bomCount || 0) > 0;
  // A new style picked from the R&D Style List takes these fields from R&D and cannot change them.
  const lockRd = Boolean(!editing && rdStyleId);

  /* ---------- popup: Escape closes ---------- */
  useEffect(() => {
    if (!showForm) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) setShowForm(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showForm, saving]);

  /* ---------- data ---------- */
  const load = useCallback(async (u) => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/sales/styles`, { headers: authHeaders(u) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Could not load styles.');
      setStyles(data.styles || []);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(user);
  }, [load, user]);

  /* ---------- R&D style lookup: style no + model + season fills the common info ---------- */
  useEffect(() => {
    const no = form.styleNo.trim();
    const model = form.modelCode.trim();
    if (editing || no.length < 2 || !model || !season) {
      setRdLookup({ status: 'idle', matches: [] });
      return undefined;
    }
    setRdLookup({ status: 'checking', matches: [] });
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ styleNo: no, modelCode: model, season });
        const res = await fetch(`${API}/sales/styles/rd-lookup?${qs}`, { headers: authHeaders(user) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || data.message || 'Could not check the R&D Style List.');
        const matches = data.matches || [];
        setRdLookup({ status: matches.length ? 'found' : 'none', matches });
      } catch {
        setRdLookup({ status: 'error', matches: [] });
      }
    }, 400);
    return () => clearTimeout(t);
  }, [form.styleNo, form.modelCode, season, user, editing]);

  // Fill once per style no + model + season, so a changed color or brand is not overwritten.
  useEffect(() => {
    if (editing || rdLookup.status !== 'found') return;
    const key = `${norm(form.styleNo)}|${norm(form.modelCode)}|${norm(season)}`;
    if (filledRef.current === key) return;
    const m = rdLookup.matches[0];
    if (!m) return;
    filledRef.current = key;
    setRdMatch(m);
    setRdImage(m.image || null);
    setForm((f) => ({
      ...f,
      customer: m.customer || f.customer,
      brandName: m.brandName || f.brandName,
      description: m.description || f.description,
      colorName: m.colorName || f.colorName,
      productType: m.productType || f.productType,
      seasonType: f.seasonType || m.seasonType || '',
      year: f.year || m.year || '',
    }));
  }, [rdLookup, editing, form.styleNo, form.modelCode, season]);

  /* ---------- duplicate check: same style no + model + season is not allowed ---------- */
  useEffect(() => {
    const no = form.styleNo.trim();
    if (no.length < 2 || !form.seasonType || !form.year) {
      setDupState({ status: 'idle', count: 0, duplicate: false });
      return undefined;
    }
    setDupState({ status: 'checking', count: 0, duplicate: false });
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          styleNo: no,
          modelCode: form.modelCode.trim(),
          season,
          excludeId: editing?.id || '',
        });
        const res = await fetch(`${API}/sales/styles/check?${qs}`, { headers: authHeaders(user) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || data.message || 'Could not check the style.');
        setDupState({ status: 'done', count: data.count || 0, duplicate: Boolean(data.duplicate) });
      } catch {
        setDupState({ status: 'idle', count: 0, duplicate: false });
      }
    }, 400);
    return () => clearTimeout(t);
  }, [form.styleNo, form.modelCode, form.seasonType, form.year, season, user, editing?.id]);

  /* ---------- image ---------- */
  const pickImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) {
      setMessage({ type: 'error', text: 'Image must be JPG, PNG, GIF or WEBP.' });
      return;
    }
    if (file.size > MAX_IMAGE) {
      setMessage({ type: 'error', text: 'Image must be 5MB or smaller.' });
      return;
    }
    setMessage(null);
    setImage(file);
    setPreview(URL.createObjectURL(file));
  };
  const clearImage = () => {
    if (preview) URL.revokeObjectURL(preview);
    setImage(null);
    setPreview(null);
    setExistingImage(null);
  };

  /* ---------- sizes (optional) ---------- */
  const setSize = (i, key, value) =>
    setForm((f) => ({ ...f, sizes: f.sizes.map((s, idx) => (idx === i ? { ...s, [key]: value } : s)) }));
  const addSize = () => setForm((f) => ({ ...f, sizes: [...f.sizes, { size: '', qty: '' }] }));
  const removeSize = (i) =>
    setForm((f) => ({ ...f, sizes: f.sizes.length > 1 ? f.sizes.filter((_, idx) => idx !== i) : f.sizes }));

  /* ---------- form ---------- */
  const reset = () => {
    setForm(emptyForm());
    clearImage();
    setRdLookup({ status: 'idle', matches: [] });
    setRdMatch(null);
    setRdImage(null);
    setRdStyleId('');
    setDupState({ status: 'idle', count: 0, duplicate: false });
    filledRef.current = '';
  };

  /* ---------- R&D style picker (no new style can be typed here) ---------- */
  const openPicker = () => {
    setPickFilters({ styleNo: '', modelCode: '', season: '' });
    setMessage(null);
    setPicker(true);
  };

  useEffect(() => {
    if (!picker) return undefined;
    setPickLoading(true);
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams();
        Object.entries(pickFilters).forEach(([key, value]) => {
          if (String(value).trim()) qs.set(key, String(value).trim());
        });
        const res = await fetch(`${API}/sales/styles/rd-styles?${qs}`, { headers: authHeaders(user) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || data.message || 'Could not load the R&D Style List.');
        setPickRows(data.styles || []);
      } catch (err) {
        setPickRows([]);
        setMessage({ type: 'error', text: err.message });
      } finally {
        setPickLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [picker, pickFilters, user]);

  const pickStyle = (rd) => {
    reset();
    setEditing(null);
    setRdStyleId(rd.id);
    setRdMatch(rd);
    setRdImage(rd.image || null);
    filledRef.current = `${norm(rd.styleNo)}|${norm(rd.modelCode)}|${norm(rd.season)}`;
    setForm({
      ...emptyForm(),
      customer: rd.customer || '',
      brandName: rd.brandName || '',
      seasonType: rd.seasonType || '',
      year: rd.year || '',
      styleNo: rd.styleNo || '',
      description: rd.description || '',
      modelCode: rd.modelCode || '',
      colorName: rd.colorName || '',
      productType: rd.productType || '',
    });
    setPicker(false);
    setShowForm(true);
  };

  const openEdit = (s) => {
    reset();
    setEditing(s);
    setExistingImage(s.image || null);
    setForm({
      customer: s.customer || '',
      brandName: s.brandName || '',
      seasonType: s.seasonType || '',
      year: s.year || '',
      styleNo: s.styleNo || '',
      description: s.description || '',
      modelCode: s.modelCode || '',
      colorName: s.colorName || '',
      productType: s.productType || '',
      totalOrderQty: String(s.totalOrderQty ?? ''),
      fob: String(s.fob ?? ''),
      byDate: (s.byDate || '').slice(0, 10),
      selectionQty: String(s.selectionQty ?? ''),
      componentStockQty: s.componentStockQty === null || s.componentStockQty === undefined ? '' : String(s.componentStockQty),
      fgStockQty: s.fgStockQty === null || s.fgStockQty === undefined ? '' : String(s.fgStockQty),
      supplyMethod: s.supplyMethod || '',
      supplyMethodOther: s.supplyMethodOther || '',
      sizes: s.sizes?.length ? s.sizes.map((z) => ({ size: z.size, qty: String(z.qty) })) : [{ size: '', qty: '' }],
    });
    setMessage(null);
    setShowForm(true);
  };

  const validate = () => {
    const required = [
      ['customer', 'Customer name'],
      ['brandName', 'Brand name'],
      ['seasonType', 'Season type'],
      ['year', 'Year'],
      ['styleNo', 'Style no'],
      ['modelCode', 'Model'],
      ['colorName', 'Color name'],
      ['productType', 'Product type'],
      ['byDate', 'By date / release date'],
      ['supplyMethod', 'Supply method'],
    ];
    for (const [key, label] of required) if (!String(form[key]).trim()) return `${label} is required.`;
    if (dupState.duplicate) {
      return `Style no ${norm(form.styleNo)} + model ${norm(form.modelCode)} is already registered in this season (${season}). Choose another season.`;
    }
    if (form.supplyMethod === 'Other' && !form.supplyMethodOther.trim()) return 'Type the supply method name for "Other".';
    if (!(Number(form.totalOrderQty) >= 1)) return 'Total order quantity must be at least 1.';
    if (form.fob === '' || Number(form.fob) < 0) return 'FOB per piece cannot be negative.';
    if (form.selectionQty !== '' && Number(form.selectionQty) < 0) return 'Selection quantity cannot be negative.';
    if (form.componentStockQty !== '' && Number(form.componentStockQty) < 0) return 'Component stock qty cannot be negative.';
    if (form.fgStockQty !== '' && Number(form.fgStockQty) < 0) return 'FG stock qty cannot be negative.';
    return null;
  };

  const submit = async (e) => {
    e.preventDefault();
    const problem = validate();
    if (problem) return setMessage({ type: 'error', text: problem });

    setSaving(true);
    setMessage(null);
    try {
      const body = new FormData();
      const payload = {
        ...form,
        season,
        sizes: form.sizes.filter((s) => s.size.trim() && Number(s.qty) > 0).map((s) => ({ size: s.size.trim(), qty: Number(s.qty) })),
        // New style without an upload: the server copies the R&D image.
        rdStyleId: !editing ? rdStyleId : '',
        removeImage: Boolean(editing?.image && !existingImage && !image),
      };
      body.append('data', JSON.stringify(payload));
      if (image) body.append('image', image);

      const res = await fetch(editing ? `${API}/sales/styles/${editing.id}` : `${API}/sales/styles`, {
        method: editing ? 'PATCH' : 'POST',
        headers: authHeaders(user),
        body,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Could not save the style.');

      setMessage({
        type: 'ok',
        text: `Style ${data.style.styleNo} / ${data.style.modelCode} (${data.style.colorName}) ${editing ? 'updated' : 'registered'}.`,
      });
      reset();
      setEditing(null);
      setShowForm(false);
      load(user);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  /* ---------- delete ---------- */
  const removeStyle = async (s) => {
    if (s.bomCount > 0) {
      window.alert(
        `Cannot delete style ${s.styleNo} / ${s.modelCode} (${s.season}).\n\nIt has ${s.bomCount} BOM${s.bomCount === 1 ? '' : 's'}.\n\nDelete the BOM${s.bomCount === 1 ? '' : 's'} in Booking / BOM Management first.`
      );
      return;
    }
    if (!window.confirm(`Delete style ${s.styleNo} / ${s.modelCode} (${s.season})?\n\nThis cannot be undone.`)) return;
    setMessage(null);
    try {
      const res = await fetch(`${API}/sales/styles/${s.id}`, { method: 'DELETE', headers: authHeaders(user) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Could not delete the style.');
      setMessage({ type: 'ok', text: `Style ${s.styleNo} / ${s.modelCode} (${s.season}) deleted.` });
      load(user);
    } catch (err) {
      window.alert(err.message);
      setMessage({ type: 'error', text: err.message });
    }
  };

  const hasFilter = Object.values(filters).some((v) => String(v).trim());
  const filtered = styles.filter((s) =>
    Object.entries(filters).every(([key, value]) => {
      const needle = String(value).trim().toLowerCase();
      return !needle || String(s[key] || '').toLowerCase().includes(needle);
    })
  );

  return (
    <div className="text-zinc-900">
      {/* Title */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-zinc-900">Style List</h2>
          <p className="mt-0.5 text-sm tabular-nums text-zinc-500">
            {loading ? 'Loading…' : `${styles.length} style${styles.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <button type="button" onClick={openPicker} className={btnPrimary}>
          <span className="inline-flex items-center gap-2">
            <Search className="h-4 w-4" aria-hidden="true" />
            Select R&amp;D style
          </span>
        </button>
      </div>

      {message && !showForm ? (
        <div
          role="status"
          className={`mb-4 rounded-md border border-l-4 border-zinc-300 bg-white px-4 py-2.5 text-sm ${
            message.type === 'ok' ? 'border-l-teal-700 text-zinc-800' : 'border-l-red-700 text-red-700'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      {/* R&D style picker: a new Sales style can only come from the R&D Style List */}
      {picker ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-zinc-900/40 p-3 md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rd-picker-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPicker(false);
          }}
        >
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-md border border-zinc-300 bg-white">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
              <div>
                <h3 id="rd-picker-title" className="text-sm font-semibold text-zinc-900">
                  Select a style from the R&amp;D Style List
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Only styles already registered in the R&amp;D Style List can be added here. The same style and model can be registered again in another season.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPicker(false)}
                aria-label="Close"
                className={`rounded-md p-1.5 text-zinc-500 hover:bg-zinc-50 ${focus}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex shrink-0 flex-wrap items-end gap-3 border-b border-zinc-200 px-4 py-2.5">
              <div className="w-full sm:w-40">
                <label className={labelCls}>Style no</label>
                <input
                  value={pickFilters.styleNo}
                  onChange={(e) => setPickFilters((f) => ({ ...f, styleNo: e.target.value }))}
                  placeholder="e.g. HKD123"
                  className={inputCls}
                />
              </div>
              <div className="w-full sm:w-40">
                <label className={labelCls}>Model</label>
                <input
                  value={pickFilters.modelCode}
                  onChange={(e) => setPickFilters((f) => ({ ...f, modelCode: e.target.value }))}
                  placeholder="e.g. M01"
                  className={inputCls}
                />
              </div>
              <div className="w-full sm:w-40">
                <label className={labelCls}>Season</label>
                <input
                  value={pickFilters.season}
                  onChange={(e) => setPickFilters((f) => ({ ...f, season: e.target.value }))}
                  placeholder="e.g. SS 2026"
                  className={inputCls}
                />
              </div>
              {pickLoading ? (
                <span className="inline-flex items-center gap-1.5 pb-2 text-xs text-zinc-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Searching…
                </span>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[950px] text-left text-[13px]">
                <thead className={thead}>
                  <tr>
                    <th className={th}>Style no</th>
                    <th className={th}>Model</th>
                    <th className={th}>Season</th>
                    <th className={th}>Customer</th>
                    <th className={th}>Color</th>
                    <th className={th}>Product type</th>
                    <th className={th}>Description</th>
                    <th className={th}>Tackpack</th>
                    <th className={th}>Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-zinc-800">
                  {pickLoading && pickRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-sm text-zinc-500">
                        Loading R&amp;D styles…
                      </td>
                    </tr>
                  ) : pickRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-sm text-zinc-500">
                        No R&amp;D style matches. Register the style in the R&amp;D Style List first.
                      </td>
                    </tr>
                  ) : (
                    pickRows.map((r) => (
                      <tr key={r.id} className="hover:bg-zinc-50">
                        <td className={`${td} font-semibold text-zinc-900`}>{r.styleNo}</td>
                        <td className={`${td} font-semibold`}>{r.modelCode}</td>
                        <td className={td}>{r.season}</td>
                        <td className={td}>{r.customer}</td>
                        <td className={td}>{r.colorName}</td>
                        <td className={td}>{r.productType}</td>
                        <td className={`${td} max-w-[240px] whitespace-normal text-zinc-600`}>{r.description || '—'}</td>
                        <td className={td}>{r.tackpack ? r.tackpack.fileName : '—'}</td>
                        <td className={td}>
                          <button type="button" onClick={() => pickStyle(r)} className={btnSmall}>
                            Select
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Form */}
      {showForm ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-zinc-900/40 p-3 md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sales-style-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !saving) setShowForm(false);
          }}
        >
          <form onSubmit={submit} className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-md border border-zinc-300 bg-white" noValidate>
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
              <div>
                <h3 id="sales-style-title" className="text-sm font-semibold text-zinc-900">
                  {editing ? `Edit style ${editing.styleNo} / ${editing.modelCode} (${editing.colorName})` : 'New style from the R&D Style List'}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Fields marked * are required.
                  {lockKey ? ' Style no, model and season are locked because this style has a BOM.' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                disabled={saving}
                aria-label="Close form"
                className={`rounded-md p-1.5 text-zinc-500 hover:bg-zinc-50 disabled:opacity-60 ${focus}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {message ? (
                <div
                  role="alert"
                  className={`rounded-md border border-l-4 border-zinc-300 bg-white px-3 py-2 text-sm ${
                    message.type === 'ok' ? 'border-l-teal-700 text-zinc-800' : 'border-l-red-700 text-red-700'
                  }`}
                >
                  {message.text}
                </div>
              ) : null}

              {/* Style no / model first: they fill the common info from the R&D Style List */}
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Style no" required hint="Comes from the R&D Style List and cannot be changed.">
                  <input value={form.styleNo} onChange={set('styleNo')} disabled={lockKey || !editing} placeholder="Select an R&D style" className={inputCls} />
                </Field>
                <Field label="Model" required hint="Style no + model + season must be unique.">
                  <input value={form.modelCode} onChange={set('modelCode')} disabled={lockKey || !editing} placeholder="Select an R&D style" className={inputCls} />
                </Field>
              </div>

              {/* Season */}
              <div className="grid gap-3 md:grid-cols-3">
                <Field label="Season type" required>
                  <select value={form.seasonType} onChange={set('seasonType')} disabled={lockKey || !editing} className={inputCls}>
                    <option value="">Select season</option>
                    {SEASON_TYPES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Year" required>
                  <select value={form.year} onChange={set('year')} disabled={lockKey || !editing} className={inputCls}>
                    <option value="">Select year</option>
                    {YEARS.map((y) => (
                      <option key={y}>{y}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Season" required hint="Combined from season type and year.">
                  <div className="relative">
                    <input value={season} readOnly placeholder="Select season & year" className={`${inputCls} bg-zinc-50 pr-14 font-medium text-teal-800`} />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md border border-zinc-300 bg-white px-1.5 py-0.5 text-[11px] text-zinc-500">
                      Auto
                    </span>
                  </div>
                </Field>
              </div>

              {/* R&D lookup + duplicate status */}
              <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
                <div className="flex items-center gap-2">
                  {rdLookup.status === 'checking' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-500 motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <span
                      className={`inline-block h-2.5 w-2.5 rounded-full ${
                        rdLookup.status === 'found' ? 'bg-teal-700' : rdLookup.status === 'none' ? 'bg-amber-600' : 'bg-zinc-400'
                      }`}
                    />
                  )}
                  <span className="font-medium text-zinc-900">R&amp;D style:</span>
                  <span>{rdText({ ...rdLookup, season })}</span>
                </div>
                {dupState.duplicate ? (
                  <p className="font-medium text-red-700">
                    Style no + model + season {season} is already registered in this Style List. Change the season to register the same style again.
                  </p>
                ) : dupState.status === 'done' && dupState.count > 0 ? (
                  <p>
                    This style no has {dupState.count} record{dupState.count === 1 ? '' : 's'} here. You can add another one with a different model or season.
                  </p>
                ) : null}
              </div>

              {/* Image */}
              <div className="flex items-center gap-3">
                <div className="relative shrink-0">
                  <label
                    aria-label="Choose style image"
                    className={`flex h-20 w-20 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-zinc-300 bg-zinc-50 text-zinc-400 hover:border-teal-700 hover:text-teal-800 ${focus}`}
                  >
                    {preview || existingImage || rdImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={preview || (existingImage ? `${API_URL}${existingImage}` : `${API_URL}${rdImage}`)}
                        alt="Style preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="h-6 w-6" aria-hidden="true" />
                    )}
                    <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={pickImage} className="sr-only" />
                  </label>
                  {preview || existingImage ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        clearImage();
                      }}
                      aria-label="Remove image"
                      className={`absolute -right-2 -top-2 rounded-md border border-red-300 bg-white p-0.5 text-red-700 hover:bg-red-50 ${focus}`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
                <div>
                  <p className="text-xs font-medium text-zinc-700">Style image</p>
                  <p className="text-[11px] text-zinc-500">JPG, PNG, GIF or WEBP, max 5MB</p>
                  {!preview && !existingImage && rdImage ? (
                    <p className="text-[11px] font-medium text-teal-800">Image will be copied from the R&D style.</p>
                  ) : null}
                </div>
              </div>

              {/* Customer / brand */}
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Customer name" required hint={lockRd ? 'Comes from the R&D Style List and cannot be changed.' : undefined}>
                  <select value={form.customer} onChange={set('customer')} disabled={lockRd} className={inputCls}>
                    <option value="">Select customer</option>
                    {CUSTOMERS.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Brand name" required hint={lockRd ? 'Comes from the R&D Style List and cannot be changed.' : undefined}>
                  <input value={form.brandName} onChange={set('brandName')} disabled={lockRd} placeholder="Enter brand name, e.g. WEDZE" className={inputCls} />
                </Field>
              </div>

              {/* Description */}
              <Field label="Style / product description" hint={lockRd ? 'Comes from the R&D Style List and cannot be changed.' : undefined}>
                <textarea value={form.description} onChange={set('description')} rows={2} disabled={lockRd} placeholder="Type style description" className={`${inputCls} resize-y`} />
              </Field>

              {/* Color / product */}
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Color name" required hint={lockRd ? 'Comes from the R&D Style List and cannot be changed.' : undefined}>
                  <input value={form.colorName} onChange={set('colorName')} disabled={lockRd} placeholder="Enter color name" className={inputCls} />
                </Field>
                <Field label="Product type" required hint={lockRd ? 'Comes from the R&D Style List and cannot be changed.' : undefined}>
                  <select value={form.productType} onChange={set('productType')} disabled={lockRd} className={inputCls}>
                    <option value="">Select type of product</option>
                    {PRODUCT_TYPES.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </Field>
              </div>

              {/* Quantity / FOB */}
              <div className="grid gap-3 md:grid-cols-4">
                <Field label="Total order qty / CPT booked qty" required>
                  <input
                    type="number"
                    min={1}
                    value={form.totalOrderQty}
                    onChange={set('totalOrderQty')}
                    placeholder="100000"
                    className={`${inputCls} tabular-nums`}
                  />
                </Field>
                <Field label="FOB (per pcs) $" required>
                  <input type="number" min={0} step="0.01" value={form.fob} onChange={set('fob')} placeholder="0.00" className={`${inputCls} tabular-nums`} />
                </Field>
                <Field label="Total FOB $" hint="Total order qty × FOB.">
                  <input value={fmtMoney(totalFob)} readOnly className={`${inputCls} bg-zinc-50 font-medium text-teal-800 tabular-nums`} />
                </Field>
                <Field label="Selection quantity">
                  <input type="number" min={0} value={form.selectionQty} onChange={set('selectionQty')} placeholder="0" className={`${inputCls} tabular-nums`} />
                </Field>
              </div>

              {/* Dates / stock */}
              <div className="grid gap-3 md:grid-cols-4">
                <Field label="By date / release date" required>
                  <input type="date" value={form.byDate} onChange={set('byDate')} className={`${inputCls} tabular-nums`} />
                </Field>
                <Field label="Component stock qty (optional)">
                  <input type="number" min={0} value={form.componentStockQty} onChange={set('componentStockQty')} placeholder="Optional" className={`${inputCls} tabular-nums`} />
                </Field>
                <Field label="FG stock qty (optional)">
                  <input type="number" min={0} value={form.fgStockQty} onChange={set('fgStockQty')} placeholder="Optional" className={`${inputCls} tabular-nums`} />
                </Field>
                <Field label="Supply method" required>
                  <select value={form.supplyMethod} onChange={set('supplyMethod')} className={inputCls}>
                    <option value="">Select supply method</option>
                    {SUPPLY_METHODS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </Field>
              </div>

              {form.supplyMethod === 'Other' ? (
                <Field label="Supply method name" required hint="Type the name because you selected Other.">
                  <input value={form.supplyMethodOther} onChange={set('supplyMethodOther')} placeholder="Type the supply method" className={inputCls} />
                </Field>
              ) : null}

              {/* Optional size breakdown */}
              <div>
                <label className={labelCls}>Size breakdown (optional)</label>
                <div className="space-y-2">
                  {form.sizes.map((row, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={row.size}
                        onChange={(e) => setSize(i, 'size', e.target.value)}
                        placeholder="Size (e.g. S, M, L, Free Size)"
                        className={inputCls}
                        aria-label={`Size ${i + 1}`}
                      />
                      <input
                        type="number"
                        min={0}
                        value={row.qty}
                        onChange={(e) => setSize(i, 'qty', e.target.value)}
                        placeholder="Qty"
                        className={`${inputCls} w-28 tabular-nums`}
                        aria-label={`Quantity ${i + 1}`}
                      />
                      <button type="button" onClick={() => removeSize(i)} disabled={form.sizes.length === 1} aria-label={`Remove size ${i + 1}`} className={btnDanger}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
                <button type="button" onClick={addSize} className={`${btnSecondary} mt-2 py-1.5`}>
                  <span className="inline-flex items-center gap-1.5">
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add size
                  </span>
                </button>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-zinc-200 px-4 py-3">
              <button type="button" onClick={() => (editing ? openEdit(editing) : reset())} disabled={saving} className={btnSecondary}>
                {editing ? 'Revert changes' : 'Clear form'}
              </button>
              <button type="submit" disabled={saving} className={btnPrimary}>
                <span className="inline-flex items-center gap-2">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Register style'}
                </span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* List */}
      <section className="rounded-md border border-zinc-300 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3">
          <h3 className="text-sm font-semibold text-zinc-900">Registered styles</h3>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-36">
              <label className="mb-0.5 block text-[11px] font-medium text-zinc-600">Style no</label>
              <input value={filters.styleNo} onChange={(e) => setFilters((f) => ({ ...f, styleNo: e.target.value }))} placeholder="Search" className={inputCls} />
            </div>
            <div className="w-full sm:w-36">
              <label className="mb-0.5 block text-[11px] font-medium text-zinc-600">Model</label>
              <input value={filters.modelCode} onChange={(e) => setFilters((f) => ({ ...f, modelCode: e.target.value }))} placeholder="Search" className={inputCls} />
            </div>
            <div className="w-full sm:w-36">
              <label className="mb-0.5 block text-[11px] font-medium text-zinc-600">Season</label>
              <input value={filters.season} onChange={(e) => setFilters((f) => ({ ...f, season: e.target.value }))} placeholder="Search" className={inputCls} />
            </div>
            <button
              type="button"
              onClick={() => setFilters({ styleNo: '', modelCode: '', season: '' })}
              disabled={!hasFilter}
              className={btnSmall}
            >
              Clear
            </button>
          </div>
        </div>

        <div className="overflow-auto">
          <table className="w-full min-w-[2200px] text-left text-[13px]">
            <thead className={thead}>
              <tr>
                <th className={th}>Image</th>
                <th className={th}>Style no</th>
                <th className={th}>Model</th>
                <th className={th}>Description</th>
                <th className={th}>Customer</th>
                <th className={th}>Brand</th>
                <th className={th}>Season</th>
                <th className={th}>Color</th>
                <th className={th}>Product type</th>
                <th className={`${th} text-right`}>Total order qty</th>
                <th className={`${th} text-right`}>FOB / pc</th>
                <th className={`${th} text-right`}>Total FOB</th>
                <th className={th}>By date</th>
                <th className={`${th} text-right`}>Selection qty</th>
                <th className={`${th} text-right`}>Component stock</th>
                <th className={`${th} text-right`}>FG stock</th>
                <th className={th}>Supply method</th>
                <th className={th}>Size breakdown</th>
                <th className={th}>BOMs</th>
                <th className={th}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 tabular-nums text-zinc-800">
              {loading ? (
                <tr>
                  <td colSpan={20} className="px-4 py-12 text-center text-sm text-zinc-500">
                    Loading styles…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={20} className="px-4 py-12 text-center text-sm text-zinc-500">
                    {styles.length === 0 ? 'No styles yet. Select an R&D style to register the first one.' : 'No styles match your search.'}
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-zinc-50">
                    <td className={td}>
                      {s.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`${API_URL}${s.image}`} alt={`Style ${s.styleNo}`} className="h-10 w-10 rounded-md border border-zinc-300 object-cover" />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 text-zinc-400">
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}
                    </td>
                    <td className={`${td} font-semibold text-zinc-900`}>{s.styleNo}</td>
                    <td className={`${td} font-semibold`}>{s.modelCode}</td>
                    <td className={`${td} max-w-[260px] whitespace-pre-wrap text-zinc-700`}>{s.description || '—'}</td>
                    <td className={td}>{s.customer}</td>
                    <td className={td}>{s.brandName}</td>
                    <td className={td}>{s.season}</td>
                    <td className={td}>{s.colorName}</td>
                    <td className={td}>{s.productType}</td>
                    <td className={`${td} text-right font-semibold`}>{fmtQty(s.totalOrderQty)}</td>
                    <td className={`${td} text-right`}>{fmtMoney(s.fob)}</td>
                    <td className={`${td} text-right font-semibold text-teal-800`}>{fmtMoney(s.totalFob)}</td>
                    <td className={td}>{fmtDate(s.byDate)}</td>
                    <td className={`${td} text-right`}>{s.selectionQty ? fmtQty(s.selectionQty) : '—'}</td>
                    <td className={`${td} text-right`}>{s.componentStockQty === null || s.componentStockQty === undefined ? '—' : fmtQty(s.componentStockQty)}</td>
                    <td className={`${td} text-right`}>{s.fgStockQty === null || s.fgStockQty === undefined ? '—' : fmtQty(s.fgStockQty)}</td>
                    <td className={td}>{supplyLabel(s)}</td>
                    <td className={`${td} max-w-[200px] whitespace-normal`}>
                      {s.sizes?.length ? (
                        <div className="flex flex-wrap gap-1">
                          {s.sizes.map((z, i) => (
                            <span key={`${z.size}-${i}`} className="whitespace-nowrap rounded-md border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 text-xs text-zinc-700">
                              {z.size} <span className="text-teal-800">×{z.qty}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className={td}>
                      <Link href={`/booking-bom?style=${encodeURIComponent(s.id)}`} className={btnSmall}>
                        {s.bomCount ? `${s.bomCount} BOM${s.bomCount === 1 ? '' : 's'}` : 'Add BOM'}
                      </Link>
                    </td>
                    <td className={td}>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => openEdit(s)} aria-label={`Edit style ${s.styleNo} ${s.modelCode}`} className={btnSmall}>
                          <span className="inline-flex items-center gap-1.5">
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeStyle(s)}
                          aria-label={`Delete style ${s.styleNo} ${s.modelCode}`}
                          title={s.bomCount > 0 ? 'Has a BOM. Delete the BOM first.' : 'Delete this style'}
                          className={`${btnSmallDanger} ${s.bomCount > 0 ? 'opacity-50' : ''}`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                          </span>
                        </button>
                      </div>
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

export default function SalesStyleListPage() {
  return <AppShell>{({ user }) => <SalesStyleList user={user} />}</AppShell>;
}
