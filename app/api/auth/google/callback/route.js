import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  getAuthOrigin,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  resolveRoleForEmail,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSession,
  verifyOAuthState,
} from '@/lib/auth';
import { upsertUser } from '@/lib/storage';

function safeStateEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function GET(req) {
  const url = new URL(req.url);
  const origin = getAuthOrigin(req);
  const redirectUri = `${origin}/api/auth/google/callback`;

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/?authError=google_not_configured', origin));
  }

  const errorParam = url.searchParams.get('error');
  if (errorParam) {
    console.error('[VoltLens Google OAuth] Provider returned error:', errorParam);
    return NextResponse.redirect(
      new URL(`/?authError=${encodeURIComponent(errorParam)}`, origin)
    );
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieStore = await cookies();
  const rawStateCookie = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const verifiedState = verifyOAuthState(rawStateCookie);

  if (!code || !state || !verifiedState || !safeStateEqual(state, verifiedState.state)) {
    console.error('[VoltLens Google OAuth] Invalid or missing OAuth state cookie', {
      hasCode: Boolean(code),
      hasStateParam: Boolean(state),
      hasStateCookie: Boolean(rawStateCookie),
      stateCookieValid: Boolean(verifiedState),
      origin,
    });
    return NextResponse.redirect(new URL('/?authError=invalid_oauth_state', origin));
  }

  try {
    const clientId = process.env.GOOGLE_CLIENT_ID.trim().replace(/^["']|["']$/g, '');
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET.trim().replace(/^["']|["']$/g, '');

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code_verifier: verifiedState.codeVerifier,
        grant_type: 'authorization_code',
      }),
    });

    const tokenText = await tokenRes.text();
    let tokenJson = {};
    try {
      tokenJson = JSON.parse(tokenText);
    } catch {
      tokenJson = {};
    }

    if (!tokenRes.ok || !tokenJson?.access_token) {
      const detail = tokenJson?.error || `http_${tokenRes.status}`;
      console.error('[VoltLens Google OAuth] Token exchange failed:', {
        status: tokenRes.status,
        error: tokenJson?.error,
        description: tokenJson?.error_description,
        redirectUri,
      });
      return NextResponse.redirect(
        new URL(
          `/?authError=google_token_failed&detail=${encodeURIComponent(detail)}`,
          origin
        )
      );
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await profileRes.json().catch(() => ({}));

    if (!profileRes.ok || !profile?.email) {
      console.error('[VoltLens Google OAuth] Userinfo fetch failed:', {
        status: profileRes.status,
        hasEmail: Boolean(profile?.email),
      });
      return NextResponse.redirect(new URL('/?authError=google_profile_failed', origin));
    }

    const normalizedEmail = String(profile.email).trim().toLowerCase();
    const role =
      profile.email_verified === false ? 'user' : resolveRoleForEmail(normalizedEmail);
    const displayName = profile.name || normalizedEmail.split('@')[0] || 'VoltLens User';

    let userRecord = null;
    try {
      const { user } = await upsertUser({
        email: normalizedEmail,
        name: displayName,
        googleId: String(profile.sub || ''),
        avatar: String(profile.picture || ''),
        role,
        provider: 'google',
      });
      userRecord = user;
    } catch (storageErr) {
      console.error(
        '[VoltLens Google OAuth] upsertUser failed, continuing with stateless session:',
        storageErr?.code || storageErr?.message || storageErr
      );
      const fallbackId = crypto
        .createHash('sha256')
        .update(String(profile.sub || normalizedEmail))
        .digest('hex')
        .slice(0, 24);
      userRecord = {
        _id: fallbackId,
        email: normalizedEmail,
        name: displayName,
        role,
        avatar: String(profile.picture || ''),
      };
    }

    const token = signSession({
      userId: userRecord._id,
      email: userRecord.email,
      name: userRecord.name,
      role: userRecord.role,
      avatar: userRecord.avatar || '',
      provider: 'google',
    });

    const redirectPath = userRecord.role === 'admin' ? '/admin' : '/';
    const res = NextResponse.redirect(new URL(redirectPath, origin));
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions(origin));
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: origin.startsWith('https://') || process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return res;
  } catch (err) {
    console.error('[VoltLens Google OAuth] Unexpected callback exception:', {
      name: err?.name,
      code: err?.code,
      message: err?.message || String(err),
      origin,
    });
    return NextResponse.redirect(new URL('/?authError=google_callback_error', origin));
  }
}
