'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Wand2, Plus, Pencil, Trash2, Eye, PlayCircle, Clock } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import SessionBuilder, { AUDIENCE_LABELS } from '@/components/admin/SessionBuilder';
import { PREBUILT_SPECIALIZATIONS } from '@/lib/demo/prebuilt-curriculum';
import type { Session } from '@/types/models';

const SPEC_NAME = Object.fromEntries(PREBUILT_SPECIALIZATIONS.map((s) => [s.slug, s.title_ar]));

/** الأخصائي: يبني جلسات بالشات مع الـ AI وينشرها لطلابه أو متابعينه أو المشتركين معاه */
export default function SessionsTab({ onLocked }: { onLocked: () => void }) {
  useStoreVersion();
  const mine = AppStore.getMyCustomSessions();
  const quota = AppStore.checkFeature('spec_session_builder');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Session | null>(null);
  const [, force] = useState(0);

  const startNew = () => {
    if (!quota.allowed) return onLocked();
    setEditing(null);
    setOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-3xl border border-gray-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-reveal>
        <div className="min-w-0">
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-fuchsia-600" /> جلساتي التفاعلية
          </h2>
          <p className="text-xs text-gray-500 mt-1 leading-relaxed">
            اوصف الجلسة في شات مع المساعد الذكي، وهو يبنيها كاملة بالأنشطة والصور. بعدها اختار تظهر لطلابك أو متابعينك أو المشتركين في كورساتك.
            {quota.limit !== null && ` (${Math.min(quota.used, quota.limit)}/${quota.limit} جلسة الشهر ده)`}
          </p>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="shrink-0 px-5 py-3 rounded-xl bg-gradient-to-l from-fuchsia-600 to-indigo-600 text-white text-sm font-black flex items-center justify-center gap-2 active:scale-95 transition-transform"
        >
          <Plus className="w-4 h-4" /> جلسة جديدة بالشات
        </button>
      </div>

      {mine.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">
          لسه معملتش جلسات. جرّب تكتب: «جلسة لنطق حرف السين لطفل 6 سنين».
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {mine.map((s) => (
            <div key={s.id} className="bg-white rounded-3xl border border-gray-200 p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                <span className="bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full truncate">{SPEC_NAME[s.specialization_slug] || s.specialization_slug}</span>
                <span className="text-gray-400 flex items-center gap-1 shrink-0">
                  <Clock className="w-3.5 h-3.5" /> {s.duration_minutes} د • {s.activities.length} أنشطة
                </span>
              </div>
              <div className="min-w-0">
                <h3 className="font-black text-gray-900 leading-snug">{s.title_ar}</h3>
                <p className="text-xs text-gray-600 mt-1 line-clamp-2">{s.description_ar}</p>
              </div>
              <p className={`text-[11px] font-bold flex flex-wrap items-center gap-1 ${s.audience?.length ? 'text-emerald-700' : 'text-amber-700'}`}>
                <Eye className="w-3.5 h-3.5" />
                {s.audience?.length ? s.audience.map((a) => AUDIENCE_LABELS[a]).join(' • ') : 'مسودة: مش ظاهرة لحد'}
              </p>
              <div className="flex gap-2 mt-auto">
                <Link
                  href={`/sessions/${s.id}`}
                  className="flex-1 py-2 rounded-xl bg-gray-100 hover:bg-indigo-600 hover:text-white text-gray-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <PlayCircle className="w-4 h-4" /> تجربة
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(s);
                    setOpen(true);
                  }}
                  className="flex-1 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" /> تعديل
                </button>
                <button
                  type="button"
                  aria-label="حذف الجلسة"
                  onClick={async () => {
                    if (!confirm(`حذف جلسة «${s.title_ar}»؟`)) return;
                    await AppStore.deleteGeneratedSession(s.id);
                    force((n) => n + 1);
                  }}
                  className="px-3 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <SessionBuilder
          role="specialist"
          initial={editing}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
          onSaved={() => force((n) => n + 1)}
        />
      )}
    </div>
  );
}
