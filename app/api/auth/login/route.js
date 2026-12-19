import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { tryConnectDB } from '@/lib/db';
import User from '@/models/User';
import {
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_ADMIN_PASSWORD_HASH,
  findLocalUserByEmail,
} from '@/lib/storage';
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
    let user = null;

    if (db.connected) {
      user = await User.findOne({ email });
      if (!user && email === DEFAULT_ADMIN_EMAIL) {
        user = await User.create({
          name: 'VoltLens Admin',
          email: DEFAULT_ADMIN_EMAIL,
          passwordHash: DEFAULT_ADMIN_PASSWORD_HASH,
          role: 'admin',
          provider: 'credentials',
          preferredLanguage: 'ur',
        });
      } else if (user && email === DEFAULT_ADMIN_EMAIL && !user.passwordHash) {
        user.passwordHash = DEFAULT_ADMIN_PASSWORD_HASH;
        user.role = 'admin';
        await user.save();
      }
    } else {
      user = await findLocalUserByEmail(email);
    }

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
