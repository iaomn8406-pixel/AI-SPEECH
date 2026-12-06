'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, X, Loader2, Wand2, ImageIcon, Save, User, RefreshCw, CheckCircle2, Mic, Square, Eye, Check } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { recordOneUtterance, blobToBase64, MicListener } from '@/lib/voice/mic';
import { PREBUILT_SPECIALIZATIONS } from '@/lib/demo/prebuilt-curriculum';
import type { Session, SessionAudience, SpecializationSlug } from '@/types/models';

export const AUDIENCE_LABELS: Record<SessionAudience, string> = {
  students: 'الطلاب وأولياء الأمور',
  specialists: 'الأخصائيين',
  my_students: 'طلابي',
  followers: 'متابعيني',
  subscribers: 'المشتركين معايا',
};
const AUDIENCES: Record<'admin' | 'specialist', SessionAudience[]> = {
  admin: ['students', 'specialists'],
  specialist: ['my_students', 'followers', 'subscribers'],
};

interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

const STARTERS = [
  'ابني جلسة لنطق حرف الراء لطفل 5 سنين، مبتدئ',
  'جلسة تمييز سمعي بين السين والشين لعمر 6 سنين',
  'جلسة مهارات اجتماعية: إلقاء التحية وتبادل الأدوار لطفل توحد بسيط 4 سنين',
  'جلسة قراءة: الحركات القصيرة (فتحة/ضمة/كسرة) للصف الأول',
];

/** حوار مع الـ AI لبناء جلسة كاملة بالصور، وبعدين تحديد تصنيفها ومين يشوفها */
export default function SessionBuilder({
  onClose,
  onSaved,
  role = 'admin',
  initial,
}: {
  onClose: () => void;
  onSaved: (s: Session) => void;
  role?: 'admin' | 'specialist';
  initial?: Session | null;
}) {
  const [messages, setMessages] = useState<Msg[]>(() =>
    initial ? [{ role: 'assistant', content: `فتحت جلسة «${initial.title_ar}». قولي عايز تعدّل إيه فيها.` }] : []
  );
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<Session | null>(initial || null);
  const [category, setCategory] = useState<SpecializationSlug>(initial?.specialization_slug || 'speech-language');
  const [audience, setAudience] = useState<SessionAudience[]>(() =>
    initial ? (initial.audience || []) : role === 'admin' ? ['students'] : ['my_students']
  );
  const [imgProgress, setImgProgress] = useState<{ done: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dictating, setDictating] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const dictRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setError('');
    const next = [...messages, { role: 'user' as const, content: text.trim() }];
    setMessages(next);
    setInput('');
    setBusy(true);
    try {
      const res = await fetch('/api/ai/session-builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: session
            ? [...next.slice(0, -1), { role: 'user', content: `الجلسة الحالية: ${JSON.stringify(session)}\n\nالتعديل المطلوب: ${text.trim()}` }]
            : next,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل');
      setMessages((m) => [...m, { role: 'assistant', content: data.reply || (data.session ? 'جهزت الجلسة 👇' : '...') }]);
      if (data.session) {
        // التعديل بيحافظ على نفس الجلسة (نفس المعرّف والصور اللي اترسمت)
        setSession((prev) => (prev ? { ...data.session, id: prev.id, owner_id: prev.owner_id } : data.session));
        if (!session) setCategory(data.session.specialization_slug);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };

  const dictate = async () => {
    if (dictating) return dictRef.current?.stop();
    if (!MicListener.isSupported() || !AppStore.getAIStatus().audio) return setError('الإملاء الصوتي محتاج مفتاح Gemini أو OpenAI.');
    setDictating(true);
    try {
      const rec = recordOneUtterance({ timeoutMs: 10000 });
      dictRef.current = rec;
      const { wav } = await rec.promise;
      if (wav) {
        const res = await fetch('/api/ai/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audio: await blobToBase64(wav) }),
        });
        const d = await res.json();
        if (d.text) setInput((t) => `${t} ${d.text}`.trim());
      }
    } catch {
      setError('تعذر تشغيل المايك');
    } finally {
      setDictating(false);
    }
  };

  const generateImages = async () => {
    if (!session) return;
    const targets = session.activities.filter((a) => a.image_prompt && !a.image_url);
    if (targets.length === 0) return;
    setImgProgress({ done: 0, total: targets.length });
    setError('');
    let current = session;
    for (const act of targets) {
      try {
        const res = await fetch('/api/ai/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: act.image_prompt }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error === 'no_image_ai' ? 'لا يوجد مزود صور مفعّل (Gemini أو OpenAI).' : d.error);
        current = { ...current, activities: current.activities.map((a) => (a.id === act.id ? { ...a, image_url: d.url } : a)) };
        setSession(current);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'تعذر توليد صورة');
        break;
      } finally {
        setImgProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      }
    }
    setImgProgress(null);
  };

  const publish = async () => {
    if (!session) return;
    setSaving(true);
    setError('');
    try {
      const saved = await AppStore.saveCustomSession({ ...session, specialization_slug: category }, audience, category);
      onSaved(saved);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const missingImages = session?.activities.filter((a) => a.image_prompt && !a.image_url).length || 0;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center sm:p-4 animate-fade-in">
      <div className="bg-white w-full sm:max-w-6xl h-full sm:h-[90dvh] sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl">
        <div className="px-4 sm:px-6 py-3 border-b flex items-center justify-between gap-3">
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-fuchsia-600" /> بناء جلسة بالذكاء الاصطناعي
          </h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="p-2 rounded-xl hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-5">
          {/* Chat */}
          <div className={`lg:col-span-2 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-l ${session ? 'h-[34dvh] lg:h-auto' : ''}`}>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <p className="text-sm text-gray-600 leading-relaxed">
                    اوصف الجلسة اللي عايزها (السن، الحرف أو المهارة، المستوى). هسألك لو محتاج تفاصيل، وبعدين أبنيها كاملة بالأنشطة والصور.
                  </p>
                  {STARTERS.map((s) => (
                    <button key={s} type="button" onClick={() => send(s)} className="block w-full text-right text-xs bg-white border border-gray-200 hover:border-fuchsia-300 rounded-xl px-3 py-2.5">
                      {s}
                    </button>
                  ))}
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-fuchsia-100 text-fuchsia-700'}`}>
                    {m.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </span>
                  <p className={`max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-200'}`}>
                    {m.content}
                  </p>
                </div>
              ))}
              {busy && (
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <Loader2 className="w-4 h-4 animate-spin" /> بيفكر ويبني...
                </div>
              )}
              <div ref={endRef} />
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="p-3 border-t flex gap-2"
            >
              <button type="button" onClick={dictate} aria-label="إملاء صوتي" className={`p-2.5 rounded-xl shrink-0 ${dictating ? 'bg-rose-500 text-white animate-pulse' : 'bg-gray-100'}`}>
                {dictating ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={session ? 'اطلب تعديل: زوّد نشاط، غيّر الكلمات...' : 'اكتب وصف الجلسة...'}
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
              />
              <button type="submit" disabled={busy || !input.trim()} aria-label="إرسال" className="px-3 rounded-xl bg-fuchsia-600 text-white disabled:opacity-50">
                <Send className="w-4 h-4 rotate-180" />
              </button>
            </form>
          </div>

          {/* Preview */}
          <div className="lg:col-span-3 flex flex-col min-h-0">
            {!session ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-gray-400 gap-2">
                <Wand2 className="w-10 h-10" />
                <p className="text-sm">معاينة الجلسة هتظهر هنا</p>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                  <div>
                    <h3 className="text-xl font-black text-gray-900">{session.title_ar}</h3>
                    <p className="text-sm text-gray-600 mt-1">{session.description_ar}</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {session.target_age_range} • {session.duration_minutes} دقيقة • {session.difficulty} • {session.activities.length} أنشطة
                    </p>
                  </div>
                  {session.activities.map((a) => (
                    <div key={a.id} className="flex gap-3 p-3 rounded-2xl border border-gray-200 animate-fade-in">
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-gradient-to-br from-indigo-50 to-pink-50 flex items-center justify-center text-3xl shrink-0 overflow-hidden">
                        {a.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={a.image_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          a.visual_cue
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[10px] font-black text-fuchsia-700">
                          {a.order_number}. {a.type}
                        </p>
                        <p className="font-black text-sm text-gray-900">{a.title_ar}</p>
                        <p className="text-xs text-gray-600">{a.instruction_ar}</p>
                        <p className="text-xs text-indigo-700 font-bold">«{a.prompt_content}»</p>
                        {a.options && <p className="text-[11px] text-gray-500">اختيارات: {a.options.map((o) => `${o.text_ar}${o.is_correct ? ' ✓' : ''}`).join(' • ')}</p>}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="px-3 sm:px-4 pt-3 border-t bg-slate-50 space-y-2.5">
                  <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-gray-700">
                    <span className="shrink-0">التصنيف:</span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as SpecializationSlug)}
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                    >
                      {PREBUILT_SPECIALIZATIONS.map((sp) => (
                        <option key={sp.slug} value={sp.slug}>
                          {sp.title_ar}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-gray-700 flex items-center gap-1 ml-1">
                      <Eye className="w-3.5 h-3.5" /> تظهر لـ:
                    </span>
                    {AUDIENCES[role].map((a) => {
                      const on = audience.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setAudience((cur) => (on ? cur.filter((x) => x !== a) : [...cur, a]))}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1 transition-colors ${
                            on ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-emerald-300'
                          }`}
                        >
                          {on && <Check className="w-3 h-3" />} {AUDIENCE_LABELS[a]}
                        </button>
                      );
                    })}
                  </div>
                  {audience.length === 0 && <p className="text-[11px] text-amber-700 font-bold">من غير جمهور الجلسة هتتحفظ عندك بس كمسودة.</p>}
                </div>
                <div className="p-3 sm:p-4 flex flex-wrap items-center gap-2 bg-slate-50">
                  <button
                    type="button"
                    onClick={generateImages}
                    disabled={Boolean(imgProgress) || missingImages === 0}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
                  >
                    {imgProgress ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                    {imgProgress ? `بيرسم ${imgProgress.done}/${imgProgress.total}` : missingImages ? `توليد الصور (${missingImages})` : 'الصور جاهزة ✓'}
                  </button>
                  <button type="button" onClick={() => send('أعد بناء الجلسة بأنشطة مختلفة')} disabled={busy} className="px-4 py-2.5 rounded-xl bg-white border text-sm font-bold flex items-center gap-2">
                    <RefreshCw className="w-4 h-4" /> بناء بديل
                  </button>
                  <button type="button" onClick={publish} disabled={saving || Boolean(imgProgress)} className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-black flex items-center gap-2 disabled:opacity-60 mr-auto">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {audience.length ? 'حفظ ونشر' : 'حفظ كمسودة'}
                  </button>
                </div>
              </>
            )}
            {error && (
              <p className="px-4 pb-3 text-xs font-bold text-rose-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 rotate-45" /> {error}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
