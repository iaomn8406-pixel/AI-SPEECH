'use client';

import React from 'react';
import Link from 'next/link';
import { Baby, Plus, Ticket } from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';

/** شاشة ترحيب لولي الأمر الجديد اللي لسه مضافش طفل */
export default function NoChildState() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-3xl p-6 sm:p-10 shadow-xl border border-indigo-100 text-center space-y-5">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-tr from-indigo-100 to-pink-100 flex items-center justify-center">
            <Baby className="w-10 h-10 text-indigo-600" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-gray-900">أهلاً بك في نُطق! 👋</h1>
            <p className="text-sm text-gray-600 leading-relaxed">
              ابدأ بإضافة ملف طفلك (العمر، المشكلة الأساسية، ومستواه الحالي) — بعدها هنقترح عليك الجلسات المناسبة ويقدر المستشار الذكي يساعدك.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <Link
              href="/parent/children/new"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-black text-sm shadow-md"
            >
              <Plus className="w-4 h-4" />
              إضافة ملف طفلي
            </Link>
            <Link
              href="/parent/settings"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-indigo-200 text-indigo-700 font-bold text-sm"
            >
              <Ticket className="w-4 h-4" />
              عندي كود أخصائي
            </Link>
          </div>
        </div>
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
