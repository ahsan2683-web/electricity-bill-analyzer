import mongoose from 'mongoose';

const RETRY_COOLDOWN_MS = 15000;

let cached = global.mongoose;
if (!cached) {
  cached = global.mongoose = {
    conn: null,
    promise: null,
    lastFailureAt: 0,
    lastError: '',
  };
}

export async function connectDB() {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI missing in .env.local');
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 2500,
        connectTimeoutMS: 2500,
      })
      .then((m) => {
        cached.lastFailureAt = 0;
        cached.lastError = '';
        return m;
      })
      .catch((err) => {
        cached.promise = null;
        cached.conn = null;
        cached.lastFailureAt = Date.now();
        cached.lastError = err?.message || 'Unable to connect to MongoDB';
        throw err;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

export async function tryConnectDB({ forceRetry = false } = {}) {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    return {
      connected: false,
      conn: null,
      mode: 'local-file',
      reason: 'MONGODB_URI is not configured in .env.local',
    };
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return {
      connected: true,
      conn: cached.conn,
      mode: 'mongodb',
      reason: '',
    };
  }

  if (
    !forceRetry &&
    cached.lastFailureAt &&
    Date.now() - cached.lastFailureAt < RETRY_COOLDOWN_MS
  ) {
    return {
      connected: false,
      conn: null,
      mode: 'local-file',
      reason: cached.lastError || 'MongoDB server is unreachable',
    };
  }

  try {
    const conn = await connectDB();
    return {
      connected: true,
      conn,
      mode: 'mongodb',
      reason: '',
    };
  } catch (err) {
    return {
      connected: false,
      conn: null,
      mode: 'local-file',
      reason: err?.message || 'MongoDB server is unreachable',
    };
  }
}

export default connectDB;

