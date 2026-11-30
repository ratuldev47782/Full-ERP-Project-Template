/**
 * backend/controllers/DevelopmentControllers/bomController.js
 *
 * Development BOM Registration: load and save the BOM of a style.
 * A BOM is identified by style no + model code (NOT the color name).
 * Requires the x-user-id header (authMiddleware sets req.currentUser).
 *
 * Edit rule: anyone signed in can create a BOM; after that only the person who
 * created it, or an admin, can change it.
 */

const { Style, DevelopmentBom } = require('../../models/model');
const { HttpError, isAdmin } = require('../userControllers/userController');

const FIELDS = [
  'category',
  'gmtsModel',
  'materialName',
  'materialModelCode',
  'materialDescription',
  'articleCode',
  'materialColorName',
  'cuttableWidth',
  'wastage',
  'size',
  'unit',
  'supplier',
  'countryOrigin',
];

const norm = (v) => String(v || '').trim().toUpperCase();
const toClient = ({ _id, ...rest }) => ({ id: String(_id), ...rest });

async function getBom(req, res, next) {
  try {
    const styleNo = norm(req.query.styleNo);
    const modelCode = norm(req.query.modelCode);
    if (!styleNo || !modelCode) throw new HttpError(400, 'Style no and model code are required.');

    const doc = await DevelopmentBom.findOne({ styleNo, modelCode }).lean();
    res.json({ bom: doc ? toClient(doc) : null });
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

    const rows = req.body.rows.map((r) => Object.fromEntries(FIELDS.map((k) => [k, r[k]])));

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

    doc.rows = rows;
    await doc.save();
    res.json({ bom: toClient(doc.toObject()) });
  } catch (error) {
    if (error.code === 11000) return next(new HttpError(409, 'This BOM was just created by someone else. Reload and try again.'));
    if (error.name === 'ValidationError') return next(new HttpError(400, Object.values(error.errors)[0].message));
    next(error);
  }
}

module.exports = { getBom, saveBom };