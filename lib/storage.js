import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import { tryConnectDB } from '@/lib/db';
import Meter from '@/models/Meter';
import Bill from '@/models/Bill';

const DATA_DIR = path.join(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'local-db.json');

function generateId() {
  return crypto.randomBytes(12).toString('hex');
}

function toStorageStatus(dbResult) {
  return {
    mode: dbResult.mode,
    connected: dbResult.connected,
    reason: dbResult.reason || '',
  };
}

async function readLocalStore() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      meters: Array.isArray(parsed?.meters) ? parsed.meters : [],
      bills: Array.isArray(parsed?.bills) ? parsed.bills : [],
    };
  } catch {
    return { meters: [], bills: [] };
  }
}

async function writeLocalStore(store) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const serialized = JSON.stringify(store, null, 2);
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tmpFile, serialized, 'utf8');
    await fs.rename(tmpFile, DATA_FILE);
  } catch {
    await fs.unlink(tmpFile).catch(() => {});
    await fs.writeFile(DATA_FILE, serialized, 'utf8');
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

export async function createMeter({ label, meterNumber, city, monthlyTargetUnits }) {
  const db = await tryConnectDB();
  const payload = {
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
    userId: null,
    ...payload,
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

  const db = await tryConnectDB();
  if (db.connected) {
    const created = await Bill.create({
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
    userId: null,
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
