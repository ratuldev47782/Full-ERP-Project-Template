/**
 * backend/controllers/DevelopmentControllers/trackingController.js
 *
 * Development Order Tracking: the full BOM of one style record with its purchase
 * orders and shipments (like the SS27 Material Excel sheet).
 *
 * Data lives in existing collections only (no new collection):
 *   - material rows + stockQty        -> DevelopmentBOM.rows
 *   - PO lines (ordered qty, price)   -> PurchaseOrders.lines
 *   - shipments                       -> PurchaseOrders.shipments (embedded)
 *
 * A shipment belongs to ONE active PO (the "Invoice No" dropdown picks that PO).
 * Its `lines` hold the qty received per BOM rowId, so the shipment columns of the
 * tracking sheet (Shipment 1, 2, 3 ...) are simply the shipments of the POs of this BOM.
 * A shipment may carry materials of several styles of the same PO; each BOM page
 * only shows and edits the rows of its own BOM and leaves the other rows untouched.
 *
 * Rules (checked again here, never trusted from the browser):
 *   - total received of a PO line (all its shipments) can never be more than the PO qty
 *   - a shipment can only carry materials that are on its PO
 *   - ATD <= ETA, ATD <= In Date
 *
 * Any signed-in user can add or edit shipments (store / purchasing staff are not always the PO owner).
 */

const crypto = require('crypto');
const { Style, DevelopmentBom, PurchaseOrder, SHIP_TYPES } = require('../../models/model');
const { HttpError } = require('../userControllers/userController');
const { EPS, norm, round3, keyOf, bomNoOf, ensureRowIds, withCalcs } = require('./requirements');

const toDateOrNull = (v, label) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is invalid.`);
  return d;
};

function readKey(source) {
  const styleNo = norm(source.styleNo);
  const modelCode = norm(source.modelCode);
  const season = norm(source.season);
  if (!styleNo || !modelCode || !season) throw new HttpError(400, 'Style no, model code and season are required.');
  return { styleNo, modelCode, season };
}

/** Every BOM, for the search box: style, model, season, BOM no, buyer, color. */
async function listTrackingBoms(req, res, next) {
  try {
    const [boms, styles] = await Promise.all([
      DevelopmentBom.find().select('bomNo styleNo modelCode season rows.rowId').lean(),
      Style.find().select('styleNo modelCode season customer brandName colorName orderQty').lean(),
    ]);
    const byKey = new Map(styles.map((s) => [keyOf(s.styleNo, s.modelCode, s.season), s]));
    const list = boms
      .map((b) => {
        const s = byKey.get(keyOf(b.styleNo, b.modelCode, b.season)) || {};
        return {
          bomNo: b.bomNo || bomNoOf(b.styleNo, b.modelCode, b.season),
          styleNo: b.styleNo,
          modelCode: b.modelCode,
          season: b.season,
          customer: s.customer || '',
          brandName: s.brandName || '',
          colorName: s.colorName || '',
          orderQty: s.orderQty || 0,
          rowCount: (b.rows || []).length,
        };
      })
      .sort((a, b) => a.styleNo.localeCompare(b.styleNo) || a.modelCode.localeCompare(b.modelCode) || a.season.localeCompare(b.season));
    res.json({ boms: list });
  } catch (error) {
    next(error);
  }
}

/** The full BOM + PO + shipment picture of one style record. */
async function getTracking(req, res, next) {
  try {
    const key = readKey(req.query);
    const doc = await DevelopmentBom.findOne(key);
    if (!doc) throw new HttpError(404, 'BOM not found.');
    await ensureRowIds(doc);

    const [bom, style] = await Promise.all([withCalcs(doc.toObject()), Style.findOne(key).lean()]);
    const rowIds = bom.rows.map((r) => r.rowId);
    const idSet = new Set(rowIds);

    const pos = await PurchaseOrder.find({ status: 'Active', 'lines.rowId': { $in: rowIds } }).sort({ createdAt: 1 }).lean();

    const posByRow = new Map();
    const poList = [];
    const shipments = [];
    for (const po of pos) {
      const poId = String(po._id);
      poList.push({ poId, poNo: po.poNo, supplier: po.supplier, shippingTerm: po.shippingTerm || '', paymentTerms: po.paymentTerms || '' });

      for (const l of po.lines) {
        if (!idSet.has(l.rowId)) continue;
        const list = posByRow.get(l.rowId) || [];
        list.push({ poId, poNo: po.poNo, qty: l.qty, unitPrice: l.unitPrice || 0, etd: po.etd || null, eta: po.deliveryDate || null, piNo: po.piNo || '' });
        posByRow.set(l.rowId, list);
      }

      for (const s of po.shipments || []) {
        const all = s.lines || [];
        const mine = all.filter((l) => idSet.has(l.rowId));
        // A shipment that only carries other styles' materials is not part of this BOM.
        if (all.length && !mine.length) continue;
        const other = all.filter((l) => !idSet.has(l.rowId));
        shipments.push({
          poId,
          poNo: po.poNo,
          shipmentId: s.shipmentId,
          shipType: s.shipType || '',
          port: s.port || '',
          blNo: s.blNo || '',
          pkg: s.pkg || '',
          atd: s.atd || null,
          eta: s.eta || null,
          inDate: s.inDate || null,
          invoiceNo: s.invoiceNo || '',
          createdAt: s.createdAt || po.createdAt,
          qtys: Object.fromEntries(mine.map((l) => [l.rowId, l.qty])),
          otherQty: round3(other.reduce((n, l) => n + l.qty, 0)),
        });
      }
    }
    shipments.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    shipments.forEach((s, i) => {
      s.no = i + 1;
    });

    const rows = bom.rows.map((r) => ({
      rowId: r.rowId,
      category: r.category,
      materialName: r.materialName,
      materialModelCode: r.materialModelCode || '',
      materialDescription: r.materialDescription || '',
      articleCode: r.articleCode || '',
      materialColorName: r.materialColorName || '',
      cuttableWidth: r.cuttableWidth || '',
      size: r.size || '',
      unit: r.unit,
      supplier: r.supplier || '',
      consumption: r.consumption || 0,
      wastage: r.wastage || 0,
      requiredQty: r.requiredQty,
      stockQty: r.stockQty,
      needQty: r.needQty,
      orderedQty: r.orderedQty,
      remainingQty: r.remainingQty,
      pos: posByRow.get(r.rowId) || [],
    }));

    res.json({
      bom: {
        bomNo: bom.bomNo,
        styleNo: bom.styleNo,
        modelCode: bom.modelCode,
        season: bom.season,
        orderQty: bom.orderQty,
        customer: style?.customer || '',
        brandName: style?.brandName || '',
        colorName: style?.colorName || '',
        image: style?.image || null,
      },
      rows,
      pos: poList,
      shipments,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Create or update one shipment of a PO.
 * body: { poId, shipmentId?, shipType, port, blNo, pkg, atd, eta, inDate, invoiceNo,
 *         lines: [{ rowId, qty }] }
 * `lines` lists the BOM rows the browser shows; qty 0 removes the row from the shipment,
 * rows that are not listed (other styles of the same PO) are kept as they are.
 */
async function saveShipment(req, res, next) {
  try {
    const { poId } = req.body;
    if (!poId || !PurchaseOrder.base.isValidObjectId(poId)) throw new HttpError(400, 'Select the purchase order of this shipment.');
    const po = await PurchaseOrder.findById(poId);
    if (!po) throw new HttpError(404, 'Purchase order not found.');
    if (po.status !== 'Active') throw new HttpError(409, 'A cancelled PO cannot have shipments.');

    const shipType = String(req.body.shipType || '').trim();
    if (shipType && !SHIP_TYPES.includes(shipType)) throw new HttpError(400, 'Select a valid shipment type.');
    const atd = toDateOrNull(req.body.atd, 'ATD');
    const eta = toDateOrNull(req.body.eta, 'ETA');
    const inDate = toDateOrNull(req.body.inDate, 'In Date');
    if (atd && eta && eta < atd) throw new HttpError(400, 'ETA cannot be before the ATD.');
    if (atd && inDate && inDate < atd) throw new HttpError(400, 'In Date cannot be before the ATD.');

    const shipmentId = String(req.body.shipmentId || '').trim();
    const existing = shipmentId ? po.shipments.find((s) => s.shipmentId === shipmentId) : null;
    if (shipmentId && !existing) throw new HttpError(404, 'Shipment not found.');

    // Start from the saved lines, then apply what the browser sent.
    const lineMap = new Map((existing?.lines || []).map((l) => [l.rowId, l.qty]));
    if (req.body.lines !== undefined && !Array.isArray(req.body.lines)) throw new HttpError(400, 'Invalid shipment lines.');
    for (const l of req.body.lines || []) {
      const qty = round3(Number(l.qty) || 0);
      if (qty < 0) throw new HttpError(400, 'Shipment quantity cannot be negative.');
      if (!po.lines.some((x) => x.rowId === l.rowId)) throw new HttpError(400, 'A material of this shipment is not on the selected PO.');
      if (qty > 0) lineMap.set(l.rowId, qty);
      else lineMap.delete(l.rowId);
    }

    // Total received per PO line can never be more than the PO qty.
    for (const [rowId, qty] of lineMap) {
      const poLine = po.lines.find((x) => x.rowId === rowId);
      const others = po.shipments
        .filter((s) => s.shipmentId !== shipmentId)
        .reduce((n, s) => n + ((s.lines || []).find((x) => x.rowId === rowId)?.qty || 0), 0);
      if (round3(others + qty) > poLine.qty + EPS) {
        throw new HttpError(
          400,
          `${poLine.styleNo} / ${poLine.materialName}: shipped ${round3(others + qty)} is more than the PO qty ${poLine.qty} (${round3(others)} already on other shipments).`
        );
      }
    }

    const data = {
      shipType,
      port: String(req.body.port || '').trim(),
      blNo: String(req.body.blNo || '').trim(),
      pkg: String(req.body.pkg || '').trim(),
      atd,
      eta,
      inDate,
      invoiceNo: String(req.body.invoiceNo || '').trim(),
      lines: [...lineMap].map(([rowId, qty]) => ({ rowId, qty })),
      updatedAt: new Date(),
      updatedBy: { userId: req.currentUser._id, username: req.currentUser.username }, // never trusted from the browser
    };

    let id = shipmentId;
    if (existing) {
      existing.set(data);
    } else {
      id = crypto.randomUUID();
      po.shipments.push({ shipmentId: id, createdAt: new Date(), ...data });
    }
    await po.save();
    res.json({ ok: true, shipmentId: id });
  } catch (error) {
    if (error.name === 'ValidationError') return next(new HttpError(400, Object.values(error.errors)[0].message));
    next(error);
  }
}

/** Deletes a shipment. Its received quantities are removed from every BOM. */
async function deleteShipment(req, res, next) {
  try {
    const { poId, shipmentId } = req.params;
    if (!PurchaseOrder.base.isValidObjectId(poId)) throw new HttpError(404, 'Purchase order not found.');
    const po = await PurchaseOrder.findById(poId);
    if (!po) throw new HttpError(404, 'Purchase order not found.');
    const idx = po.shipments.findIndex((s) => s.shipmentId === shipmentId);
    if (idx < 0) throw new HttpError(404, 'Shipment not found.');
    po.shipments.splice(idx, 1);
    await po.save();
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

module.exports = { listTrackingBoms, getTracking, saveShipment, deleteShipment };