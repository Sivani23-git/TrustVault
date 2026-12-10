const mongoose = require('mongoose');
const { env } = require('./env');

let gridFSBucket = null;
let listenersAttached = false;

const READY_STATE_MAP = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

function sanitizeDbErrorMessage(message) {
  return String(message || 'Database error').replace(/\/\/[^@\s]+@/g, '//***:***@');
}

/**
 * Connects to MongoDB via Mongoose and initializes the private GridFS bucket.
 * @param {string} uri - MongoDB connection URI.
 * @returns {Promise<typeof mongoose>}
 */
async function connectDB(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI is required to establish a database connection.');
  }

  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('error', (err) => {
      if (env.NODE_ENV !== 'test') {
        console.error('[TrustVault] MongoDB connection error:', sanitizeDbErrorMessage(err.message));
      }
    });
    mongoose.connection.on('disconnected', () => {
      if (env.NODE_ENV !== 'test') {
        console.warn('[TrustVault] MongoDB connection disconnected.');
      }
    });
  }

  const connection = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  gridFSBucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: env.GRIDFS_BUCKET_NAME,
  });

  return connection;
}

/**
 * Returns the initialized GridFSBucket instance for private document storage.
 */
function getGridFSBucket() {
  if (!gridFSBucket) {
    throw new Error('GridFSBucket is not initialized. Ensure connectDB() has completed.');
  }
  return gridFSBucket;
}

/**
 * Returns the current Mongoose connection status string.
 */
function getConnectionStatus() {
  return READY_STATE_MAP[mongoose.connection.readyState] || 'unknown';
}

/**
 * Gracefully closes the Mongoose connection.
 */
async function disconnectDB() {
  gridFSBucket = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = {
  connectDB,
  disconnectDB,
  getConnectionStatus,
  getGridFSBucket,
};
