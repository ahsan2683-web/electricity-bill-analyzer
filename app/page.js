'use client';

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import SettingsDrawer from '@/components/SettingsDrawer';
import SignInScreen from '@/components/SignInScreen';
import { useApp } from '@/components/AppProvider';
import {
  COMPRESSION_PRESETS,
  compressImageFile,
  exportBillsToCsv,
} from '@/lib/settings';

async function readJsonSafe(res) {
  const txt = await res.text();
  try {
    return JSON.parse(txt);
  } catch {
    return { error: txt || `Request failed (${res.status})` };
  }
}

function getCurrentPeriod() {
  return new Date().toISOString().slice(0, 7);
}

function getBillMeterId(bill) {
  return typeof bill.meterId === 'object' && bill.meterId ? bill.meterId._id : bill.meterId;
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sortBillsChronological(list) {
  return [...list].sort((a, b) => {
    const pA = String(a.billingPeriod || '');
    const pB = String(b.billingPeriod || '');
    if (pA !== pB) return pA.localeCompare(pB);
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });
}

export default function DashboardPage() {
  const { user, authLoading, settings, settingsDrawerOpen, setSettingsDrawerOpen } = useApp();

  const [meters, setMeters] = useState([]);
  const [bills, setBills] = useState([]);
  const [storageStatus, setStorageStatus] = useState(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState('');
  const [authBanner, setAuthBanner] = useState('');

  // Add Meter form state
  const [label, setLabel] = useState('');
  const [meterNumber, setMeterNumber] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [meterSubmitting, setMeterSubmitting] = useState(false);
  const [meterFeedback, setMeterFeedback] = useState({ type: '', text: '' });

  // Add / Analyze Bill form state
  const [selectedMeterId, setSelectedMeterId] = useState('');
  const [billingPeriod, setBillingPeriod] = useState('');
  const [unitsConsumed, setUnitsConsumed] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [langOverride, setLangOverride] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [imageName, setImageName] = useState('');
  const [imageMeta, setImageMeta] = useState('');
  const [billSubmitting, setBillSubmitting] = useState(false);
  const [billFeedback, setBillFeedback] = useState({ type: '', text: '' });
  const fileInputRef = useRef(null);

  // Saved bills filter
  const [filterMeterId, setFilterMeterId] = useState('all');

  const activeLang = langOverride || settings.defaultLang || 'ur';
  const effectiveCity = cityInput !== '' ? cityInput : settings.city;
  const effectiveTarget = targetInput !== '' ? targetInput : String(settings.monthlyUnitTarget);

  const loadDashboardData = useCallback(async ({ retryDb = false } = {}) => {
    const query = retryDb ? '?retryDb=1' : '';
    const [metersRes, billsRes] = await Promise.all([
      fetch(`/api/meters${query}`, { cache: 'no-store' }),
      fetch(`/api/bills${query}`, { cache: 'no-store' }),
    ]);
    const [metersData, billsData] = await Promise.all([
      readJsonSafe(metersRes),
      readJsonSafe(billsRes),
    ]);

    if (!metersRes.ok) {
      throw new Error(metersData.error || 'Failed to load meters');
    }
    if (!billsRes.ok) {
      throw new Error(billsData.error || 'Failed to load bills');
    }

    const nextMeters = Array.isArray(metersData.meters) ? metersData.meters : [];
    const nextBills = Array.isArray(billsData.bills) ? billsData.bills : [];
    const nextStorage = metersData.storage || billsData.storage || null;
    return { nextMeters, nextBills, nextStorage };
  }, []);

  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (cancelled) return;
      const params = new URLSearchParams(window.location.search);
      const authErr = params.get('authError');
      const detail = params.get('detail');
      if (authErr) {
        const errorMap = {
          google_not_configured:
            'Google OAuth configure nahi hai — GOOGLE_CLIENT_ID aur GOOGLE_CLIENT_SECRET set karein.',
          invalid_oauth_state:
            'OAuth session state expire ya mismatch ho gaya. Dobara "Continue with Google" try karein.',
          google_token_failed: detail
            ? `Google token exchange fail hui (${detail}). Google Cloud Console mein exact Authorized Redirect URI verify karein.`
            : 'Google token exchange fail hui. Client Secret aur Authorized Redirect URI check karein.',
          google_profile_failed: 'Google account profile fetch nahi ho saki. Dobara try karein.',
          google_callback_error:
            'Google callback mein server error aaya. Vercel runtime logs check karein.',
          access_denied: 'Google sign-in cancel kar diya gaya.',
        };
        setAuthBanner(errorMap[authErr] || `Google sign-in error: ${authErr}`);
      }
    });

    if (authLoading || !user) {
      return () => {
        cancelled = true;
      };
    }

    loadDashboardData()
      .then(({ nextMeters, nextBills, nextStorage }) => {
        if (cancelled) return;
        setGlobalError('');
        setMeters(nextMeters);
        setBills(nextBills);
        setStorageStatus(nextStorage);
        setSelectedMeterId((prev) => {
          if (prev && nextMeters.some((m) => m._id === prev)) return prev;
          return nextMeters[0]?._id || '';
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setGlobalError(err?.message || 'Unable to load dashboard data');
      })
      .finally(() => {
        if (!cancelled) {
          setBillingPeriod((prev) => prev || getCurrentPeriod());
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, loadDashboardData]);

  async function handleRefresh({ retryDb = false } = {}) {
    setGlobalError('');
    setLoading(true);
    try {
      const { nextMeters, nextBills, nextStorage } = await loadDashboardData({ retryDb });
      setMeters(nextMeters);
      setBills(nextBills);
      setStorageStatus(nextStorage);
      setSelectedMeterId((prev) => {
        if (prev && nextMeters.some((m) => m._id === prev)) return prev;
        return nextMeters[0]?._id || '';
      });
    } catch (err) {
      setGlobalError(err?.message || 'Unable to load dashboard data');
    } finally {
      setLoading(false);
    }
  }

  async function handleAddMeter(e) {
    e.preventDefault();
    setMeterFeedback({ type: '', text: '' });

    if (!label.trim() || !meterNumber.trim()) {
      setMeterFeedback({ type: 'error', text: 'Meter label aur meter number zaroori hain.' });
      return;
    }

    setMeterSubmitting(true);
    try {
      const res = await fetch('/api/meters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: label.trim(),
          meterNumber: meterNumber.trim(),
          city: effectiveCity.trim() || settings.city || 'Lahore',
          monthlyTargetUnits: Number(effectiveTarget) || settings.monthlyUnitTarget || 200,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(data.error || 'Meter add nahi ho saka');
      }

      const newMeter = data.meter;
      if (data.storage) setStorageStatus(data.storage);
      setMeters((prev) => [newMeter, ...prev]);
      setSelectedMeterId(newMeter._id);
      setLabel('');
      setMeterNumber('');
      setCityInput('');
      setTargetInput('');
      setMeterFeedback({ type: 'success', text: `Meter "${newMeter.label}" add ho gaya!` });
    } catch (err) {
      setMeterFeedback({ type: 'error', text: err?.message || 'Error adding meter' });
    } finally {
      setMeterSubmitting(false);
    }
  }

  async function handleDeleteMeter(meterId) {
    try {
      const res = await fetch(`/api/meters?id=${encodeURIComponent(meterId)}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Failed to delete meter');

      setMeters((prev) => {
        const updated = prev.filter((m) => m._id !== meterId);
        setSelectedMeterId((curr) => (curr === meterId ? updated[0]?._id || '' : curr));
        return updated;
      });
      if (filterMeterId === meterId) setFilterMeterId('all');
    } catch (err) {
      setGlobalError(err?.message || 'Could not delete meter');
    }
  }

  async function handleImageChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setBillFeedback({ type: 'error', text: 'Sirf image file upload karein (JPG, PNG, WebP).' });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setBillFeedback({ type: 'error', text: 'Image size 12MB se kam honi chahiye.' });
      return;
    }

    setBillFeedback({ type: '', text: '' });
    setImageName(file.name);

    try {
      const result = await compressImageFile(file, settings.compressionPreset);
      setImagePreview(result.dataUrl);
      setImageBase64(result.base64);
      setMimeType(result.mimeType);
      const presetInfo = COMPRESSION_PRESETS[result.presetId] || COMPRESSION_PRESETS.balanced;
      setImageMeta(
        result.presetId === 'original'
          ? `${formatBytes(result.originalBytes)} • ${presetInfo.label}`
          : `${formatBytes(result.originalBytes)} → ${formatBytes(result.compressedBytes)} • ${presetInfo.label}`
      );
    } catch {
      setBillFeedback({ type: 'error', text: 'Image process karne mein masla aaya.' });
    }
  }

  function clearImage() {
    setImageBase64('');
    setMimeType('');
    setImagePreview('');
    setImageName('');
    setImageMeta('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleAddBill(e) {
    e.preventDefault();
    setBillFeedback({ type: '', text: '' });

    if (!selectedMeterId) {
      setBillFeedback({ type: 'error', text: 'Pehle aik meter add ya select karein.' });
      return;
    }

    if (!imageBase64 && unitsConsumed === '' && totalAmount === '') {
      setBillFeedback({
        type: 'error',
        text: 'Bill ki image upload karein ya Units aur Total Amount manually enter karein.',
      });
      return;
    }

    setBillSubmitting(true);
    const submittedWithImage = Boolean(imageBase64);
    try {
      const payload = {
        meterId: selectedMeterId,
        lang: activeLang,
      };
      if (billingPeriod.trim()) payload.billingPeriod = billingPeriod.trim();
      if (unitsConsumed !== '') payload.unitsConsumed = Number(unitsConsumed);
      if (totalAmount !== '') payload.totalAmount = Number(totalAmount);
      if (submittedWithImage) {
        payload.imageBase64 = imageBase64;
        payload.mimeType = mimeType || 'image/jpeg';
      }

      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe(res);

      if (!res.ok || data.isBill === false || !data.bill) {
        const statusLabel = data.httpStatus
          ? `Gemini HTTP ${data.httpStatus}`
          : `HTTP ${res.status}`;
        const message = data.error || `Bill analyze/save nahi ho saka (${statusLabel})`;
        setBillFeedback({
          type: data.isBill === false && res.status === 422 ? 'warning' : 'error',
          text:
            data.isBill === false && res.status === 422
              ? `Valid bill nahi mila: ${message}`
              : `Error (${statusLabel}): ${message}`,
        });
        return;
      }

      if (submittedWithImage && !(data.aiVerified === true && data.source === 'gemini')) {
        setBillFeedback({
          type: 'error',
          text:
            data.error ||
            'AI verification confirm nahi hui (aiVerified !== true). Bill AI analyzed mark nahi kiya gaya.',
        });
        return;
      }

      if (data.storage) setStorageStatus(data.storage);
      setBills((prev) => [data.bill, ...prev]);
      setUnitsConsumed('');
      setTotalAmount('');
      setBillingPeriod(getCurrentPeriod());
      clearImage();

      const isVerifiedAi = data.aiVerified === true && data.source === 'gemini';
      setBillFeedback({
        type: 'success',
        text: isVerifiedAi
          ? 'Bill AI ke zariye analyze aur save ho gaya!'
          : 'Bill manually save ho gaya!',
      });
    } catch (err) {
      setBillFeedback({
        type: 'error',
        text: `Request failed: ${err?.message || 'Network or server error'}`,
      });
    } finally {
      setBillSubmitting(false);
    }
  }

  async function handleDeleteBill(billId) {
    try {
      const res = await fetch(`/api/bills?id=${encodeURIComponent(billId)}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Failed to delete bill');
      setBills((prev) => prev.filter((b) => b._id !== billId));
    } catch (err) {
      setGlobalError(err?.message || 'Could not delete bill');
    }
  }

  const meterMap = useMemo(() => {
    const map = new Map();
    for (const m of meters) {
      map.set(m._id, m);
    }
    return map;
  }, [meters]);

  const filteredBills = useMemo(() => {
    if (filterMeterId === 'all') return bills;
    return bills.filter((b) => getBillMeterId(b) === filterMeterId);
  }, [bills, filterMeterId]);

  const stats = useMemo(() => {
    const totalUnits = bills.reduce((sum, b) => sum + (Number(b.unitsConsumed) || 0), 0);
    const totalCost = bills.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);
    return { totalUnits, totalCost };
  }, [bills]);

  // Duplicate period detection across all saved bills + live check for current form
  const duplicateInfo = useMemo(() => {
    const counts = new Map();
    for (const b of bills) {
      const key = `${getBillMeterId(b)}::${String(b.billingPeriod || '').trim().toLowerCase()}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const duplicateKeys = new Set();
    for (const [key, count] of counts.entries()) {
      if (count > 1) duplicateKeys.add(key);
    }
    const duplicatePeriods = Array.from(duplicateKeys).map((k) => {
      const [mId, period] = k.split('::');
      const m = meterMap.get(mId);
      return { key: k, meterLabel: m?.label || 'Meter', period, count: counts.get(k) };
    });
    return { duplicateKeys, duplicatePeriods };
  }, [bills, meterMap]);

  const formHasDuplicatePeriod = useMemo(() => {
    if (!selectedMeterId || !billingPeriod.trim()) return false;
    const periodNorm = billingPeriod.trim().toLowerCase();
    return bills.some(
      (b) =>
        getBillMeterId(b) === selectedMeterId &&
        String(b.billingPeriod || '').trim().toLowerCase() === periodNorm
    );
  }, [bills, selectedMeterId, billingPeriod]);

  // Advance Intelligence: Previous vs Current % comparison + Next Month Estimate
  const intelligence = useMemo(() => {
    const scopeMeterId =
      filterMeterId !== 'all' ? filterMeterId : selectedMeterId || meters[0]?._id || '';
    const scopeBills = scopeMeterId
      ? bills.filter((b) => getBillMeterId(b) === scopeMeterId)
      : bills;
    const ordered = sortBillsChronological(scopeBills);
    const scopeMeter = scopeMeterId ? meterMap.get(scopeMeterId) : null;
    const targetUnits = scopeMeter?.monthlyTargetUnits ?? settings.monthlyUnitTarget ?? 200;

    let comparison = null;
    if (ordered.length >= 2) {
      const prev = ordered[ordered.length - 2];
      const curr = ordered[ordered.length - 1];
      const prevUnits = Number(prev.unitsConsumed) || 0;
      const currUnits = Number(curr.unitsConsumed) || 0;
      const prevAmt = Number(prev.totalAmount) || 0;
      const currAmt = Number(curr.totalAmount) || 0;
      const unitsPct =
        prevUnits > 0 ? ((currUnits - prevUnits) / prevUnits) * 100 : currUnits > 0 ? 100 : 0;
      const amountPct =
        prevAmt > 0 ? ((currAmt - prevAmt) / prevAmt) * 100 : currAmt > 0 ? 100 : 0;
      const isSpike =
        unitsPct >= settings.spikeAlertPercent || amountPct >= settings.spikeAlertPercent;
      comparison = {
        prevPeriod: prev.billingPeriod,
        currPeriod: curr.billingPeriod,
        prevUnits,
        currUnits,
        prevAmt,
        currAmt,
        unitsPct,
        amountPct,
        isSpike,
      };
    }

    let estimate = null;
    if (ordered.length >= 1) {
      const recent = ordered.slice(-3);
      const weights = recent.length === 3 ? [0.2, 0.3, 0.5] : recent.length === 2 ? [0.35, 0.65] : [1];
      let estUnits = 0;
      let estAmount = 0;
      recent.forEach((b, idx) => {
        estUnits += (Number(b.unitsConsumed) || 0) * weights[idx];
        estAmount += (Number(b.totalAmount) || 0) * weights[idx];
      });
      estUnits = Math.round(estUnits);
      estAmount = Math.round(estAmount);
      const avgUnitRate = estUnits > 0 ? estAmount / estUnits : 0;
      estimate = {
        estUnits,
        estAmount,
        avgUnitRate,
        targetUnits,
        overTarget: estUnits > targetUnits,
        sampleSize: recent.length,
      };
    }

    return {
      scopeLabel: scopeMeter ? scopeMeter.label : 'All Meters',
      comparison,
      estimate,
    };
  }, [bills, filterMeterId, selectedMeterId, meters, meterMap, settings]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading VoltLens...
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <Navbar />
        <SignInScreen authBanner={authBanner} onDismissBanner={() => setAuthBanner('')} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar
        storageStatus={storageStatus}
        onOpenDrawer={() => setSettingsDrawerOpen(true)}
      />

      <SettingsDrawer
        open={settingsDrawerOpen}
        onClose={() => setSettingsDrawerOpen(false)}
        meters={meters}
        bills={bills}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              VoltLens Intelligence Dashboard
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              DISCO: <strong>{settings.disco}</strong> ({settings.city}) • Target:{' '}
              <strong>{settings.monthlyUnitTarget} kWh</strong> • Spike Alert:{' '}
              <strong>+{settings.spikeAlertPercent}%</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user.role === 'admin' && (
              <Link
                href="/admin"
                className="rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-purple-700"
              >
                Admin Console
              </Link>
            )}
            <button
              type="button"
              onClick={() => exportBillsToCsv(filteredBills, meters)}
              disabled={filteredBills.length === 0}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => handleRefresh({ retryDb: true })}
              disabled={loading}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {loading ? 'Refreshing...' : 'Refresh Data'}
            </button>
          </div>
        </div>

        {authBanner && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            <span>{authBanner}</span>
            <button
              type="button"
              onClick={() => setAuthBanner('')}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {storageStatus && !storageStatus.connected && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-semibold">
                  {storageStatus.mode === 'ephemeral-tmp'
                    ? 'Temporary Serverless Storage Active:'
                    : 'Local Fallback Mode Active:'}
                </span>{' '}
                MongoDB connect nahi ho saka —{' '}
                {storageStatus.mode === 'ephemeral-tmp'
                  ? 'permanent cloud persistence ke liye Vercel Environment Variables mein MONGODB_URI (MongoDB Atlas) add karein.'
                  : 'data locally .data/local-db.json mein save ho raha hai.'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSetupGuide((prev) => !prev)}
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                >
                  {showSetupGuide ? 'Hide MongoDB Guide' : 'MongoDB Setup Guide'}
                </button>
                <button
                  type="button"
                  onClick={() => handleRefresh({ retryDb: true })}
                  disabled={loading}
                  className="rounded-lg bg-amber-700 px-3 py-1 text-xs font-medium text-white transition hover:bg-amber-800 disabled:opacity-50"
                >
                  Retry MongoDB
                </button>
              </div>
            </div>

            {showSetupGuide && (
              <div className="mt-3 space-y-1.5 border-t border-amber-200 pt-3 text-xs text-amber-900 dark:border-amber-800 dark:text-amber-200">
                <p>
                  <strong>Reason:</strong> {storageStatus.reason || 'MongoDB server unreachable'}
                </p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    <strong>Local MongoDB:</strong>{' '}
                    <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">
                      net start MongoDB
                    </code>{' '}
                    ya{' '}
                    <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">mongod</code>{' '}
                    start karein aur Retry MongoDB click karein.
                  </li>
                  <li>
                    <strong>MongoDB Atlas:</strong>{' '}
                    <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">
                      .env.local
                    </code>{' '}
                    mein{' '}
                    <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">
                      MONGODB_URI=mongodb+srv://...
                    </code>{' '}
                    set kar ke server restart karein.
                  </li>
                </ol>
              </div>
            )}
          </div>
        )}

        {globalError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            <strong>Error:</strong> {globalError}
          </div>
        )}

        {/* Summary Stats */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Meters
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              {meters.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Saved Bills
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{bills.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Units
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {stats.totalUnits.toLocaleString()}{' '}
              <span className="text-sm font-normal text-slate-500 dark:text-slate-400">kWh</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Amount
            </p>
            <p className="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">
              Rs. {stats.totalCost.toLocaleString()}
            </p>
          </div>
        </section>

        {/* Advance Intelligence Cards */}
        <section className="grid gap-4 lg:grid-cols-3">
          {/* Card 1: Previous vs Current Bill % Comparison */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Previous vs Current Bill
              </h2>
              {intelligence.comparison?.isSpike && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                  SPIKE ≥ {settings.spikeAlertPercent}%
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">Scope: {intelligence.scopeLabel}</p>

            {intelligence.comparison ? (
              <div className="mt-3 space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Units ({intelligence.comparison.prevPeriod} →{' '}
                      {intelligence.comparison.currPeriod})
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {intelligence.comparison.prevUnits} → {intelligence.comparison.currUnits} kWh
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-2 py-1 text-xs font-bold ${
                      intelligence.comparison.unitsPct >= settings.spikeAlertPercent
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        : intelligence.comparison.unitsPct > 0
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    }`}
                  >
                    {intelligence.comparison.unitsPct >= 0 ? '+' : ''}
                    {intelligence.comparison.unitsPct.toFixed(1)}%
                  </span>
                </div>

                <div className="flex items-baseline justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Amount Change</p>
                    <p className="text-sm font-bold text-blue-600 dark:text-blue-400">
                      Rs. {intelligence.comparison.prevAmt.toLocaleString()} → Rs.{' '}
                      {intelligence.comparison.currAmt.toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-2 py-1 text-xs font-bold ${
                      intelligence.comparison.amountPct >= settings.spikeAlertPercent
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        : intelligence.comparison.amountPct > 0
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    }`}
                  >
                    {intelligence.comparison.amountPct >= 0 ? '+' : ''}
                    {intelligence.comparison.amountPct.toFixed(1)}%
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                % comparison dekhne ke liye is meter ke kam az kam 2 bills save karein.
              </p>
            )}
          </div>

          {/* Card 2: Next Month Estimate */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Next Month Estimate
              </h2>
              {intelligence.estimate && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    intelligence.estimate.overTarget
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                  }`}
                >
                  {intelligence.estimate.overTarget
                    ? `Over ${intelligence.estimate.targetUnits} Target`
                    : 'On Target'}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Weighted trend • {intelligence.scopeLabel}
            </p>

            {intelligence.estimate ? (
              <div className="mt-3 space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold text-slate-900 dark:text-white">
                    ~Rs. {intelligence.estimate.estAmount.toLocaleString()}
                  </span>
                  <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                    ~{intelligence.estimate.estUnits} kWh
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Avg effective tariff:{' '}
                  <strong>Rs. {intelligence.estimate.avgUnitRate.toFixed(1)} / unit</strong> (based
                  on last {intelligence.estimate.sampleSize} bill
                  {intelligence.estimate.sampleSize > 1 ? 's' : ''})
                </p>
                {intelligence.estimate.estUnits > 200 && (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                    Slab Watch: Projected usage 200-unit protected slab se upar hai.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                Pehla bill save karte hi next month units aur amount estimate yahan calculate hoga.
              </p>
            )}
          </div>

          {/* Card 3: Duplicate Period Watch */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Duplicate Period Guard
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  duplicateInfo.duplicatePeriods.length > 0
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                }`}
              >
                {duplicateInfo.duplicatePeriods.length > 0
                  ? `${duplicateInfo.duplicatePeriods.length} Duplicate(s)`
                  : 'All Clear'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Same meter + same billing period check
            </p>

            {duplicateInfo.duplicatePeriods.length > 0 ? (
              <div className="mt-3 space-y-1.5">
                {duplicateInfo.duplicatePeriods.slice(0, 3).map((dup) => (
                  <div
                    key={dup.key}
                    className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
                  >
                    <strong>{dup.meterLabel}</strong> • Period <strong>{dup.period}</strong> (
                    {dup.count} entries)
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                Koi duplicate billing period detect nahi hua. Naya bill add karte waqt bhi live
                warning milegi.
              </p>
            )}
          </div>
        </section>

        {/* Forms Grid: Add Meter + Add/Analyze Bill */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Add Meter Card */}
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">1. Add Meter</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Apna ghar ya shop ka electricity meter register karein.
              </p>
            </div>

            <form onSubmit={handleAddMeter} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meter Label *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Home Main Meter"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meter / Reference Number *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. REF-12345678"
                  value={meterNumber}
                  onChange={(e) => setMeterNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    City ({settings.disco})
                  </label>
                  <input
                    type="text"
                    placeholder={settings.city}
                    value={effectiveCity}
                    onChange={(e) => setCityInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Monthly Target (Units)
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder={String(settings.monthlyUnitTarget)}
                    value={effectiveTarget}
                    onChange={(e) => setTargetInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={meterSubmitting}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                {meterSubmitting ? 'Saving Meter...' : 'Add Meter'}
              </button>

              {meterFeedback.text && (
                <p
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    meterFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  }`}
                >
                  {meterFeedback.text}
                </p>
              )}
            </form>

            {/* Saved Meters List */}
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Registered Meters ({meters.length})
              </h3>
              {loading ? (
                <p className="text-xs text-slate-500">Loading meters...</p>
              ) : meters.length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  Abhi koi meter add nahi hua. Upar form se pehla meter add karein.
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {meters.map((m) => {
                    const isSelected = selectedMeterId === m._id;
                    return (
                      <div
                        key={m._id}
                        className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs transition ${
                          isSelected
                            ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/40'
                            : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedMeterId(m._id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate font-semibold text-slate-900 dark:text-white">
                            {m.label}
                          </div>
                          <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                            #{m.meterNumber} • {m.city} • Target: {m.monthlyTargetUnits} units
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMeter(m._id)}
                          title="Delete meter"
                          className="rounded px-2 py-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        >
                          Delete
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Add / Analyze Bill Card */}
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                2. Add / Analyze Bill
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bill image upload karein (strict Gemini verification +{' '}
                {COMPRESSION_PRESETS[settings.compressionPreset]?.label}) ya manual entry karein.
              </p>
            </div>

            <form onSubmit={handleAddBill} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Select Meter *
                  </label>
                  <select
                    value={selectedMeterId}
                    onChange={(e) => setSelectedMeterId(e.target.value)}
                    disabled={meters.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800"
                  >
                    {meters.length === 0 ? (
                      <option value="">Pehle meter add karein</option>
                    ) : (
                      meters.map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.label} ({m.meterNumber})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    AI Analysis Language
                  </label>
                  <select
                    value={activeLang}
                    onChange={(e) => setLangOverride(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="ur">Roman Urdu</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              {formHasDuplicatePeriod && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                  <strong>Duplicate Period Warning:</strong> Selected meter ke liye billing period{' '}
                  <strong>{billingPeriod}</strong> ka bill pehle se saved hai. Agar naya mahina hai
                  to period update kar lein.
                </div>
              )}

              {/* Image Upload */}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Bill Image Upload (Strict Gemini Vision Verification)
                </label>
                <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 transition hover:border-blue-400 dark:border-slate-700 dark:bg-slate-950/60">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-2 file:text-xs file:font-medium file:text-white hover:file:bg-blue-700 dark:text-slate-400"
                  />
                  {imagePreview ? (
                    <div className="mt-3 flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                      <img
                        src={imagePreview}
                        alt="Bill preview"
                        className="h-20 w-20 rounded-md border border-slate-200 object-cover dark:border-slate-700"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                          {imageName}
                        </p>
                        {imageMeta && (
                          <p className="mt-0.5 text-[11px] text-blue-600 dark:text-blue-400">
                            {imageMeta}
                          </p>
                        )}
                        <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                          Image ready — submit par Gemini verify &amp; extract karega.
                        </p>
                        <button
                          type="button"
                          onClick={clearImage}
                          className="mt-2 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          Remove Image
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      JPG, PNG ya WebP bill photo select karein. Preset:{' '}
                      <strong>{COMPRESSION_PRESETS[settings.compressionPreset]?.label}</strong>.
                    </p>
                  )}
                </div>
              </div>

              {/* Manual / Optional Fields */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Billing Period
                  </label>
                  <input
                    type="text"
                    placeholder="YYYY-MM"
                    value={billingPeriod}
                    onChange={(e) => setBillingPeriod(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Units Consumed {imageBase64 ? '(Optional)' : ''}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder={imageBase64 ? 'Auto via AI' : 'e.g. 245'}
                    value={unitsConsumed}
                    onChange={(e) => setUnitsConsumed(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Total Amount (Rs.) {imageBase64 ? '(Optional)' : ''}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder={imageBase64 ? 'Auto via AI' : 'e.g. 8500'}
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={billSubmitting || meters.length === 0}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                {billSubmitting
                  ? imageBase64
                    ? 'Analyzing Bill with Gemini AI...'
                    : 'Saving Bill...'
                  : imageBase64
                  ? 'Analyze & Save Bill'
                  : 'Save Bill'}
              </button>

              {billFeedback.text && (
                <p
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    billFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : billFeedback.type === 'warning'
                      ? 'border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                      : 'border border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300'
                  }`}
                >
                  {billFeedback.text}
                </p>
              )}
            </form>
          </div>
        </section>

        {/* Saved Bills Section */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                3. Saved Bills ({filteredBills.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tamam verified AI aur manually saved bills yahan nazar aayenge.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Filter:
              </label>
              <select
                value={filterMeterId}
                onChange={(e) => setFilterMeterId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="all">All Meters</option>
                {meters.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.label} ({m.meterNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm text-slate-500">Loading saved bills...</p>
          ) : filteredBills.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              Abhi koi bill save nahi hua. Upar se bill image upload ya manual entry karein.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredBills.map((bill) => {
                const mId = getBillMeterId(bill);
                const meterObj =
                  typeof bill.meterId === 'object' && bill.meterId
                    ? bill.meterId
                    : meterMap.get(mId);
                const targetUnits = meterObj?.monthlyTargetUnits ?? settings.monthlyUnitTarget;
                const isOverTarget = Number(bill.unitsConsumed) > targetUnits;
                const isAiAnalyzed = bill.aiVerified === true && bill.source === 'gemini';
                const dupKey = `${mId}::${String(bill.billingPeriod || '').trim().toLowerCase()}`;
                const isDuplicatePeriod = duplicateInfo.duplicateKeys.has(dupKey);

                return (
                  <article
                    key={bill._id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/40 p-4 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-slate-900 dark:text-white">
                            {meterObj ? meterObj.label : 'Meter'}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {meterObj ? `#${meterObj.meterNumber} • ${meterObj.city}` : 'Saved Bill'}{' '}
                            • Period:{' '}
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {bill.billingPeriod}
                            </span>
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {isDuplicatePeriod && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              Duplicate Period
                            </span>
                          )}
                          <span
                            title={isAiAnalyzed ? bill.modelVersion || 'gemini' : 'Manual entry'}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              isAiAnalyzed
                                ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                                : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {isAiAnalyzed ? 'AI Analyzed' : 'Manual'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteBill(bill._id)}
                            className="rounded px-2 py-0.5 text-xs text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-slate-200/70 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                        <div>
                          <p className="text-[11px] font-medium uppercase text-slate-500 dark:text-slate-400">
                            Units Consumed
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="text-lg font-bold text-slate-900 dark:text-white">
                              {Number(bill.unitsConsumed || 0).toLocaleString()}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                isOverTarget
                                  ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              }`}
                            >
                              {isOverTarget ? `Over ${targetUnits}` : `Target ${targetUnits}`}
                            </span>
                          </div>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium uppercase text-slate-500 dark:text-slate-400">
                            Total Amount
                          </p>
                          <p className="mt-0.5 text-lg font-bold text-blue-600 dark:text-blue-400">
                            Rs. {Number(bill.totalAmount || 0).toLocaleString()}
                          </p>
                        </div>
                      </div>

                      {bill.slabAlert && (
                        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                          <strong className="font-semibold">Slab Alert:</strong> {bill.slabAlert}
                        </div>
                      )}

                      {Array.isArray(bill.adviceList) && bill.adviceList.length > 0 && (
                        <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                          <p className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                            AI Energy-Saving Advice:
                          </p>
                          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-400">
                            {bill.adviceList.map((tip, idx) => (
                              <li key={idx}>{tip}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <p className="mt-3 text-right text-[11px] text-slate-400">
                      Saved {bill.createdAt ? new Date(bill.createdAt).toLocaleString() : ''}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
