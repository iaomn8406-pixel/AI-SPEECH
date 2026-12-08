import Link from 'next/link';
import React from 'react';
import { Heart, ShieldCheck } from 'lucide-react';
import FooterSocials from '@/components/site/FooterSocials';

export default function Footer() {
  return (
    <footer className="bg-slate-900 text-slate-300 border-t border-slate-800 mt-auto pb-24 lg:pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
          
          {/* Brand & Vision */}
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo-dark-480.webp" alt="شعار نُطق" width={96} height={123} className="w-20 h-auto shrink-0" loading="lazy" />
              <span className="font-black text-2xl text-white">نُطق | AI Speech</span>
            </div>
            <p className="text-slate-400 text-sm leading-relaxed max-w-md">
              المنصة المتكاملة الأولى المدعومة بالذكاء الاصطناعي لمساعدة الأطفال على تجاوز تأخر الكلام، عسر القراءة، وتحسين النطق والتواصل الاجتماعي من خلال جلسات صوتية ومرئية تفاعلية ممتعة.
            </p>
            <div className="flex items-center gap-3 text-xs text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 p-2.5 rounded-xl w-fit">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>خصوصية بيانات الأطفال مشفرة ومحمية وفق أعلى المعايير.</span>
            </div>
            <FooterSocials />
          </div>

          {/* Specializations Quick Links */}
          <div className="space-y-3">
            <h4 className="font-extrabold text-white text-sm">التخصصات التأهيلية</h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li><Link href="/sessions" className="hover:text-indigo-400 transition-colors">تأخر الكلام ونمو اللغة</Link></li>
              <li><Link href="/sessions" className="hover:text-indigo-400 transition-colors">مخارج الحروف وتصحيح اللدغات</Link></li>
              <li><Link href="/sessions" className="hover:text-indigo-400 transition-colors">عسر القراءة وصعوبات التعلم</Link></li>
              <li><Link href="/sessions" className="hover:text-indigo-400 transition-colors">مهارات التواصل الاجتماعي</Link></li>
              <li><Link href="/sessions" className="hover:text-indigo-400 transition-colors">المهارات السلوكية والانفعالية</Link></li>
            </ul>
          </div>

          {/* Quick Access */}
          <div className="space-y-3">
            <h4 className="font-extrabold text-white text-sm">روابط الوصول السريع</h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li><Link href="/parent" className="hover:text-indigo-400 transition-colors">لوحة ولي الأمر</Link></li>
              <li><Link href="/parent/consultation" className="hover:text-indigo-400 transition-colors">الشات الاستشاري الذكي</Link></li>
              <li><Link href="/specialist" className="hover:text-indigo-400 transition-colors">بوابة الأخصائيين</Link></li>
              <li><Link href="/pricing" className="hover:text-indigo-400 transition-colors">الباقات والأسعار</Link></li>
              <li><Link href="/specialists" className="hover:text-indigo-400 transition-colors">دليل الأخصائيين</Link></li>
              <li><Link href="/login" className="hover:text-indigo-400 transition-colors">تسجيل الدخول</Link></li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-4 text-center sm:text-right">
          <p>© 2026 منصة نُطق لتأهيل الأطفال. جميع الحقوق محفوظة.</p>
          <div className="flex items-center gap-1">
            <span>صُنعت بكل</span>
            <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
            <span>لأجل مستقبل أطفالنا وأبطالنا الصغار.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
