'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Loader2, Save, Check, X, ChevronDown } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { WORD_BANK } from '@/lib/practice/words';
import type { Child } from '@/types/models';

type Pos = 'start' | 'middle' | 'end';
type Mark = 'ok' | 'err' | undefined;
const POS: Array<[Pos, string]> = [
  ['start', 'أول'],
  ['middle', 'نص'],
  ['end', 'آخر'],
];

interface Assessment {
  id: string;
  data: { marks: Record<string, Partial<Record<Pos, Mark>>>; notes?: string };
  summary: string | null;
  shared_with_parent: boolean;
  created_at: string;
}

/** ملخص الفحص بقواعد ثابتة (من غير AI): الحروف السليمة واللي فيها خطأ ومكانه */
export function summarizeScreen(marks: Assessment['data']['marks'], name: string): string {
  const tested = Object.entries(marks).filter(([, m]) => Object.values(m).some(Boolean));
  if (!tested.length) return '';
  const errs = tested
    .map(([s, m]) => ({ s, pos: POS.filter(([k]) => m[k] === 'err').map(([, l]) => l) }))
    .filter((x) => x.pos.length);
  const good = tested.filter(([, m]) => Object.values(m).every((v) => v !== 'err')).map(([s]) => s);
  const cells = tested.flatMap(([, m]) => Object.values(m).filter(Boolean));
  const pct = Math.round((cells.filter((v) => v === 'ok').length / Math.max(1, cells.length)) * 100);
  return [
    `فحص مخارج الحروف لـ${name}: دقة ${pct}% في ${tested.length} حرف.`,
    good.length ? `سليم: ${good.join('، ')}.` : '',
    errs.length ? `محتاج تدريب: ${errs.map((e) => `${e.s} (${e.pos.join('/')} الكلمة)`).join('، ')}.` : 'مفيش أخطاء في الحروف اللي اتفحصت.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** أداة الأخصائي: فحص سريع لكل حرف في أول/نص/آخر الكلمة بضغطة، والنتيجة تتحفظ وتتشارك مع ولي الأمر */
export default function ArticulationScreen({ child }: { child: Child }) {
  const enabled = AppStore.getSettings().parent_features?.articulation_screen !== false;
  const [open, setOpen] = useState(false);
  const [marks, setMarks] = useState<Assessment['data']['marks']>({});
  const [notes, setNotes] = useState('');
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Assessment[]>([]);

  const load = useCallback(() => {
    AppStore.supabase
      ?.from('specialist_assessments')
      .select('*')
      .eq('child_id', child.id)
      .order('created_at', { ascending: false })
      .limit(5)
      .then(({ data }) => setHistory((data as Assessment[]) || []));
  }, [child.id]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  if (!enabled) return null;

  const cycle = (s: string, p: Pos) =>
    setMarks((m) => {
      const cur = m[s]?.[p];
      const next: Mark = cur === undefined ? 'ok' : cur === 'ok' ? 'err' : undefined;
      return { ...m, [s]: { ...m[s], [p]: next } };
    });

  const save = async () => {
    const summary = summarizeScreen(marks, child.name);
    if (!summary) return;
    setBusy(true);
    const { error } = await AppStore.supabase!.from('specialist_assessments').insert({ child_id: child.id, data: { marks, notes: notes.trim() || undefined }, summary: `${summary}${notes.trim() ? ` ملاحظات: ${notes.trim()}` : ''}`, shared_with_parent: share });
    setBusy(false);
    if (error) return alert('تعذر الحفظ');
    setMarks({});
    setNotes('');
    setOpen(false);
    load();
  };

  const preview = summarizeScreen(marks, child.name);

  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center justify-between gap-3 text-right">
        <span className="font-black text-gray-900 flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-indigo-600" /> فحص مخارج الحروف السريع
        </span>
        <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-3">
          <p className="text-xs text-gray-500">دوس على الخانة مرة = ✓ صح، مرتين = ✗ غلط، تلاتة = مافحصتوش. الكلمة المقترحة جنب كل خانة.</p>
          <div>
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="text-[11px] text-gray-500">
                  <th className="text-right font-bold pb-1 w-8 sm:w-12">الحرف</th>
                  {POS.map(([k, l]) => (
                    <th key={k} className="font-bold pb-1">
                      {l} الكلمة
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(WORD_BANK).map(([s, words]) => (
                  <tr key={s} className="border-t border-gray-100">
                    <td className="py-1.5 font-black text-lg text-indigo-700">{s}</td>
                    {POS.map(([p]) => {
                      const w = words.find((x) => x.pos === p);
                      const v = marks[s]?.[p];
                      return (
                        <td key={p} className="py-1 px-0.5">
                          {w ? (
                            <button
                              type="button"
                              onClick={() => cycle(s, p)}
                              className={`w-full min-w-0 px-1 sm:px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-0.5 sm:gap-1 border transition-colors ${
                                v === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : v === 'err' ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-white border-gray-200 text-gray-600'
                              }`}
                            >
                              {v === 'ok' ? <Check className="w-3.5 h-3.5" /> : v === 'err' ? <X className="w-3.5 h-3.5" /> : null}
                              <span className="hidden sm:inline">{w.emoji}</span>
                              <span className="truncate">{w.word}</span>
                            </button>
                          ) : (
                            <span className="block text-center text-gray-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} placeholder="ملاحظات إضافية (اختياري)" className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
          {preview && <p className="text-sm text-gray-700 bg-indigo-50 rounded-xl p-3 leading-relaxed">{preview}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-bold text-gray-700">
              <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="w-4 h-4 accent-indigo-600" /> شاركه مع ولي الأمر
            </label>
            <button type="button" onClick={save} disabled={!preview || busy} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} حفظ الفحص
            </button>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-black text-gray-700">الفحوصات اللي فاتت</p>
          {history.map((h) => (
            <div key={h.id} className="rounded-xl bg-slate-50 border border-gray-100 p-3">
              <p className="text-[11px] text-gray-500 mb-1">
                {new Date(h.created_at).toLocaleDateString('ar-EG', { dateStyle: 'medium' })} {h.shared_with_parent ? '• متشارك مع ولي الأمر' : ''}
              </p>
              <p className="text-sm text-gray-800 leading-relaxed">{h.summary}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
