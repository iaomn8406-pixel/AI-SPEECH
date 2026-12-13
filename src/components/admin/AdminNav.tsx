'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Crown, Cpu, BookOpen, TrendingUp, Library, LayoutTemplate, Calculator, Brain, Bug, Gamepad2 } from 'lucide-react';

const LINKS = [
  { href: '/admin', label: 'نظرة عامة والمستخدمين', icon: LayoutDashboard },
  { href: '/admin/growth', label: 'النمو والتحليلات والعروض', icon: TrendingUp },
  { href: '/admin/plans', label: 'الباقات والأسعار والمميزات', icon: Crown },
  { href: '/admin/ai-settings', label: 'الذكاء الاصطناعي', icon: Cpu },
  { href: '/admin/knowledge', label: 'مكتبة المعرفة', icon: Brain },
  { href: '/admin/curriculum', label: 'المنهج والجلسات', icon: BookOpen },
  { href: '/admin/kids', label: 'ركن البطل والمتابعة', icon: Gamepad2 },
  { href: '/books', label: 'الكتب', icon: Library },
  { href: '/admin/site', label: 'صفحات الموقع والتواصل', icon: LayoutTemplate },
  { href: '/admin/ai-pricing', label: 'أسعار الـ AI', icon: Calculator },
  { href: '/admin/issues', label: 'المشاكل', icon: Bug },
];

export default function AdminNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 p-1 bg-white rounded-2xl border border-gray-200 overflow-x-auto">
      {LINKS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={`flex-1 min-w-max px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
              active ? 'bg-slate-900 text-white shadow' : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
