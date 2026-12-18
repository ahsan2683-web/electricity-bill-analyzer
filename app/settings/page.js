'use client';

import Link from 'next/link';
import Navbar from '@/components/Navbar';
import SettingsPanel from '@/components/SettingsPanel';
import SignInScreen from '@/components/SignInScreen';
import { useApp } from '@/components/AppProvider';

export default function SettingsPage() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <Navbar />
        <main className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-slate-500">
          Loading Settings...
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <Navbar />
        <SignInScreen />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Settings &amp; Preferences
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Profile, AI language, image compression, DISCO target, spike alert %, theme aur data
              export manage karein.
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Back to Dashboard
          </Link>
        </div>

        <SettingsPanel />
      </main>
    </div>
  );
}

