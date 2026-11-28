/**
 * backend/controllers/userControllers/adminController.js
 *
 * Admin-only user management: list users and edit/delete a user.
 *
 * Admin = work.designation is "Admin". The check happens in
 * middleware/authMiddleware.js (adminMiddleware), which loads the signed-in user
 * from MongoDB and attaches it as req.currentUser.
 */

const path = require('path');
const { unlink } = require('fs/promises');

const { User } = require('../../models/model');
const {
  HttpError,
  asText,
  readWork,
  toPublicUser,
  USERNAME_PATTERN,
} = require('./userController');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

/** GET /api/users */
async function listUsers(req, res, next) {
  try {
    // Insertion order, the same order the old auto-increment ids produced.
    const rows = await User.find().sort({ _id: 1 }).lean();
    res.json({ users: rows.map(toPublicUser) });
  } catch (error) {
    next(error);
  }
}

/** PATCH /api/users/:id  — body: username, password (optional), factory, floor, department, designation */
async function updateUser(req, res, next) {
  try {
    const id = asText(req.params.id);
    if (!User.base.isValidObjectId(id)) throw new HttpError(400, 'Invalid user id.');

    const body = req.body || {};
    const username = asText(body.username);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!USERNAME_PATTERN.test(username)) {
      throw new HttpError(
        400,
        'User name must be 3-30 characters and use only letters, numbers, dots, dashes or underscores.'
      );
    }
    // Blank password = keep the current one.
    if (password && password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters long.');
    }

    const work = readWork(body);

    const target = await User.findById(id);
    if (!target) throw new HttpError(404, 'User not found.');

    // Stops the last admin from locking everyone out by demoting themselves.
    if (String(target._id) === String(req.currentUser._id) && work.designation.toLowerCase() !== 'admin') {
      throw new HttpError(400, 'You cannot remove your own Admin designation.');
    }

    if (username !== target.username) {
      const taken = await User.findOne({ username, _id: { $ne: target._id } })
        .select('_id')
        .lean();

      if (taken) throw new HttpError(409, 'That user name is already taken.');
    }

    target.username = username;
    target.work = work;
    if (password) target.password = password;

    try {
      await target.save();
    } catch (error) {
      if (error && error.code === 11000) {
        throw new HttpError(409, 'That user name is already taken.');
      }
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
