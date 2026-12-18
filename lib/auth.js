import crypto from 'crypto';
import { cookies } from 'next/headers';
const SECRET = process.env.AUTH_SECRET || 'dev-secret-change-in-prod';
export function signSession(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return data + '.' + sig;
}
export function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try { return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')); } catch { return null; }
}
export async function getSessionUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get('eba_session')?.value;
  return verifySession(token);
}
