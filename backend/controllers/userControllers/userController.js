/**
 * backend/controllers/userControllers/userController.js
 *
 * User logic: registration (with profile picture upload) and login.
 *
 * No tokens, cookies or sessions. Login simply checks the identifier and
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
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPLOYEE_ID_PATTERN = /^[a-zA-Z0-9._/-]{2,30}$/;
const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,18}$/;

/** Allowed dropdown values. Keep in sync with the register and users pages. */
const OPTIONS = {
  branch: ['K-1', 'K-2', 'K-3'],
  department: ['Sales', 'MC', 'CAD', 'Store', 'MIS', 'Production', 'Cutting', 'Quality', 'Finishing'],
  role: [
    'Operator',
    'Helper',
    'Supervisor',
    'Data Tracker',
    'MTO',
    'Technician',
    'Executive',
    'PM',
    'Senior Executive',
    'Assistant Manager',
    'Manager',
    'Senior Manager',
    'AGM',
    'DGM',
    'GM',
    'MD',
    'COO',
    'President',
    'Chairman',
    'Admin',
  ],
  floor: ['A-2', 'B-2', 'A-3', 'B-3', 'A-4', 'B-4', 'A-5', 'B-5', 'A-6', 'B-6'],
};

/** Roles that can manage users (list / edit / delete). */
const ADMIN_ROLES = ['Admin'];

const WORK_LABELS = {
  branch: 'Branch',
  floor: 'Floor',
  department: 'Department',
  role: 'Role',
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

/** True when a role name is an admin role (case-insensitive). */
const isAdminRole = (role) =>
  ADMIN_ROLES.some((admin) => admin.toLowerCase() === String(role || '').toLowerCase());

/** True when the user's role is an admin role. */
const isAdmin = (row) => isAdminRole(normalizeWork(row.work).role);

/** Never send the password to the browser. */
function toPublicUser(row) {
  const source = typeof row.toObject === 'function' ? row.toObject() : row;

  return {
    id: String(source._id),
    username: source.username,
    email: source.email ?? '',
    employeeId: source.employeeId ?? '',
    phone: source.phone ?? '',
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

/** Validate the four dropdown values (branch, floor, department, role). */
function readWork(body) {
  const work = {};

  for (const [field, label] of Object.entries(WORK_LABELS)) {
    const value = asText(body[field]);

    if (!value) throw new HttpError(400, `${label} is required.`);
    if (!OPTIONS[field].includes(value)) throw new HttpError(400, `${label} is not a valid choice.`);

    work[field] = value;
  }

  return work;
}

/** Validate user name, email, employee ID and phone number. */
function readIdentity(body) {
  const username = asText(body.username);
  const email = asText(body.email).toLowerCase();
  const employeeId = asText(body.employeeId).toUpperCase();
  const phone = asText(body.phone);

  if (!USERNAME_PATTERN.test(username)) {
    throw new HttpError(
      400,
      'User name must be 3-30 characters and use only letters, numbers, dots, dashes or underscores.'
    );
  }
  if (!email || email.length > 120 || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  if (!EMPLOYEE_ID_PATTERN.test(employeeId)) {
    throw new HttpError(400, 'Employee ID must be 2-30 characters (letters, numbers, dots, dashes, slashes).');
  }
  if (!PHONE_PATTERN.test(phone)) {
    throw new HttpError(400, 'Enter a valid phone number (7-15 digits, optional + at the start).');
  }

  return { username, email, employeeId, phone };
}

/** Returns a message when user name / email / employee ID belongs to someone else, else null. */
async function findConflict({ username, email, employeeId }, excludeId = null) {
  const query = { $or: [{ username }, { email }, { employeeId }] };
  if (excludeId) query._id = { $ne: excludeId };

  const row = await User.findOne(query).select('username email employeeId').lean();
  if (!row) return null;

  if (row.username === username) return 'That user name is already taken.';
  if (row.email === email) return 'That email is already registered.';
  return 'That employee ID is already registered.';
}

/** Turns a MongoDB duplicate-key error (code 11000) into an HttpError. */
function duplicateError(error) {
  const field = Object.keys(error.keyPattern || error.keyValue || {})[0];
  const messages = {
    username: 'That user name is already taken.',
    email: 'That email is already registered.',
    employeeId: 'That employee ID is already registered.',
  };
  return new HttpError(409, messages[field] || 'Those details are already in use.');
}

const isDuplicateKey = (error) => error && error.code === 11000;

/** POST /api/auth/register */
async function registerUser(req, res, next) {
  try {
    const body = req.body || {};
    const password = typeof body.password === 'string' ? body.password : '';

    const identity = readIdentity(body);
    if (password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters long.');
    }

    const work = readWork(body);

    // Admin rights come from the database document (see authMiddleware), so the
    // browser cannot grant itself admin by editing localStorage.
    const conflict = await findConflict(identity);
    if (conflict) throw new HttpError(409, conflict);

    const profilePicture = await saveProfilePicture(req.file);

    let created;
    try {
      created = await User.create({ ...identity, password, profilePicture, work });
    } catch (error) {
      if (isDuplicateKey(error)) throw duplicateError(error);
      throw error;
    }

    // The browser stores this object in localStorage; no cookie or token.
    res.status(201).json({ user: toPublicUser(created) });
  } catch (error) {
    next(error);
  }
}

/** POST /api/auth/login  — `username` may be the user name, email or employee ID. */
async function loginUser(req, res, next) {
  try {
    const body = req.body || {};
    const identifier = asText(body.username || body.identifier);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      throw new HttpError(400, 'User name and password are required.');
    }

    const user = await User.findOne({
      $or: [
        { username: identifier },
        { email: identifier.toLowerCase() },
        { employeeId: identifier.toUpperCase() },
      ],
    }).lean();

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
  isAdminRole,
  readWork,
  readIdentity,
  findConflict,
  duplicateError,
  isDuplicateKey,
  toPublicUser,
  OPTIONS,
  ADMIN_ROLES,
  USERNAME_PATTERN,
  uploadProfilePicture,
  registerUser,
  loginUser,
};