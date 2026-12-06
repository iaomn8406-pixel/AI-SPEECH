'use client';

import React from 'react';
import Link from 'next/link';
import { EyeOff } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { pageEnabled, type PageKey } from '@/lib/site/pages';

/** بيقفل الصفحة لو الأدمن مخفيها (الأدمن نفسه بيشوفها عادي مع تنبيه صغير) */
export default function PageGate({ page, children }: { page: PageKey; children: React.ReactNode }) {
  const { ready } = useStoreVersion();
  if (!ready) return <>{children}</>;
  const on = pageEnabled(AppStore.getSettings().page_visibility, page);
  if (on) return <>{children}</>;
  if (AppStore.isAdmin()) {
    return (
      <>
        <div className="fixed top-20 inset-x-0 z-40 flex justify-center pointer-events-none px-4">
          <span className="px-3 py-1.5 rounded-full bg-amber-500 text-white text-xs font-black shadow-lg flex items-center gap-1.5">
            <EyeOff className="w-3.5 h-3.5" /> الصفحة دي مخفية عن المستخدمين
          </span>
        </div>
        {children}
      </>
    );
  }
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center bg-slate-50">
      <EyeOff className="w-10 h-10 text-gray-400" />
      <h1 className="text-xl font-black text-gray-900">الصفحة دي مش متاحة حالياً</h1>
      <p className="text-sm text-gray-500">هتبقى متاحة قريب إن شاء الله.</p>
      <Link href="/" className="mt-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">
        الرجوع للرئيسية
      </Link>
    </div>
  );
}
