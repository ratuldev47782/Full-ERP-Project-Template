/**
 * backend/controllers/DevelopmentControllers/trackingController.js
 *
 * Development Order Tracking: the full BOM of one style record with its purchase
 * orders and its receiving entries (like the SS27 Material Excel sheet).
 *
 * Data lives in existing collections only (no new collection):
 *   - material rows + stockQty        -> DevelopmentBOM.rows
 *   - PO lines (ordered qty, price)   -> DevelopmentPurchaseOrders.lines
 *   - receiving entries               -> DevelopmentPurchaseOrders.receipts (embedded)
 *
 * There is ONE receiving system. One receiving entry = one PO No. + one Supplier
 * Invoice No. Each entry holds its logistics fields (Type, Port, BL / AWB, PKG,
 * ATD, ETD, ETA, ATA, Lab Dip Status). In Date is the ATA (automatic). The quantities are automatic:
 *   - Expected Qty = the PO qty of that material (taken from the PO line)
 *   - Actual Receiving Qty = the received qty recorded on Material Receiving Store
 *     (receipts of the same PO No. + Supplier Invoice No.)
 * Receipt entries made on Material Receiving Store use the same records, so the
 * two pages always show the same receiving data.
 *
 * A PO may have several Supplier Invoices: each invoice is its own receiving entry.
 * A receiving entry may carry materials of several styles of the same PO; each BOM
 * page only shows and edits the rows of its own BOM and leaves the other rows untouched.
 *
 * Rules (checked again here, never trusted from the browser):
 *   - a Supplier Invoice No. is required for every receiving entry
 *   - Expected Qty is never typed by hand; it is the PO line qty
 *   - Actual Receiving Qty is never typed here; it is created on Material Receiving Store
 *   - In Date is automatic: it is the ATA (actual arrival date)
 *   - ATD <= ETA, ATD <= ATA
 */

const crypto = require('crypto');
const { DevelopmentStyle, DevelopmentBom, DevelopmentPurchaseOrder, SHIP_TYPES } = require('../../models/model');
const { HttpError } = require('../userControllers/userController');
const { EPS, norm, round3, keyOf, bomNoOf, ensureRowIds, withCalcs } = require('./requirements');
const stock = require('./stockController');

const LAB_DIP_STATUSES = ['Validated', 'Not Validated', 'N/A', 'Pending'];

const toDateOrNull = (v, label) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is invalid.`);
  return d;
};

// Supplier Invoice No. is compared trimmed and case-insensitive.
const invoiceKey = (v) => String(v || '').trim().toUpperCase();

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
      DevelopmentStyle.find().select('styleNo modelCode season customer brandName colorName orderQty').lean(),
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

/** The full BOM + PO + receiving picture of one style record. */
async function getTracking(req, res, next) {
  try {
    const key = readKey(req.query);
    const doc = await DevelopmentBom.findOne(key);
    if (!doc) throw new HttpError(404, 'BOM not found.');
    await ensureRowIds(doc);

    const [bom, style] = await Promise.all([withCalcs(doc.toObject()), DevelopmentStyle.findOne(key).lean()]);
    const rowIds = bom.rows.map((r) => r.rowId);
    const idSet = new Set(rowIds);

    const pos = await DevelopmentPurchaseOrder.find({ status: 'Active', 'lines.rowId': { $in: rowIds } }).sort({ createdAt: 1 }).lean();

    const posByRow = new Map();
    const poList = [];
    const receipts = [];
    for (const po of pos) {
      const poId = String(po._id);
      poList.push({ poId, poNo: po.poNo, supplier: po.supplier, shippingTerm: po.shippingTerm || '', paymentTerms: po.paymentTerms || '' });
      const lineOf = new Map((po.lines || []).map((l) => [l.rowId, l]));

      for (const l of po.lines) {
        if (!idSet.has(l.rowId)) continue;
        const list = posByRow.get(l.rowId) || [];
        list.push({ poId, poNo: po.poNo, qty: l.qty, unitPrice: l.unitPrice || 0, etd: po.etd || null, eta: po.deliveryDate || null, piNo: po.piNo || '' });
        posByRow.set(l.rowId, list);
      }

      // Receiving entries: one receipt row per material line of a PO + Supplier Invoice No.
      const myReceipts = (po.receipts || []).filter((r) => idSet.has(r.rowId));
      const valid = myReceipts.filter((r) => !r.voided).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      const running = new Map();
      const overOf = new Map(); // receiptId -> part of the entry above the PO qty
      for (const r of valid) {
        const lineQty = lineOf.get(r.rowId)?.qty || 0;
        const before = running.get(r.rowId) || 0;
        const after = round3(before + r.qty);
        running.set(r.rowId, after);
        overOf.set(r.receiptId, round3(Math.max(after - lineQty, 0) - Math.max(before - lineQty, 0)));
      }
      for (const r of myReceipts) {
        const line = lineOf.get(r.rowId) || {};
        receipts.push({
          receiptId: r.receiptId,
          batchId: r.batchId || '',
          poId,
          poNo: po.poNo,
          buyer: r.buyer || po.customer,
          supplier: po.supplier,
          rowId: r.rowId,
          styleNo: r.styleNo || line.styleNo || '',
          modelCode: r.modelCode || line.modelCode || '',
          season: r.season || line.season || '',
          articleCode: r.articleCode || line.articleCode || '',
          materialName: line.materialName || '',
          unit: line.unit || '',
          supplierInvoiceNo: r.supplierInvoiceNo || '',
          inDate: r.ata || r.inDate || null,
          shipType: r.shipType || '',
          port: r.port || '',
          pkg: r.pkg || '',
          atd: r.atd || null,
          etd: r.etd || null,
          eta: r.eta || null,
          ata: r.ata || null,
          awb: r.awb || '',
          labDipStatus: r.labDipStatus || '',
          expectedQty: r.expectedQty || 0,
          qty: r.qty,
          poQty: line.qty || 0,
          overQty: r.voided ? 0 : overOf.get(r.receiptId) || 0,
          voided: Boolean(r.voided),
          voidReason: r.voidReason || '',
          createdAt: r.createdAt || null,
        });
      }
    }
    receipts.sort((a, b) => new Date(b.inDate || 0) - new Date(a.inDate || 0) || new Date(b.createdAt) - new Date(a.createdAt));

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
      receipts,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Create or update one receiving entry (one PO + one Supplier Invoice No.).
 * body: { poId, invoiceNo, oldInvoiceNo?, shipType, port, pkg, awb, atd, etd, eta, ata,
 *         labDipStatus, rowIds: [rowId] }
 * In Date is not typed: it is filled automatically with the ATA.
 * Only the header fields are saved here. `rowIds` lists the BOM rows the browser shows;
 * a placeholder receipt (qty 0, Expected Qty = PO qty) is kept for each of them, so the
 * actual receiving entry made on Material Receiving Store for the same PO + invoice
 * fills the Actual Receiving Qty. Quantities are never changed by this function.
 * `oldInvoiceNo` is the invoice of an already saved entry; when it is left out, an
 * existing entry with the same PO + invoiceNo is updated instead of duplicated.
 */
async function saveReceiving(req, res, next) {
  try {
    const { poId } = req.body;
    if (!poId || !DevelopmentPurchaseOrder.base.isValidObjectId(poId)) throw new HttpError(400, 'Select the purchase order of this receiving entry.');
    const po = await DevelopmentPurchaseOrder.findById(poId);
    if (!po || po.orderType === 'Bulk') throw new HttpError(404, 'Purchase order not found.');

    const invoiceNo = String(req.body.invoiceNo || '').trim();
    if (!invoiceNo) throw new HttpError(400, 'Supplier invoice no is required for a receiving entry.');
    const oldKey = req.body.oldInvoiceNo !== undefined ? invoiceKey(req.body.oldInvoiceNo) : invoiceKey(invoiceNo);

    const valid = (po.receipts || []).filter((r) => !r.voided);
    const targets = valid.filter((r) => invoiceKey(r.supplierInvoiceNo) === oldKey);
    if (po.status !== 'Active' && !targets.length) throw new HttpError(409, 'A cancelled PO cannot have new receiving entries.');

    const shipType = String(req.body.shipType || '').trim();
    if (shipType && !SHIP_TYPES.includes(shipType)) throw new HttpError(400, 'Select a valid shipment type.');
    const atd = toDateOrNull(req.body.atd, 'ATD');
    const etd = toDateOrNull(req.body.etd, 'ETD');
    const eta = toDateOrNull(req.body.eta, 'ETA');
    const ata = toDateOrNull(req.body.ata, 'ATA');
    if (atd && eta && eta < atd) throw new HttpError(400, 'ETA cannot be before the ATD.');
    if (atd && ata && ata < atd) throw new HttpError(400, 'ATA cannot be before the ATD.');
    const labDipStatus = String(req.body.labDipStatus || '').trim();
    if (labDipStatus && !LAB_DIP_STATUSES.includes(labDipStatus)) throw new HttpError(400, 'Select a valid Lab Dip Status.');
    const awb = String(req.body.awb || '').trim().slice(0, 120);
    const port = String(req.body.port || '').trim().slice(0, 120);
    const pkg = String(req.body.pkg || '').trim().slice(0, 120);

    if (req.body.rowIds !== undefined && !Array.isArray(req.body.rowIds)) throw new HttpError(400, 'Invalid receiving rows.');

    // BOM rows of this BOM that belong to the selected PO. Quantities are automatic.
    const rowIds = [];
    for (const rowId of req.body.rowIds || []) {
      const poLine = po.lines.find((x) => x.rowId === rowId);
      if (!poLine) throw new HttpError(400, 'A material of this receiving entry is not on the selected PO.');
      if (!rowIds.includes(rowId)) rowIds.push(rowId);
    }
    if (!rowIds.length && !targets.length) throw new HttpError(400, 'This PO has no material row for this BOM.');

    const byRow = new Map();
    for (const r of targets) {
      const list = byRow.get(r.rowId) || [];
      list.push(r);
      byRow.set(r.rowId, list);
    }

    const by = { userId: req.currentUser._id, username: req.currentUser.username };
    const now = new Date();
    // In Date = ATA. When ATA is empty, keep the date already recorded on the receipt.
    const header = { supplierInvoiceNo: invoiceNo, shipType, port, pkg, atd, etd, eta, ata, awb, labDipStatus };

    for (const r of targets) {
      r.set({ ...header, inDate: ata || r.ata || r.inDate || null });
      r.updatedAt = now;
      r.updatedBy = by;
    }

    const batchId = targets[0]?.batchId || crypto.randomUUID();
    for (const rowId of rowIds) {
      const poLine = po.lines.find((x) => x.rowId === rowId);
      const rows = (byRow.get(rowId) || []).slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      if (rows.length) {
        // Expected Qty is always the PO qty. The actual qty stays as recorded by receiving.
        for (const r of rows) {
          r.expectedQty = poLine.qty;
          r.updatedAt = now;
          r.updatedBy = by;
        }
        continue;
      }
      // Placeholder row: Expected Qty = PO qty, Actual Receiving Qty = 0 until receiving.
      po.receipts.push({
        receiptId: crypto.randomUUID(),
        batchId,
        rowId: poLine.rowId,
        styleNo: poLine.styleNo,
        modelCode: poLine.modelCode,
        season: poLine.season,
        articleCode: poLine.articleCode,
        buyer: po.customer,
        supplierInvoiceNo: invoiceNo,
        shipType,
        port,
        pkg,
        atd,
        etd,
        eta,
        ata,
        awb,
        labDipStatus,
        inDate: ata || null,
        expectedQty: poLine.qty,
        qty: 0,
        createdAt: now,
        createdBy: by,
        history: [{ at: now, by: by.username, action: 'Created', qty: 0, supplierInvoiceNo: invoiceNo, inDate: ata || null }],
      });
    }

    await po.save();
    await stock.syncStockFromReceipts();
    res.json({ ok: true, invoiceNo });
  } catch (error) {
    if (error.name === 'ValidationError') return next(new HttpError(400, Object.values(error.errors)[0].message));
    next(error);
  }
}

/** Removes (voids) the active receipts of one receiving entry. Stock is synced again. */
async function voidReceiving(req, res, next) {
  try {
    const { poId } = req.params;
    if (!DevelopmentPurchaseOrder.base.isValidObjectId(poId)) throw new HttpError(404, 'Purchase order not found.');
    const po = await DevelopmentPurchaseOrder.findById(poId);
    if (!po || po.orderType === 'Bulk') throw new HttpError(404, 'Purchase order not found.');

    const receiptIds = Array.isArray(req.body?.receiptIds) ? req.body.receiptIds.map(String) : [];
    if (!receiptIds.length) throw new HttpError(400, 'Select the receiving entry to remove.');
    const targets = po.receipts.filter((r) => receiptIds.includes(r.receiptId) && !r.voided);
    if (!targets.length) throw new HttpError(404, 'No active receiving entry was found.');

    const by = { userId: req.currentUser._id, username: req.currentUser.username };
    const now = new Date();
    for (const r of targets) {
      r.voided = true;
      r.voidedAt = now;
      r.voidedBy = by;
      r.voidReason = 'Removed on Development Order Tracking';
      r.history.push({ at: now, by: by.username, action: 'Voided', qty: r.qty, supplierInvoiceNo: r.supplierInvoiceNo, inDate: r.inDate });
    }
    await po.save();
    await stock.syncStockFromReceipts();
    res.json({ ok: true, voided: targets.length });
  } catch (error) {
    next(error);
  }
}

module.exports = { listTrackingBoms, getTracking, saveReceiving, voidReceiving };
