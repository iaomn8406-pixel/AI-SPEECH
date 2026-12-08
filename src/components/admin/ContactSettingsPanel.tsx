'use client';

import React, { useState } from 'react';
import { Phone, Mic, Video, Save, CheckCircle2, Loader2, Share2, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { DEFAULT_CONTACT, DEFAULT_WA_GREETING, DEFAULT_WA_MESSAGES, SOCIALS, safeUrl, telHref, type ContactSettings, type SocialKey } from '@/lib/site/contact';
import { toWhatsAppNumber } from '@/lib/payments/manual';
import { SocialIcon, WhatsAppIcon } from '@/components/site/BrandIcons';

/** الأدمن: لينكات السوشيال + رقم واتساب (ورسايله الجاهزة) + رقم الاتصال. الفاضي مابيظهرش للناس. */
export default function ContactSettingsPanel() {
  const initial = AppStore.getSettings().contact || DEFAULT_CONTACT;
  const [c, setC] = useState<ContactSettings>({
    ...initial,
    whatsapp_messages: initial.whatsapp_messages.length ? initial.whatsapp_messages : [...DEFAULT_WA_MESSAGES],
  });
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');

  const setSocial = (k: SocialKey, v: string) => setC({ ...c, socials: { ...c.socials, [k]: v } });
  const badUrls = SOCIALS.filter((s) => (c.socials[s.key] || '').trim() && !safeUrl(c.socials[s.key]));
  const waOk = !c.whatsapp.trim() || toWhatsAppNumber(c.whatsapp).length >= 10;
  const telOk = !c.phone.trim() || !!telHref(c.phone);

  const save = async () => {
    setError('');
    if (badUrls.length) return setError(`لينك مش صحيح: ${badUrls.map((s) => s.label).join('، ')}`);
    if (!waOk) return setError('رقم واتساب مش صحيح');
    if (!telOk) return setError('رقم الاتصال مش صحيح');
    setState('saving');
    const socials: ContactSettings['socials'] = {};
    for (const s of SOCIALS) {
      const u = safeUrl(c.socials[s.key]);
      if (u) socials[s.key] = u;
    }
    const value: ContactSettings = {
      socials,
      whatsapp: c.whatsapp.trim(),
      phone: c.phone.trim(),
      whatsapp_greeting: c.whatsapp_greeting.trim().slice(0, 300),
      whatsapp_messages: c.whatsapp_messages.map((m) => m.trim().slice(0, 140)).filter(Boolean).slice(0, 6),
      ai_call: c.ai_call,
      ai_video: c.ai_video,
    };
    try {
      await AppStore.setSetting('contact', value);
      setC({ ...value, whatsapp_messages: value.whatsapp_messages.length ? value.whatsapp_messages : [...DEFAULT_WA_MESSAGES] });
      setState('saved');
      setTimeout(() => setState('idle'), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
      setState('idle');
    }
  };

  const input = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';

  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-6">
      <div>
        <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
          <Share2 className="w-5 h-5 text-indigo-600" /> التواصل والسوشيال ميديا
        </h2>
        <p className="text-xs text-gray-500 mt-1">أي خانة تكتب فيها لينك أو رقم بتظهر أيقونتها للناس. الخانة الفاضية مابتظهرش خالص.</p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-black text-gray-900">لينكات السوشيال (بتظهر في الفوتر)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SOCIALS.map((s) => {
            const v = c.socials[s.key] || '';
            const bad = v.trim() && !safeUrl(v);
            return (
              <label key={s.key} className="flex items-center gap-2.5">
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${v.trim() && !bad ? 'text-white' : 'bg-gray-100 text-gray-400'}`}
                  style={v.trim() && !bad ? { background: s.color, color: s.key === 'snapchat' ? '#000' : '#fff' } : undefined}
                  title={s.label}
                >
                  <SocialIcon name={s.key} className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[11px] font-bold text-gray-600 mb-0.5">{s.label}</span>
                  <input value={v} onChange={(e) => setSocial(s.key, e.target.value)} dir="ltr" inputMode="url" placeholder={s.placeholder} className={`${input} ${bad ? 'border-rose-300 bg-rose-50' : ''}`} />
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-3 p-4 rounded-2xl border border-emerald-100 bg-emerald-50/40">
          <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-[#25D366] text-white flex items-center justify-center">
              <WhatsAppIcon className="w-4.5 h-4.5" />
            </span>
            زرار واتساب العايم
          </h3>
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-gray-600">رقم واتساب (فاضي = الزرار مش هيظهر)</span>
            <input value={c.whatsapp} onChange={(e) => setC({ ...c, whatsapp: e.target.value })} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" className={`${input} ${waOk ? '' : 'border-rose-300 bg-rose-50'}`} />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-gray-600">رسالة الترحيب</span>
            <textarea value={c.whatsapp_greeting} onChange={(e) => setC({ ...c, whatsapp_greeting: e.target.value })} rows={2} maxLength={300} placeholder={DEFAULT_WA_GREETING} className={input} />
          </label>
          <div className="space-y-1.5">
            <span className="flex items-center gap-1 text-[11px] font-bold text-gray-600">
              <MessageCircle className="w-3.5 h-3.5" /> رسايل جاهزة العميل يختار منها (لحد 6)
            </span>
            {c.whatsapp_messages.map((m, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={m}
                  maxLength={140}
                  onChange={(e) => setC({ ...c, whatsapp_messages: c.whatsapp_messages.map((x, j) => (j === i ? e.target.value : x)) })}
                  className={input}
                />
                <button type="button" aria-label="حذف الرسالة" onClick={() => setC({ ...c, whatsapp_messages: c.whatsapp_messages.filter((_, j) => j !== i) })} className="px-3 rounded-xl bg-rose-50 text-rose-600 shrink-0">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            {c.whatsapp_messages.length < 6 && (
              <button type="button" onClick={() => setC({ ...c, whatsapp_messages: [...c.whatsapp_messages, ''] })} className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> رسالة كمان
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3 p-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 h-fit">
          <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center">
              <Phone className="w-4 h-4" />
            </span>
            زرار الاتصال
          </h3>
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-gray-600">رقم الاتصال (فاضي = الزرار مش هيظهر)</span>
            <input value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" className={`${input} ${telOk ? '' : 'border-rose-300 bg-rose-50'}`} />
          </label>
          <p className="text-[11px] text-gray-500 leading-relaxed">لما العميل يدوس على الأيقونة، الموبايل بيتصل بالرقم على طول. على الكمبيوتر بيفتح برنامج الاتصال لو موجود.</p>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-black text-gray-900">زراير سارة (الذكاء الاصطناعي) العايمة</h3>
        <p className="text-[11px] text-gray-500">بتظهر لأولياء الأمور جنب زرار واتساب. اللي مش مسجل بيتحول لتسجيل الدخول الأول، والأخصائي مابيشوفهاش.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(
            [
              ['ai_call', 'مكالمة صوتية مع سارة', 'العميل يتكلم مع المستشار الذكي بصوته على طول.', Mic, 'bg-emerald-500'],
              ['ai_video', 'فيديو كول مع سارة', 'مكالمة فيديو، سارة شايفة وسامعة الطفل وبترد عليه.', Video, 'bg-pink-500'],
            ] as const
          ).map(([k, label, hint, Icon, color]) => (
            <label key={k} className="flex items-center gap-3 p-4 rounded-2xl border border-gray-200 cursor-pointer">
              <span className={`w-10 h-10 rounded-xl ${c[k] ? `${color} text-white` : 'bg-gray-100 text-gray-400'} flex items-center justify-center shrink-0`}>
                <Icon className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-black text-gray-900">{label}</span>
                <span className="block text-[11px] text-gray-500">{hint}</span>
              </span>
              <input type="checkbox" checked={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.checked })} className="w-5 h-5 accent-indigo-600 shrink-0" aria-label={`إظهار ${label}`} />
            </label>
          ))}
        </div>
      </div>

      {error && <p className="text-sm font-bold text-rose-600">{error}</p>}
      <button type="button" onClick={save} disabled={state === 'saving'} className="px-6 py-3 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60">
        {state === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : state === 'saved' ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
        {state === 'saved' ? 'اتحفظ ✓' : 'حفظ التواصل'}
      </button>
    </section>
  );
}
