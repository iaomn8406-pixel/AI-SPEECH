'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { HelpCircle, X, Lightbulb, LifeBuoy } from 'lucide-react';
import { guideFor, type PageGuide as Guide } from '@/lib/guides/pages';
import { openReportProblem } from '@/components/issues/IssueReporter';
import { AppStore } from '@/lib/store/app-store';

const seenKey = (g: Guide) => `nutq-guide:${g.match}:${g.v || 1}`;

/**
 * دليل الصفحة: «الصفحة دي بتاعة إيه وبتشتغل إزاي».
 * كمبيوتر: كارت تحت على الشمال. موبايل: لوحة من تحت. بيفتح لوحده أول مرة بس.
 */
export default function PageGuide() {
  const pathname = usePathname() || '/';
  const guide = guideFor(pathname);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [openFor, setOpenFor] = useState(pathname);
  const btnRef = useRef<HTMLButtonElement>(null);

  // صفحة جديدة: نقفل الدليل القديم
  if (openFor !== pathname) {
    setOpenFor(pathname);
    setOpen(false);
    setClosing(false);
  }

  useEffect(() => {
    if (!guide || guide.auto === false) return;
    const adminPage = pathname.startsWith('/admin');
    const t = setTimeout(() => {
      // الأدمن مايتزعجش بدليل العملاء
      if (!adminPage && AppStore.isAdmin()) return;
      try {
        if (localStorage.getItem(seenKey(guide))) return;
        localStorage.setItem(seenKey(guide), '1');
      } catch {
        return;
      }
      setOpen(true);
    }, 1200);
    return () => clearTimeout(t);
  }, [guide, pathname]);

  const close = () => {
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
      btnRef.current?.focus();
    }, 220);
  };

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);

  if (!guide) return null;

  return (
    <>
      {!open && (
        <button
          ref={btnRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="إزاي الصفحة دي بتشتغل؟"
          className="nutq-guide-fab fixed z-[60] left-4 lg:left-6 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6 group flex items-center gap-2 h-11 pl-3 pr-3 lg:pr-4 rounded-full bg-white/90 backdrop-blur-md border border-indigo-100 shadow-lg shadow-indigo-900/10 text-indigo-700 font-bold text-sm hover:shadow-xl hover:-translate-y-0.5 transition-all"
        >
          <HelpCircle className="w-5 h-5" />
          <span className="hidden lg:inline">إزاي تستخدمها؟</span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-[110] lg:inset-auto lg:left-6 lg:bottom-6 pointer-events-none" role="dialog" aria-modal="false" aria-labelledby="nutq-guide-title">
          {/* خلفية على الموبايل بس */}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={close}
            className={`lg:hidden absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] pointer-events-auto ${closing ? 'nutq-fade-out' : 'nutq-fade-in'}`}
          />
          <section
            className={`pointer-events-auto absolute lg:static bottom-0 inset-x-0 lg:w-[380px] max-h-[85vh] overflow-y-auto bg-white rounded-t-3xl lg:rounded-3xl shadow-2xl border border-gray-100 p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
              closing ? 'nutq-guide-out' : 'nutq-guide-in'
            }`}
          >
            <div className="lg:hidden mx-auto mb-3 h-1.5 w-12 rounded-full bg-gray-200" aria-hidden />
            <div className="flex items-start gap-3">
              <span className="shrink-0 w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center shadow-md shadow-indigo-600/30">
                <HelpCircle className="w-6 h-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-indigo-600">إزاي تستخدم الصفحة دي</p>
                <h2 id="nutq-guide-title" className="text-lg font-black text-gray-900 leading-tight">
                  {guide.title}
                </h2>
              </div>
              <button type="button" onClick={close} aria-label="إغلاق" className="shrink-0 w-9 h-9 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center hover:bg-gray-200">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-3 text-sm text-gray-600 leading-relaxed">{guide.what}</p>

            <ol className="mt-4 space-y-2.5">
              {guide.steps.map((s, i) => (
                <li key={i} className="nutq-guide-step flex items-start gap-3" style={{ animationDelay: `${120 + i * 70}ms` }}>
                  <span className="shrink-0 w-7 h-7 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black flex items-center justify-center border border-indigo-100">{(i + 1).toLocaleString('ar-EG')}</span>
                  <span className="text-sm text-gray-800 leading-relaxed pt-1">{s}</span>
                </li>
              ))}
            </ol>

            {guide.tip && (
              <p className="mt-4 flex items-start gap-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-100 rounded-2xl p-3 leading-relaxed">
                <Lightbulb className="w-4 h-4 shrink-0 text-amber-500" /> {guide.tip}
              </p>
            )}

            <div className="mt-5 flex items-center gap-2">
              <button type="button" onClick={close} className="flex-1 py-3 rounded-2xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition-colors">
                تمام، فهمت
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  setTimeout(openReportProblem, 240);
                }}
                className="py-3 px-4 rounded-2xl bg-slate-100 text-slate-700 text-sm font-bold flex items-center gap-1.5 hover:bg-slate-200 transition-colors"
              >
                <LifeBuoy className="w-4 h-4" /> عندي مشكلة
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
