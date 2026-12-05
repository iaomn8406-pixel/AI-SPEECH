'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Database, ShieldAlert, Ban } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import type { UserRole } from '@/types/models';

interface AuthGuardProps {
  children: React.ReactNode;
  roles?: UserRole[];
}

export function SetupRequired() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="max-w-lg w-full bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-amber-200 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
          <Database className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-black text-gray-900">قاعدة البيانات غير مربوطة بعد</h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          أضف متغيرات Supabase في ملف <code className="font-mono bg-gray-100 px-1 rounded">.env.local</code> (أو في Vercel) ثم شغّل ملف{' '}
          <code className="font-mono bg-gray-100 px-1 rounded">supabase/schema.sql</code> مرة واحدة من SQL Editor.
        </p>
        <div dir="ltr" className="text-left text-xs bg-slate-900 text-emerald-300 rounded-xl p-3 font-mono overflow-x-auto">
          NEXT_PUBLIC_SUPABASE_URL=...
          <br />
          NEXT_PUBLIC_SUPABASE_ANON_KEY=...
        </div>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export default function AuthGuard({ children, roles }: AuthGuardProps) {
  const { ready } = useStoreVersion();
  const router = useRouter();
  const profile = AppStore.getProfile();
  const configured = AppStore.isConfigured();

  useEffect(() => {
    if (ready && configured && !profile) {
      const here = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(here)}`);
    }
  }, [ready, configured, profile, router]);

  if (!configured) return <SetupRequired />;
  if (!ready || !profile) return <Spinner />;

  if (profile.is_suspended) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 shadow-xl border border-red-100 text-center space-y-3">
          <Ban className="w-10 h-10 mx-auto text-red-500" />
          <h2 className="text-xl font-black">تم إيقاف هذا الحساب</h2>
          <p className="text-sm text-gray-600">تواصل مع إدارة المنصة لمعرفة التفاصيل.</p>
          <button
            type="button"
            onClick={() => AppStore.logout().then(() => router.replace('/login'))}
            className="px-4 py-2 rounded-xl bg-gray-100 font-bold text-sm"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  if (roles && !roles.includes(profile.role) && profile.role !== 'admin') {
    const home = profile.role === 'specialist' ? '/specialist' : '/parent';
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 shadow-xl border border-red-100 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 mx-auto text-red-500" />
          <h2 className="text-xl font-black">هذه الصفحة غير متاحة لحسابك</h2>
          <a href={home} className="inline-block px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm">
            الذهاب للوحتي
          </a>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
