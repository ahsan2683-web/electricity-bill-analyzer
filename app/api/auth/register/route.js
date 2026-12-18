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
const schema = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(6), preferredLanguage: z.enum(['ur', 'en']).optional() });
export async function POST(req) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    await connectDB();
    const email = parsed.data.email.toLowerCase();
    const exists = await User.findOne({ email });
    if (exists) return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const role = resolveRoleForEmail(email);
    const user = await User.create({
      name: parsed.data.name,
      email,
      passwordHash,
      role,
      provider: 'credentials',
      preferredLanguage: parsed.data.preferredLanguage || 'ur',
    });
    const token = signSession({
      userId: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
      provider: 'credentials',
    });
    const res = NextResponse.json(
      {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          preferredLanguage: user.preferredLanguage,
        },
      },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (err) { return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 }); }
}
