import crypto from 'crypto';
import { NextResponse } from 'next/server';
import {
  getAuthOrigin,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  signOAuthState,
} from '@/lib/auth';

export async function GET(req) {
  const origin = getAuthOrigin(req);

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/?authError=google_not_configured', origin));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID.trim().replace(/^["']|["']$/g, '');
  const redirectUri = `${origin}/api/auth/google/callback`;
  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    access_type: 'online',
    prompt: 'select_account',
  });

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  const signedStateCookie = signOAuthState({ state, codeVerifier });

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(OAUTH_STATE_COOKIE_NAME, signedStateCookie, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://') || process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 10,
  });
  return res;
}
