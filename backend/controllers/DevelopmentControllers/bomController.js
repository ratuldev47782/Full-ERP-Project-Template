/**
 * backend/controllers/DevelopmentControllers/bomController.js
 *
 * Development BOM Registration: load and save the BOM of a style.
 * A BOM is identified by style no + model code (NOT the color name).
 * Requires the x-user-id header (authMiddleware sets req.currentUser).
 *
 * Edit rule: anyone signed in can create a BOM; after that only the person who
 * created it, or an admin, can change it.
 *
 * Every row has a stable `rowId`. Purchase orders point to it, so:
 *  - a row that is already on an active PO cannot be deleted,
 *  - its supplier and unit cannot be changed.
 */

const crypto = require('crypto');
const { Style, DevelopmentBom } = require('../../models/model');
const { HttpError, isAdmin } = require('../userControllers/userController');
const { norm, orderedByRow, ensureRowIds, withCalcs } = require('./requirements');

const FIELDS = [
  'category',
  'gmtsModel',
  'materialName',
  'materialModelCode',
  'materialDescription',
  'articleCode',
  'materialColorName',
  'cuttableWidth',
  'consumption',
  'wastage',
  'size',
  'unit',
  'supplier',
  'countryOrigin',
];

const toClient = ({ _id, ...rest }) => ({ id: String(_id), ...rest });
const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

async function getBom(req, res, next) {
  try {
    const styleNo = norm(req.query.styleNo);
    const modelCode = norm(req.query.modelCode);
    if (!styleNo || !modelCode) throw new HttpError(400, 'Style no and model code are required.');

    const doc = await DevelopmentBom.findOne({ styleNo, modelCode });
    if (!doc) return res.json({ bom: null });

    await ensureRowIds(doc);
    res.json({ bom: toClient(await withCalcs(doc.toObject())) });
  } catch (error) {
    next(error);
  }
}

async function saveBom(req, res, next) {
  try {
    const styleNo = norm(req.body.styleNo);
    const modelCode = norm(req.body.modelCode);
    if (!styleNo || !modelCode) throw new HttpError(400, 'Style no and model code are required.');
    if (!Array.isArray(req.body.rows)) throw new HttpError(400, 'Invalid BOM data.');

    // The BOM must belong to a registered development style.
    const rawModel = String(req.body.modelCode).trim();
    if (!(await Style.exists({ styleNo, modelCode: rawModel }))) throw new HttpError(404, 'Style not found.');

    let doc = await DevelopmentBom.findOne({ styleNo, modelCode });
    if (!doc) {
      doc = new DevelopmentBom({
        styleNo,
        modelCode,
        registeredBy: { userId: req.currentUser._id, username: req.currentUser.username }, // never trusted from the browser
      });
    } else if (String(doc.registeredBy?.userId) !== String(req.currentUser._id) && !isAdmin(req.currentUser)) {
      throw new HttpError(403, 'Only the person who created this BOM or an admin can edit it.');
    }

    // Keep a row's id only if it really belongs to this BOM; everything else gets a new id.
    const oldRows = doc.rows.map((r) => r.toObject());
    const knownIds = new Set(oldRows.map((r) => r.rowId).filter(Boolean));
    const seen = new Set();
    const rows = req.body.rows.map((r) => {
      const clean = Object.fromEntries(FIELDS.map((k) => [k, r[k]]));
      const keep = r.rowId && knownIds.has(r.rowId) && !seen.has(r.rowId);
      clean.rowId = keep ? r.rowId : crypto.randomUUID();
      seen.add(clean.rowId);
      return clean;
    });

    // Rows already used on purchase orders are protected.
    const ordered = await orderedByRow(oldRows.map((r) => r.rowId));
    for (const old of oldRows) {
      if (!(ordered.get(old.rowId) > 0)) continue;
      const next = rows.find((r) => r.rowId === old.rowId);
      if (!next) {
        throw new HttpError(409, `"${old.materialName}" is on a purchase order and cannot be deleted. Cancel the PO first.`);
      }
      if (!sameText(next.supplier, old.supplier) || !sameText(next.unit, old.unit)) {
        throw new HttpError(409, `"${old.materialName}" is on a purchase order, so its supplier and unit cannot be changed.`);
      }
    }

    doc.rows = rows;
    await doc.save();
    res.json({ bom: toClient(await withCalcs(doc.toObject())) });
  } catch (error) {
    if (error.code === 11000) return next(new HttpError(409, 'This BOM was just created by someone else. Reload and try again.'));
    if (error.name === 'ValidationError') return next(new HttpError(400, Object.values(error.errors)[0].message));
    next(error);
  }
}

module.exports = { getBom, saveBom };