// backend/controllers/DevelopmentControllers/poController.js

/**
 * backend/controllers/DevelopmentControllers/poController.js
 *
 * Material Purchase Orders, created straight from the BOMs.
 * One PO = one buyer (customer) + one supplier, with material lines from any
 * number of styles / models of that buyer.
 *
 * The server never trusts quantities or material details from the browser:
 * every line is re-read from the BOM and checked against its Remaining Qty.
 *
 * Cancel rule: only the person who created the PO, or an admin. A cancelled PO
 * stops counting as "ordered", so its quantity becomes available again.
 */

const { Style, DevelopmentBom, PurchaseOrder } = require('../../models/model');
const { HttpError, isAdmin } = require('../userControllers/userController');
const { round3, keyOf, calcRequired, styleTotals, orderedByRow, ensureRowIds } = require('./requirements');

const EPS = 0.0005;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const toClient = ({ _id, ...rest }) => ({ id: String(_id), ...rest });

/**
 * Every style+model of the buyer that has a BOM, with its material rows
 * (only rows of `supplier` when one is given) and Required / Ordered / Remaining.
 */
async function loadGroups(customer, supplier) {
  const totals = await styleTotals({ customer });
  if (!totals.size) return [];

  const styleNos = [...new Set([...totals.values()].map((g) => g.styleNo))];
  const found = await DevelopmentBom.find({ styleNo: { $in: styleNos } }).lean();
  const boms = found.filter((b) => totals.has(keyOf(b.styleNo, b.modelCode)));

  // Older BOMs: make sure every row has an id.
  for (const b of boms) {
    if (b.rows.some((r) => !r.rowId)) {
      const doc = await ensureRowIds(await DevelopmentBom.findById(b._id));
      b.rows = doc.toObject().rows;
    }
  }

  const ordered = await orderedByRow(boms.flatMap((b) => b.rows.map((r) => r.rowId)));
  const groups = [];
  for (const b of boms) {
    const orderQty = totals.get(keyOf(b.styleNo, b.modelCode)).orderQty;
    const items = b.rows
      .filter((r) => !supplier || same(r.supplier, supplier))
      .map((r) => {
        const requiredQty = calcRequired(r, orderQty);
        const orderedQty = ordered.get(r.rowId) || 0;
        return {
          rowId: r.rowId,
          category: r.category,
          materialName: r.materialName,
          materialModelCode: r.materialModelCode || '',
          materialDescription: r.materialDescription || '',
          articleCode: r.articleCode || '',
          materialColorName: r.materialColorName || '',
          gmtsModel: r.gmtsModel || '',
          cuttableWidth: r.cuttableWidth || '',
          countryOrigin: r.countryOrigin || '',
          size: r.size || '',
          unit: r.unit,
          supplier: r.supplier || '',
          consumption: r.consumption || 0,
          wastage: r.wastage || 0,
          requiredQty,
          orderedQty,
          remainingQty: round3(requiredQty - orderedQty),
        };
      });
    if (items.length) groups.push({ styleNo: b.styleNo, modelCode: b.modelCode, orderQty, items });
  }
  return groups.sort((a, b) => a.styleNo.localeCompare(b.styleNo) || a.modelCode.localeCompare(b.modelCode));
}

async function nextPoNo() {
  const d = new Date();
  const prefix = `PO-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-`;
  const last = await PurchaseOrder.findOne({ poNo: new RegExp(`^${prefix}`) }).sort({ poNo: -1 }).select('poNo').lean();
  const n = last ? Number(last.poNo.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

async function listCustomers(req, res, next) {
  try {
    const customers = (await Style.distinct('customer')).filter(Boolean).sort();
    res.json({ customers });
  } catch (error) {
    next(error);
  }
}

async function listSuppliers(req, res, next) {
  try {
    const customer = String(req.query.customer || '').trim();
    if (!customer) throw new HttpError(400, 'Buyer is required.');
    const groups = await loadGroups(customer, '');
    const byLower = new Map();
    groups.forEach((g) =>
      g.items.forEach((it) => {
        const name = it.supplier.trim();
        if (name && !byLower.has(name.toLowerCase())) byLower.set(name.toLowerCase(), name);
      })
    );
    res.json({ suppliers: [...byLower.values()].sort((a, b) => a.localeCompare(b)) });
  } catch (error) {
    next(error);
  }
}

async function listMaterials(req, res, next) {
  try {
    const customer = String(req.query.customer || '').trim();
    const supplier = String(req.query.supplier || '').trim();
    if (!customer || !supplier) throw new HttpError(400, 'Buyer and supplier are required.');
    res.json({ groups: await loadGroups(customer, supplier) });
  } catch (error) {
    next(error);
  }
}

/**
 * POs made before the BOM fields were stored on their lines have no consumption,
 * wastage, GMTS model, cuttable width or country of origin. Copy them from the
 * BOM once (lazy migration, same idea as ensureRowIds). The values come from the
 * BOM as it is now; every new PO stores its own snapshot at creation time.
 */
async function backfillLines(pos) {
  const missing = new Set();
  pos.forEach((po) => po.lines.forEach((l) => { if (l.consumption == null) missing.add(l.rowId); }));
  if (!missing.size) return;

  const boms = await DevelopmentBom.find({ 'rows.rowId': { $in: [...missing] } }).lean();
  const rowById = new Map();
  boms.forEach((b) => b.rows.forEach((r) => rowById.set(r.rowId, r)));

  const ops = [];
  for (const po of pos) {
    let changed = false;
    po.lines.forEach((l) => {
      if (l.consumption != null) return;
      const r = rowById.get(l.rowId);
      if (!r) return; // BOM row was deleted: nothing to copy
      Object.assign(l, {
        gmtsModel: r.gmtsModel || '',
        cuttableWidth: r.cuttableWidth || '',
        consumption: r.consumption || 0,
        wastage: r.wastage || 0,
        countryOrigin: r.countryOrigin || '',
        supplier: l.supplier || r.supplier || po.supplier,
      });
      changed = true;
    });
    if (changed) ops.push({ updateOne: { filter: { _id: po._id }, update: { $set: { lines: po.lines } } } });
  }
  if (ops.length) await PurchaseOrder.bulkWrite(ops);
}

async function listPos(req, res, next) {
  try {
    const pos = await PurchaseOrder.find().sort({ createdAt: -1 }).lean();
    await backfillLines(pos);
    res.json({ pos: pos.map(toClient) });
  } catch (error) {
    next(error);
  }
}

async function createPo(req, res, next) {
  try {
    const customer = String(req.body.customer || '').trim();
    const supplier = String(req.body.supplier || '').trim();
    if (!customer) throw new HttpError(400, 'Buyer is required.');
    if (!supplier) throw new HttpError(400, 'Supplier is required.');

    const orderDate = new Date(req.body.orderDate || Date.now());
    const deliveryDate = req.body.deliveryDate ? new Date(req.body.deliveryDate) : null;
    if (Number.isNaN(orderDate.getTime()) || (deliveryDate && Number.isNaN(deliveryDate.getTime()))) throw new HttpError(400, 'Dates are invalid.');
    if (deliveryDate && deliveryDate < orderDate) throw new HttpError(400, 'Delivery date cannot be before the order date.');

    if (!Array.isArray(req.body.lines) || req.body.lines.length === 0) throw new HttpError(400, 'Add at least one material with an order quantity.');
    const wanted = new Map();
    for (const l of req.body.lines) {
      const qty = Number(l.qty);
      if (!l.rowId || !(qty > 0)) throw new HttpError(400, 'Every line needs a quantity greater than 0.');
      if (wanted.has(l.rowId)) throw new HttpError(400, 'The same material is listed twice.');
      wanted.set(l.rowId, round3(qty));
    }

    // Re-read the BOMs: material details and limits come from the server.
    const groups = await loadGroups(customer, supplier);
    const byRow = new Map();
    groups.forEach((g) => g.items.forEach((it) => byRow.set(it.rowId, { g, it })));

    const lines = [];
    for (const [rowId, qty] of wanted) {
      const hit = byRow.get(rowId);
      if (!hit) throw new HttpError(400, 'A selected material does not belong to this buyer and supplier any more. Reload and try again.');
      const { g, it } = hit;
      if (qty > it.remainingQty + EPS) {
        throw new HttpError(400, `${g.styleNo} / ${it.materialName}: order qty ${qty} is more than the remaining ${it.remainingQty}.`);
      }
      lines.push({
        styleNo: g.styleNo,
        modelCode: g.modelCode,
        rowId,
        category: it.category,
        materialName: it.materialName,
        materialModelCode: it.materialModelCode,
        materialDescription: it.materialDescription,
        articleCode: it.articleCode,
        materialColorName: it.materialColorName,
        gmtsModel: it.gmtsModel,
        cuttableWidth: it.cuttableWidth,
        consumption: it.consumption,
        wastage: it.wastage,
        supplier: it.supplier,
        countryOrigin: it.countryOrigin,
        size: it.size,
        unit: it.unit,
        requiredQty: it.requiredQty,
        qty,
      });
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const po = await PurchaseOrder.create({
          poNo: await nextPoNo(),
          customer,
          supplier,
          orderDate,
          deliveryDate,
          remarks: String(req.body.remarks || '').trim(),
          registeredBy: { userId: req.currentUser._id, username: req.currentUser.username }, // never trusted from the browser
          lines,
        });
        return res.status(201).json({ po: toClient(po.toObject()) });
      } catch (error) {
        if (error.code === 11000 && error.keyPattern?.poNo) continue; // two people got the same number: take the next
        throw error;
      }
    }
    throw new HttpError(409, 'Could not generate a PO number. Try again.');
  } catch (error) {
    if (error.name === 'ValidationError') return next(new HttpError(400, Object.values(error.errors)[0].message));
    next(error);
  }
}

async function cancelPo(req, res, next) {
  try {
    const { id } = req.params;
    if (!PurchaseOrder.base.isValidObjectId(id)) throw new HttpError(404, 'Purchase order not found.');
    const po = await PurchaseOrder.findById(id);
    if (!po) throw new HttpError(404, 'Purchase order not found.');

    const isOwner = String(po.registeredBy?.userId) === String(req.currentUser._id);
    if (!isOwner && !isAdmin(req.currentUser)) throw new HttpError(403, 'Only the person who created this PO or an admin can cancel it.');
    if (po.status === 'Cancelled') throw new HttpError(409, 'This PO is already cancelled.');

    po.status = 'Cancelled';
    po.cancelledAt = new Date();
    await po.save();
    res.json({ po: toClient(po.toObject()) });
  } catch (error) {
    next(error);
  }
}

module.exports = { listCustomers, listSuppliers, listMaterials, listPos, createPo, cancelPo };