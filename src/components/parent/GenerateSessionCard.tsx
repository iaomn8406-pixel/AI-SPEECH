'use client';

import React, { useState } from 'react';
import { Wand2, Loader2, PlayCircle } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import type { Child, Session } from '@/types/models';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';

/** ولي الأمر يطلب جلسة مخصصة لمشكلة طفله بالذات (AI) */
export default function GenerateSessionCard({ child }: { child: Child }) {
  const [skill, setSkill] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<Session | null>(null);
  const [locked, setLocked] = useState(false);
  const check = AppStore.checkFeature('ai_session_generator');

  const age = Math.max(2, Math.floor((Date.now() - new Date(child.date_of_birth).getTime()) / (365.25 * 86400000)));

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!AppStore.canUse('ai_session_generator')) return setLocked(true);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/ai/generate-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childName: child.name, targetSkill: skill || child.primary_issue, age }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 402 || res.status === 429) setLocked(true);
        throw new Error(data.error || 'تعذر إنشاء الجلسة');
      }
      AppStore.rememberGeneratedSession(data.session);
      AppStore.noteServerUsage('ai_session_generator');
      setCreated(data.session);
      setSkill('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-fuchsia-50 to-indigo-50 rounded-3xl p-5 sm:p-6 border border-fuchsia-100 space-y-3">
      <div className="flex items-center gap-2">
        <Wand2 className="w-5 h-5 text-fuchsia-600" />
        <h3 className="font-black text-gray-900">جلسة مخصصة لـ {child.name} بالذكاء الاصطناعي</h3>
        {!check.allowed && check.reason === 'locked' && (
          <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">باقة مدفوعة</span>
        )}
      </div>
      <p className="text-xs text-gray-600">اكتب الحرف أو المهارة اللي محتاج يتدرب عليها، وهنعمله جلسة تفاعلية كاملة على مقاسه.</p>
      <form onSubmit={generate} className="flex flex-col sm:flex-row gap-2">
        <input
          value={skill}
          onChange={(e) => setSkill(e.target.value)}
          placeholder="مثال: نطق حرف السين في أول الكلمة"
          className="flex-1 px-4 py-2.5 rounded-xl border border-fuchsia-200 bg-white text-sm"
          maxLength={120}
        />
        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 rounded-xl bg-fuchsia-600 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
          {busy ? 'جاري التصميم...' : 'صمّم الجلسة'}
        </button>
      </form>
      {check.limit !== null && check.allowed && (
        <p className="text-[11px] text-gray-500">المتبقي هذا الشهر: {Math.max(0, (check.limit || 0) - check.used)}</p>
      )}
      {error && <p className="text-xs text-rose-600 font-bold">{error}</p>}
      {created && (
        <a
          href={`/sessions/${created.id}`}
          className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-white border border-fuchsia-200 text-sm font-bold text-fuchsia-800"
        >
          <span className="truncate">✨ {created.title_ar}</span>
          <PlayCircle className="w-5 h-5 shrink-0" />
        </a>
      )}
      <ApiKeyNoticeModal isOpen={locked} onClose={() => setLocked(false)} featureName="توليد جلسات مخصصة" featureKey="ai_session_generator" />
    </div>
  );
}
