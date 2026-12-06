'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { TOGGLEABLE_PAGES, pageEnabled, type PageKey } from '@/lib/site/pages';
import { Eye, EyeOff, Loader2, LayoutTemplate, ExternalLink } from 'lucide-react';

/** الأدمن: إظهار وإخفاء صفحات الموقع */
export default function AdminSitePage() {
  useStoreVersion();
  const vis = AppStore.getSettings().page_visibility;
  const [busy, setBusy] = useState<PageKey | null>(null);
  const [error, setError] = useState('');

  const toggle = async (key: PageKey, on: boolean) => {
    setBusy(key);
    setError('');
    try {
      await AppStore.setPageVisibility(key, on);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6 pb-24 lg:pb-8">
        <AdminNav />
        <div className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-1">
          <h1 className="text-xl font-black text-gray-900 flex items-center gap-2">
            <LayoutTemplate className="w-5 h-5 text-indigo-600" /> صفحات الموقع
          </h1>
          <p className="text-sm text-gray-500">
            الصفحة المخفية بتختفي من القوايم، ولو حد فتح رابطها هيشوف «مش متاحة حالياً». انت كأدمن بتفضل تشوفها عشان تجهزها. الصفحات الجديدة (زي الكتب) بتبدأ مخفية لحد ما تفعّلها.
          </p>
        </div>
        {error && <p className="text-sm font-bold text-rose-600">{error}</p>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {TOGGLEABLE_PAGES.map((p) => {
            const on = pageEnabled(vis, p.key);
            return (
              <div key={p.key} className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-3">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${on ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-400'}`}>
                    {on ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="font-black text-gray-900 truncate">{p.label}</p>
                    <Link href={p.href} className="text-xs text-indigo-600 font-bold inline-flex items-center gap-1" dir="ltr">
                      {p.href} <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`${on ? 'إخفاء' : 'إظهار'} ${p.label}`}
                  disabled={busy === p.key}
                  onClick={() => toggle(p.key, !on)}
                  className={`relative w-14 h-8 rounded-full transition-colors shrink-0 ${on ? 'bg-emerald-500' : 'bg-gray-300'} disabled:opacity-60`}
                >
                  <span className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow flex items-center justify-center transition-all ${on ? 'right-1' : 'right-7'}`}>
                    {busy === p.key && <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-500" />}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
