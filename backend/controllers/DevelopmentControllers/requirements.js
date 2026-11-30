/**
 * backend/controllers/DevelopmentControllers/requirements.js
 *
 * Shared calculations for the BOM and Purchase Order screens.
 *
 *   Required Qty  = Consumption x Total sample qty x (1 + Wastage% / 100)
 *   Ordered Qty   = sum of that BOM row's qty on all ACTIVE purchase orders
 *   Remaining Qty = Required Qty - Ordered Qty
 *
 * "Total sample qty" is the sum of orderQty of every R&D style record that has
 * the same style no + model code (all colors), because one BOM is shared by all
 * of them.
 *
 * Nothing calculated is stored on the BOM, so a change to the style quantity or
 * to the consumption is always reflected. Only PO lines are stored.
 */

const crypto = require('crypto');
const { Style, PurchaseOrder } = require('../../models/model');

const norm = (v) => String(v || '').trim().toUpperCase();
const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
const keyOf = (styleNo, modelCode) => `${norm(styleNo)}|${norm(modelCode)}`;

const calcRequired = (row, orderQty) =>
  round3((Number(row.consumption) || 0) * (Number(orderQty) || 0) * (1 + (Number(row.wastage) || 0) / 100));

/** Total sample qty per style no + model code. `filter` is a Style query. */
async function styleTotals(filter = {}) {
  const styles = await Style.find(filter).select('styleNo modelCode orderQty').lean();
  const map = new Map();
  for (const s of styles) {
    const k = keyOf(s.styleNo, s.modelCode);
    const g = map.get(k) || { styleNo: norm(s.styleNo), modelCode: norm(s.modelCode), orderQty: 0 };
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

/** Older BOMs have no rowId on their rows: give each one a stable id (one-time, lazy). */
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

/** Adds orderQty (total), and requiredQty / orderedQty / remainingQty to each row of a plain BOM object. */
async function withCalcs(bom) {
  const totals = await styleTotals({ styleNo: norm(bom.styleNo) });
  const orderQty = totals.get(keyOf(bom.styleNo, bom.modelCode))?.orderQty || 0;
  const ordered = await orderedByRow(bom.rows.map((r) => r.rowId));
  const rows = bom.rows.map((r) => {
    const requiredQty = calcRequired(r, orderQty);
    const orderedQty = ordered.get(r.rowId) || 0;
    return { ...r, requiredQty, orderedQty, remainingQty: round3(requiredQty - orderedQty) };
  });
  return { ...bom, orderQty, rows };
}

module.exports = { norm, round3, keyOf, calcRequired, styleTotals, orderedByRow, ensureRowIds, withCalcs };