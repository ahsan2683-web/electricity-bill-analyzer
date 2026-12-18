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
  } = useApp();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusCode, setStatusCode] = useState(200);
  const [updatingUserId, setUpdatingUserId] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState('');

  const fetchOverview = useCallback(async () => {
    const res = await fetch('/api/admin/overview', { cache: 'no-store' });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, json };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchOverview()
      .then(({ status, ok, json }) => {
        if (cancelled) return;
        setStatusCode(status);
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
  }, [fetchOverview, user?.role, user?.userId]);

  async function handleRefresh() {
    setLoading(true);
    try {
      const { status, ok, json } = await fetchOverview();
      setStatusCode(status);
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
      await handleRefresh();
    } catch (err) {
      setError(err?.message || 'Dev role switch failed');
    }
  }

  async function handleAdminPasswordLogin(e) {
    e.preventDefault();
    setAdminLoginError('');
    setAdminLoginBusy(true);
    try {
      await loginAdminWithPassword(adminEmail, adminPassword);
      setAdminEmail('');
      setAdminPassword('');
      await handleRefresh();
    } catch (err) {
      setAdminLoginError(err?.message || 'Admin sign-in failed');
    } finally {
      setAdminLoginBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar storageStatus={data?.storage || null} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                VoltLens Admin Console
              </h1>
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                RBAC Protected
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Users, roles, total bills, aur strict Gemini AI rejection metrics monitor karein.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {loading ? 'Loading...' : 'Refresh'}
            </button>
            <Link
              href="/"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              Dashboard
            </Link>
          </div>
        </div>

        {loading || authLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Checking admin access...
          </div>
        ) : !data ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 dark:border-amber-900 dark:bg-amber-950/40">
            <h2 className="text-lg font-bold text-amber-950 dark:text-amber-200">
              Admin Access Required (HTTP {statusCode})
            </h2>
            <p className="mt-1 text-sm text-amber-900/90 dark:text-amber-300">
              {error || 'Sirf admin role walay users is page ko access kar sakte hain.'}
            </p>
            <p className="mt-2 text-xs text-amber-800 dark:text-amber-400">
              Current session:{' '}
              <strong>{user ? `${user.email} (${user.role})` : 'Not signed in (Guest)'}</strong>
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {!user && googleConfigured && (
                <a
                  href="/api/auth/google"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Continue with Google
                </a>
              )}
              {demoRoleSwitchEnabled && (
                <button
                  type="button"
                  onClick={handleDevAdmin}
                  className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800"
                >
                  Dev Only: Switch to Admin Role
                </button>
              )}
              <Link
                href="/settings"
                className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
              >
                Open Settings
              </Link>
            </div>

            {adminPasswordLoginConfigured && (
              <form
                onSubmit={handleAdminPasswordLogin}
                className="mt-5 max-w-md space-y-3 rounded-xl border border-amber-300/80 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
              >
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Admin Email / Password Sign-In
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Server env credentials verify kar ke admin session start karein.
                  </p>
                </div>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="Admin Email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Admin Password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={adminLoginBusy}
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  {adminLoginBusy ? 'Verifying...' : 'Sign In as Admin'}
                </button>
                {adminLoginError && (
                  <p className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                    {adminLoginError}
                  </p>
                )}
              </form>
            )}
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
                Registered Google, Credentials, aur Dev users aur unke roles.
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
                            <p className="font-semibold text-slate-900 dark:text-white">{u.name}</p>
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
      </main>
    </div>
  );
}
