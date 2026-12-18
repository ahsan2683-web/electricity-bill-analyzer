import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  isAdminPasswordLoginConfigured,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSession,
} from '@/lib/auth';
import { upsertUser } from '@/lib/storage';

const schema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function safeEqualStrings(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req) {
  if (!isAdminPasswordLoginConfigured()) {
    return NextResponse.json(
      { error: 'Admin email/password sign-in is not configured on this server.' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues?.[0]?.message || 'Invalid credentials' },
        { status: 400 }
      );
    }

    const expectedEmail = process.env.ADMIN_LOGIN_EMAIL.trim()
      .replace(/^["']|["']$/g, '')
      .toLowerCase();
    const expectedHash = process.env.ADMIN_LOGIN_PASSWORD_HASH.trim().replace(
      /^["']|["']$/g,
      ''
    );

    if (!BCRYPT_HASH_PATTERN.test(expectedHash)) {
      return NextResponse.json(
        { error: 'Server ADMIN_LOGIN_PASSWORD_HASH must be a valid bcrypt hash.' },
        { status: 500 }
      );
    }

    const submittedEmail = parsed.data.email.trim().toLowerCase();
    const emailMatches = safeEqualStrings(submittedEmail, expectedEmail);
    const passwordMatches = await bcrypt.compare(parsed.data.password, expectedHash);

    if (!emailMatches || !passwordMatches) {
      return NextResponse.json({ error: 'Invalid admin credentials' }, { status: 401 });
    }

    const { user } = await upsertUser({
      email: expectedEmail,
      name: 'VoltLens Admin',
      role: 'admin',
      provider: 'credentials',
      forceRole: true,
    });

    const sessionPayload = {
      userId: user._id,
      email: user.email,
      name: user.name,
      role: 'admin',
      avatar: user.avatar || '',
      provider: 'credentials',
    };

    const token = signSession(sessionPayload);
    const res = NextResponse.json({ ok: true, user: sessionPayload });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Admin sign-in failed' },
      { status: 500 }
    );
  }
}
