/**
 * backend/controllers/DevelopmentControllers/styleController.js
 *
 * R&D Style List: list, existence check, create, edit and delete.
 * Requires the x-user-id header (authMiddleware sets req.currentUser).
 *
 * A style is identified by style no + model code + season (color is not unique).
 *
 * Edit rule:   only the person who registered the style, or an admin.
 *              Style no, model code and season are locked once a BOM or PO exists.
 * Delete rule: same people, and only when the style has NO purchase order and NO BOM.
 *              Order of clean-up: delete the PO, then the BOM, then the style.
 *              (Cancelled POs also block, because their lines still name the style.)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const { DevelopmentStyle, DevelopmentBom, DevelopmentPurchaseOrder } = require('../../models/model');
const { HttpError, isAdmin } = require('../userControllers/userController');
const { norm, keyOf, fmtList, usageOf } = require('./requirements');
const { renameTackpackForStyle, removeTackpackFile } = require('./tackpackController');

const UPLOAD_DIR = path.join(__dirname, '../../uploads');
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' };

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${EXT[file.mimetype] || ''}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    EXT[file.mimetype] ? cb(null, true) : cb(new HttpError(400, 'Image must be JPG, PNG, GIF or WEBP.')),
});

const uploadStyleImage = upload.single('image');

const toClient = (doc) => {
  const { _id, ...rest } = doc;
  return { id: String(_id), ...rest };
};

const removeFile = (publicPath) => {
  if (!publicPath) return;
  fs.unlink(path.join(UPLOAD_DIR, path.basename(publicPath)), () => {});
};

/** Parses the `data` JSON field and validates the dates. Returns the editable fields. */
function readFields(req) {
  let data;
  try {
    data = JSON.parse(req.body.data || '{}');
  } catch {
    throw new HttpError(400, 'Invalid form data.');
  }

  const orderDate = new Date(data.orderDate);
  const submissionDate = new Date(data.submissionDate);
  if (Number.isNaN(orderDate) || Number.isNaN(submissionDate)) throw new HttpError(400, 'Dates are invalid.');
  if (submissionDate < new Date(orderDate.getTime() + 10 * 86400000)) {
    throw new HttpError(400, 'Submission date must be at least 10 days after the order date.');
  }

  return {
    removeImage: Boolean(data.removeImage),
    fields: {
      customer: data.customer,
      brandName: data.brandName,
      season: `${data.seasonType} ${data.year}`,
      seasonType: data.seasonType,
      year: data.year,
      buyerDeveloper: data.buyerDeveloper,
      hkdDeveloper: data.hkdDeveloper,
      styleNo: data.styleNo,
      description: data.description,
      modelCode: data.modelCode,
      colorName: data.colorName,
      productType: data.productType,
      sampleType: data.sampleType,
      orderDate,
      submissionDate,
      orderQty: Number(data.orderQty),
      sizes: Array.isArray(data.sizes) ? data.sizes : [],
    },
  };
}

const mapSaveError = (error) => {
  if (error.code === 11000) return new HttpError(409, 'This style no, model code and season are already registered.');
  if (error.name === 'ValidationError') return new HttpError(400, Object.values(error.errors)[0].message);
  return error;
};

/** Every style, plus bomRows (null = no BOM) and poCount (all POs that name the style). */
async function listStyles(req, res, next) {
  try {
    const [styles, boms, poGroups] = await Promise.all([
      DevelopmentStyle.find().sort({ createdAt: -1 }).lean(),
      DevelopmentBom.aggregate([
        { $project: { styleNo: 1, modelCode: 1, season: 1, n: { $size: { $ifNull: ['$rows', []] } } } },
      ]),
      DevelopmentPurchaseOrder.aggregate([
        { $match: { orderType: { $ne: 'Bulk' } } },
        { $unwind: '$lines' },
        {
          $group: {
            _id: { s: '$lines.styleNo', m: '$lines.modelCode', e: '$lines.season' },
            pos: { $addToSet: '$_id' },
          },
        },
      ]),
    ]);

    const bomRows = new Map(boms.map((b) => [keyOf(b.styleNo, b.modelCode, b.season), b.n]));
    const poCount = new Map(poGroups.map((g) => [keyOf(g._id.s, g._id.m, g._id.e), g.pos.length]));

    res.json({
      styles: styles.map((s) => {
        const k = keyOf(s.styleNo, s.modelCode, s.season);
        return { ...toClient(s), bomRows: bomRows.has(k) ? bomRows.get(k) : null, poCount: poCount.get(k) || 0 };
      }),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * count     = how many records already use this style no
 * duplicate = this exact style no + model code + season is already registered
 */
async function checkStyle(req, res, next) {
  try {
    const styleNo = norm(req.query.styleNo);
    const modelCode = norm(req.query.modelCode);
    const season = norm(req.query.season);
    const excludeId = String(req.query.excludeId || '').trim();
    const notSelf = excludeId && DevelopmentStyle.base.isValidObjectId(excludeId) ? { _id: { $ne: excludeId } } : {}; // editing: ignore itself

    const count = styleNo ? await DevelopmentStyle.countDocuments({ styleNo, ...notSelf }) : 0;
    const duplicate = styleNo && modelCode && season ? Boolean(await DevelopmentStyle.exists({ styleNo, modelCode, season, ...notSelf })) : false;
    res.json({ count, duplicate });
  } catch (error) {
    next(error);
  }
}

async function createStyle(req, res, next) {
  const newImage = req.file ? `/uploads/${req.file.filename}` : null;
  try {
    const { fields } = readFields(req);

    const style = await DevelopmentStyle.create({
      ...fields,
      registeredBy: { userId: req.currentUser._id, username: req.currentUser.username }, // never trusted from the browser
      image: newImage,
    });

    res.status(201).json({ style: toClient(style.toObject()) });
  } catch (error) {
    removeFile(newImage);
    next(mapSaveError(error));
  }
}

async function updateStyle(req, res, next) {
  const newImage = req.file ? `/uploads/${req.file.filename}` : null;
  try {
    const { id } = req.params;
    if (!DevelopmentStyle.base.isValidObjectId(id)) throw new HttpError(404, 'Style not found.');

    const style = await DevelopmentStyle.findById(id);
    if (!style) throw new HttpError(404, 'Style not found.');

    const isOwner = String(style.registeredBy?.userId) === String(req.currentUser._id);
    if (!isOwner && !isAdmin(req.currentUser)) {
      throw new HttpError(403, 'Only the person who registered this style or an admin can edit it.');
    }

    const { fields, removeImage } = readFields(req);

    // The BOM and the POs point to style no + model code + season, so these three are frozen while they exist.
    const keyChanged =
      norm(fields.styleNo) !== norm(style.styleNo) ||
      norm(fields.modelCode) !== norm(style.modelCode) ||
      norm(fields.season) !== norm(style.season);
    if (keyChanged) {
      const use = await usageOf(style.styleNo, style.modelCode, style.season);
      if (use.hasBom || use.poNos.length) {
        throw new HttpError(409, 'Style no, model code and season cannot be changed because this style has a BOM or purchase order.');
      }
    }

    const oldImage = style.image;

    style.set(fields); // registeredBy and createdAt stay as they were
    if (newImage) style.image = newImage;
    else if (removeImage) style.image = null;
    // The file name follows Style-Model-Season.
    if (style.tackpack) await renameTackpackForStyle(style);

    await style.save();
    if (oldImage && oldImage !== style.image) removeFile(oldImage);

    res.json({ style: toClient(style.toObject()) });
  } catch (error) {
    removeFile(newImage);
    next(mapSaveError(error));
  }
}

async function deleteStyle(req, res, next) {
  try {
    const { id } = req.params;
    if (!DevelopmentStyle.base.isValidObjectId(id)) throw new HttpError(404, 'Style not found.');

    const style = await DevelopmentStyle.findById(id);
    if (!style) throw new HttpError(404, 'Style not found.');

    const isOwner = String(style.registeredBy?.userId) === String(req.currentUser._id);
    if (!isOwner && !isAdmin(req.currentUser)) {
      throw new HttpError(403, 'Only the person who registered this style or an admin can delete it.');
    }

    // The server checks again, the browser check is only a convenience.
    const use = await usageOf(style.styleNo, style.modelCode, style.season);
    if (use.poNos.length) {
      throw new HttpError(
        409,
        `Cannot delete: this style is on ${use.poNos.length} purchase order${use.poNos.length === 1 ? '' : 's'} (${fmtList(use.poNos)}). Delete the PO first, then the BOM, then the style.`
      );
    }
    if (use.hasBom) {
      throw new HttpError(409, `Cannot delete: this style has a BOM (${use.bomRows} rows). Delete the BOM first, then the style.`);
    }

    const image = style.image;
    const tackpack = style.tackpack?.path || null;
    await style.deleteOne();
    removeFile(image);
    removeTackpackFile(tackpack);

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

module.exports = { uploadStyleImage, listStyles, checkStyle, createStyle, updateStyle, deleteStyle };