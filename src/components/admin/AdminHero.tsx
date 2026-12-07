'use client';

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { ShieldAlert } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

/** بانر موحّد لكل أقسام لوحة الإدارة (نفس شكل «نظرة عامة») */
export default function AdminHero({
  icon: Icon,
  title,
  description,
  badge,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  badge?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-8 rounded-3xl shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 overflow-hidden relative">
      <div className="absolute -top-16 -left-10 w-48 h-48 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" aria-hidden />
      <div className="space-y-2 min-w-0 relative">
        <div className="inline-flex items-center gap-2 bg-amber-400/20 text-yellow-300 border border-yellow-400/30 px-3 py-1 rounded-full text-xs font-black max-w-full">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span className="truncate">{badge || `لوحة الإدارة • ${AppStore.getProfile()?.email || ''}`}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black flex items-center gap-2.5">
          <Icon className="w-7 h-7 text-indigo-300 shrink-0" /> {title}
        </h1>
        {description && <div className="text-sm text-indigo-100/85 max-w-3xl leading-relaxed">{description}</div>}
      </div>
      {children && <div className="flex flex-wrap gap-2 shrink-0 relative">{children}</div>}
    </div>
  );
}
