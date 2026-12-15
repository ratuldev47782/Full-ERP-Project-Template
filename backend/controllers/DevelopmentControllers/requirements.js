/**
 * backend/controllers/DevelopmentControllers/requirements.js
 *
 * Shared calculations for the BOM and Purchase Order screens.
 *
 *   Required Qty  = Consumption x Sample qty x (1 + Wastage% / 100)
 *   Ordered Qty   = sum of that BOM row's qty on all ACTIVE purchase orders
 *   Remaining Qty = Required Qty - Ordered Qty
 *   pos           = the same Ordered Qty split by PO: [{ poNo, qty }] (ACTIVE POs only)
 *
 * One BOM belongs to ONE style record (style no + model code + season), so
 * "Sample qty" is simply the orderQty of that style record. Colors are not part
 * of the key any more.
 *
 * Nothing calculated is stored on the BOM, so a change to the style quantity or
 * to the consumption is always reflected. Only PO lines are stored.
 */

const crypto = require('crypto');
const { Style, DevelopmentBom, PurchaseOrder } = require('../../models/model');

const norm = (v) => String(v || '').trim().toUpperCase();
const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
const keyOf = (styleNo, modelCode, season) => `${norm(styleNo)}|${norm(modelCode)}|${norm(season)}`;
/** BOM number of a development BOM: BOM-<style no>-<model no>-<season>. */
const bomNoOf = (styleNo, modelCode, season) =>
  `BOM-${norm(styleNo)}-${norm(modelCode)}-${norm(season).replace(/\s+/g, '-')}`;

const calcRequired = (row, orderQty) =>
  round3((Number(row.consumption) || 0) * (Number(orderQty) || 0) * (1 + (Number(row.wastage) || 0) / 100));

/** "PO-1, PO-2, PO-3 +4 more" for error messages. */
const fmtList = (items, max = 5) => items.slice(0, max).join(', ') + (items.length > max ? ` +${items.length - max} more` : '');

/** Sample qty per style no + model code + season. `filter` is a Style query. */
async function styleTotals(filter = {}) {
  const styles = await Style.find(filter).select('styleNo modelCode season orderQty').lean();
  const map = new Map();
  for (const s of styles) {
    const k = keyOf(s.styleNo, s.modelCode, s.season);
    const g = map.get(k) || { styleNo: norm(s.styleNo), modelCode: norm(s.modelCode), season: norm(s.season), orderQty: 0 };
    g.orderQty += Number(s.orderQty) || 0;
    map.set(k, g);
  }
  return map;
}

/** rowId -> total qty on active POs. */
async function orderedByRow(rowIds) {
  const ids = rowIds.filter(Boolean);
  if (!ids.length) return new Map();
  const agg = await PurchaseOrder.aggregate([
    { $match: { status: 'Active', 'lines.rowId': { $in: ids } } },
    { $unwind: '$lines' },
    { $match: { 'lines.rowId': { $in: ids } } },
    { $group: { _id: '$lines.rowId', qty: { $sum: '$lines.qty' } } },
  ]);
  return new Map(agg.map((a) => [a._id, round3(a.qty)]));
}

/** rowId -> [{ poNo, qty }] on active POs, sorted by PO no. Its sum equals orderedByRow. */
async function poBreakdownByRow(rowIds) {
  const ids = rowIds.filter(Boolean);
  if (!ids.length) return new Map();
  const agg = await PurchaseOrder.aggregate([
    { $match: { status: 'Active', 'lines.rowId': { $in: ids } } },
    { $unwind: '$lines' },
    { $match: { 'lines.rowId': { $in: ids } } },
    { $group: { _id: { rowId: '$lines.rowId', poNo: '$poNo' }, qty: { $sum: '$lines.qty' } } },
    { $sort: { '_id.poNo': 1 } },
  ]);
  const map = new Map();
  for (const a of agg) {
    const list = map.get(a._id.rowId) || [];
    list.push({ poNo: a._id.poNo, qty: round3(a.qty) });
    map.set(a._id.rowId, list);
  }
  return map;
}

/**
 * What is attached to a style record?
 *  - hasBom / bomRows: its BOM
 *  - poNos: every PO (Active AND Cancelled) that has a line of this style
 * A style can only be deleted when both are empty.
 */
async function usageOf(styleNo, modelCode, season) {
  const key = { styleNo: norm(styleNo), modelCode: norm(modelCode), season: norm(season) };
  const [bom, poNos] = await Promise.all([
    DevelopmentBom.findOne(key).select('rows.rowId').lean(),
    PurchaseOrder.distinct('poNo', { lines: { $elemMatch: key } }),
  ]);
  return { hasBom: Boolean(bom), bomRows: bom ? bom.rows.length : 0, poNos: poNos.sort() };
}

/** Rows without a rowId get one (one-time, lazy). */
async function ensureRowIds(doc) {
  let changed = false;
  doc.rows.forEach((r) => {
    if (!r.rowId) {
      r.rowId = crypto.randomUUID();
      changed = true;
    }
  });
  if (changed) await doc.save();
  return doc;
}

/** Adds orderQty (sample qty), and requiredQty / orderedQty / remainingQty / pos to each row of a plain BOM object. */
async function withCalcs(bom) {
  const key = { styleNo: norm(bom.styleNo), modelCode: norm(bom.modelCode), season: norm(bom.season) };
  const totals = await styleTotals(key);
  const orderQty = totals.get(keyOf(key.styleNo, key.modelCode, key.season))?.orderQty || 0;
  const rowIds = bom.rows.map((r) => r.rowId);
  const [ordered, breakdown] = await Promise.all([orderedByRow(rowIds), poBreakdownByRow(rowIds)]);
  const rows = bom.rows.map((r) => {
    const requiredQty = calcRequired(r, orderQty);
    const orderedQty = ordered.get(r.rowId) || 0;
    return { ...r, requiredQty, orderedQty, remainingQty: round3(requiredQty - orderedQty), pos: breakdown.get(r.rowId) || [] };
  });
  return { ...bom, bomNo: bom.bomNo || bomNoOf(bom.styleNo, bom.modelCode, bom.season), orderQty, rows };
}

module.exports = { norm, round3, keyOf, bomNoOf, fmtList, calcRequired, styleTotals, orderedByRow, poBreakdownByRow, usageOf, ensureRowIds, withCalcs };