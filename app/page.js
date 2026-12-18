'use client';

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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

export default function DashboardPage() {
  const [meters, setMeters] = useState([]);
  const [bills, setBills] = useState([]);
  const [storageStatus, setStorageStatus] = useState(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState('');

  // Add Meter form state
  const [label, setLabel] = useState('');
  const [meterNumber, setMeterNumber] = useState('');
  const [city, setCity] = useState('Lahore');
  const [monthlyTargetUnits, setMonthlyTargetUnits] = useState('200');
  const [meterSubmitting, setMeterSubmitting] = useState(false);
  const [meterFeedback, setMeterFeedback] = useState({ type: '', text: '' });

  // Add / Analyze Bill form state
  const [selectedMeterId, setSelectedMeterId] = useState('');
  const [billingPeriod, setBillingPeriod] = useState('');
  const [unitsConsumed, setUnitsConsumed] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [lang, setLang] = useState('ur');
  const [imageBase64, setImageBase64] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [imageName, setImageName] = useState('');
  const [billSubmitting, setBillSubmitting] = useState(false);
  const [billFeedback, setBillFeedback] = useState({ type: '', text: '' });
  const fileInputRef = useRef(null);

  // Saved bills filter
  const [filterMeterId, setFilterMeterId] = useState('all');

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
  }, [loadDashboardData]);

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
          city: city.trim() || 'Lahore',
          monthlyTargetUnits: monthlyTargetUnits ? Number(monthlyTargetUnits) : 200,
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
      setCity('Lahore');
      setMonthlyTargetUnits('200');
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

  function handleImageChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setBillFeedback({ type: 'error', text: 'Sirf image file upload karein (JPG, PNG, WebP).' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setBillFeedback({ type: 'error', text: 'Image size 10MB se kam honi chahiye.' });
      return;
    }

    setBillFeedback({ type: '', text: '' });
    setImageName(file.name);
    setMimeType(file.type || 'image/jpeg');

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setImagePreview(dataUrl);
      const commaIndex = dataUrl.indexOf(',');
      setImageBase64(commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl);
    };
    reader.onerror = () => {
      setBillFeedback({ type: 'error', text: 'Image read karne mein masla aaya.' });
    };
    reader.readAsDataURL(file);
  }

  function clearImage() {
    setImageBase64('');
    setMimeType('');
    setImagePreview('');
    setImageName('');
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
        lang,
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
    return bills.filter((b) => {
      const id = typeof b.meterId === 'object' && b.meterId ? b.meterId._id : b.meterId;
      return id === filterMeterId;
    });
  }, [bills, filterMeterId]);

  const stats = useMemo(() => {
    const totalUnits = bills.reduce((sum, b) => sum + (Number(b.unitsConsumed) || 0), 0);
    const totalCost = bills.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);
    return { totalUnits, totalCost };
  }, [bills]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Electricity Bill Analyzer
              </h1>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                Public Dashboard
              </span>
              {storageStatus && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    storageStatus.connected
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {storageStatus.connected ? 'MongoDB Connected' : 'Local Fallback Storage'}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Meters add karein, bill image upload kar ke AI analysis dekhein, aur saved bills track karein.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleRefresh({ retryDb: true })}
            disabled={loading}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {loading ? 'Refreshing...' : 'Refresh Data'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {storageStatus && !storageStatus.connected && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold">Local Fallback Mode Active:</span>{' '}
                MongoDB connect nahi ho saka — aap ke meters aur bills locally{' '}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">
                  .data/local-db.json
                </code>{' '}
                mein save ho rahe hain. Dashboard bagair kisi error ke kaam kar raha hai.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSetupGuide((prev) => !prev)}
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100"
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
              <div className="mt-3 space-y-1.5 border-t border-amber-200 pt-3 text-xs text-amber-900">
                <p>
                  <strong>Reason:</strong> {storageStatus.reason || 'MongoDB server unreachable'}
                </p>
                <p className="font-medium">MongoDB connect karne ke 2 asaan tareeqay:</p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    <strong>Local MongoDB:</strong> Apne PC par MongoDB service start karein (
                    <code className="rounded bg-amber-100 px-1">net start MongoDB</code> ya{' '}
                    <code className="rounded bg-amber-100 px-1">mongod</code>) aur{' '}
                    <strong>Retry MongoDB</strong> par click karein.
                  </li>
                  <li>
                    <strong>MongoDB Atlas (Free Cloud):</strong>{' '}
                    <code className="rounded bg-amber-100 px-1">.env.local</code> mein{' '}
                    <code className="rounded bg-amber-100 px-1">
                      MONGODB_URI=mongodb+srv://...
                    </code>{' '}
                    paste karein aur <code className="rounded bg-amber-100 px-1">npm run dev</code>{' '}
                    restart karein — app automatically MongoDB use karne lagegi.
                  </li>
                </ol>
              </div>
            )}
          </div>
        )}

        {globalError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <strong>Error:</strong> {globalError}
          </div>
        )}

        {/* Summary Stats */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Total Meters
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{meters.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Saved Bills
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{bills.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Total Units
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-600">
              {stats.totalUnits.toLocaleString()} <span className="text-sm font-normal text-slate-500">kWh</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Total Amount
            </p>
            <p className="mt-1 text-2xl font-bold text-blue-600">
              Rs. {stats.totalCost.toLocaleString()}
            </p>
          </div>
        </section>

        {/* Forms Grid: Add Meter + Add/Analyze Bill */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Add Meter Card */}
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">1. Add Meter</h2>
              <p className="text-xs text-slate-500">
                Apna ghar ya shop ka electricity meter register karein.
              </p>
            </div>

            <form onSubmit={handleAddMeter} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Meter Label *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Home Main Meter"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Meter / Reference Number *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. REF-12345678"
                  value={meterNumber}
                  onChange={(e) => setMeterNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    City
                  </label>
                  <input
                    type="text"
                    placeholder="Lahore"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Monthly Target (Units)
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="200"
                    value={monthlyTargetUnits}
                    onChange={(e) => setMonthlyTargetUnits(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={meterSubmitting}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {meterSubmitting ? 'Saving Meter...' : 'Add Meter'}
              </button>

              {meterFeedback.text && (
                <p
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    meterFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {meterFeedback.text}
                </p>
              )}
            </form>

            {/* Saved Meters List */}
            <div className="border-t border-slate-200 pt-4">
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Registered Meters ({meters.length})
              </h3>
              {loading ? (
                <p className="text-xs text-slate-500">Loading meters...</p>
              ) : meters.length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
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
                            ? 'border-blue-500 bg-blue-50/60'
                            : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedMeterId(m._id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate font-semibold text-slate-900">
                            {m.label}
                          </div>
                          <div className="mt-0.5 text-slate-600">
                            #{m.meterNumber} • {m.city} • Target: {m.monthlyTargetUnits} units
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMeter(m._id)}
                          title="Delete meter"
                          className="rounded px-2 py-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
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
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                2. Add / Analyze Bill
              </h2>
              <p className="text-xs text-slate-500">
                Bill ki image upload karein (AI automatic units, amount aur slab tips nikalay ga) ya manual data enter karein.
              </p>
            </div>

            <form onSubmit={handleAddBill} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Select Meter *
                  </label>
                  <select
                    value={selectedMeterId}
                    onChange={(e) => setSelectedMeterId(e.target.value)}
                    disabled={meters.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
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
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    AI Analysis Language
                  </label>
                  <select
                    value={lang}
                    onChange={(e) => setLang(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="ur">Roman Urdu</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              {/* Image Upload */}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Bill Image Upload (AI Auto-Analysis)
                </label>
                <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 transition hover:border-blue-400">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-2 file:text-xs file:font-medium file:text-white hover:file:bg-blue-700"
                  />
                  {imagePreview ? (
                    <div className="mt-3 flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
                      <img
                        src={imagePreview}
                        alt="Bill preview"
                        className="h-20 w-20 rounded-md object-cover border border-slate-200"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-slate-800">
                          {imageName}
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-700">
                          Image ready — submit karne par AI bill analyze karega.
                        </p>
                        <button
                          type="button"
                          onClick={clearImage}
                          className="mt-2 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                        >
                          Remove Image
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      JPG, PNG ya WebP bill photo select karein (max 10MB). Image ke bagair neeche manual entry bhi kar sakte hain.
                    </p>
                  )}
                </div>
              </div>

              {/* Manual / Optional Fields */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Billing Period
                  </label>
                  <input
                    type="text"
                    placeholder="YYYY-MM"
                    value={billingPeriod}
                    onChange={(e) => setBillingPeriod(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Units Consumed {imageBase64 ? '(Optional)' : ''}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder={imageBase64 ? 'Auto via AI' : 'e.g. 245'}
                    value={unitsConsumed}
                    onChange={(e) => setUnitsConsumed(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Total Amount (Rs.) {imageBase64 ? '(Optional)' : ''}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder={imageBase64 ? 'Auto via AI' : 'e.g. 8500'}
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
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
                    ? 'Analyzing Bill with AI...'
                    : 'Saving Bill...'
                  : imageBase64
                  ? 'Analyze & Save Bill'
                  : 'Save Bill'}
              </button>

              {billFeedback.text && (
                <p
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    billFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700'
                      : billFeedback.type === 'warning'
                      ? 'border border-amber-200 bg-amber-50 text-amber-900'
                      : 'border border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {billFeedback.text}
                </p>
              )}
            </form>
          </div>
        </section>

        {/* Saved Bills Section */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                3. Saved Bills ({filteredBills.length})
              </h2>
              <p className="text-xs text-slate-500">
                Tamam analyzed aur manually saved bills yahan nazar aayenge.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600">Filter:</label>
              <select
                value={filterMeterId}
                onChange={(e) => setFilterMeterId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-500"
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
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-10 text-center text-sm text-slate-500">
              Abhi koi bill save nahi hua. Upar se bill image upload ya manual entry karein.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredBills.map((bill) => {
                const meterObj =
                  typeof bill.meterId === 'object' && bill.meterId
                    ? bill.meterId
                    : meterMap.get(bill.meterId);
                const targetUnits = meterObj?.monthlyTargetUnits ?? 200;
                const isOverTarget = Number(bill.unitsConsumed) > targetUnits;
                const isAiAnalyzed = bill.aiVerified === true && bill.source === 'gemini';

                return (
                  <article
                    key={bill._id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/40 p-4 transition hover:border-slate-300"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-slate-900">
                            {meterObj ? meterObj.label : 'Meter'}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {meterObj ? `#${meterObj.meterNumber} • ${meterObj.city}` : 'Saved Bill'} • Period:{' '}
                            <span className="font-medium text-slate-700">
                              {bill.billingPeriod}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            title={isAiAnalyzed ? bill.modelVersion || 'gemini' : 'Manual entry'}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              isAiAnalyzed
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-slate-200/80 text-slate-700'
                            }`}
                          >
                            {isAiAnalyzed ? 'AI Analyzed' : 'Manual'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteBill(bill._id)}
                            className="rounded px-2 py-0.5 text-xs text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg bg-white p-3 border border-slate-200/70">
                        <div>
                          <p className="text-[11px] font-medium uppercase text-slate-500">
                            Units Consumed
                          </p>
                          <div className="mt-0.5 flex items-center gap-2">
                            <span className="text-lg font-bold text-slate-900">
                              {Number(bill.unitsConsumed || 0).toLocaleString()}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                isOverTarget
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {isOverTarget ? `Over ${targetUnits}` : `Target ${targetUnits}`}
                            </span>
                          </div>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium uppercase text-slate-500">
                            Total Amount
                          </p>
                          <p className="mt-0.5 text-lg font-bold text-blue-600">
                            Rs. {Number(bill.totalAmount || 0).toLocaleString()}
                          </p>
                        </div>
                      </div>

                      {bill.slabAlert && (
                        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          <strong className="font-semibold">Slab Alert:</strong> {bill.slabAlert}
                        </div>
                      )}

                      {Array.isArray(bill.adviceList) && bill.adviceList.length > 0 && (
                        <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
                          <p className="mb-1 text-xs font-semibold text-slate-700">
                            AI Energy-Saving Advice:
                          </p>
                          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-600">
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

