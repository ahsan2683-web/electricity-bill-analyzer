import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { tryConnectDB } from '@/lib/db';
import User from '@/models/User';
import {
  getAuthOrigin,
  resolveRoleForEmail,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSession,
} from '@/lib/auth';

const schema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

function getLocalFile() {
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
  );
  const dir = isServerless
    ? path.join(os.tmpdir(), 'voltlens-data')
    : path.join(process.cwd(), '.data');
  return path.join(dir, 'local-db.json');
}

async function findFallbackUser(email) {
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ getLocalFile(), 'utf8');
    const parsed = JSON.parse(raw);
    const users = Array.isArray(parsed?.users) ? parsed.users : [];
    return users.find((u) => String(u.email || '').toLowerCase() === email) || null;
  } catch {
    return null;
  }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues?.[0]?.message || 'Please enter valid credentials' },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const db = await tryConnectDB();
    const user = db.connected
      ? await User.findOne({ email })
      : await findFallbackUser(email);

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    if (!user.passwordHash) {
      return NextResponse.json(
        {
          error:
            user.provider === 'google'
              ? 'This email uses Google Sign-In. Please click "Continue with Google".'
              : 'Invalid email or password.',
        },
        { status: 401 }
      );
    }

    const matches = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!matches) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    const role = resolveRoleForEmail(user.email, user.role);
    const userId = String(user._id);
    const origin = getAuthOrigin(req);

    const token = signSession({
      userId,
      email: user.email,
      name: user.name,
      role,
      avatar: user.avatar || '',
      provider: user.provider || 'credentials',
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: userId,
        userId,
        name: user.name,
        email: user.email,
        role,
        avatar: user.avatar || '',
        provider: user.provider || 'credentials',
        preferredLanguage: user.preferredLanguage || 'ur',
      },
    });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions(origin));
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Sign in failed. Please try again.' },
      { status: 500 }
    );
  }
}
