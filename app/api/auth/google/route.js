import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { isGoogleOAuthConfigured, OAUTH_STATE_COOKIE_NAME } from '@/lib/auth';

export async function GET(req) {
  const origin = new URL(req.url).origin;

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/?authError=google_not_configured', origin));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID.trim();
  const redirectUri = `${origin}/api/auth/google/callback`;
  const state = crypto.randomBytes(24).toString('hex');

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  });

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  const res = NextResponse.redirect(authUrl);
  res.cookies.set(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 10,
  });
  return res;
}
