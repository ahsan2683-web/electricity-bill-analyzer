'use client';

import Link from 'next/link';
import SettingsPanel from '@/components/SettingsPanel';

export default function SettingsDrawer({ open, onClose, meters = null, bills = null }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
        role="dialog"
        aria-label="VoltLens Settings Drawer"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              VoltLens Settings
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Changes save automatically in your browser
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/settings"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-slate-800"
            >
              Full Page
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <SettingsPanel meters={meters} bills={bills} compact />
        </div>
      </div>
    </div>
  );
}
