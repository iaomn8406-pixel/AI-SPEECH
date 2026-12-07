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

  const next = () => {
    const order: ThemePref[] = ['light', 'dark', 'system'];
    const n = order[(order.indexOf(pref) + 1) % order.length];
    setPref(n);
    try {
      if (n === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, n);
    } catch {
      /* التخزين مقفول: نطبق الوضع للصفحة دي بس */
    }
    applyTheme(n);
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
      <Icon className="w-5 h-5 shrink-0" />
      {withLabel && <span>{label}</span>}
    </button>
  );
}

/** سكربت صغير بيتنفذ قبل رسم الصفحة عشان مايحصلش وميض أبيض في الوضع الداكن */
export const THEME_BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem('${KEY}');var d=p==='dark'||(p!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
