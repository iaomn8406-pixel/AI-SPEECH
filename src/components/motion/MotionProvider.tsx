'use client';

import { useEffect } from 'react';

/**
 * حركة الموقع كله من مكان واحد:
 * - العناصر بتظهر بنعومة وهي داخلة الشاشة أثناء التمرير (كروت، أقسام، صور).
 * - العناصر اللي في نفس الصف بتظهر ورا بعض (stagger).
 * - مفيش أي transform بيفضل بعد الحركة → النوافذ المنبثقة (fixed) متتأثرش.
 * - مش بنغيّر أي class أو style في الـ HTML (Web Animations API) → مفيش تعارض مع React.
 * - لو الجهاز مفعّل "تقليل الحركة" مفيش أي حركة.
 */
const SELECTOR = [
  'main [data-reveal]',
  'main section',
  'main .rounded-3xl',
  'main .rounded-2xl.border',
  'main img',
  'main h2',
].join(',');

export default function MotionProvider() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const seen = new WeakSet<Element>();
    const delays = new WeakMap<Element, number>();
    // بنستخدم Web Animations API بدل ما نغيّر classes — عشان منلمسش أي attribute بتاع React
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          io.unobserve(el);
          el.animate(
            [
              { opacity: 0, transform: 'translateY(22px) scale(0.985)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 650, delay: delays.get(el) || 0, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
          );
        }
      },
      // بيبدأ قبل ما العنصر يدخل الشاشة بشوية → مفيش وميض
      { rootMargin: '0px 0px 12% 0px', threshold: 0 }
    );

    const scan = () => {
      const vh = window.innerHeight;
      document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (el.closest('.fixed, header, nav, [data-no-reveal]')) return;
        const r = el.getBoundingClientRect();
        if (r.top < vh || r.height === 0) return; // اللي ظاهر أول ما الصفحة تفتح بيستخدم حركة الدخول
        // لو أبوه هيتحرك، مفيش داعي يتحرك هو كمان
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (delays.has(p)) return;
        const siblings = el.parentElement ? Array.from(el.parentElement.children) : [];
        delays.set(el, Math.min(Math.max(0, siblings.indexOf(el)) % 6, 5) * 70);
        io.observe(el);
      });
    };

    // نستنى الصفحة تخلص تحميل (hydration) قبل أول فحص
    const first = setTimeout(scan, 400);
    // المحتوى بيتحمّل بعد البيانات — نراقب العناصر الجديدة
    let t: ReturnType<typeof setTimeout> | null = null;
    const mo = new MutationObserver(() => {
      if (t) clearTimeout(t);
      t = setTimeout(scan, 80);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      clearTimeout(first);
      io.disconnect();
      mo.disconnect();
      if (t) clearTimeout(t);
    };
  }, []);

  return null;
}
