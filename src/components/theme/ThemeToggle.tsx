'use client';

import React, { useEffect, useState } from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'nutq-theme';

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(pref: ThemePref) {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1220' : '#f8fafc');
}

/** زرار الوضع الداكن: فاتح ← داكن ← حسب الجهاز */
export default function ThemeToggle({ className = '', withLabel = false }: { className?: string; withLabel?: boolean }) {
  const [pref, setPref] = useState<ThemePref>('system');

  useEffect(() => {
    setPref(readPref());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => readPref() === 'system' && applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const next = (e: React.MouseEvent<HTMLButtonElement>) => {
    const order: ThemePref[] = ['light', 'dark', 'system'];
    const n = order[(order.indexOf(pref) + 1) % order.length];
    setPref(n);
    try {
      if (n === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, n);
    } catch {
      /* التخزين مقفول: نطبق الوضع للصفحة دي بس */
    }
    const root = document.documentElement;
    const willBeDark = n === 'dark' || (n === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (willBeDark === root.classList.contains('dark')) return applyTheme(n);

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (reduce || !doc.startViewTransition) {
      // متصفحات من غير View Transitions: تبديل ناعم للألوان
      root.classList.add('theme-fade');
      applyTheme(n);
      window.setTimeout(() => root.classList.remove('theme-fade'), 500);
      return;
    }
    // دايرة بتكبر من مكان الزرار وتكشف الوضع الجديد على الصفحة كلها
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const t = doc.startViewTransition(() => applyTheme(n));
    t.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 700, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      })
      .catch(() => {});
  };

  const Icon = pref === 'dark' ? Moon : pref === 'light' ? Sun : Monitor;
  const label = pref === 'dark' ? 'الوضع الداكن' : pref === 'light' ? 'الوضع الفاتح' : 'حسب الجهاز';
  return (
    <button
      type="button"
      onClick={next}
      aria-label={`المظهر: ${label} (اضغط للتغيير)`}
      title={label}
      className={`flex items-center gap-2 rounded-xl text-gray-600 hover:bg-gray-100 transition-colors ${withLabel ? 'px-3 py-2.5 text-sm font-bold w-full' : 'p-2'} ${className}`}
    >
      <Icon key={pref} className="w-5 h-5 shrink-0 theme-icon-in" />
      {withLabel && <span>{label}</span>}
    </button>
  );
}

/** سكربت صغير بيتنفذ قبل رسم الصفحة عشان مايحصلش وميض أبيض في الوضع الداكن */
export const THEME_BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem('${KEY}');var d=p==='dark'||(p!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
