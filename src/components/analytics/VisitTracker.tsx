'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { AppStore } from '@/lib/store/app-store';

const rid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** بيسجل كل صفحة بيزورها الزائر (رقم عشوائي، من غير بيانات شخصية) — الأدمن مابيتحسبش */
export default function VisitTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin')) return;
    const t = setTimeout(() => {
      if (AppStore.isAdmin()) return;
      try {
        let visitor = localStorage.getItem('nutq-vid');
        if (!visitor) {
          visitor = rid();
          localStorage.setItem('nutq-vid', visitor);
        }
        // أول صفحة في الزيارة: نحفظ جه منين (referrer + utm) عشان كل صفحات الزيارة تتحسب على نفس المصدر
        let session = sessionStorage.getItem('nutq-sid');
        if (!session) {
          session = rid();
          const q = new URLSearchParams(window.location.search);
          sessionStorage.setItem('nutq-sid', session);
          sessionStorage.setItem(
            'nutq-src',
            JSON.stringify({
              referrer: document.referrer || '',
              utm_source: q.get('utm_source') || '',
              utm_medium: q.get('utm_medium') || '',
              utm_campaign: q.get('utm_campaign') || '',
            })
          );
        }
        const src = JSON.parse(sessionStorage.getItem('nutq-src') || '{}');
        const body = JSON.stringify({ visitor_id: visitor, session_id: session, path: pathname, ...src });
        if (navigator.sendBeacon) navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }));
        else fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
      } catch {
        /* التخزين مقفول: من غير تتبع */
      }
    }, 800);
    return () => clearTimeout(t);
  }, [pathname]);

  return null;
}
