'use client';

import React from 'react';
import { notFound } from 'next/navigation';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { SetupRequired } from '@/components/auth/AuthGuard';

/**
 * لوحة الإدارة محمية 3 مرات: proxy.ts على السيرفر (404 لغير الأدمن) + هنا + RLS في قاعدة البيانات.
 * غير الأدمن بيشوف صفحة "غير موجودة" عادية — مفيش أي تلميح.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { ready } = useStoreVersion();
  if (!AppStore.isConfigured()) return <SetupRequired />;
  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  const p = AppStore.getProfile();
  if (!p || p.role !== 'admin' || p.is_suspended) notFound();
  return <>{children}</>;
}
