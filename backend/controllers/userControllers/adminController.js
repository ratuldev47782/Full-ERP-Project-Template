/**
 * backend/controllers/userControllers/adminController.js
 *
 * Admin-only user management: list users and edit/delete a user.
 *
 * Admin = work.role is one of ADMIN_ROLES (see userController.js). The check
 * happens in middleware/authMiddleware.js (adminMiddleware), which loads the
 * signed-in user from MongoDB and attaches it as req.currentUser.
 */

const path = require('path');
const { unlink } = require('fs/promises');

const { User } = require('../../models/model');
const {
  HttpError,
  asText,
  isAdminRole,
  readWork,
  readIdentity,
  findConflict,
  duplicateError,
  isDuplicateKey,
  toPublicUser,
} = require('./userController');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

/** GET /api/users */
async function listUsers(req, res, next) {
  try {
    const rows = await User.find().sort({ _id: 1 }).lean();
    res.json({ users: rows.map(toPublicUser) });
  } catch (error) {
    next(error);
  }
}

/** PATCH /api/users/:id — body: username, email, employeeId, phone, password (optional), branch, floor, department, role */
async function updateUser(req, res, next) {
  try {
    const id = asText(req.params.id);
    if (!User.base.isValidObjectId(id)) throw new HttpError(400, 'Invalid user id.');

    const body = req.body || {};
    const password = typeof body.password === 'string' ? body.password : '';

    const identity = readIdentity(body);

    // Blank password = keep the current one.
    if (password && password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters long.');
    }

    const work = readWork(body);

    const target = await User.findById(id);
    if (!target) throw new HttpError(404, 'User not found.');

    // Stops an admin from locking everyone out by demoting themselves.
    if (String(target._id) === String(req.currentUser._id) && !isAdminRole(work.role)) {
      throw new HttpError(400, 'You cannot remove your own admin role.');
    }

    const conflict = await findConflict(identity, target._id);
    if (conflict) throw new HttpError(409, conflict);

    target.username = identity.username;
    target.email = identity.email;
    target.employeeId = identity.employeeId;
    target.phone = identity.phone;
    target.work = work;
    if (password) target.password = password;

    try {
      await target.save();
    } catch (error) {
      if (isDuplicateKey(error)) throw duplicateError(error);
      throw error;
    }

    res.json({ user: toPublicUser(target) });
  } catch (error) {
    next(error);
  }
}

/** DELETE /api/users/:id */
async function deleteUser(req, res, next) {
  try {
    const id = asText(req.params.id);
    if (!User.base.isValidObjectId(id)) throw new HttpError(400, 'Invalid user id.');

    if (String(id) === String(req.currentUser._id)) {
      throw new HttpError(400, 'You cannot delete your own account.');
    }

    const target = await User.findById(id).lean();
    if (!target) throw new HttpError(404, 'User not found.');

    await User.deleteOne({ _id: target._id });

    // Remove the uploaded profile picture too (ignore if the file is already gone).
    if (target.profilePicture) {
      await unlink(path.join(UPLOAD_DIR, path.basename(target.profilePicture))).catch(() => {});
    }

    res.json({ ok: true, id });
  } catch (error) {
    next(error);
  }
}

module.exports = { listUsers, updateUser, deleteUser };