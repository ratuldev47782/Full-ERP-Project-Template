/**
 * backend/config/db.js
 *
 * The single MongoDB connection of the project.
 * Mongoose keeps one pooled connection per process, so every controller uses
 * the models in backend/models/model.js instead of opening connections itself.
 */

const mongoose = require('mongoose');

// A local MongoDB instance is the default; override it with MONGODB_URI in backend/.env.
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/HKD_ERP_DB';

mongoose.set('strictQuery', true);

/** Connect once; safe to call again (e.g. from tests). */
async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  await mongoose.connect(MONGODB_URI, {
    // Fail fast with a readable error when mongod is not running.
    serverSelectionTimeoutMS: 8000,
  });

  console.log(`MongoDB connected: ${mongoose.connection.name}`);
  return mongoose.connection;
}

/** Close the connection (used on shutdown). */
async function disconnectDB() {
  await mongoose.connection.close();
}

module.exports = { connectDB, disconnectDB, mongoose };
