'use client';

/* eslint-disable @next/next/no-img-element */
import { useState } from 'react';
import { useApp } from '@/components/AppProvider';
import {
  COMPRESSION_PRESETS,
  DISCO_OPTIONS,
  exportBillsToCsv,
  exportDataToJson,
} from '@/lib/settings';

export default function SettingsPanel({ meters = null, bills = null, compact = false }) {
  const {
    user,
    googleConfigured,
    demoRoleSwitchEnabled,
    settings,
    updateSettings,
    switchDemoRole,
    logout,
  } = useApp();

  const [statusMsg, setStatusMsg] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [roleBusy, setRoleBusy] = useState(false);

  async function resolveExportData() {
    if (Array.isArray(meters) && Array.isArray(bills)) {
      return { meters, bills };
    }
    const [mRes, bRes] = await Promise.all([
      fetch('/api/meters', { cache: 'no-store' }),
      fetch('/api/bills', { cache: 'no-store' }),
    ]);
    const [mData, bData] = await Promise.all([mRes.json(), bRes.json()]);
    return {
      meters: Array.isArray(mData.meters) ? mData.meters : [],
      bills: Array.isArray(bData.bills) ? bData.bills : [],
    };
  }

  async function handleExport(format) {
    setExportBusy(true);
    setStatusMsg('');
    try {
      const data = await resolveExportData();
      if (format === 'csv') {
        exportBillsToCsv(data.bills, data.meters);
        setStatusMsg(`Exported ${data.bills.length} bill(s) as CSV.`);
      } else {
        exportDataToJson({ meters: data.meters, bills: data.bills, settings });
        setStatusMsg(
          `Exported ${data.meters.length} meter(s) and ${data.bills.length} bill(s) as JSON.`
        );
      }
    } catch (err) {
      setStatusMsg(err?.message || 'Export failed');
    } finally {
      setExportBusy(false);
    }
  }

  async function handleRoleSwitch(targetRole) {
    setRoleBusy(true);
    setStatusMsg('');
    try {
      await switchDemoRole(targetRole);
      setStatusMsg(`Switched dev session role to "${targetRole}".`);
    } catch (err) {
      setStatusMsg(err?.message || 'Role switch failed');
    } finally {
      setRoleBusy(false);
    }
  }

  function handleDiscoChange(code) {
    const match = DISCO_OPTIONS.find((d) => d.code === code);
    updateSettings({
      disco: code,
      city: match ? match.city : settings.city,
    });
  }

  const cardClass =
    'rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900';

  return (
    <div className={compact ? 'space-y-4' : 'grid gap-6 md:grid-cols-2'}>
      {/* 1. Profile & Role Info */}
      <section className={cardClass}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Profile &amp; Role
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Google OAuth session, User ID, aur role-based access info.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
              user?.role === 'admin'
                ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                : user
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {user ? user.role : 'guest'}
          </span>
        </div>

        {user ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              {user.avatar ? (
                <img
                  src={user.avatar}
                  alt={user.name}
                  className="h-10 w-10 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                  {(user.name || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1 text-xs">
                <p className="truncate font-semibold text-slate-900 dark:text-white">
                  {user.name}
                </p>
                <p className="truncate text-slate-500 dark:text-slate-400">{user.email}</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                  ID: {user.userId} • Provider: {user.provider}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={logout}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-red-950/40"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              Aap abhi Guest mode mein hain. Apne account, userId aur role ke saath sign in karne ke
              liye Google se continue karein.
            </p>
            {googleConfigured ? (
              <a
                href="/api/auth/google"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Continue with Google
              </a>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setStatusMsg(
                    'Google OAuth enable karne ke liye .env.local mein GOOGLE_CLIENT_ID aur GOOGLE_CLIENT_SECRET set karein.'
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Continue with Google
              </button>
            )}
          </div>
        )}

        {demoRoleSwitchEnabled && (
          <div className="mt-4 rounded-xl border border-purple-200 bg-purple-50/70 p-3 dark:border-purple-900 dark:bg-purple-950/40">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-800 dark:text-purple-300">
              Dev / Testing Role Switch (Disabled in Production)
            </p>
            <p className="mt-1 text-xs text-purple-900/80 dark:text-purple-200/80">
              Local testing ke liye User ya Admin role switch karein.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={roleBusy}
                onClick={() => handleRoleSwitch('user')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  user?.role === 'user'
                    ? 'bg-purple-700 text-white'
                    : 'border border-purple-300 bg-white text-purple-800 hover:bg-purple-100 dark:border-purple-700 dark:bg-slate-900 dark:text-purple-200'
                }`}
              >
                Use &quot;user&quot; Role
              </button>
              <button
                type="button"
                disabled={roleBusy}
                onClick={() => handleRoleSwitch('admin')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  user?.role === 'admin'
                    ? 'bg-purple-700 text-white'
                    : 'border border-purple-300 bg-white text-purple-800 hover:bg-purple-100 dark:border-purple-700 dark:bg-slate-900 dark:text-purple-200'
                }`}
              >
                Use &quot;admin&quot; Role
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. AI Language & Image Compression Preset */}
      <section className={cardClass}>
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          AI &amp; Image Preferences
        </h2>
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          Default AI analysis language aur upload se pehle image compression preset.
        </p>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Default AI Analysis Language
            </label>
            <select
              value={settings.defaultLang}
              onChange={(e) => updateSettings({ defaultLang: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="ur">Roman Urdu (Default)</option>
              <option value="en">English</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Image Compression Preset
            </label>
            <div className="space-y-2">
              {Object.values(COMPRESSION_PRESETS).map((preset) => {
                const active = settings.compressionPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateSettings({ compressionPreset: preset.id })}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {preset.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. DISCO/City & Monthly Unit Target + Spike Alert % */}
      <section className={cardClass}>
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Tariff, DISCO &amp; Alerts
        </h2>
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          Default DISCO/City, monthly unit target, aur bill spike alert threshold.
        </p>

        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default DISCO
              </label>
              <select
                value={settings.disco}
                onChange={(e) => handleDiscoChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {DISCO_OPTIONS.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} ({d.city})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default City
              </label>
              <input
                type="text"
                value={settings.city}
                onChange={(e) => updateSettings({ city: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Monthly Unit Target (kWh)
              </label>
              <input
                type="number"
                min="50"
                max="5000"
                value={settings.monthlyUnitTarget}
                onChange={(e) =>
                  updateSettings({ monthlyUnitTarget: Number(e.target.value) || 200 })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Spike Alert Threshold (%)
              </label>
              <input
                type="number"
                min="5"
                max="300"
                value={settings.spikeAlertPercent}
                onChange={(e) =>
                  updateSettings({ spikeAlertPercent: Number(e.target.value) || 20 })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-400">
            Jab current bill pichle bill se <strong>+{settings.spikeAlertPercent}%</strong> ya zyada
            barhega, Dashboard par automatic <strong>Spike Alert</strong> highlight hoga.
          </p>
        </div>
      </section>

      {/* 4. Theme Toggle & CSV/JSON Export */}
      <section className={cardClass}>
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Appearance &amp; Data Export
        </h2>
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          Light/Dark theme switch karein ya apna bill data CSV/JSON mein export karein.
        </p>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Theme Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'light' })}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  settings.theme === 'light'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                Light Mode
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'dark' })}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  settings.theme === 'dark'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                Dark Mode
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Export Saved Records
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => handleExport('csv')}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {exportBusy ? 'Exporting...' : 'Export CSV'}
              </button>
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => handleExport('json')}
                className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                {exportBusy ? 'Exporting...' : 'Export JSON'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {statusMsg && (
        <div
          className={`${
            compact ? '' : 'md:col-span-2'
          } rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200`}
        >
          {statusMsg}
        </div>
      )}
    </div>
  );
}
