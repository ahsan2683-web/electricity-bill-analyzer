import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { tryConnectDB } from '@/lib/db';
import { DEFAULT_ADMIN_EMAIL } from '@/lib/storage';
import User from '@/models/User';
import {
  getAuthOrigin,
  resolveRoleForEmail,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSession,
} from '@/lib/auth';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  preferredLanguage: z.enum(['ur', 'en']).optional(),
});

function getLocalFile() {
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
  );
  const dir = isServerless
    ? path.join(os.tmpdir(), 'voltlens-data')
    : path.join(process.cwd(), '.data');
  return { dir, file: path.join(dir, 'local-db.json') };
}

async function readFallbackStore() {
  const { file } = getLocalFile();
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ file, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      meters: Array.isArray(parsed?.meters) ? parsed.meters : [],
      bills: Array.isArray(parsed?.bills) ? parsed.bills : [],
      users: Array.isArray(parsed?.users) ? parsed.users : [],
      aiRejections: Array.isArray(parsed?.aiRejections) ? parsed.aiRejections : [],
    };
  } catch {
    return { meters: [], bills: [], users: [], aiRejections: [] };
  }
}

async function writeFallbackStore(store) {
  const { dir, file } = getLocalFile();
  await fs.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  await fs.writeFile(/*turbopackIgnore: true*/ file, JSON.stringify(store, null, 2), 'utf8');
}

export async function POST(req) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues?.[0]?.message || 'Invalid registration details' },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const name = parsed.data.name;
    const preferredLanguage = parsed.data.preferredLanguage || 'ur';
    const role = resolveRoleForEmail(email);
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    const db = await tryConnectDB();
    let userRecord;

    if (db.connected) {
      const exists = await User.findOne({ email });
      if (exists) {
        return NextResponse.json(
          { error: 'An account with this email already exists. Please sign in instead.' },
          { status: 409 }
        );
      }

      const created = await User.create({
        name,
        email,
        passwordHash,
        role,
        provider: 'credentials',
        preferredLanguage,
      });

      userRecord = {
        userId: String(created._id),
        name: created.name,
        email: created.email,
        role: created.role === 'admin' ? 'admin' : 'user',
        avatar: created.avatar || '',
        provider: 'credentials',
        preferredLanguage: created.preferredLanguage,
      };
    } else {
      const store = await readFallbackStore();
      const exists =
        email === DEFAULT_ADMIN_EMAIL ||
        store.users.find((u) => String(u.email || '').toLowerCase() === email);
      if (exists) {
        return NextResponse.json(
          { error: 'An account with this email already exists. Please sign in instead.' },
          { status: 409 }
        );
      }

      const newId = crypto.randomBytes(12).toString('hex');
      const created = {
        _id: newId,
        name,
        email,
        passwordHash,
        googleId: '',
        avatar: '',
        role,
        provider: 'credentials',
        preferredLanguage,
        createdAt: new Date().toISOString(),
      };
      store.users.unshift(created);
      await writeFallbackStore(store);

      userRecord = {
        userId: newId,
        name: created.name,
        email: created.email,
        role: created.role,
        avatar: '',
        provider: 'credentials',
        preferredLanguage: created.preferredLanguage,
      };
    }

    const origin = getAuthOrigin(req);
    const token = signSession({
      userId: userRecord.userId,
      email: userRecord.email,
      name: userRecord.name,
      role: userRecord.role,
      avatar: userRecord.avatar,
      provider: 'credentials',
    });

    const res = NextResponse.json(
      {
        ok: true,
        user: {
          id: userRecord.userId,
          userId: userRecord.userId,
          name: userRecord.name,
          email: userRecord.email,
          role: userRecord.role,
          avatar: userRecord.avatar,
          provider: 'credentials',
          preferredLanguage: userRecord.preferredLanguage,
        },
      },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions(origin));
    return res;
  } catch (err) {
    if (err?.code === 11000) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in instead.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: err?.message || 'Registration failed. Please try again.' },
      { status: 500 }
    );
  }
}
