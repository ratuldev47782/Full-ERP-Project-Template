/**
 * backend/controllers/DevelopmentControllers/tackpackController.js
 *
 * Tackpack file handling for the R&D Style List, and "Send to CAD".
 *
 * The files themselves live in frontend/public/Tackpack/ and are served by the
 * API at /Tackpack/<file name> (see server.js). MongoDB stores only the file
 * information, embedded in the R&D style document (no extra collection).
 *
 * The final file name is always Style-Model-Season + extension, e.g.
 * HKD123-M01-SS2026.pdf. A new upload for the same style replaces the old file.
 *
 * Large files (up to 3 GB) are uploaded in chunks, so no request is huge:
 *   1. POST /api/styles/:id/tackpack/init           { fileName, size, mimeType }
 *   2. PUT  /api/styles/:id/tackpack/chunk/:uploadId/:index   (raw bytes)
 *   3. POST /api/styles/:id/tackpack/complete       { uploadId }
 * The chunks wait in backend/tmp/tackpack/<uploadId>/ until step 3 joins them.
 * A session is kept in a small session.json on disk, so a server restart does
 * not lose a running upload.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { DevelopmentStyle } = require('../../models/model');
const { HttpError } = require('../userControllers/userController');

// frontend/public/Tackpack/ (project root -> frontend -> public -> Tackpack)
const PUBLIC_DIR = path.join(__dirname, '../../../frontend/public/Tackpack');
const TMP_DIR = path.join(__dirname, '../../tmp/tackpack');

const MAX_SIZE = 3 * 1024 * 1024 * 1024; // 3 GB
const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB per request
const ALLOWED_EXT = ['.pdf', '.zip', '.rar', '.7z'];

/* ---------- helpers ---------- */

const cleanPart = (value) =>
  String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '');

/** HKD123-M01-SS2026 from the style record. */
function tackpackName(style, ext) {
  return `${cleanPart(style.styleNo) || 'STYLE'}-${cleanPart(style.modelCode) || 'MODEL'}-${
    cleanPart(style.season) || 'SEASON'
  }${ext}`;
}

const sessionFile = (uploadId) => path.join(TMP_DIR, uploadId, 'session.json');
const chunkDir = (uploadId) => path.join(TMP_DIR, uploadId, 'chunks');
const chunkFile = (uploadId, index) => path.join(chunkDir(uploadId), `${String(index).padStart(6, '0')}.bin`);

const uploadIdOk = (id) => /^[0-9a-f-]{36}$/i.test(String(id || ''));

async function readSession(uploadId) {
  if (!uploadIdOk(uploadId)) throw new HttpError(404, 'Upload session not found.');
  try {
    return JSON.parse(await fs.promises.readFile(sessionFile(uploadId), 'utf8'));
  } catch {
    throw new HttpError(404, 'Upload session not found. Start the upload again.');
  }
}

async function writeSession(uploadId, data) {
  await fs.promises.writeFile(sessionFile(uploadId), JSON.stringify(data), 'utf8');
}

async function removeUploadDir(uploadId) {
  await fs.promises.rm(path.join(TMP_DIR, uploadId), { recursive: true, force: true }).catch(() => {});
}

async function loadStyle(id) {
  if (!DevelopmentStyle.base.isValidObjectId(id)) throw new HttpError(404, 'Style not found.');
  const style = await DevelopmentStyle.findById(id);
  if (!style) throw new HttpError(404, 'Style not found.');
  return style;
}

/** Deletes the old Tackpack file of a style (only inside the Tackpack folder). */
function removeTackpackFile(publicPath) {
  if (!publicPath) return;
  const name = path.basename(publicPath);
  fs.unlink(path.join(PUBLIC_DIR, name), () => {});
}

const toClient = (tackpack) =>
  tackpack
    ? {
        fileName: tackpack.fileName,
        path: tackpack.path,
        size: tackpack.size,
        mimeType: tackpack.mimeType || '',
        uploadedAt: tackpack.uploadedAt,
        uploadedBy: tackpack.uploadedBy || '',
        version: tackpack.version || 1,
      }
    : null;

/* ---------- chunked upload ---------- */

/** POST /api/styles/:id/tackpack/init */
async function initUpload(req, res, next) {
  try {
    const style = await loadStyle(req.params.id);

    const fileName = String(req.body?.fileName || '').trim();
    const size = Number(req.body?.size);
    const mimeType = String(req.body?.mimeType || '').trim().slice(0, 150);
    const ext = path.extname(fileName).toLowerCase();

    if (!fileName) throw new HttpError(400, 'Select a Tackpack file.');
    if (!ALLOWED_EXT.includes(ext)) throw new HttpError(400, 'Tackpack must be a PDF, ZIP, RAR or 7Z file.');
    if (!Number.isFinite(size) || size <= 0) throw new HttpError(400, 'Tackpack file size is not valid.');
    if (size > MAX_SIZE) throw new HttpError(400, 'Tackpack must be 3GB or smaller.');

    const uploadId = crypto.randomUUID();
    await fs.promises.mkdir(chunkDir(uploadId), { recursive: true });
    await writeSession(uploadId, {
      uploadId,
      styleId: String(style._id),
      size,
      ext,
      fileName,
      mimeType,
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({ uploadId, chunkSize: CHUNK_SIZE });
  } catch (error) {
    next(error);
  }
}

/** PUT /api/styles/:id/tackpack/chunk/:uploadId/:index — raw binary body. */
async function uploadChunk(req, res, next) {
  try {
    const { uploadId, index } = req.params;
    const session = await readSession(uploadId);
    if (session.styleId !== String(req.params.id)) throw new HttpError(400, 'This upload belongs to another style.');

    const i = Number(index);
    if (!Number.isInteger(i) || i < 0) throw new HttpError(400, 'Chunk number is not valid.');
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, 'The chunk is empty.');

    await fs.promises.writeFile(chunkFile(uploadId, i), req.body);
    res.json({ index: i, received: req.body.length });
  } catch (error) {
    next(error);
  }
}

/** POST /api/styles/:id/tackpack/complete — joins the chunks into the final file. */
async function completeUpload(req, res, next) {
  try {
    const uploadId = String(req.body?.uploadId || '').trim();
    const session = await readSession(uploadId);
    if (session.styleId !== String(req.params.id)) throw new HttpError(400, 'This upload belongs to another style.');

    const expected = Math.ceil(session.size / CHUNK_SIZE);
    let files = [];
    try {
      files = (await fs.promises.readdir(chunkDir(uploadId))).filter((f) => f.endsWith('.bin'));
    } catch {
      files = [];
    }
    if (files.length !== expected) {
      throw new HttpError(409, `Upload is not complete: ${files.length} of ${expected} parts received. Try again.`);
    }

    const style = await loadStyle(req.params.id);
    const fileName = tackpackName(style, session.ext);
    const finalPath = path.join(PUBLIC_DIR, fileName);
    const tempPath = `${finalPath}.part`;

    await fs.promises.mkdir(PUBLIC_DIR, { recursive: true });

    const handle = await fs.promises.open(tempPath, 'w');
    let total = 0;
    try {
      for (let i = 0; i < expected; i += 1) {
        const buffer = await fs.promises.readFile(chunkFile(uploadId, i));
        total += buffer.length;
        await handle.write(buffer);
      }
    } finally {
      await handle.close();
    }

    if (total !== session.size) {
      await fs.promises.rm(tempPath, { force: true }).catch(() => {});
      throw new HttpError(409, 'The uploaded file size does not match the file you selected. Try again.');
    }

    const oldPath = style.tackpack?.path || null;
    await fs.promises.rename(tempPath, finalPath); // replaces the old file of the same name

    style.tackpack = {
      fileName,
      path: `/Tackpack/${fileName}`,
      size: total,
      mimeType: session.mimeType || '',
      uploadedAt: new Date(),
      uploadedBy: req.currentUser.username,
      version: (style.tackpack?.version || 0) + 1,
    };
    await style.save();

    // A different season or style name gives a different file name: remove the old one.
    if (oldPath && path.basename(oldPath) !== fileName) removeTackpackFile(oldPath);

    await removeUploadDir(uploadId);
    res.json({ tackpack: toClient(style.tackpack) });
  } catch (error) {
    next(error);
  }
}

/** DELETE /api/styles/:id/tackpack */
async function deleteTackpack(req, res, next) {
  try {
    const style = await loadStyle(req.params.id);
    if (!style.tackpack) throw new HttpError(404, 'This style has no Tackpack.');

    const oldPath = style.tackpack.path;
    style.tackpack = null;
    await style.save();
    removeTackpackFile(oldPath);

    res.json({ ok: true, tackpack: null });
  } catch (error) {
    next(error);
  }
}

/* ---------- send to CAD ---------- */

/**
 * POST /api/styles/:id/send-to-cad
 * Every style and Tackpack field is already in this document, so CAD reads it
 * from here. Sending again updates the same record: no duplicate is created.
 */
async function sendToCad(req, res, next) {
  try {
    const style = await loadStyle(req.params.id);
    const alreadySent = style.cad?.status === 'Sent';

    style.cad = {
      status: 'Sent',
      sentAt: new Date(),
      sentBy: { userId: req.currentUser._id, username: req.currentUser.username },
    };
    await style.save();

    res.json({
      alreadySent,
      cad: { status: style.cad.status, sentAt: style.cad.sentAt, sentBy: style.cad.sentBy },
      tackpack: toClient(style.tackpack),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Keeps the file name equal to Style-Model-Season when the style key changed.
 * Used by the style edit; the caller saves the document afterwards.
 */
async function renameTackpackForStyle(style) {
  const pack = style.tackpack;
  if (!pack) return;
  const ext = path.extname(pack.fileName || '').toLowerCase() || '.pdf';
  const name = tackpackName(style, ext);
  if (path.basename(pack.path || '') === name) return;

  const from = path.join(PUBLIC_DIR, path.basename(pack.path));
  const to = path.join(PUBLIC_DIR, name);
  await fs.promises.rename(from, to).catch(() => {});
  style.tackpack = {
    fileName: name,
    path: `/Tackpack/${name}`,
    size: pack.size,
    mimeType: pack.mimeType || '',
    uploadedAt: pack.uploadedAt,
    uploadedBy: pack.uploadedBy || '',
    version: pack.version || 1,
  };
}

module.exports = {
  initUpload,
  uploadChunk,
  completeUpload,
  deleteTackpack,
  sendToCad,
  renameTackpackForStyle,
  tackpackName,
  removeTackpackFile,
  PUBLIC_DIR,
};
