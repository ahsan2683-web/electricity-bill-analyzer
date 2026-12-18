import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import {
  resolveRoleForEmail,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSession,
} from '@/lib/auth';
const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
export async function POST(req) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid credentials' }, { status: 400 });
    await connectDB();
    const user = await User.findOne({ email: parsed.data.email.toLowerCase() });
    if (!user || !user.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: 'Email ya password galat hai' }, { status: 401 });
    }
    const role = resolveRoleForEmail(user.email, user.role);
    const token = signSession({
      userId: String(user._id),
      email: user.email,
      name: user.name,
      role,
      avatar: user.avatar || '',
      provider: user.provider || 'credentials',
    });
    const res = NextResponse.json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role,
        preferredLanguage: user.preferredLanguage,
      },
    });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (err) { return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 }); }
}
