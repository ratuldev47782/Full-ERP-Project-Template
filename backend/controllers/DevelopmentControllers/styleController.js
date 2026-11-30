/**
 * backend/controllers/DevelopmentControllers/styleController.js
 *
 * R&D Style List: list, existence check, create and edit.
 * Requires the x-user-id header (authMiddleware sets req.currentUser).
 *
 * Edit rule: only the person who registered the style, or an admin, may edit it.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const { Style } = require('../../models/model');
const { HttpError, isAdmin } = require('../userControllers/userController');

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
  if (error.code === 11000) return new HttpError(409, 'This style no and color name already exist.');
  if (error.name === 'ValidationError') return new HttpError(400, Object.values(error.errors)[0].message);
  return error;
};

async function listStyles(req, res, next) {
  try {
    const styles = await Style.find().sort({ createdAt: -1 }).lean();
    res.json({ styles: styles.map(toClient) });
  } catch (error) {
    next(error);
  }
}

async function checkStyle(req, res, next) {
  try {
    const styleNo = String(req.query.styleNo || '').trim().toUpperCase();
    const excludeId = String(req.query.excludeId || '').trim();
    const filter = { styleNo };
    if (excludeId && Style.base.isValidObjectId(excludeId)) filter._id = { $ne: excludeId }; // editing: ignore itself
    const count = styleNo ? await Style.countDocuments(filter) : 0;
    res.json({ count });
  } catch (error) {
    next(error);
  }
}

async function createStyle(req, res, next) {
  const newImage = req.file ? `/uploads/${req.file.filename}` : null;
  try {
    const { fields } = readFields(req);

    const style = await Style.create({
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
    if (!Style.base.isValidObjectId(id)) throw new HttpError(404, 'Style not found.');

    const style = await Style.findById(id);
    if (!style) throw new HttpError(404, 'Style not found.');

    const isOwner = String(style.registeredBy?.userId) === String(req.currentUser._id);
    if (!isOwner && !isAdmin(req.currentUser)) {
      throw new HttpError(403, 'Only the person who registered this style or an admin can edit it.');
    }

    const { fields, removeImage } = readFields(req);
    const oldImage = style.image;

    style.set(fields); // registeredBy and createdAt stay as they were
    if (newImage) style.image = newImage;
    else if (removeImage) style.image = null;

    await style.save();
    if (oldImage && oldImage !== style.image) removeFile(oldImage);

    res.json({ style: toClient(style.toObject()) });
  } catch (error) {
    removeFile(newImage);
    next(mapSaveError(error));
  }
}

module.exports = { uploadStyleImage, listStyles, checkStyle, createStyle, updateStyle };