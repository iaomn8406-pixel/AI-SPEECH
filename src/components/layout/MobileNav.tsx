'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Home, Sparkles, Bot, UserCircle2, Video, Stethoscope, ShieldAlert, Crown, Users, Gamepad2 } from 'lucide-react';
import Link from 'next/link';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { pageKeyForHref } from '@/lib/site/pages';
import { usePageVisibility } from '@/lib/site/use-page-visible';

export default function MobileNav() {
  const pathname = usePathname();
  useStoreVersion();
  const isVisible = usePageVisibility();
  const role = AppStore.getProfile()?.role;

  // إخفاء الشريط داخل الجلسة التفاعلية لتركيز الطفل
  if (pathname.startsWith('/sessions/') && pathname.split('/').length > 2) return null;

  const tabs =
    role === 'specialist'
      ? [
          { href: '/', label: 'الرئيسية', icon: Home },
          { href: '/videos', label: 'فيديوهات', icon: Video },
          { href: '/specialist', label: 'لوحتي', icon: Stethoscope, isCenter: true },
          { href: '/specialists', label: 'الأخصائيين', icon: Users },
          { href: '/account', label: 'حسابي', icon: UserCircle2 },
        ]
      : role === 'admin'
        ? [
            { href: '/', label: 'الرئيسية', icon: Home },
            { href: '/sessions', label: 'الجلسات', icon: Sparkles },
            { href: '/admin', label: 'الإدارة', icon: ShieldAlert, isCenter: true },
            { href: '/videos', label: 'فيديوهات', icon: Video },
            { href: '/admin/plans', label: 'الباقات', icon: Crown },
          ]
        : role === 'parent'
          ? [
              { href: '/', label: 'الرئيسية', icon: Home },
              { href: '/sessions', label: 'الجلسات', icon: Sparkles },
              { href: '/parent/consultation', label: 'استشر AI', icon: Bot, isCenter: true },
              AppStore.getSettings().student_features?.enabled === false ? { href: '/videos', label: 'فيديوهات', icon: Video } : { href: '/parent/kids', label: 'ركن البطل', icon: Gamepad2 },
              { href: '/parent', label: 'لوحتي', icon: UserCircle2 },
            ]
          : [
              { href: '/', label: 'الرئيسية', icon: Home },
              { href: '/specialists', label: 'الأخصائيين', icon: Users },
              { href: '/register', label: 'ابدأ مجاناً', icon: Sparkles, isCenter: true },
              { href: '/pricing', label: 'الباقات', icon: Crown },
              { href: '/login', label: 'دخول', icon: UserCircle2 },
            ];

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-lg border-t border-indigo-100 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] pb-safe">
      <div className="flex items-center justify-around h-16 px-1">
        {tabs
          .filter((t) => {
            const key = pageKeyForHref(t.href);
            return !key || isVisible(key) === true;
          })
          .map((tab) => {
          const isActive = pathname === tab.href;
          const Icon = tab.icon;
          if (tab.isCenter) {
            return (
              <Link key={tab.href} href={tab.href} className="relative -top-5 flex flex-col items-center group">
                <div className="w-13 h-13 rounded-full bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 flex items-center justify-center text-white shadow-lg shadow-indigo-300 group-active:scale-95 transition-transform">
                  <Icon className="w-6 h-6 text-yellow-200" />
                </div>
                <span className="text-[11px] font-extrabold text-indigo-700 mt-1 whitespace-nowrap">{tab.label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center min-w-[56px] py-1 transition-colors ${
                isActive ? 'text-indigo-600 font-extrabold' : 'text-gray-500 hover:text-gray-900 font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 mb-1 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
              <span className="text-[10px] whitespace-nowrap">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
