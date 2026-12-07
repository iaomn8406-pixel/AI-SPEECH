'use client';

import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSlogan?: boolean;
}

/**
 * شعار نُطق: أيقونة الطفلين في فقاعة الكلام + اسم المنصة بلون الهوية.
 * فيها نسخة فاتحة ونسخة غامقة للأيقونة، والوضع الداكن بيعرض الغامقة.
 */
export default function BrandLogo({ size = 'md', showSlogan = true }: BrandLogoProps) {
  const iconSize = { sm: 'w-9 h-9', md: 'w-11 h-11 sm:w-12 sm:h-12', lg: 'w-16 h-16' }[size];
  const titleSize = { sm: 'text-xl', md: 'text-2xl sm:text-3xl', lg: 'text-4xl sm:text-5xl' }[size];

  return (
    <div className="flex items-center gap-2.5 group">
      {/* الأيقونة الفاتحة والغامقة: كل وضع بيظهر نسخته */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/icon-128.png"
        alt=""
        width={128}
        height={128}
        className={`${iconSize} object-contain shrink-0 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3 dark:hidden`}
        draggable={false}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/icon-dark-128.png"
        alt=""
        width={128}
        height={128}
        className={`${iconSize} object-contain shrink-0 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3 hidden dark:block`}
        draggable={false}
      />
      <div className="flex flex-col justify-center">
        <span className={`font-black ${titleSize} leading-[1.25] text-[#0E8478] dark:text-[#2EC4B0] select-none`}>نُطق</span>
        {showSlogan && (
          <span className="text-[10px] sm:text-xs text-[#C9462A] dark:text-[#FF8A6B] font-bold mt-0.5 hidden sm:inline select-none">
            منصة الذكاء الاصطناعي لتأهيل الأطفال
          </span>
        )}
      </div>
    </div>
  );
}
