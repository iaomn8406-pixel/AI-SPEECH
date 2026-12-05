'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Pencil, Loader2, CheckCircle2, ImageIcon } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { fillHomeworkImages } from '@/lib/homework';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';
import type { Child } from '@/types/models';

/** الواجب المنزلي: آخر واجب + زر "واجب جديد" */
export default function HomeworkCard({ child, compact = false }: { child: Child; compact?: boolean }) {
  const list = AppStore.getHomework(child.id);
  const [busy, setBusy] = useState(false);
  const [imgs, setImgs] = useState<{ done: number; total: number } | null>(null);
  const [focus, setFocus] = useState('');
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false);
  const role = AppStore.getUserRole();
  const feature = role === 'specialist' ? 'spec_ai_assistant' : 'ai_homework';
  const quota = AppStore.checkFeature(feature);

  const create = async () => {
    if (!AppStore.canUse(feature)) return setLocked(true);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/ai/homework', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childId: child.id, focus }),
      });
      const d = await res.json();
      if (!res.ok) {
        if (res.status === 402 || res.status === 429) setLocked(true);
        throw new Error(d.error || 'فشل');
      }
      AppStore.rememberHomework(d.homework);
      AppStore.noteServerUsage(feature);
      setFocus('');
      setImgs({ done: 0, total: d.homework.items.length });
      await fillHomeworkImages(d.homework, (done, total) => setImgs({ done, total }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ');
    } finally {
      setBusy(false);
      setImgs(null);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-xs p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-black text-gray-900 flex items-center gap-2">
          <Pencil className="w-5 h-5 text-orange-500" /> الواجب المنزلي
        </h3>
        {quota.limit !== null && quota.allowed && <span className="text-[11px] text-gray-400">المتبقي هذا الشهر: {Math.max(0, (quota.limit || 0) - quota.used)}</span>}
      </div>

      {list.slice(0, compact ? 3 : 4).map((hw) => {
        const doneCount = hw.items.filter((i) => i.done).length;
        const firstImg = hw.items.find((i) => i.image_url)?.image_url;
        return (
          <Link
            key={hw.id}
            href={`/homework/${hw.id}`}
            className={`flex items-center gap-3 p-3 rounded-2xl border transition-colors ${hw.status === 'done' ? 'bg-emerald-50 border-emerald-200' : 'border-gray-100 hover:bg-slate-50'}`}
          >
            <span className="w-14 h-14 rounded-xl bg-orange-50 overflow-hidden flex items-center justify-center shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {firstImg ? <img src={firstImg} alt="" className="w-full h-full object-cover" /> : <ImageIcon className="w-6 h-6 text-orange-300" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-sm text-gray-900 truncate">{hw.title}</span>
              <span className="block text-xs text-gray-500">
                {doneCount}/{hw.items.length} مهام • {new Date(hw.created_at).toLocaleDateString('ar-EG')}
              </span>
            </span>
            {hw.status === 'done' ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <span className="text-xs font-black text-orange-600 shrink-0">ابدأ</span>}
          </Link>
        );
      })}

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          placeholder="تركيز الواجب (اختياري): مثلاً حرف السين"
          className="flex-1 min-w-0 px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
          maxLength={120}
        />
        <button type="button" onClick={create} disabled={busy} className="px-5 py-2.5 rounded-xl bg-orange-500 text-white text-sm font-black flex items-center justify-center gap-2 disabled:opacity-60">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />}
          {imgs ? `بنرسم الصور ${imgs.done}/${imgs.total}` : busy ? 'بنجهز الواجب...' : 'واجب جديد'}
        </button>
      </div>
      {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
      <ApiKeyNoticeModal isOpen={locked} onClose={() => setLocked(false)} featureName="الواجب المنزلي بالصور" featureKey={feature} />
    </div>
  );
}
