import crypto from 'crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'voltlens_session';
export const LEGACY_SESSION_COOKIE_NAME = 'eba_session';
export const OAUTH_STATE_COOKIE_NAME = 'voltlens_oauth_state';

function getSecret() {
  return process.env.AUTH_SECRET?.trim() || 'dev-secret-change-in-prod';
}

export function isDemoRoleSwitchEnabled() {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.ENABLE_DEMO_ROLE_SWITCH?.trim().toLowerCase() === 'true'
  );
}

export function isGoogleOAuthConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function isAdminPasswordLoginConfigured() {
  const email = process.env.ADMIN_LOGIN_EMAIL?.trim();
  const hash = process.env.ADMIN_LOGIN_PASSWORD_HASH?.trim();
  return Boolean(email && hash);
}

export function resolveRoleForEmail(email, existingRole = 'user') {
  if (existingRole === 'admin') return 'admin';
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return 'user';
  const adminList = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().replace(/^["']|["']$/g, '').toLowerCase())
    .filter(Boolean);
  return adminList.includes(normalized) ? 'admin' : 'user';
}

export function signSession(payload) {
  const normalized = {
    userId: String(payload.userId),
    email: String(payload.email || '').toLowerCase(),
    name: String(payload.name || 'VoltLens User'),
    role: payload.role === 'admin' ? 'admin' : 'user',
    avatar: String(payload.avatar || ''),
    provider: payload.provider || 'credentials',
  };
  const data = Buffer.from(JSON.stringify(normalized)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  return data + '.' + sig;
}

export function verifySession(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.userId) return null;
    return {
      userId: String(parsed.userId),
      email: String(parsed.email || ''),
      name: String(parsed.name || 'VoltLens User'),
      role: parsed.role === 'admin' ? 'admin' : 'user',
      avatar: String(parsed.avatar || ''),
      provider: parsed.provider || 'credentials',
    };
  } catch {
    return null;
  }
}

export function getAuthOrigin(req) {
  const configured =
    process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || '';
  if (configured) {
    try {
      return new URL(configured.replace(/^["']|["']$/g, '')).origin;
    } catch {
      // fall through to proxy headers / req.url
    }
  }

  const forwardedHost = req.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim();
  const forwardedProto = req.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim();

  if (forwardedHost) {
    const proto =
      forwardedProto || (process.env.VERCEL ? 'https' : new URL(req.url).protocol.replace(':', ''));
    return `${proto}://${forwardedHost}`;
  }

  return new URL(req.url).origin;
}

export function signOAuthState(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyOAuthState(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.state || !parsed?.codeVerifier) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sessionCookieOptions(origin = '') {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://') || process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  };
}

export async function getSessionUser() {
  const cookieStore = await cookies();
  const token =
    cookieStore.get(SESSION_COOKIE_NAME)?.value ||
    cookieStore.get(LEGACY_SESSION_COOKIE_NAME)?.value;
  return verifySession(token);
}

