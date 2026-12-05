'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { Session } from '@/types/models';
import SessionPlayer from '@/components/session/SessionPlayer';
import NoChildState from '@/components/parent/NoChildState';
import { Loader2, Gauge, SearchX } from 'lucide-react';

function Loading({ text }: { text: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-indigo-50 p-4">
      <div className="flex items-center gap-3 bg-white p-6 rounded-3xl shadow-md border border-indigo-100">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
        <span className="text-sm font-bold text-gray-700">{text}</span>
      </div>
    </div>
  );
}

function SessionPlayContent() {
  const params = useParams();
  const sessionId = params?.id as string;
  const { ready, version } = useStoreVersion();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  // نتحقق من حد الجلسات مرة واحدة عند فتح الجلسة
  const [quota, setQuota] = useState<ReturnType<typeof AppStore.checkFeature> | null>(null);

  useEffect(() => {
    if (!ready || !sessionId) return;
    setSession(AppStore.getSessionById(sessionId) || null);
    setQuota((q) => q || AppStore.checkFeature('interactive_sessions'));
  }, [ready, version, sessionId]);

  if (!ready || session === undefined || !quota) return <Loading text="جاري تجهيز الجلسة التفاعلية..." />;

  const role = AppStore.getUserRole();
  if (role === 'parent' && !AppStore.getActiveChild()) return <NoChildState />;

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 shadow-xl text-center space-y-3">
          <SearchX className="w-10 h-10 mx-auto text-gray-400" />
          <h1 className="text-lg font-black">الجلسة غير موجودة</h1>
          <Link href="/sessions" className="inline-block px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">
            تصفح الجلسات
          </Link>
        </div>
      </div>
    );
  }

  if (role === 'parent' && !quota.allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 shadow-xl text-center space-y-4 border border-indigo-100">
          <Gauge className="w-10 h-10 mx-auto text-indigo-600" />
          <h1 className="text-lg font-black">
            {quota.reason === 'limit' ? `أكملت ${quota.used} جلسات هذا الأسبوع` : 'الجلسات غير متاحة في باقتك'}
          </h1>
          <p className="text-sm text-gray-600">
            باقتك الحالية تسمح بـ {quota.limit} جلسات أسبوعياً. رقّي الباقة لتدريب يومي بلا حدود.
          </p>
          <div className="flex flex-col gap-2">
            <Link href="/pricing" className="px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-sm font-black">
              عرض الباقات
            </Link>
            <Link href="/parent" className="text-xs text-gray-500 font-bold py-2">
              العودة للوحتي
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <SessionPlayer session={session} />;
}

export default function SessionPlayPage() {
  return (
    <Suspense fallback={<Loading text="جاري تحميل الجلسة..." />}>
      <SessionPlayContent />
    </Suspense>
  );
}
