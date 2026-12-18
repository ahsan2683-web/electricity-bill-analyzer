import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  resolveRoleForEmail,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSession,
} from '@/lib/auth';
import { upsertUser } from '@/lib/storage';

export async function GET(req) {
  const url = new URL(req.url);
  const origin = url.origin;

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/?authError=google_not_configured', origin));
  }

  const errorParam = url.searchParams.get('error');
  if (errorParam) {
    return NextResponse.redirect(
      new URL(`/?authError=${encodeURIComponent(errorParam)}`, origin)
    );
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL('/?authError=invalid_oauth_state', origin));
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson?.access_token) {
      return NextResponse.redirect(new URL('/?authError=google_token_failed', origin));
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await profileRes.json();

    if (!profileRes.ok || !profile?.email) {
      return NextResponse.redirect(new URL('/?authError=google_profile_failed', origin));
    }

    const role =
      profile.email_verified === false ? 'user' : resolveRoleForEmail(profile.email);
    const { user } = await upsertUser({
      email: profile.email,
      name: profile.name || profile.email.split('@')[0],
      googleId: String(profile.sub || ''),
      avatar: String(profile.picture || ''),
      role,
      provider: 'google',
    });

    const token = signSession({
      userId: user._id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatar: user.avatar || '',
      provider: 'google',
    });

    const redirectPath = user.role === 'admin' ? '/admin' : '/';
    const res = NextResponse.redirect(new URL(redirectPath, origin));
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, '', { path: '/', maxAge: 0 });
    return res;
  } catch {
    return NextResponse.redirect(new URL('/?authError=google_callback_error', origin));
  }
}
