'use client';

import React, { useState } from 'react';

/**
 * صورة خلفية للبانر (موبايل + كمبيوتر) بتتحط ورا النص.
 * الملفات: public/images/banners/{name}-desktop.jpg و {name}-mobile.jpg
 * لو الصورة مش موجودة، البانر بيفضل بلونه الأصلي من غير أي كسر.
 * الحاوية لازم يكون عليها: relative isolate overflow-hidden
 */
export default function BannerArt({ name, tone = 'dark' }: { name: string; tone?: 'dark' | 'emerald' }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  const shade = tone === 'emerald' ? 'from-emerald-950/85 via-emerald-950/55' : 'from-slate-950/85 via-indigo-950/50';
  return (
    <>
      <picture className="absolute inset-0 -z-10 pointer-events-none select-none" aria-hidden>
        <source media="(min-width: 768px)" srcSet={`/images/banners/${name}-desktop.jpg`} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/images/banners/${name}-mobile.jpg`}
          alt=""
          onError={() => setOk(false)}
          className="w-full h-full object-cover object-bottom md:object-left animate-fade-in"
        />
      </picture>
      {/* تدرج غامق ناحية النص: فوق في الموبايل، يمين في الكمبيوتر */}
      <div className={`absolute inset-0 -z-10 bg-gradient-to-b md:bg-gradient-to-l ${shade} to-transparent`} aria-hidden />
    </>
  );
}
