'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookMarked, Save, Loader2, CheckCircle2, ChevronDown } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { REFERENCES, TOPIC_LABELS, type RefTopic } from '@/lib/ai/knowledge/references';

/** الأدمن: تعليمات إضافية لكل نماذج الـ AI + المراجع العلمية اللي المعرفة مبنية عليها */
export default function AIKnowledgePanel() {
  const [text, setText] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    AppStore.supabase
      ?.from('platform_settings')
      .select('value')
      .eq('key', 'ai_custom_instructions')
      .maybeSingle()
      .then(({ data }) => {
        setText(typeof data?.value === 'string' ? data.value : '');
        setLoaded(true);
      });
  }, []);

  const save = async () => {
    setSaving(true);
    setMsg('');
    const { error } = (await AppStore.supabase
      ?.from('platform_settings')
      .upsert({ key: 'ai_custom_instructions', value: text.slice(0, 8000), updated_at: new Date().toISOString() })) || { error: { message: 'غير متصل' } };
    setSaving(false);
    setMsg(error ? error.message : 'اتحفظت. هتشتغل مع كل ردود الذكاء الاصطناعي خلال دقيقة.');
  };

  const topics = Object.keys(TOPIC_LABELS) as RefTopic[];

  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-black text-gray-900 flex items-center gap-2">
          <BookMarked className="w-5 h-5 text-indigo-600" /> المرجعية العلمية والتعليمات
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          كل ردود الذكاء الاصطناعي في المنصة (المستشار، سارة، بناء الجلسات والكتب، التقييم، تقارير الأخصائي) بتشتغل بمعرفة سريرية مبنية على {REFERENCES.length} مرجع علمي محكّم، مع قواعد تمنعه يخترع معلومات أو يشخّص. ده بيشتغل مع أي مزود تضيفه.
        </p>
        <p className="text-sm text-gray-600">
          وعشان يتعلم أكتر من كتبك وملفاتك، ارفعها في{' '}
          <Link href="/admin/knowledge" className="font-bold text-indigo-600 underline underline-offset-2">
            مكتبة المعرفة
          </Link>
          .
        </p>
      </div>

      <label className="block space-y-2">
        <span className="text-sm font-bold text-gray-800">تعليمات إضافية منك (اختياري)</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!loaded}
          rows={5}
          maxLength={8000}
          placeholder="مثال: اقترح دايماً جلسات المنصة بالاسم. ماتذكرش أسماء مراكز أو دكاترة. ركّز على اللهجة المصرية."
          className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm leading-relaxed"
        />
        <span className="block text-[11px] text-gray-400">{text.length.toLocaleString('ar-EG')} / ٨٠٠٠ حرف</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving || !loaded}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} حفظ التعليمات
        </button>
        {msg && (
          <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-4 h-4" /> {msg}
          </span>
        )}
      </div>

      <div className="border-t pt-4">
        <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between gap-3 text-sm font-black text-gray-900" aria-expanded={open}>
          المراجع العلمية ({REFERENCES.length})
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div className="mt-4 space-y-4">
            {topics.map((t) => {
              const refs = REFERENCES.filter((r) => r.topic === t);
              if (!refs.length) return null;
              return (
                <div key={t} className="space-y-1.5">
                  <h3 className="text-xs font-black text-indigo-700">{TOPIC_LABELS[t]}</h3>
                  <ul className="space-y-1">
                    {refs.map((r) => (
                      <li key={r.id} className="text-xs text-gray-700 leading-relaxed" dir="ltr">
                        {r.cite}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
