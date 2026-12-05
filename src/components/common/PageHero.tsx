'use client';

import React, { useState } from 'react';

/**
 * بانر الصفحات الموحّد بالصورة:
 * - كمبيوتر: الشخصيات في الشمال، والنص في عمود على اليمين (RTL) فوق تدرج غامق.
 * - موبايل: النص فوق، والشخصيات تحت ظاهرة بالكامل.
 * لو الصورة مش موجودة: بيرجع للتدرج اللوني (fallback) من غير أي كسر.
 */
interface PageHeroProps {
  art: string;
  fallback: string; // كلاسات التدرج الاحتياطي
  tone?: 'indigo' | 'emerald' | 'purple';
  badge?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode; // أزرار / إحصائيات
}

const SHADES = {
  indigo: { desk: 'md:from-indigo-950/90 md:via-indigo-950/55', mob: 'from-indigo-950/90 via-indigo-950/60' },
  purple: { desk: 'md:from-purple-950/90 md:via-purple-950/55', mob: 'from-purple-950/90 via-purple-950/60' },
  emerald: { desk: 'md:from-emerald-950/90 md:via-emerald-950/55', mob: 'from-emerald-950/90 via-emerald-950/60' },
};

export default function PageHero({ art, fallback, tone = 'indigo', badge, title, description, children }: PageHeroProps) {
  const [hasArt, setHasArt] = useState(true);
  const shade = SHADES[tone];

  return (
    <section
      className={`relative isolate overflow-hidden rounded-3xl shadow-xl text-white ${fallback} ${
        hasArt ? 'min-h-[540px] sm:min-h-[640px] md:min-h-[320px] lg:min-h-[360px]' : ''
      } flex`}
    >
      {hasArt && (
        <>
          <picture className="absolute inset-0 -z-20 pointer-events-none select-none" aria-hidden>
            <source media="(min-width: 768px)" srcSet={`/images/banners/${art}-desktop.jpg`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/images/banners/${art}-mobile.jpg`}
              alt=""
              loading="eager"
              decoding="async"
              onError={() => setHasArt(false)}
              className="w-full h-full object-cover object-bottom md:object-left"
            />
          </picture>
          {/* موبايل: غامق فوق بس — كمبيوتر: غامق يمين بس */}
          <div
            className={`absolute inset-x-0 top-0 h-[62%] -z-10 bg-gradient-to-b ${shade.mob} to-transparent md:inset-y-0 md:inset-x-auto md:right-0 md:h-full md:w-[68%] md:bg-gradient-to-l ${shade.desk} md:to-transparent`}
            aria-hidden
          />
        </>
      )}

      <div className="relative w-full md:w-[58%] lg:w-[52%] p-5 sm:p-8 lg:p-10 flex flex-col justify-start md:justify-center gap-3 [text-shadow:0_2px_14px_rgba(0,0,0,0.35)]">
        {badge && (
          <div className="self-start inline-flex items-center gap-2 bg-white/15 backdrop-blur-md border border-white/20 px-3.5 py-1.5 rounded-full text-xs font-black [text-shadow:none]">
            {badge}
          </div>
        )}
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black leading-snug">{title}</h1>
        {description && <p className="text-sm text-white/90 leading-relaxed max-w-xl line-clamp-4 md:line-clamp-none">{description}</p>}
        {children && <div className="pt-1 flex flex-wrap gap-2 [text-shadow:none]">{children}</div>}
      </div>
    </section>
  );
}
