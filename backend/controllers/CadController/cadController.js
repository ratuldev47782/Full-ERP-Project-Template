/**
 * backend/controllers/CadController/cadController.js
 *
 * CAD page: the BOMs that Sales sent with "CAD Proceed".
 *
 * A BOM appears here automatically when its status becomes 'CAD'. The CAD team
 * enters the consumption (per piece) of every material. Then "Proceed to Sales"
 * sends the BOM back to the Sales team: its status becomes 'Sales Review'.
 *
 * Total Price of a material row = Unit Price x Consumption x BOM qty.
 * Required Qty  = Consumption x BOM qty x (1 + Wastage % / 100)
 * Ordered Qty   = qty of this row on ACTIVE purchase orders (0 when it has none)
 * Remaining Qty = Required Qty - Ordered Qty
 * None of these is stored; they are calculated when the data is read.
 *
 * No role check: every signed-in user can work with these records.
 */

const { SalesStyle, DevelopmentStyle } = require('../../models/model');
const { HttpError } = require('../userControllers/userController');
const { round3, orderedByRow, norm } = require('../DevelopmentControllers/requirements');

const toBom = (style, b, ordered = new Map()) => {
  const qty = Number(b.qty) || 0;
  const rows = (b.rows || []).map((r) => {
    const unitPrice = Number(r.unitPrice) || 0;
    const consumption = Number(r.consumption) || 0;
    const wastage = Number(r.wastage) || 0;
    const requiredQty = round3(consumption * qty * (1 + wastage / 100));
    const orderedQty = ordered.get(r.rowId) || 0;
    return {
      ...r,
      unitPrice,
      consumption,
      wastage,
      requiredQty,
      orderedQty,
      remainingQty: round3(requiredQty - orderedQty),
      totalPrice: round3(unitPrice * consumption * qty),
    };
  });

  return {
    bomId: String(b._id),
    bomNo: b.bomNo,
    qty,
    status: b.status,
    rows,
    totalPrice: round3(rows.reduce((n, r) => n + r.totalPrice, 0)),
    sentToCadAt: b.sentToCadAt,
    cadCompletedAt: b.cadCompletedAt,
    cadBy: b.cadBy,
    style: {
      id: String(style._id),
      styleNo: style.styleNo,
      modelCode: style.modelCode,
      season: style.season,
      colorName: style.colorName,
      customer: style.customer,
      brandName: style.brandName,
      productType: style.productType,
      description: style.description,
      image: style.image,
      supplyMethod: style.supplyMethod,
      supplyMethodOther: style.supplyMethodOther,
      byDate: style.byDate,
      fob: style.fob,
      totalOrderQty: style.totalOrderQty,
      sizes: style.sizes || [],
    },
  };
};

/** Loads the style that owns the BOM. */
async function findBom(bomId) {
  if (!SalesStyle.base.isValidObjectId(bomId)) throw new HttpError(404, 'BOM not found.');
  const style = await SalesStyle.findOne({ 'boms._id': bomId });
  if (!style) throw new HttpError(404, 'BOM not found.');
  return { style, bom: style.boms.id(bomId) };
}

/** GET /api/cad/boms  — every BOM that is with CAD. */
async function listCadBoms(req, res, next) {
  try {
    const styles = await SalesStyle.find({ 'boms.status': 'CAD' }).sort({ createdAt: -1 }).lean();
    const ordered = await orderedByRow(styles.flatMap((s) => s.boms.flatMap((b) => (b.rows || []).map((r) => r.rowId))));
    const boms = [];
    for (const style of styles) {
      for (const b of style.boms) {
        if (b.status === 'CAD') boms.push(toBom(style, b, ordered));
      }
    }
    res.json({ boms });
  } catch (error) {
    next(error);
  }
}

/** PUT /api/cad/boms/:bomId  { rows: [{ rowId, consumption, wastage }] } */
async function saveConsumption(req, res, next) {
  try {
    const { style, bom } = await findBom(req.params.bomId);

    if (bom.status !== 'CAD') throw new HttpError(409, 'This BOM is not with CAD.');
    if (!Array.isArray(req.body?.rows)) throw new HttpError(400, 'Invalid consumption data.');

    const values = new Map();
    const wastages = new Map();
    for (const r of req.body.rows) {
      const n = Number(r.consumption);
      if (!r.rowId || Number.isNaN(n) || n < 0) throw new HttpError(400, 'Consumption must be zero or more.');
      values.set(r.rowId, n);

      if (r.wastage === undefined || r.wastage === '') continue;
      const w = Number(r.wastage);
      if (Number.isNaN(w) || w < 0 || w > 100) throw new HttpError(400, 'Wastage % must be between 0 and 100.');
      wastages.set(r.rowId, w);
    }

    bom.rows.forEach((row) => {
      if (values.has(row.rowId)) row.consumption = values.get(row.rowId);
      if (wastages.has(row.rowId)) row.wastage = wastages.get(row.rowId);
    });

    await style.save();
    const ordered = await orderedByRow(bom.rows.map((r) => r.rowId));
    res.json({ bom: toBom(style.toObject(), bom.toObject(), ordered) });
  } catch (error) {
    next(error);
  }
}

/** PATCH /api/cad/boms/:bomId/proceed  — send the BOM back to the Sales team. */
async function proceedToSales(req, res, next) {
  try {
    const { style, bom } = await findBom(req.params.bomId);

    if (bom.status !== 'CAD') throw new HttpError(409, 'This BOM is not with CAD.');
    if (!bom.rows.length) throw new HttpError(400, 'This BOM has no material rows.');

    const missing = bom.rows.find((r) => !(Number(r.consumption) > 0));
    if (missing) {
      throw new HttpError(400, `Enter the consumption of "${missing.materialName}" before you proceed to Sales.`);
    }

    bom.status = 'Sales Review';
    bom.cadCompletedAt = new Date();
    bom.cadBy = { userId: req.currentUser._id, username: req.currentUser.username };
    await style.save();

    const ordered = await orderedByRow(bom.rows.map((r) => r.rowId));
    res.json({ bom: toBom(style.toObject(), bom.toObject(), ordered) });
  } catch (error) {
    next(error);
  }
}

/** Escapes a user search value for a case-insensitive partial match. */
const like = (value) => new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

/**
 * GET /api/cad/tackpacks?styleNo=&modelCode=&season=
 * The R&D styles that were sent to CAD. Each one carries its Tackpack file
 * information, embedded in the same R&D style document (no copy, no duplicate).
 */
async function listCadTackpacks(req, res, next) {
  try {
    const filter = { 'cad.status': 'Sent' };
    const styleNo = String(req.query.styleNo || '').trim();
    const modelCode = String(req.query.modelCode || '').trim();
    const season = String(req.query.season || '').trim();
    if (styleNo) filter.styleNo = like(norm(styleNo));
    if (modelCode) filter.modelCode = like(norm(modelCode));
    if (season) filter.season = like(norm(season));

    const styles = await DevelopmentStyle.find(filter).sort({ 'cad.sentAt': -1 }).lean();
    const tackpacks = styles.map((s) => ({
      styleId: String(s._id),
      styleNo: s.styleNo,
      modelCode: s.modelCode,
      productDescription: s.description || '',
      customer: s.customer,
      brandName: s.brandName,
      season: s.season,
      colorName: s.colorName,
      productType: s.productType,
      orderQty: s.orderQty,
      image: s.image || null,
      tackpack: s.tackpack
        ? {
            fileName: s.tackpack.fileName,
            path: s.tackpack.path,
            size: s.tackpack.size,
            uploadedAt: s.tackpack.uploadedAt,
            uploadedBy: s.tackpack.uploadedBy || '',
            version: s.tackpack.version || 1,
          }
        : null,
      // A Tackpack uploaded after the Send to CAD is a change CAD must see.
      tackpackChanged: Boolean(
        s.tackpack && s.cad?.sentAt && new Date(s.tackpack.uploadedAt).getTime() > new Date(s.cad.sentAt).getTime()
      ),
      uploadStatus: s.tackpack ? 'Uploaded' : 'Missing',
      cadStatus: s.cad?.status || 'Sent',
      sentAt: s.cad?.sentAt || null,
      sentBy: s.cad?.sentBy?.username || '',
    }));

    res.json({ tackpacks });
  } catch (error) {
    next(error);
  }
}

module.exports = { listCadBoms, saveConsumption, proceedToSales, listCadTackpacks };
