import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import { tryConnectDB } from '@/lib/db';
import Meter from '@/models/Meter';
import Bill from '@/models/Bill';
import User from '@/models/User';
import AuditEvent from '@/models/AuditEvent';

const IS_SERVERLESS_RO = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);
const PRIMARY_DATA_DIR = IS_SERVERLESS_RO
  ? path.join(os.tmpdir(), 'voltlens-data')
  : path.join(process.cwd(), '.data');
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), 'voltlens-data');

export const DEFAULT_ADMIN_EMAIL = 'ahsanprince2683@gmail.com';
export const DEFAULT_ADMIN_PASSWORD_HASH =
  '$2b$10$qD4aOGDSxS8aWRq3ZslJY.a6wSGpgRbxCbAFOdkXWMAewCqHeau8m';

function buildDefaultAdminRecord() {
  return {
    _id: '000000000000000000000001',
    name: 'VoltLens Admin',
    email: DEFAULT_ADMIN_EMAIL,
    passwordHash: DEFAULT_ADMIN_PASSWORD_HASH,
    googleId: '',
    avatar: '',
    role: 'admin',
    provider: 'credentials',
    preferredLanguage: 'ur',
    createdAt: new Date(0).toISOString(),
  };
}

function ensureDefaultAdminInUsers(users) {
  const list = Array.isArray(users) ? [...users] : [];
  const idx = list.findIndex(
    (u) => String(u?.email || '').trim().toLowerCase() === DEFAULT_ADMIN_EMAIL
  );
  if (idx === -1) {
    list.push(buildDefaultAdminRecord());
  } else {
    const existing = list[idx];
    list[idx] = {
      ...existing,
      role: 'admin',
      passwordHash: existing.passwordHash || DEFAULT_ADMIN_PASSWORD_HASH,
    };
  }
  return list;
}

function getMemoryStore() {
  if (!globalThis.__voltlensMemoryStore) {
    globalThis.__voltlensMemoryStore = {
      meters: [],
      bills: [],
      users: ensureDefaultAdminInUsers([]),
      aiRejections: [],
    };
  }
  return globalThis.__voltlensMemoryStore;
}

function cloneStore(store) {
  return {
    meters: Array.isArray(store?.meters) ? [...store.meters] : [],
    bills: Array.isArray(store?.bills) ? [...store.bills] : [],
    users: ensureDefaultAdminInUsers(store?.users),
    aiRejections: Array.isArray(store?.aiRejections) ? [...store.aiRejections] : [],
  };
}

function generateId() {
  return crypto.randomBytes(12).toString('hex');
}

function toStorageStatus(dbResult) {
  return {
    mode: dbResult.connected ? 'mongodb' : IS_SERVERLESS_RO ? 'ephemeral-tmp' : 'local-file',
    connected: dbResult.connected,
    reason: dbResult.reason || '',
  };
}

async function readLocalStore() {
  const candidates =
    PRIMARY_DATA_DIR === FALLBACK_DATA_DIR
      ? [PRIMARY_DATA_DIR]
      : [PRIMARY_DATA_DIR, FALLBACK_DATA_DIR];

  for (const dir of candidates) {
    try {
      const raw = await fs.readFile(path.join(dir, 'local-db.json'), 'utf8');
      const parsed = JSON.parse(raw);
      const normalized = cloneStore(parsed);
      globalThis.__voltlensMemoryStore = normalized;
      return cloneStore(normalized);
    } catch {
      // try next location or fall back to in-memory store
    }
  }
  return cloneStore(getMemoryStore());
}

async function writeToDir(dir, serialized) {
  await fs.mkdir(dir, { recursive: true });
  const dataFile = path.join(dir, 'local-db.json');
  const tmpFile = `${dataFile}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tmpFile, serialized, 'utf8');
    await fs.rename(tmpFile, dataFile);
  } catch {
    await fs.unlink(tmpFile).catch(() => {});
    await fs.writeFile(dataFile, serialized, 'utf8');
  }
}

async function writeLocalStore(store) {
  const normalized = cloneStore(store);
  globalThis.__voltlensMemoryStore = normalized;
  const serialized = JSON.stringify(normalized, null, 2);

  try {
    await writeToDir(PRIMARY_DATA_DIR, serialized);
    return;
  } catch (primaryErr) {
    if (PRIMARY_DATA_DIR !== FALLBACK_DATA_DIR) {
      try {
        await writeToDir(FALLBACK_DATA_DIR, serialized);
        return;
      } catch (fallbackErr) {
        console.error(
          '[VoltLens Storage] Local file write failed, keeping in-memory store:',
          fallbackErr?.message || primaryErr?.message
        );
        return;
      }
    }
    console.error(
      '[VoltLens Storage] Temp file write failed, keeping in-memory store:',
      primaryErr?.message
    );
  }
}

function attachMeterToBill(bill, meters) {
  const meter = meters.find((m) => m._id === bill.meterId);
  if (!meter) return bill;
  return {
    ...bill,
    meterId: {
      _id: meter._id,
      label: meter.label,
      meterNumber: meter.meterNumber,
      city: meter.city,
      monthlyTargetUnits: meter.monthlyTargetUnits,
    },
  };
}

export async function listMeters({ forceRetry = false } = {}) {
  const db = await tryConnectDB({ forceRetry });
  if (db.connected) {
    const meters = await Meter.find({}).sort({ createdAt: -1 }).lean();
    return { meters, storage: toStorageStatus(db) };
  }

  const store = await readLocalStore();
  const meters = [...store.meters].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return { meters, storage: toStorageStatus(db) };
}

export async function createMeter({
  label,
  meterNumber,
  city,
  monthlyTargetUnits,
  userId = null,
}) {
  const db = await tryConnectDB();
  const validObjectId =
    userId && mongoose.Types.ObjectId.isValid(userId) ? userId : null;
  const payload = {
    userId: validObjectId,
    label,
    meterNumber,
    city: city || 'Lahore',
    monthlyTargetUnits: monthlyTargetUnits || 200,
  };

  if (db.connected) {
    const meter = await Meter.create(payload);
    return { meter, storage: toStorageStatus(db) };
  }

  const store = await readLocalStore();
  const meter = {
    _id: generateId(),
    userId: userId ? String(userId) : null,
    label: payload.label,
    meterNumber: payload.meterNumber,
    city: payload.city,
    monthlyTargetUnits: payload.monthlyTargetUnits,
    createdAt: new Date().toISOString(),
  };
  store.meters.unshift(meter);
  await writeLocalStore(store);
  return { meter, storage: toStorageStatus(db) };
}

export async function deleteMeter(id) {
  const db = await tryConnectDB();
  if (db.connected) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return { deleted: false, invalidId: true, storage: toStorageStatus(db) };
    }
    const deleted = await Meter.findByIdAndDelete(id);
    return { deleted: Boolean(deleted), invalidId: false, storage: toStorageStatus(db) };
  }

  const store = await readLocalStore();
  const prevLen = store.meters.length;
  store.meters = store.meters.filter((m) => m._id !== id);
  if (store.meters.length === prevLen) {
    return { deleted: false, invalidId: false, storage: toStorageStatus(db) };
  }
  await writeLocalStore(store);
  return { deleted: true, invalidId: false, storage: toStorageStatus(db) };
}

export async function getMeterById(id) {
  const db = await tryConnectDB();
  if (db.connected) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return { meter: null, invalidId: true, storage: toStorageStatus(db) };
    }
    const meter = await Meter.findById(id).lean();
    return { meter, invalidId: false, storage: toStorageStatus(db) };
  }

  const store = await readLocalStore();
  const meter = store.meters.find((m) => m._id === id) || null;
  return { meter, invalidId: false, storage: toStorageStatus(db) };
}

export async function listBills({ forceRetry = false } = {}) {
  const db = await tryConnectDB({ forceRetry });
  if (db.connected) {
    const bills = await Bill.find({})
      .populate('meterId', 'label meterNumber city monthlyTargetUnits')
      .sort({ createdAt: -1 })
      .lean();
    return { bills, storage: toStorageStatus(db) };
  }

  const store = await readLocalStore();
  const bills = [...store.bills]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((b) => attachMeterToBill(b, store.meters));
  return { bills, storage: toStorageStatus(db) };
}

export async function createBill({
  meterId,
  userId = null,
  unitsConsumed,
  billingPeriod,
  totalAmount,
  slabAlert,
  adviceList,
  modelVersion,
  aiVerified = false,
  source = 'manual',
}) {
  const verified = aiVerified === true && source === 'gemini';
  const normalizedSource = verified ? 'gemini' : 'manual';
  const validUserObjectId =
    userId && mongoose.Types.ObjectId.isValid(userId) ? userId : null;

  const db = await tryConnectDB();
  if (db.connected) {
    const created = await Bill.create({
      userId: validUserObjectId,
      meterId,
      unitsConsumed,
      billingPeriod,
      totalAmount,
      slabAlert,
      adviceList,
      modelVersion,
      aiVerified: verified,
      source: normalizedSource,
    });
    const bill = await Bill.findById(created._id)
      .populate('meterId', 'label meterNumber city monthlyTargetUnits')
      .lean();
    return { bill, storage: toStorageStatus(db) };
  }

  const store = await readLocalStore();
  const rawBill = {
    _id: generateId(),
    userId: userId ? String(userId) : null,
    meterId: String(meterId),
    imageUrl: '',
    unitsConsumed,
    billingPeriod,
    totalAmount,
    slabAlert: slabAlert || '',
    adviceList: Array.isArray(adviceList) ? adviceList : [],
    modelVersion: modelVersion || 'manual',
    aiVerified: verified,
    source: normalizedSource,
    userFeedback: null,
    createdAt: new Date().toISOString(),
  };
  store.bills.unshift(rawBill);
  await writeLocalStore(store);
  return {
    bill: attachMeterToBill(rawBill, store.meters),
    storage: toStorageStatus(db),
  };
}

export async function deleteBill(id) {
  const db = await tryConnectDB();
  if (db.connected) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return { deleted: false, invalidId: true, storage: toStorageStatus(db) };
    }
    const deleted = await Bill.findByIdAndDelete(id);
    return { deleted: Boolean(deleted), invalidId: false, storage: toStorageStatus(db) };
  }

  const store = await readLocalStore();
  const prevLen = store.bills.length;
  store.bills = store.bills.filter((b) => b._id !== id);
  if (store.bills.length === prevLen) {
    return { deleted: false, invalidId: false, storage: toStorageStatus(db) };
  }
  await writeLocalStore(store);
  return { deleted: true, invalidId: false, storage: toStorageStatus(db) };
}

export async function getStats({ forceRetry = false } = {}) {
  const db = await tryConnectDB({ forceRetry });
  let bills = [];
  if (db.connected) {
    bills = await Bill.find({}).sort({ createdAt: 1 }).lean();
  } else {
    const store = await readLocalStore();
    bills = [...store.bills].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }
  const totalUnits = bills.reduce((s, b) => s + (Number(b.unitsConsumed) || 0), 0);
  const totalAmount = bills.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0);
  return {
    count: bills.length,
    totalUnits,
    totalAmount,
    bills,
    storage: toStorageStatus(db),
  };
}

export async function upsertUser({
  email,
  name,
  googleId = '',
  avatar = '',
  role = 'user',
  provider = 'google',
  forceRole = false,
}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const safeRole = role === 'admin' ? 'admin' : 'user';
  const db = await tryConnectDB();

  if (db.connected) {
    try {
      let user = await User.findOne({ email: normalizedEmail });
      if (user) {
        user.name = name || user.name;
        if (googleId) user.googleId = googleId;
        if (avatar) user.avatar = avatar;
        if (forceRole || safeRole === 'admin') {
          user.role = safeRole;
        }
        await user.save();
      } else {
        user = await User.create({
          name: name || normalizedEmail.split('@')[0] || 'VoltLens User',
          email: normalizedEmail,
          passwordHash: '',
          googleId,
          avatar,
          role: safeRole,
          provider,
        });
      }
      return {
        user: {
          _id: String(user._id),
          name: user.name,
          email: user.email,
          avatar: user.avatar || '',
          role: user.role === 'admin' ? 'admin' : 'user',
          provider: user.provider || provider,
          createdAt: user.createdAt,
        },
        storage: toStorageStatus(db),
      };
    } catch (err) {
      console.error(
        '[VoltLens Storage] MongoDB upsertUser failed, falling back to local store:',
        err?.message || err
      );
    }
  }

  const store = await readLocalStore();
  let user = store.users.find((u) => u.email === normalizedEmail);
  if (user) {
    user.name = name || user.name;
    if (googleId) user.googleId = googleId;
    if (avatar) user.avatar = avatar;
    if (forceRole || safeRole === 'admin') {
      user.role = safeRole;
    }
  } else {
    user = {
      _id: generateId(),
      name: name || normalizedEmail.split('@')[0] || 'VoltLens User',
      email: normalizedEmail,
      googleId,
      avatar,
      role: safeRole,
      provider,
      preferredLanguage: 'ur',
      createdAt: new Date().toISOString(),
    };
    store.users.unshift(user);
  }
  await writeLocalStore(store);
  return { user, storage: toStorageStatus(db) };
}

export async function updateUserRole(userId, role) {
  const safeRole = role === 'admin' ? 'admin' : 'user';
  const db = await tryConnectDB();

  if (db.connected) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return { user: null, invalidId: true, storage: toStorageStatus(db) };
    }
    const updated = await User.findByIdAndUpdate(
      userId,
      { role: safeRole },
      { new: true }
    ).lean();
    if (!updated) return { user: null, invalidId: false, storage: toStorageStatus(db) };
    return {
      user: {
        _id: String(updated._id),
        name: updated.name,
        email: updated.email,
        role: updated.role,
        provider: updated.provider || 'credentials',
        createdAt: updated.createdAt,
      },
      invalidId: false,
      storage: toStorageStatus(db),
    };
  }

  const store = await readLocalStore();
  const user = store.users.find((u) => u._id === userId);
  if (!user) return { user: null, invalidId: false, storage: toStorageStatus(db) };
  user.role = safeRole;
  await writeLocalStore(store);
  return { user, invalidId: false, storage: toStorageStatus(db) };
}

export async function recordAiRejection({
  userId = null,
  meterId = null,
  reason = '',
  modelVersion = '',
  httpStatus = null,
}) {
  const db = await tryConnectDB();
  const payload = {
    type: 'ai_rejection',
    userId: userId ? String(userId) : null,
    meterId: meterId ? String(meterId) : null,
    reason: String(reason || 'Rejected non-bill or invalid image'),
    modelVersion: String(modelVersion || ''),
    httpStatus: typeof httpStatus === 'number' ? httpStatus : null,
  };

  if (db.connected) {
    await AuditEvent.create(payload);
    return;
  }

  const store = await readLocalStore();
  store.aiRejections.unshift({
    _id: generateId(),
    ...payload,
    createdAt: new Date().toISOString(),
  });
  if (store.aiRejections.length > 200) {
    store.aiRejections = store.aiRejections.slice(0, 200);
  }
  await writeLocalStore(store);
}

export async function findLocalUserByEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  const store = await readLocalStore();
  return (
    store.users.find((u) => String(u?.email || '').trim().toLowerCase() === normalized) ||
    null
  );
}

export async function getAdminOverview() {
  const db = await tryConnectDB();
  let users = [];
  let bills = [];
  let meters = [];
  let aiRejectionCount = 0;
  let recentRejections = [];

  if (db.connected) {
    const [dbUsers, dbBills, dbMeters, rejectionCount, rejections] = await Promise.all([
      User.find({}, { passwordHash: 0 }).sort({ createdAt: -1 }).lean(),
      Bill.find({})
        .populate('meterId', 'label meterNumber city')
        .sort({ createdAt: -1 })
        .lean(),
      Meter.find({}).lean(),
      AuditEvent.countDocuments({ type: 'ai_rejection' }),
      AuditEvent.find({ type: 'ai_rejection' }).sort({ createdAt: -1 }).limit(20).lean(),
    ]);
    users = dbUsers.map((u) => ({
      _id: String(u._id),
      name: u.name,
      email: u.email,
      avatar: u.avatar || '',
      role: u.role === 'admin' ? 'admin' : 'user',
      provider: u.provider || 'credentials',
      createdAt: u.createdAt,
    }));
    bills = dbBills;
    meters = dbMeters;
    aiRejectionCount = rejectionCount;
    recentRejections = rejections.map((r) => ({
      _id: String(r._id),
      reason: r.reason,
      modelVersion: r.modelVersion,
      httpStatus: r.httpStatus,
      createdAt: r.createdAt,
    }));
  } else {
    const store = await readLocalStore();
    users = [...store.users].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    meters = store.meters;
    bills = [...store.bills]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((b) => attachMeterToBill(b, store.meters));
    aiRejectionCount = store.aiRejections.length;
    recentRejections = store.aiRejections.slice(0, 20);
  }

  const billCountByUser = new Map();
  let aiVerifiedBills = 0;
  let manualBills = 0;
  let totalUnits = 0;
  let totalAmount = 0;

  for (const b of bills) {
    totalUnits += Number(b.unitsConsumed) || 0;
    totalAmount += Number(b.totalAmount) || 0;
    if (b.aiVerified === true && b.source === 'gemini') {
      aiVerifiedBills += 1;
    } else {
      manualBills += 1;
    }
    if (b.userId) {
      const uid = String(b.userId);
      billCountByUser.set(uid, (billCountByUser.get(uid) || 0) + 1);
    }
  }

  const enrichedUsers = users.map((u) => ({
    ...u,
    billCount: billCountByUser.get(String(u._id)) || 0,
  }));

  const adminCount = enrichedUsers.filter((u) => u.role === 'admin').length;

  const recentBills = bills.slice(0, 30).map((b) => ({
    _id: String(b._id),
    meterLabel:
      typeof b.meterId === 'object' && b.meterId?.label ? b.meterId.label : 'Meter',
    meterNumber:
      typeof b.meterId === 'object' && b.meterId?.meterNumber ? b.meterId.meterNumber : '',
    billingPeriod: b.billingPeriod || '',
    unitsConsumed: Number(b.unitsConsumed) || 0,
    totalAmount: Number(b.totalAmount) || 0,
    aiVerified: b.aiVerified === true && b.source === 'gemini',
    source: b.aiVerified === true && b.source === 'gemini' ? 'gemini' : 'manual',
    createdAt: b.createdAt,
  }));

  return {
    summary: {
      totalUsers: enrichedUsers.length,
      adminCount,
      totalMeters: meters.length,
      totalBills: bills.length,
      aiVerifiedBills,
      manualBills,
      aiRejectionCount,
      totalUnits,
      totalAmount,
    },
    users: enrichedUsers,
    recentBills,
    recentRejections,
    storage: toStorageStatus(db),
  };
}

