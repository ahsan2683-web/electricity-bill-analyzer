'use client';

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApp } from '@/components/AppProvider';

export default function Navbar({ storageStatus = null, onOpenDrawer = null }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authLoading,
    googleConfigured,
    demoRoleSwitchEnabled,
    settings,
    toggleTheme,
    switchDemoRole,
    logout,
  } = useApp();

  const [roleBusy, setRoleBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState('');

  async function handleRoleSwitch(targetRole) {
    setAuthNotice('');
    setRoleBusy(true);
    try {
      await switchDemoRole(targetRole);
      router.push(targetRole === 'admin' ? '/admin' : '/');
    } catch (err) {
      setAuthNotice(err?.message || 'Role switch unavailable');
    } finally {
      setRoleBusy(false);
    }
  }

  async function handleSignOut() {
    await logout();
    if (pathname !== '/') {
      router.push('/');
    }
  }

  function handleGoogleMissingClick() {
    setAuthNotice(
      'Google OAuth set karne ke liye .env.local mein GOOGLE_CLIENT_ID aur GOOGLE_CLIENT_SECRET add karein.'
    );
  }

  const navLinkClass = (href) =>
    `rounded-lg px-3 py-1.5 text-xs font-medium transition ${
      pathname === href
        ? 'bg-blue-600 text-white shadow-xs'
        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-base font-black text-white shadow-xs">
              V
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  VoltLens
                </span>
                {storageStatus && (
                  <span
                    className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-block ${
                      storageStatus.connected
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {storageStatus.connected ? 'MongoDB' : 'Local Fallback'}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                AI Meter &amp; Tariff Intelligence
              </p>
            </div>
          </Link>
        </div>

        {/* Navigation Links (authenticated only; Admin strictly for role === 'admin') */}
        {!authLoading && user && (
          <nav className="flex items-center gap-1">
            <Link href="/" className={navLinkClass('/')}>
              Dashboard
            </Link>
            <Link href="/settings" className={navLinkClass('/settings')}>
              Settings
            </Link>
            {user.role === 'admin' && (
              <Link href="/admin" className={navLinkClass('/admin')}>
                Admin
              </Link>
            )}
            {onOpenDrawer && (
              <button
                type="button"
                onClick={onOpenDrawer}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                title="Quick Settings Drawer"
              >
                Quick Drawer
              </button>
            )}
          </nav>
        )}

        {/* Right Controls: Theme + Auth/Role */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            title="Toggle Light / Dark theme"
          >
            {settings.theme === 'dark' ? 'Light' : 'Dark'}
          </button>

          {!authLoading && user ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-900">
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name}
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                    {(user.name || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="max-w-[110px] truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                  {user.name}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    user.role === 'admin'
                      ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  }`}
                >
                  {user.role}
                </span>
              </div>

              {demoRoleSwitchEnabled && (
                <button
                  type="button"
                  disabled={roleBusy}
                  onClick={() => handleRoleSwitch(user.role === 'admin' ? 'user' : 'admin')}
                  className="rounded-lg border border-purple-300 bg-purple-50 px-2.5 py-1.5 text-[11px] font-semibold text-purple-800 transition hover:bg-purple-100 disabled:opacity-50 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200"
                >
                  {roleBusy
                    ? '...'
                    : user.role === 'admin'
                    ? 'Dev: Switch to User'
                    : 'Dev: Switch to Admin'}
                </button>
              )}

              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                Sign Out
              </button>
            </div>
          ) : !authLoading ? (
            <div className="flex flex-wrap items-center gap-2">
              {googleConfigured ? (
                <a
                  href="/api/auth/google"
                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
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
                  onClick={handleGoogleMissingClick}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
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

              {demoRoleSwitchEnabled && (
                <button
                  type="button"
                  disabled={roleBusy}
                  onClick={() => handleRoleSwitch('user')}
                  className="rounded-lg border border-purple-300 bg-purple-50 px-2.5 py-1.5 text-[11px] font-semibold text-purple-800 transition hover:bg-purple-100 disabled:opacity-50 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200"
                >
                  {roleBusy ? '...' : 'Dev Demo Login'}
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {authNotice && (
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
          {authNotice}
          <button
            type="button"
            onClick={() => setAuthNotice('')}
            className="ml-3 font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}
    </header>
  );
}
