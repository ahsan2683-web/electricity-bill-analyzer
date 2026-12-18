import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getSessionUser,
  isDemoRoleSwitchEnabled,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSession,
} from '@/lib/auth';
import { upsertUser } from '@/lib/storage';

const schema = z.object({
  role: z.enum(['user', 'admin']),
});

export async function POST(req) {
  if (!isDemoRoleSwitchEnabled()) {
    return NextResponse.json(
      { error: 'Demo role switching is disabled in this environment.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Role must be "user" or "admin"' }, { status: 400 });
    }

    const current = await getSessionUser();
    const targetRole = parsed.data.role;
    const email =
      current?.provider === 'demo' && current?.email
        ? current.email
        : targetRole === 'admin'
        ? 'demo-admin@voltlens.local'
        : 'demo-user@voltlens.local';
    const name =
      current?.provider === 'demo' && current?.name
        ? current.name
        : targetRole === 'admin'
        ? 'VoltLens Dev Admin'
        : 'VoltLens Dev User';

    const { user } = await upsertUser({
      email,
      name,
      role: targetRole,
      provider: 'demo',
      forceRole: true,
    });

    const sessionPayload = {
      userId: user._id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatar: user.avatar || '',
      provider: 'demo',
    };

    const token = signSession(sessionPayload);
    const res = NextResponse.json({ ok: true, user: sessionPayload });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to switch demo role' },
      { status: 500 }
    );
  }
}
