'use client';

import React, { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

/** فحوصات مخارج الحروف اللي الأخصائي شاركها مع ولي الأمر */
export default function SpecialistScreens({ childId }: { childId: string }) {
  const [list, setList] = useState<Array<{ id: string; summary: string | null; created_at: string }>>([]);

  useEffect(() => {
    AppStore.supabase
      ?.from('specialist_assessments')
      .select('id, summary, created_at')
      .eq('child_id', childId)
      .eq('shared_with_parent', true)
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data }) => setList((data as typeof list) || []));
  }, [childId]);

  if (!list.length) return null;
  return (
    <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-3">
      <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
        <ClipboardCheck className="w-5 h-5 text-indigo-600" /> فحص الأخصائي لمخارج الحروف
      </h2>
      {list.map((a) => (
        <div key={a.id} className="rounded-2xl bg-indigo-50 border border-indigo-100 p-4">
          <p className="text-[11px] font-bold text-indigo-700 mb-1">{new Date(a.created_at).toLocaleDateString('ar-EG', { dateStyle: 'long' })}</p>
          <p className="text-sm text-gray-800 leading-relaxed">{a.summary}</p>
        </div>
      ))}
    </section>
  );
}
