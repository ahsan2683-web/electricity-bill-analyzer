import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import { signSession } from '@/lib/auth';
const schema = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(6), preferredLanguage: z.enum(['ur', 'en']).optional() });
export async function POST(req) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    await connectDB();
    const exists = await User.findOne({ email: parsed.data.email.toLowerCase() });
    if (exists) return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const user = await User.create({ name: parsed.data.name, email: parsed.data.email.toLowerCase(), passwordHash, preferredLanguage: parsed.data.preferredLanguage || 'ur' });
    const token = signSession({ userId: String(user._id), email: user.email, name: user.name });
    const res = NextResponse.json({ user: { id: user._id, name: user.name, email: user.email, preferredLanguage: user.preferredLanguage } }, { status: 201 });
    res.cookies.set('eba_session', token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7 });
    return res;
  } catch (err) { return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 }); }
}
