/*
=========================================================
IMPORTANT AI DEVELOPER INSTRUCTIONS - DATABASE DESIGN
=========================================================

1. DO NOT create unnecessary MongoDB collections.

2. Always try to keep the total number of collections
   as LOW as reasonably possible.

3. Do not create separate collections for every small
   feature or related information.

4. Prefer embedding related fields as subdocuments inside
   an existing collection whenever it is logically
   appropriate.

5. Use nested objects / arrays for grouped data when
   appropriate.

6. Follow MongoDB-like object-based data structures
   wherever practical.

7. Before creating a new collection, ALWAYS check whether
   the required information can be added to an existing
   document or stored as a nested object.

8. Never create a new collection without a clear functional
   requirement.

9. Avoid unnecessary references, $lookup operations and
   overcomplicated normalization.

10. Keep the database schema simple, centralized,
    flexible, and easy to maintain.

11. When modifying the schema in the future, preserve
    existing documents and data whenever possible.

12. Do not sacrifice data integrity or create an
    inefficient structure just to reduce collection count.

IMPORTANT:
MongoDB with Mongoose is the required database.

Fewer collections, simpler architecture, and maintainability
are my primary database design preferences.

AI MUST READ AND FOLLOW THESE INSTRUCTIONS BEFORE
ADDING, MODIFYING, OR CREATING DATABASE COLLECTIONS.
=========================================================
*/

/**
 * backend/models/model.js
 *
 * Every Mongoose model of the project is defined in this single file.
 *
 * Current schema: TWO collections.
 *
 * 1) users
 * --------
 * _id             ObjectId (sent to the browser as `id`)
 * username        unique login name (3-30 chars, validated in the controller)
 * email           unique, stored lower-case
 * employeeId      unique, stored upper-case
 * phone           phone number
 * password        plain text for now (temporary local development only)
 * profilePicture  public path of the uploaded image, e.g. /uploads/<uuid>.png
 * work            embedded object holding the organisation details:
 *                 { branch, floor, department, role }
 *                 Embedded instead of separate collections/references, so more
 *                 work-related fields can be added without new collections.
 * createdAt       registration timestamp (Mongoose timestamps)
 *
 * Why one collection: registration describes a single user. Branch, floor,
 * department and role are attributes of that user (not separate entities with
 * their own lifecycle), so embedding is the simplest correct structure.
 *
 * 2) r&d-Styles  (R&D Style List)
 * -------------------------------
 * _id             ObjectId (sent to the browser as `id`)
 * customer, brandName, buyerDeveloper, hkdDeveloper
 * season          combined label, e.g. "Fall/Winter 2027"
 * seasonType      e.g. "Fall/Winter"
 * year            e.g. "2027"
 * registeredBy    embedded { userId, username }, set by the server from the
 *                 signed-in user (never trusted from the browser)
 * styleNo         development style no, stored upper-case
 * description     style / product description
 * modelCode, colorName, productType, sampleType
 * orderDate, submissionDate
 * orderQty        sample order quantity
 * sizes           embedded array of { size, qty } (size breakdown)
 * image           public path of the uploaded image, e.g. /uploads/<uuid>.jpg
 * createdAt       creation timestamp
 *
 * Mongo collection name: 'r&d-Styles' (model name: Style).
 * Why a second collection: a development style is its own business record
 * with its own lifecycle (many styles per user, listed and searched on their
 * own). The size breakdown and the registering user are embedded, so no
 * further collections or $lookup operations are needed. One style no may have
 * several colors, so uniqueness is on styleNo + colorName.
 */

const { Schema, model, models } = require('mongoose');

/* ------------------------------------------------------------------ */
/* users                                                              */
/* ------------------------------------------------------------------ */

const workSchema = new Schema(
  {
    branch: { type: String, required: true, trim: true, maxlength: 80 },
    floor: { type: String, required: true, trim: true, maxlength: 80 },
    department: { type: String, required: true, trim: true, maxlength: 80 },
    role: { type: String, required: true, trim: true, maxlength: 80 },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 120 },
    employeeId: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 30 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    password: { type: String, required: true },
    profilePicture: { type: String, default: null },
    work: { type: workSchema, required: true },
  },
  {
    timestamps: { createdAt: 'createdAt', updatedAt: false },
    collection: 'users',
    versionKey: false,
    minimize: false,
  }
);

// The `unique: true` options above create the only indexes this collection needs.

/* ------------------------------------------------------------------ */
/* styles                                                             */
/* ------------------------------------------------------------------ */

const sizeSchema = new Schema(
  {
    size: { type: String, required: true, trim: true, maxlength: 30 },
    qty: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const registeredBySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    username: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const styleSchema = new Schema(
  {
    customer: { type: String, required: true, trim: true, maxlength: 80 },
    brandName: { type: String, required: true, trim: true, maxlength: 80 },
    season: { type: String, required: true, trim: true, maxlength: 60 },
    seasonType: { type: String, required: true, trim: true, maxlength: 40 },
    year: { type: String, required: true, trim: true, maxlength: 4 },
    buyerDeveloper: { type: String, required: true, trim: true, maxlength: 80 },
    hkdDeveloper: { type: String, required: true, trim: true, maxlength: 80 },
    registeredBy: { type: registeredBySchema, required: true },
    styleNo: { type: String, required: true, trim: true, uppercase: true, maxlength: 60 },
    description: { type: String, trim: true, default: '', maxlength: 500 },
    modelCode: { type: String, required: true, trim: true, maxlength: 60 },
    colorName: { type: String, required: true, trim: true, maxlength: 80 },
    productType: { type: String, required: true, trim: true, maxlength: 60 },
    sampleType: { type: String, required: true, trim: true, maxlength: 60 },
    orderDate: { type: Date, required: true },
    submissionDate: { type: Date, required: true },
    orderQty: { type: Number, required: true, min: 1 },
    sizes: {
      type: [sizeSchema],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'Add at least one size with a quantity.' },
    },
    image: { type: String, default: null },
  },
  {
    timestamps: { createdAt: 'createdAt', updatedAt: false },
    collection: 'r&d-Styles',
    versionKey: false,
    minimize: false,
  }
);

// One style no can have many colors, but each color only once.
styleSchema.index({ styleNo: 1, colorName: 1 }, { unique: true });

module.exports = {
  User: models.User || model('User', userSchema),
  Style: models.Style || model('Style', styleSchema),
  userSchema,
  workSchema,
  styleSchema,
  sizeSchema,
};