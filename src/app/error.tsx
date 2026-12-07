'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { LifeBuoy, RefreshCw, Home } from 'lucide-react';
import { reportIssue } from '@/lib/issues/client';
import { openReportProblem } from '@/components/issues/IssueReporter';

/** أي صفحة وقعت: العميل يشوف رسالة هادية، والتفاصيل تروح لقسم «المشاكل» */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    const e = error instanceof Error ? error : new Error(String(error));
    reportIssue({
      kind: 'error',
      title: `الصفحة وقعت: ${e.message}`.slice(0, 200),
      message: e.stack || '',
      details: { where: 'error-boundary', digest: (e as Error & { digest?: string }).digest || null },
    });
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl border border-gray-100 shadow-xl p-8 text-center space-y-4 animate-pop-in">
        <span className="mx-auto w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
          <LifeBuoy className="w-8 h-8" />
        </span>
        <h1 className="text-xl font-black text-gray-900">حصل حاجة مش مظبوطة عندنا</h1>
        <p className="text-sm text-gray-600 leading-relaxed">المشكلة وصلت لفريقنا تلقائياً وهنحلّها في أسرع وقت. جرّب تاني دلوقتي، ولو فضلت احكيلنا.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => retry()} className="py-3 rounded-2xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-1.5">
            <RefreshCw className="w-4 h-4" /> جرّب تاني
          </button>
          <Link href="/" className="py-3 rounded-2xl bg-slate-100 text-slate-700 text-sm font-bold flex items-center justify-center gap-1.5">
            <Home className="w-4 h-4" /> الرئيسية
          </Link>
        </div>
        <button type="button" onClick={openReportProblem} className="text-xs font-bold text-indigo-600 hover:underline">
          احكيلنا اللي حصل
        </button>
      </div>
    </div>
  );
}
