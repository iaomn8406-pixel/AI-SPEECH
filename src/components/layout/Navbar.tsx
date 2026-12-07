'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { Menu, X, ShieldAlert, Stethoscope, Bot, LogOut, Crown } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import BrandLogo from '@/components/common/BrandLogo';
import NotificationsBell from './NotificationsBell';
import MessagesIcon from './MessagesIcon';
import Link from 'next/link';
import { pageKeyForHref } from '@/lib/site/pages';
import { usePageVisibility } from '@/lib/site/use-page-visible';
import ThemeToggle from '@/components/theme/ThemeToggle';

export default function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // الهيدر بيستخبى لما تنزل في الصفحة ويرجع أول ما تطلع لفوق
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);
  useStoreVersion();
  const isVisible = usePageVisibility();

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const diff = y - lastY.current;
      if (y < 80) {
        setHidden(false);
        lastY.current = y;
      } else if (Math.abs(diff) > 8) {
        setHidden(diff > 0);
        lastY.current = y;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const profile = AppStore.getProfile();
  const isLoggedIn = Boolean(profile);
  const role = profile?.role;
  const activeChild = role === 'parent' ? AppStore.getActiveChild() : null;

  const handleLogout = async () => {
    await AppStore.logout();
    window.location.href = '/login';
  };

  const navLinks = [
    { href: '/', label: 'الرئيسية' },
    { href: '/sessions', label: 'الجلسات' },
    { href: '/videos', label: 'الفيديوهات' },
    { href: '/specialists', label: 'الأخصائيين' },
    { href: '/courses', label: 'الكورسات' },
    { href: '/books', label: 'الكتب' },
    { href: '/pricing', label: 'الباقات' },
    ...(role === 'admin' ? [{ href: '/admin', label: 'لوحة الإدارة' }] : []),
    ...(role === 'specialist' ? [{ href: '/specialist', label: 'لوحة الأخصائي' }] : []),
    ...(role === 'parent' ? [{ href: '/parent', label: 'لوحتي' }] : []),
  ].filter((l) => {
    const key = pageKeyForHref(l.href);
    return !key || isVisible(key) === true;
  });

  return (
    <>
    <header className={`sticky top-0 z-50 transition-transform duration-300 ease-out ${hidden && !mobileMenuOpen ? '-translate-y-full' : ''} bg-[rgba(255,255,255,0.28)] dark:bg-[rgba(7,13,26,0.28)] backdrop-blur-md border-b border-[rgba(18,150,138,0.12)] dark:border-[rgba(255,255,255,0.06)]`}>
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20 gap-2">
          <div className="flex items-center shrink-0 min-w-0">
            <Link href="/" className="group flex items-center">
              <BrandLogo size="md" showSlogan={true} />
            </Link>
          </div>

          <nav className="hidden xl:flex items-center gap-0.5 2xl:gap-1">
            {navLinks.map((link) => {
              const isActive = pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`relative px-2.5 2xl:px-3 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all after:absolute after:bottom-0.5 after:right-3 after:left-3 after:h-0.5 after:rounded-full after:bg-indigo-500 after:transition-transform after:duration-300 after:origin-center ${isActive ? 'after:scale-x-100' : 'after:scale-x-0 hover:after:scale-x-100'} ${
                    isActive ? 'bg-indigo-50 text-indigo-700 shadow-2xs' : 'text-gray-600 hover:text-indigo-600 hover:bg-gray-50'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle className="hidden sm:flex" />
            {!isLoggedIn ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  href="/login"
                  className="px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-bold text-gray-700 hover:text-indigo-600 hover:bg-indigo-50/60 rounded-xl transition-all whitespace-nowrap"
                >
                  دخول
                </Link>
                <Link
                  href="/register"
                  className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs sm:text-sm font-bold px-3 py-2 rounded-xl shadow-md shadow-indigo-200 hover:brightness-105 transition-all whitespace-nowrap"
                >
                  حساب جديد
                </Link>
              </div>
            ) : (
              <>
                {role === 'admin' ? (
                  <Link
                    href="/admin"
                    className="hidden sm:flex items-center gap-1.5 bg-amber-50 text-amber-900 border border-amber-200 px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                    <span>إدارة المنصة</span>
                  </Link>
                ) : role === 'specialist' ? (
                  <Link
                    href="/specialist"
                    className="hidden sm:flex items-center gap-1.5 bg-emerald-50 text-emerald-900 border border-emerald-200 px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap max-w-[180px]"
                  >
                    <Stethoscope className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{profile?.full_name}</span>
                  </Link>
                ) : activeChild ? (
                  <Link
                    href="/parent"
                    className="hidden md:flex items-center gap-2 bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-100 px-3 py-1.5 rounded-full hover:border-purple-300 transition-colors whitespace-nowrap max-w-[180px]"
                    title="الملف النشط حالياً"
                  >
                    <span className="text-base">{activeChild.avatar}</span>
                    <span className="text-xs font-bold text-purple-900 truncate">{activeChild.name}</span>
                  </Link>
                ) : null}

                {role === 'parent' && (
                  <Link
                    href="/parent/consultation"
                    className="hidden sm:inline-flex items-center gap-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs sm:text-sm font-bold px-3 sm:px-4 py-2 rounded-xl shadow-md shadow-indigo-200 hover:brightness-105 transition-all whitespace-nowrap"
                  >
                    <Bot className="w-4 h-4 text-yellow-300 shrink-0" />
                    <span>استشر AI</span>
                  </Link>
                )}

                <MessagesIcon />
                <NotificationsBell />

                <button
                  type="button"
                  onClick={handleLogout}
                  title="تسجيل الخروج"
                  aria-label="تسجيل الخروج"
                  className="hidden sm:block p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="xl:hidden p-2 rounded-xl text-gray-700 hover:bg-gray-100 focus:outline-hidden"
              aria-label="القائمة الرئيسية"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6 text-red-500" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

    </header>
      {mobileMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
        <div className="xl:hidden fixed inset-0 top-16 sm:top-20 bg-black/40 backdrop-blur-xs z-[55]" onClick={() => setMobileMenuOpen(false)}>
          <div
            className="bg-white border-b border-indigo-100 px-5 py-5 space-y-4 max-h-[calc(100dvh-5rem)] overflow-y-auto shadow-2xl rounded-b-3xl drawer-down"
            onClick={(e) => e.stopPropagation()}
          >
            {isLoggedIn && (
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-gray-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-2xl">{role === 'admin' ? '🛡️' : role === 'specialist' ? '👩‍⚕️' : activeChild?.avatar || '👨‍👩‍👧'}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-gray-900 truncate">{profile?.full_name}</p>
                    <p className="text-[11px] text-gray-400">
                      {role === 'admin' ? 'مدير المنصة' : role === 'specialist' ? 'أخصائي' : 'ولي أمر'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="text-xs text-red-600 bg-red-50 px-2.5 py-1.5 rounded-lg font-bold shrink-0"
                >
                  خروج
                </button>
              </div>
            )}

            <div className="space-y-1">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block px-4 py-3 rounded-xl text-sm font-bold transition-colors ${
                    pathname === link.href ? 'bg-indigo-50 text-indigo-700' : 'text-gray-800 hover:bg-indigo-50 hover:text-indigo-600'
                  }`}
                >
                  {link.label}
                </Link>
              ))}
              {role === 'parent' && (
                <Link
                  href="/bookings"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-4 py-3 rounded-xl text-sm font-bold text-gray-800 hover:bg-indigo-50"
                >
                  حجوزاتي
                </Link>
              )}
              {isLoggedIn && (
                <Link
                  href="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold text-gray-800 hover:bg-indigo-50"
                >
                  <Crown className="w-4 h-4 text-amber-500" />
                  حسابي واشتراكي
                </Link>
              )}
              <ThemeToggle withLabel className="px-4 py-3 text-gray-800" />
            </div>

            {!isLoggedIn && (
              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-gray-100">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 rounded-xl border border-gray-200 text-gray-700 font-bold text-sm"
                >
                  تسجيل الدخول
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm"
                >
                  حساب جديد
                </Link>
              </div>
            )}
          </div>
        </div>
      ,
          document.body
        )}
    </>
  );
}
