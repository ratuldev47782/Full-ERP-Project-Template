/**
 * backend/controllers/userControllers/userController.js
 *
 * User logic: registration (with profile picture upload) and login.
 *
 * No tokens, cookies or sessions. Login simply checks the user name and
 * password and returns the user object; the browser keeps it in localStorage.
 *
 * NOTE: passwords are stored and compared as plain text on purpose. This is a
 * local-development build; add password hashing before any real deployment.
 */

const path = require('path');
const { randomUUID } = require('crypto');
const { mkdir, writeFile } = require('fs/promises');

const multer = require('multer');

const { User } = require('../../models/model');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAX_PICTURE_BYTES = 2 * 1024 * 1024; // 2 MB
const PICTURE_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,30}$/;
const WORK_FIELDS = {
  factory: 'Factory',
  floor: 'Floor',
  department: 'Department',
  designation: 'Designation',
};

/** An error that should be sent to the client as-is (400, 401, 404, 409...). */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

const asText = (value) => (typeof value === 'string' ? value.trim() : '');

/** The embedded `work` object may come back as a Mongoose subdocument. */
function normalizeWork(value) {
  if (!value) return {};
  if (typeof value.toObject === 'function') return value.toObject();
  if (typeof value !== 'string') return value;

  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

/** True when the user's designation is "Admin" (case-insensitive). */
const isAdmin = (row) => (normalizeWork(row.work).designation || '').toLowerCase() === 'admin';

/** Never send the password to the browser. */
function toPublicUser(row) {
  const source = typeof row.toObject === 'function' ? row.toObject() : row;

  return {
    id: String(source._id),
    username: source.username,
    work: normalizeWork(source.work),
    profilePicture: source.profilePicture ?? null,
    createdAt: source.createdAt ?? null,
  };
}

/** Reads the multipart form; the image is kept in memory until saved. */
const uploadProfilePicture = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PICTURE_BYTES, files: 1 },
}).single('profilePicture');

/** Store the uploaded image in backend/uploads and return its public path. */
async function saveProfilePicture(file) {
  if (!file || !file.size) return null;

  if (file.size > MAX_PICTURE_BYTES) {
    throw new HttpError(400, 'Profile picture must be 2 MB or smaller.');
  }

  const extension = PICTURE_EXTENSIONS[file.mimetype];
  if (!extension) {
    throw new HttpError(400, 'Profile picture must be a JPG, PNG, WEBP or GIF image.');
  }

  await mkdir(UPLOAD_DIR, { recursive: true });

  const fileName = `${randomUUID()}${extension}`;
  await writeFile(path.join(UPLOAD_DIR, fileName), file.buffer);

  return `/uploads/${fileName}`;
}

/** Validate the four dropdown values and return them as one object. */
function readWork(body) {
  const work = {};

  for (const [field, label] of Object.entries(WORK_FIELDS)) {
    const value = asText(body[field]);

    if (!value) throw new HttpError(400, `${label} is required.`);
    if (value.length > 80) throw new HttpError(400, `${label} is too long.`);

    work[field] = value;
  }

  return work;
}

/** True when MongoDB rejected a write because of the unique username index. */
const isDuplicateUsername = (error) => error && error.code === 11000;

/** POST /api/auth/register */
async function registerUser(req, res, next) {
  try {
    const body = req.body || {};
    const username = asText(body.username);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!USERNAME_PATTERN.test(username)) {
      throw new HttpError(
        400,
        'User name must be 3-30 characters and use only letters, numbers, dots, dashes or underscores.'
      );
    }
    if (password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters long.');
    }

    const work = readWork(body);

    // The designation picked in the form is stored as-is; "Admin" is allowed here.
    // The API still decides admin rights from the database document, so the browser
    // cannot grant itself admin by editing localStorage.
    if (work.designation.toLowerCase() === 'admin') work.designation = 'Admin';

    const existing = await User.findOne({ username }).select('_id').lean();
    if (existing) {
      throw new HttpError(409, 'That user name is already taken.');
    }

    const profilePicture = await saveProfilePicture(req.file);

    let created;
    try {
      created = await User.create({ username, password, profilePicture, work });
    } catch (error) {
      if (isDuplicateUsername(error)) {
        throw new HttpError(409, 'That user name is already taken.');
      }
      throw error;
    }

    // The browser stores this object in localStorage; no cookie or token.
    res.status(201).json({ user: toPublicUser(created) });
  } catch (error) {
    next(error);
  }
}

/** POST /api/auth/login */
async function loginUser(req, res, next) {
  try {
    const body = req.body || {};
    const username = asText(body.username);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      throw new HttpError(400, 'User name and password are required.');
    }

    const user = await User.findOne({ username }).lean();

    if (!user || user.password !== password) {
      throw new HttpError(401, 'Incorrect user name or password.');
    }

    // The browser stores this object in localStorage; no cookie or token.
    res.json({ user: toPublicUser(user) });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  HttpError,
  asText,
  isAdmin,
  readWork,
  toPublicUser,
  USERNAME_PATTERN,
  uploadProfilePicture,
  registerUser,
  loginUser,
};
