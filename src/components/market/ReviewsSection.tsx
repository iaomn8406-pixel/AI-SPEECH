'use client';

import React, { useEffect, useState } from 'react';
import { MessageSquareQuote, Loader2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { getReviews, replyReview, saveReview } from '@/lib/market';
import type { Review } from '@/types/models';
import Stars from './Stars';

/** التقييمات: ولي الأمر يقيّم بعد جلسة/متابعة، والأخصائي يرد */
export default function ReviewsSection({ specialistId }: { specialistId: string }) {
  const [list, setList] = useState<Review[] | null>(null);
  const me = AppStore.getProfile();
  const mine = list?.find((r) => r.parent_id === me?.id);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => getReviews(specialistId).then(setList).catch(() => setList([]));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specialistId]);
  useEffect(() => {
    if (mine) {
      setRating(mine.rating);
      setComment(mine.comment || '');
    }
  }, [mine]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await saveReview(specialistId, rating, comment.trim(), mine?.id);
      setMsg('شكراً على تقييمك ✓');
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  const visible = (list || []).filter((r) => !r.is_hidden);
  const avg = visible.length ? visible.reduce((a, r) => a + r.rating, 0) / visible.length : 0;

  return (
    <section className="bg-white rounded-3xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4" data-reveal>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-black text-gray-900 flex items-center gap-2">
          <MessageSquareQuote className="w-5 h-5 text-amber-500" /> آراء أولياء الأمور
        </h2>
        {visible.length > 0 && (
          <span className="flex items-center gap-2 text-sm font-black text-gray-800">
            <Stars value={avg} /> {avg.toFixed(1)} ({visible.length})
          </span>
        )}
      </div>

      {me?.role === 'parent' && (
        <form onSubmit={submit} className="p-4 rounded-2xl bg-amber-50/60 border border-amber-100 space-y-2">
          <p className="text-sm font-bold text-gray-800">{mine ? 'عدّل تقييمك' : 'قيّم تجربتك'}</p>
          <Stars value={rating} size="lg" onChange={setRating} />
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={2000} placeholder="اكتب رأيك بصراحة (اختياري)" className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-sm" />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-amber-500 text-white text-sm font-bold disabled:opacity-60">
              {busy ? 'جاري الحفظ...' : 'حفظ التقييم'}
            </button>
            {msg && <span className="text-xs font-bold text-gray-600">{msg}</span>}
          </div>
        </form>
      )}

      {list === null ? (
        <Loader2 className="w-5 h-5 animate-spin text-amber-500 mx-auto" />
      ) : visible.length === 0 ? (
        <p className="text-sm text-gray-500">لسه مفيش تقييمات.</p>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <ReviewItem key={r.id} r={r} canReply={me?.id === specialistId} onSaved={load} />
          ))}
        </div>
      )}
    </section>
  );
}

function ReviewItem({ r, canReply, onSaved }: { r: Review; canReply: boolean; onSaved: () => void }) {
  const [reply, setReply] = useState(r.reply || '');
  const [editing, setEditing] = useState(false);
  return (
    <div className="p-4 rounded-2xl border border-gray-100 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-sm text-gray-900">{r.author_name || 'ولي أمر'}</span>
        <span className="flex items-center gap-2">
          <Stars value={r.rating} />
          <span className="text-[11px] text-gray-400">{new Date(r.created_at).toLocaleDateString('ar-EG')}</span>
        </span>
      </div>
      {r.comment && <p className="text-sm text-gray-700 leading-relaxed">{r.comment}</p>}
      {r.reply && !editing && <p className="text-sm bg-emerald-50 text-emerald-900 rounded-xl p-2.5">↩ رد الأخصائي: {r.reply}</p>}
      {canReply &&
        (editing ? (
          <div className="flex gap-2">
            <input value={reply} onChange={(e) => setReply(e.target.value)} className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 text-sm" />
            <button type="button" onClick={async () => (await replyReview(r.id, reply.trim()), setEditing(false), onSaved())} className="px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold">
              حفظ
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className="text-xs font-bold text-emerald-700">
            {r.reply ? 'تعديل الرد' : 'رد على التقييم'}
          </button>
        ))}
    </div>
  );
}
