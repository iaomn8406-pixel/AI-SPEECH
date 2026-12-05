'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Plug, Send, Copy, Check } from 'lucide-react';

interface Data {
  status: Record<string, { ready: boolean; missing: string[] }>;
  webhookUrl: string;
  returnUrl: string;
}

const LABELS: Record<string, { title: string; what: string }> = {
  core: { title: 'الأساسيات', what: 'مفتاح السيرفر ورابط الموقع' },
  paymob: { title: 'الدفع الأونلاين (Paymob)', what: 'كروت + محافظ + تفعيل تلقائي' },
  email: { title: 'الإيميل (Resend)', what: 'إيصالات الدفع + التقرير الأسبوعي + تذكير التجديد' },
  whatsapp: { title: 'واتساب (Meta Cloud API)', what: 'تذكير التمرين اليومي + التجديد' },
  cron: { title: 'المهام المجدولة', what: 'تذكيرات يومية + تقرير أسبوعي + إنهاء الاشتراكات' },
};

export default function IntegrationsPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    fetch('/api/admin/integrations')
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => null);
  }, []);

  const test = async (channel: 'email' | 'whatsapp') => {
    setMsg('جاري الإرسال...');
    const res = await fetch('/api/admin/integrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ channel, phone }) });
    const d = await res.json().catch(() => ({}));
    setMsg(res.ok ? 'اتبعتت ✓ شوف بريدك/واتساب' : `فشل: ${d.error || ''}`);
  };

  const copy = (t: string) => {
    navigator.clipboard?.writeText(t);
    setCopied(t);
    setTimeout(() => setCopied(''), 1500);
  };

  if (!data) return null;

  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-4">
      <h2 className="font-black text-gray-900 flex items-center gap-2">
        <Plug className="w-5 h-5 text-indigo-600" /> الربط بالخدمات
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        {Object.entries(LABELS).map(([key, l]) => {
          const st = data.status[key];
          return (
            <div key={key} className={`p-3 rounded-2xl border ${st?.ready ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/50'}`}>
              <p className="font-black text-sm flex items-center gap-1.5">
                {st?.ready ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-amber-600" />}
                {l.title}
              </p>
              <p className="text-[11px] text-gray-500 mt-0.5">{l.what}</p>
              {!st?.ready && (
                <p dir="ltr" className="text-[10px] font-mono text-amber-800 mt-1 text-right break-all">
                  ناقص: {st?.missing.join(', ')}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {[
          ['Transaction processed callback (في Paymob)', data.webhookUrl],
          ['Transaction response callback (في Paymob)', data.returnUrl],
        ].map(([label, url]) => (
          <div key={url} className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <p className="font-bold text-gray-700">{label}</p>
            <div className="flex items-center gap-2 mt-1">
              <code dir="ltr" className="flex-1 min-w-0 truncate text-[11px]">
                {url}
              </code>
              <button type="button" onClick={() => copy(url)} aria-label="نسخ" className="p-1.5 rounded-lg bg-white border">
                {copied === url ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => test('email')} disabled={!data.status.email?.ready} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40">
          <Send className="w-3.5 h-3.5" /> إيميل تجربة لي
        </button>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="01xxxxxxxxx" className="px-3 py-2 rounded-xl border border-gray-200 text-xs w-36" />
        <button type="button" onClick={() => test('whatsapp')} disabled={!phone || !data.status.whatsapp?.missing.every((m) => m.startsWith('WHATSAPP_TEMPLATE'))} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40">
          <Send className="w-3.5 h-3.5" /> واتساب تجربة
        </button>
        {msg && <span className="text-xs font-bold text-gray-600">{msg}</span>}
      </div>
    </section>
  );
}
