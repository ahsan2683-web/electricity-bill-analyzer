'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApp } from '@/components/AppProvider';

export default function SignInScreen({ authBanner = '', onDismissBanner = null }) {
  const router = useRouter();
  const {
    googleConfigured,
    adminPasswordLoginConfigured,
    demoRoleSwitchEnabled,
    switchDemoRole,
    refreshSession,
  } = useApp();

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [devBusy, setDevBusy] = useState(false);

  async function handleEmailAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setNotice('');
    setAuthBusy(true);

    try {
      const endpoint = mode === 'signup' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'signup'
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setAuthError(
          data.error ||
            (mode === 'signup'
              ? 'Could not create account. Please check your details.'
              : 'Invalid email or password.')
        );
        return;
      }

      await refreshSession();
      router.push(data.user?.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setAuthError(err?.message || 'Network error. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  }

  function toggleMode() {
    setMode((prev) => (prev === 'signin' ? 'signup' : 'signin'));
    setAuthError('');
    setNotice('');
  }

  async function handleDevLogin(role) {
    setNotice('');
    setDevBusy(true);
    try {
      await switchDemoRole(role);
      router.push(role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setNotice(err?.message || 'Demo login failed');
    } finally {
      setDevBusy(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-5xl flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <div className="grid w-full gap-8 lg:grid-cols-12 lg:items-center">
        {/* Left: VoltLens Value Prop */}
        <div className="space-y-4 lg:col-span-7">
          <span className="inline-flex items-center gap-2 rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
            VoltLens • AI Meter &amp; Tariff Intelligence
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
            Smarter electricity bill tracking &amp; tariff spike alerts.
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Apne meters manage karein, Gemini vision ke zariye bijli ke bills strictly verify aur
            analyze karein, aur har mahine ke unit target aur slab spikes par nazar rakhein.
          </p>

          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Strict AI Verification
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Non-bill images automatically reject hoti hain, koi fake data nahi banta.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Spike &amp; Slab Alerts
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Previous vs current % comparison aur next-month estimate.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Role-Based Access
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Secure Google OAuth sign-in with separate User Dashboard &amp; Admin Console.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Clean Sign-In Card */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-lg font-black text-white shadow-xs">
                V
              </span>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {mode === 'signup' ? 'Create your VoltLens account' : 'Sign in to VoltLens'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'signup'
                    ? 'Email aur password se naya account banayein'
                    : 'Dashboard access karne ke liye sign in karein'}
                </p>
              </div>
            </div>

            {authBanner && (
              <div className="mt-4 flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <span>{authBanner}</span>
                {onDismissBanner && (
                  <button
                    type="button"
                    onClick={onDismissBanner}
                    className="shrink-0 font-semibold underline"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            )}

            {notice && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                {notice}
              </div>
            )}

            <div className="mt-6 space-y-3">
              {googleConfigured ? (
                <a
                  href="/api/auth/google"
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:hover:bg-slate-800"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.88 8.88 4.77 12 4.77z"
                    />
                  </svg>
                  Continue with Google
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setNotice(
                      'Google OAuth enable karne ke liye .env.local mein GOOGLE_CLIENT_ID aur GOOGLE_CLIENT_SECRET add karein aur server restart karein.'
                    )
                  }
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:hover:bg-slate-800"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.88 8.88 4.77 12 4.77z"
                    />
                  </svg>
                  Continue with Google
                </button>
              )}

              {/* OR Divider */}
              <div className="relative my-1 flex items-center py-1">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  OR
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              {/* Manual Email & Password Form */}
              <form onSubmit={handleEmailAuthSubmit} className="space-y-3">
                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      minLength={2}
                      autoComplete="name"
                      placeholder="Your name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-900/40"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-900/40"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'signup' ? 6 : 1}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Enter your password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-900/40"
                  />
                </div>

                {authError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                >
                  {authBusy
                    ? mode === 'signup'
                      ? 'Creating Account...'
                      : 'Signing In...'
                    : mode === 'signup'
                    ? 'Create Account'
                    : 'Sign In'}
                </button>

                <div className="text-center text-xs text-slate-600 dark:text-slate-400">
                  {mode === 'signin' ? (
                    <>
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={toggleMode}
                        className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Create Account / Sign Up
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={toggleMode}
                        className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Sign In
                      </button>
                    </>
                  )}
                </div>
              </form>

              <div className="border-t border-slate-100 pt-2 text-center dark:border-slate-800">
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 underline-offset-4 transition hover:text-blue-600 hover:underline dark:text-slate-400 dark:hover:text-blue-400"
                >
                  {adminPasswordLoginConfigured
                    ? 'Admin Sign-In (Google or Email/Password) →'
                    : 'Admin Sign-In →'}
                </Link>
              </div>

              {demoRoleSwitchEnabled && (
                <div className="mt-4 rounded-xl border border-purple-200 bg-purple-50/70 p-3 dark:border-purple-900 dark:bg-purple-950/40">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-800 dark:text-purple-300">
                    Dev Testing Mode Enabled
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={devBusy}
                      onClick={() => handleDevLogin('user')}
                      className="rounded-lg border border-purple-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100 disabled:opacity-50 dark:border-purple-700 dark:bg-slate-900 dark:text-purple-200"
                    >
                      Demo User
                    </button>
                    <button
                      type="button"
                      disabled={devBusy}
                      onClick={() => handleDevLogin('admin')}
                      className="rounded-lg bg-purple-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
                    >
                      Demo Admin
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
