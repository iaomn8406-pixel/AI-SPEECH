'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LifeBuoy, X, RefreshCw, MessageSquareWarning, CheckCircle2, Loader2 } from 'lucide-react';
import { addCrumb, isUserSideError, onPlatformProblem, reportIssue } from '@/lib/issues/client';
import { AppStore } from '@/lib/store/app-store';

const SB_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').host;
  } catch {
    return '';
  }
})();

let installed = false;

/** بيلقط أي خطأ بيحصل عند العميل ويبعته لقسم «المشاكل»، ويعرض بوب أب ودّي من غير ما يقول السبب */
function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (e) => {
    const msg = e.message || String(e.error || '');
    if (!msg || /ResizeObserver loop|Script error\.?$/i.test(msg)) return;
    const userSide = isUserSideError(msg);
    reportIssue({
      kind: 'error',
      title: msg.slice(0, 200),
      message: (e.error as Error | undefined)?.stack || `${e.filename}:${e.lineno}:${e.colno}`,
      details: { where: 'window.onerror', source: e.filename, line: e.lineno, col: e.colno, user_side: userSide },
      popup: !userSide,
    });
  });

  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as Error | string | undefined;
    const msg = typeof r === 'string' ? r : r?.message || String(r);
    if (!msg || /AbortError|aborted/i.test(msg)) return;
    const userSide = isUserSideError(msg);
    reportIssue({
      kind: 'error',
      title: msg.slice(0, 200),
      message: typeof r === 'object' ? r?.stack || '' : '',
      details: { where: 'unhandledrejection', user_side: userSide },
      // رفض المايك/الكاميرا أو النت الفاصل: نسجلها بس من غير بوب أب
      popup: false,
    });
  });

  // أي طلب للسيرفر رجع بخطأ من عندنا (5xx) أو رفض غريب من قاعدة البيانات
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET') || 'GET').toUpperCase();
    let u: URL | null = null;
    try {
      u = new URL(url, window.location.href);
    } catch {
      /* */
    }
    const ours = !!u && u.origin === window.location.origin && u.pathname.startsWith('/api/') && !/^\/api\/(issues|track)/.test(u.pathname);
    const db = !!u && !!SB_HOST && u.host === SB_HOST && !u.pathname.startsWith('/auth/');
    const started = performance.now();
    try {
      const res = await orig(input, init);
      if (ours || db) {
        const endpoint = `${method} ${u!.pathname}`;
        addCrumb('api', `${endpoint} → ${res.status}`);
        // 401/402/403/429 من الـ API بتاعنا = حدود الباقة أو تسجيل الدخول (مش مشكلة)
        // 503 = الميزة مش متاحة دلوقتي بقصد (زي صوت السيرفر مش متظبط) والواجهة بترجع لبديل لوحدها — مش عطل
        const serverBug = res.status >= 500 && res.status !== 503;
        // طلبات الـ AI ليها بديل جوه الشاشة نفسها، فبنسجلها بس من غير بوب أب يقطع على الطفل
        const aiCall = ours && u!.pathname.startsWith('/api/ai/');
        const dbBug = db && [400, 403, 404, 409].includes(res.status) && !u!.pathname.startsWith('/storage/');
        if (serverBug || dbBug) {
          let body = '';
          try {
            body = (await res.clone().text()).slice(0, 1200);
          } catch {
            /* */
          }
          // رسائل مقصودة من قاعدة البيانات (حد الباقة، مش مسموح...) مش أعطال
          if (!serverBug && /"code"\s*:\s*"P0001"/.test(body)) return res;
          reportIssue({
            kind: 'api',
            title: `${endpoint} رجّع ${res.status}`,
            message: body,
            details: { endpoint, status: res.status, ms: Math.round(performance.now() - started), table: db ? u!.pathname.replace('/rest/v1/', '') : undefined },
            popup: serverBug && !aiCall,
          });
        }
      }
      return res;
    } catch (err) {
      if ((ours || db) && navigator.onLine && !(err instanceof DOMException && err.name === 'AbortError')) {
        addCrumb('api', `${method} ${u!.pathname} → فشل الاتصال`);
      }
      throw err;
    }
  };

  // آخر حاجات داسها العميل (من غير ما نسجل أي حاجة كتبها)
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement)?.closest?.('button, a, [role="button"], [role="tab"]') as HTMLElement | null;
      if (!el) return;
      const label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (label) addCrumb('click', label);
    },
    { capture: true, passive: true }
  );
}

export default function IssueReporter() {
  const pathname = usePathname();
  const [open, setOpen] = useState<null | 'problem' | 'report'>(null);

  useEffect(() => {
    install();
    const off = onPlatformProblem(() => setOpen((o) => o || 'problem'));
    const onReport = () => setOpen('report');
    window.addEventListener('nutq:report-problem', onReport);
    return () => {
      off();
      window.removeEventListener('nutq:report-problem', onReport);
    };
  }, []);

  useEffect(() => {
    if (pathname) addCrumb('nav', pathname);
  }, [pathname]);

  if (!open) return null;
  return <ProblemDialog mode={open} onClose={() => setOpen(null)} />;
}

/** يفتح نموذج «بلّغ عن مشكلة» من أي مكان */
export function openReportProblem() {
  window.dispatchEvent(new Event('nutq:report-problem'));
}

function ProblemDialog({ mode: initial, onClose }: { mode: 'problem' | 'report'; onClose: () => void }) {
  const [mode, setMode] = useState(initial);
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const isAdmin = AppStore.isAdmin();

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const send = async () => {
    if (text.trim().length < 3) return;
    setState('sending');
    await reportIssue({ kind: 'report', title: text.trim().split('\n')[0].slice(0, 120), message: text.trim(), details: { where: 'بلاغ من العميل' } });
    setState('sent');
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="nutq-problem-title">
      <button type="button" aria-label="إغلاق" onClick={onClose} className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm nutq-fade-in" />
      <div className="relative w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] nutq-sheet-in">
        <button type="button" onClick={onClose} aria-label="إغلاق" className="absolute top-4 left-4 w-9 h-9 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center hover:bg-gray-200">
          <X className="w-4 h-4" />
        </button>

        {state === 'sent' ? (
          <div className="text-center space-y-3 py-4">
            <span className="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7" />
            </span>
            <h2 className="text-lg font-black text-gray-900">وصلنا، شكراً ليك 💚</h2>
            <p className="text-sm text-gray-600 leading-relaxed">فريقنا هيشوف الموضوع ويحلّه في أسرع وقت.</p>
            <button type="button" onClick={onClose} className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-bold">
              تمام
            </button>
          </div>
        ) : mode === 'problem' ? (
          <div className="space-y-4">
            <span className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <LifeBuoy className="w-7 h-7" />
            </span>
            <div className="space-y-1.5">
              <h2 id="nutq-problem-title" className="text-lg font-black text-gray-900">
                حصل حاجة مش مظبوطة عندنا
              </h2>
              <p className="text-sm text-gray-600 leading-relaxed">
                متقلقش، المشكلة دي وصلت لفريقنا تلقائياً وهنحلّها في أسرع وقت. ممكن تجرّب تاني دلوقتي، ولو حابب تحكيلنا كنت بتعمل إيه هيساعدنا نحلها أسرع.
              </p>
              {isAdmin && <p className="text-[11px] font-bold text-amber-600">(إنت أدمن: التفاصيل في لوحة الإدارة ← المشاكل)</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => window.location.reload()} className="py-3 rounded-2xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-1.5">
                <RefreshCw className="w-4 h-4" /> جرّب تاني
              </button>
              <button type="button" onClick={() => setMode('report')} className="py-3 rounded-2xl bg-slate-100 text-slate-700 text-sm font-bold flex items-center justify-center gap-1.5">
                <MessageSquareWarning className="w-4 h-4" /> احكيلنا
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <span className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <MessageSquareWarning className="w-7 h-7" />
            </span>
            <div className="space-y-1.5">
              <h2 id="nutq-problem-title" className="text-lg font-black text-gray-900">
                بلّغ عن مشكلة
              </h2>
              <p className="text-sm text-gray-600 leading-relaxed">اكتب باختصار كنت عايز تعمل إيه وإيه اللي حصل. لو المشكلة من المنصة هنحلّها ونبلّغك.</p>
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              maxLength={2000}
              autoFocus
              placeholder="مثلاً: دوست على بدء المكالمة ومفيش صوت طالع..."
              className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={send}
              disabled={text.trim().length < 3 || state === 'sending'}
              className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {state === 'sending' && <Loader2 className="w-4 h-4 animate-spin" />} إرسال
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
