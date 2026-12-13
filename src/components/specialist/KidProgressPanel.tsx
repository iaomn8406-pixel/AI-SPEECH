'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Gamepad2, Loader2, Star, Rocket, Send, Check, AudioLines } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { soundStats, type PracticeRow } from '@/lib/practice/api';
import { WORD_BANK } from '@/lib/practice/words';
import { Clip } from '@/components/kids/VoiceJournal';
import type { Child, Homework } from '@/types/models';

interface Sample {
  id: string;
  word: string;
  path: string;
  score: number | null;
  created_at: string;
}

/**
 * الأخصائي: تقدم الطفل في ركن البطل (الحروف، المهام، النجوم، التسجيلات)
 * + «كلّف سارة»: الأخصائي يختار حروف وسارة تدرّب الطفل عليها في البيت كواجب.
 */
export default function KidProgressPanel({ child }: { child: Child }) {
  const [rows, setRows] = useState<PracticeRow[] | null>(null);
  const [missions, setMissions] = useState(0);
  const [stars, setStars] = useState(0);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');

  const load = useCallback(async () => {
    const sb = AppStore.supabase;
    if (!sb) return;
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [p, m, st, v] = await Promise.all([
      sb.from('practice_log').select('item, sound, correct, score, created_at').eq('child_id', child.id).gte('created_at', since).order('created_at', { ascending: false }).limit(1000),
      sb.from('mission_days').select('day', { count: 'exact', head: true }).eq('child_id', child.id).not('completed_at', 'is', null).gte('day', since.slice(0, 10)),
      sb.rpc('child_stars', { p_child: child.id }),
      sb.from('voice_samples').select('id, word, path, score, created_at').eq('child_id', child.id).order('created_at').limit(200),
    ]);
    const list = (p.data as PracticeRow[]) || [];
    setRows(list);
    setMissions(m.count || 0);
    setStars(Number(st.data) || 0);
    setSamples((v.data as Sample[]) || []);
    setPicked((cur) => (cur.length ? cur : soundStats(list).filter((x) => x.attempts >= 2 && x.accuracy < 70).slice(0, 2).map((x) => x.sound)));
  }, [child.id]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const assign = async () => {
    if (!picked.length) return;
    setBusy(true);
    setSent('');
    const words = picked.flatMap((s) => WORD_BANK[s] || []);
    const chosen = [...words].sort(() => Math.random() - 0.5).slice(0, count);
    const items = chosen.map((w, i) => ({ id: `w${i}`, type: 'say' as const, instruction: 'قول الكلمة دي بصوت واضح', target_word: w.word, image_prompt: '', image_url: null, done: false }));
    const due = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const { data, error } = await AppStore.supabase!.from('homework').insert({ child_id: child.id, title: `تدريب حرف ${picked.join(' و')} مع سارة`, items, due_date: due }).select('*').single();
    setBusy(false);
    if (error || !data) return setSent('تعذر الإرسال');
    AppStore.rememberHomework(data as Homework);
    setSent(`اتبعت لـ ${child.name} ✓ هيظهرله في ركن البطل`);
  };

  const stats = soundStats(rows || []);
  const words = [...new Set(samples.map((s) => s.word))];

  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-4">
      <h3 className="font-black text-gray-900 flex items-center gap-2">
        <Gamepad2 className="w-5 h-5 text-teal-600" /> تدريب {child.name} في البيت (ركن البطل) — آخر 30 يوم
      </h3>
      {rows === null ? (
        <Loader2 className="w-5 h-5 animate-spin text-teal-600" />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-slate-50 border border-gray-100 p-3 text-center">
              <Rocket className="w-5 h-5 mx-auto text-indigo-600" />
              <p className="text-lg font-black">{missions.toLocaleString('ar-EG')}</p>
              <p className="text-[10px] font-bold text-gray-500">مهمة يومية خلصت</p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-gray-100 p-3 text-center">
              <AudioLines className="w-5 h-5 mx-auto text-rose-500" />
              <p className="text-lg font-black">{rows.length.toLocaleString('ar-EG')}</p>
              <p className="text-[10px] font-bold text-gray-500">كلمة اتدرب عليها</p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-gray-100 p-3 text-center">
              <Star className="w-5 h-5 mx-auto fill-amber-400 text-amber-500" />
              <p className="text-lg font-black">{stars.toLocaleString('ar-EG')}</p>
              <p className="text-[10px] font-bold text-gray-500">نجمة</p>
            </div>
          </div>

          {stats.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-black text-gray-700">دقة كل حرف</p>
              {stats.slice(0, 8).map((s) => (
                <div key={s.sound} className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 font-black flex items-center justify-center shrink-0">{s.sound}</span>
                  <div className="flex-1 h-2.5 rounded-full bg-gray-100 overflow-hidden">
                    <div className={`h-full rounded-full ${s.accuracy >= 80 ? 'bg-emerald-500' : s.accuracy >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${Math.max(4, s.accuracy)}%` }} />
                  </div>
                  <span className="w-20 text-left text-[11px] font-bold text-gray-600 shrink-0">
                    {s.accuracy.toLocaleString('ar-EG')}% • {s.attempts.toLocaleString('ar-EG')}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-500">لسه مفيش تدريب في ركن البطل.</p>
          )}

          {words.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-black text-gray-700">صوتي قبل وبعد</p>
              <div className="space-y-2">
                {words.map((w) => {
                  const l = samples.filter((s) => s.word === w);
                  return (
                    <div key={w} className="grid grid-cols-[4rem_1fr_1fr] gap-2 items-center">
                      <span className="font-black text-sm text-gray-900 truncate">{w}</span>
                      <Clip label="أول مرة" sample={l[0]} />
                      {l.length > 1 ? <Clip label="آخر مرة" sample={l[l.length - 1]} highlight /> : <span className="text-[11px] text-gray-400">—</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-dashed border-teal-200 bg-teal-50 p-4 space-y-3">
            <p className="text-sm font-black text-gray-900">كلّف سارة تدرّبه في البيت</p>
            <p className="text-[11px] text-gray-600">اختار الحروف، وسارة هتعرضله كلماتها بالصور وتسمع نطقه وتصححه. النتيجة هتوصلك هنا.</p>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(WORD_BANK).map((s) => {
                const on = picked.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== s) : [...p, s].slice(-4)))} className={`w-9 h-9 rounded-lg text-base font-black ${on ? 'bg-teal-600 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}>
                    {s}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-gray-600 flex items-center gap-2">
                عدد الكلمات
                <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-sm">
                  {[3, 5, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={assign} disabled={!picked.length || busy} className="px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 rotate-180" />} ابعت التدريب
              </button>
            </div>
            {sent && (
              <p className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                <Check className="w-4 h-4" /> {sent}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
