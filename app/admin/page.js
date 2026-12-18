'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { useApp } from '@/components/AppProvider';

export default function AdminPage() {
  const {
    user,
    authLoading,
    googleConfigured,
    adminPasswordLoginConfigured,
    demoRoleSwitchEnabled,
    switchDemoRole,
    loginAdminWithPassword,
    refreshSession,
  } = useApp();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState('');

  const isAdmin = Boolean(user && user.role === 'admin');
  const isNormalUser = Boolean(user && user.role !== 'admin');

  const fetchOverview = useCallback(async () => {
    const res = await fetch('/api/admin/overview', { cache: 'no-store' });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, json };
  }, []);

  useEffect(() => {
    if (authLoading || !isAdmin) return;
    let cancelled = false;

    fetchOverview()
      .then(({ status, ok, json }) => {
        if (cancelled) return;
        if (!ok) {
          setData(null);
          setError(json.error || `Access denied (HTTP ${status})`);
        } else {
          setError('');
          setData(json);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.message || 'Failed to load admin overview');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, isAdmin, fetchOverview]);

  async function handleRefresh() {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const { status, ok, json } = await fetchOverview();
      if (!ok) {
        setData(null);
        setError(json.error || `Access denied (HTTP ${status})`);
      } else {
        setError('');
        setData(json);
      }
    } catch (err) {
      setError(err?.message || 'Failed to refresh');
    } finally {
      setLoading(false);
    }
  }

  async function handleRoleChange(userId, nextRole) {
    setUpdatingUserId(userId);
    try {
      const res = await fetch('/api/admin/overview', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role: nextRole }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Role update failed');
      await handleRefresh();
    } catch (err) {
      setError(err?.message || 'Could not update role');
    } finally {
      setUpdatingUserId('');
    }
  }

  async function handleDevAdmin() {
    try {
      await switchDemoRole('admin');
    } catch (err) {
      setError(err?.message || 'Dev role switch failed');
    }
  }

  async function handleAdminPasswordLogin(e) {
    e.preventDefault();
    setAdminLoginError('');
    setAdminLoginBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: adminEmail.trim(),
          password: adminPassword,
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (res.ok) {
        await refreshSession();
        setAdminEmail('');
        setAdminPassword('');
        return;
      }

      if (adminPasswordLoginConfigured) {
        await loginAdminWithPassword(adminEmail.trim(), adminPassword);
        setAdminEmail('');
        setAdminPassword('');
        return;
      }

      setAdminLoginError(json.error || 'Invalid email or password.');
    } catch (err) {
      setAdminLoginError(err?.message || 'Admin sign-in failed');
    } finally {
      setAdminLoginBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar storageStatus={isAdmin ? data?.storage || null : null} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {authLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Verifying VoltLens session...
          </div>
        ) : isNormalUser ? (
          /* Strict 403 Access Denied for signed-in normal users */
          <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs dark:border-rose-900/70 dark:bg-slate-900">
            <span className="inline-block rounded-full bg-rose-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-rose-700 dark:bg-rose-950 dark:text-rose-300">
              403 Access Denied
            </span>
            <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
              Admin Permission Required
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Aap ka account (<strong>{user.email}</strong>) standard{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-slate-800">
                user
              </code>{' '}
              role par hai. Admin Console sirf authorized administrators ke liye restricted hai.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/"
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Go to Dashboard
              </Link>
              <Link
                href="/settings"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                Account Settings
              </Link>
            </div>
          </div>
        ) : !user ? (
          /* Logged-out Admin Sign-In Screen */
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <span className="inline-block rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-purple-800 dark:bg-purple-950 dark:text-purple-300">
              Admin Sign-In
            </span>
            <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
              VoltLens Admin Console
            </h1>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Authorized admin Google account ya configured server admin credentials se sign in
              karein.
            </p>

            <div className="mt-5 space-y-3">
              {googleConfigured ? (
                <a
                  href="/api/auth/google"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700"
                >
                  Continue with Google (Admin)
                </a>
              ) : (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                  Google OAuth enable karne ke liye <code>.env.local</code> mein{' '}
                  <code>GOOGLE_CLIENT_ID</code> aur <code>GOOGLE_CLIENT_SECRET</code> set karein.
                </p>
              )}

              {/* OR Divider */}
              <div className="relative my-1 flex items-center py-1">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  OR
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              <form onSubmit={handleAdminPasswordLogin} className="space-y-3">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Admin Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="username"
                    placeholder="admin@example.com"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-900/40"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-password"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-900/40"
                  />
                </div>
                {adminLoginError && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300">
                    {adminLoginError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={adminLoginBusy}
                  className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-purple-600 dark:hover:bg-purple-700"
                >
                  {adminLoginBusy ? 'Signing In...' : 'Sign In as Admin'}
                </button>
              </form>

              {demoRoleSwitchEnabled && (
                <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={handleDevAdmin}
                    className="w-full rounded-lg border border-purple-300 bg-purple-50 px-3 py-2 text-xs font-semibold text-purple-800 hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-200"
                  >
                    Dev Only: Demo Admin Sign-In
                  </button>
                </div>
              )}

              <div className="pt-2 text-center">
                <Link
                  href="/"
                  className="text-xs font-medium text-slate-500 underline hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Back to Sign-In
                </Link>
              </div>
            </div>
          </div>
        ) : (
          /* Authenticated Admin Console */
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    VoltLens Admin Console
                  </h1>
                  <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                    Admin
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Tamam users, roles, saved bills, aur strict Gemini AI rejection logs yahan manage
                  karein.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={loading}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {loading ? 'Refreshing...' : 'Refresh'}
                </button>
                <Link
                  href="/"
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Open Dashboard
                </Link>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                {error}
              </div>
            )}

            {!data ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                Loading admin metrics...
              </div>
            ) : (
              <>
                {/* KPI Summary Cards */}
                <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Total Users
                    </p>
                    <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                      {data.summary.totalUsers}
                    </p>
                    <p className="mt-0.5 text-xs text-purple-600 dark:text-purple-400">
                      {data.summary.adminCount} Admin(s)
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Total Bills
                    </p>
                    <p className="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">
                      {data.summary.totalBills}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {data.summary.aiVerifiedBills} AI Verified • {data.summary.manualBills} Manual
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      AI Rejection Count
                    </p>
                    <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
                      {data.summary.aiRejectionCount}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Non-bill / invalid image blocks
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Tracked Volume
                    </p>
                    <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                      {Number(data.summary.totalUnits || 0).toLocaleString()}{' '}
                      <span className="text-xs font-normal text-slate-500">kWh</span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {data.summary.totalMeters} Meter(s) • Rs.{' '}
                      {Number(data.summary.totalAmount || 0).toLocaleString()}
                    </p>
                  </div>
                </section>

                {/* Users & Roles Table */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Users &amp; Roles ({data.users.length})
                  </h2>
                  <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                    Tamam registered users, unka auth provider, role, aur bills count.
                  </p>

                  {data.users.length === 0 ? (
                    <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-950">
                      Abhi koi user record nahi mila.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            <th className="pb-2.5 pr-4 font-semibold">User</th>
                            <th className="pb-2.5 pr-4 font-semibold">Provider</th>
                            <th className="pb-2.5 pr-4 font-semibold">Role</th>
                            <th className="pb-2.5 pr-4 font-semibold">Bills</th>
                            <th className="pb-2.5 font-semibold">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.users.map((u) => (
                            <tr key={u._id}>
                              <td className="py-3 pr-4">
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  {u.name}
                                </p>
                                <p className="text-slate-500 dark:text-slate-400">{u.email}</p>
                              </td>
                              <td className="py-3 pr-4 capitalize text-slate-600 dark:text-slate-300">
                                {u.provider || 'credentials'}
                              </td>
                              <td className="py-3 pr-4">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    u.role === 'admin'
                                      ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  }`}
                                >
                                  {u.role}
                                </span>
                              </td>
                              <td className="py-3 pr-4 font-medium text-slate-800 dark:text-slate-200">
                                {u.billCount ?? 0}
                              </td>
                              <td className="py-3">
                                <button
                                  type="button"
                                  disabled={updatingUserId === u._id}
                                  onClick={() =>
                                    handleRoleChange(u._id, u.role === 'admin' ? 'user' : 'admin')
                                  }
                                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  {updatingUserId === u._id
                                    ? 'Updating...'
                                    : u.role === 'admin'
                                    ? 'Set User'
                                    : 'Make Admin'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* All Saved Bills Table */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Saved Bills Overview ({data.summary.totalBills})
                  </h2>
                  <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                    Recent saved electricity bills across all meters.
                  </p>

                  {!Array.isArray(data.recentBills) || data.recentBills.length === 0 ? (
                    <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-950">
                      Abhi koi saved bill nahi hai.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            <th className="pb-2.5 pr-4 font-semibold">Meter</th>
                            <th className="pb-2.5 pr-4 font-semibold">Period</th>
                            <th className="pb-2.5 pr-4 font-semibold">Units</th>
                            <th className="pb-2.5 pr-4 font-semibold">Amount</th>
                            <th className="pb-2.5 pr-4 font-semibold">Source</th>
                            <th className="pb-2.5 font-semibold">Saved At</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.recentBills.map((b) => (
                            <tr key={b._id}>
                              <td className="py-2.5 pr-4">
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  {b.meterLabel}
                                </p>
                                {b.meterNumber && (
                                  <p className="text-[11px] text-slate-500">#{b.meterNumber}</p>
                                )}
                              </td>
                              <td className="py-2.5 pr-4 font-medium text-slate-700 dark:text-slate-300">
                                {b.billingPeriod}
                              </td>
                              <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-white">
                                {Number(b.unitsConsumed || 0).toLocaleString()} kWh
                              </td>
                              <td className="py-2.5 pr-4 font-semibold text-blue-600 dark:text-blue-400">
                                Rs. {Number(b.totalAmount || 0).toLocaleString()}
                              </td>
                              <td className="py-2.5 pr-4">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    b.aiVerified && b.source === 'gemini'
                                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                                      : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {b.aiVerified && b.source === 'gemini' ? 'AI Analyzed' : 'Manual'}
                                </span>
                              </td>
                              <td className="py-2.5 text-slate-500 dark:text-slate-400">
                                {b.createdAt ? new Date(b.createdAt).toLocaleString() : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Recent AI Rejections Log */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Recent AI Rejections ({data.summary.aiRejectionCount})
                  </h2>
                  <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                    Non-bill images ya Gemini vision failures jo strict validation ne block kiye.
                  </p>

                  {data.recentRejections.length === 0 ? (
                    <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-950">
                      Abhi tak koi AI rejection log nahi hui.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.recentRejections.map((rej) => (
                        <div
                          key={rej._id}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-rose-200/80 bg-rose-50/50 p-3 text-xs dark:border-rose-900/60 dark:bg-rose-950/30"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-rose-900 dark:text-rose-200">
                              {rej.reason}
                            </p>
                            <p className="mt-0.5 text-[11px] text-rose-700/80 dark:text-rose-300/70">
                              Model: {rej.modelVersion || 'N/A'} • HTTP: {rej.httpStatus ?? 'N/A'}
                            </p>
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {rej.createdAt ? new Date(rej.createdAt).toLocaleString() : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
