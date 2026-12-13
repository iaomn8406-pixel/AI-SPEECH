'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Brain, Trash2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

interface Memory {
  id: number;
  kind: 'call' | 'guided';
  summary: string;
  worked_on: string[];
  struggles: string[];
  next_time: string | null;
  minutes: number | null;
  created_at: string;
}

/** «سارة فاكرة إيه»: ملخص كل مكالمة/جلسة اللي سارة بتكمّل منه — ولي الأمر يشوفه ويمسح أي حاجة */
export default function SaraMemoryCard({ childId, childName }: { childId: string; childName: string }) {
  const [list, setList] = useState<Memory[]>([]);

  const load = useCallback(() => {
    AppStore.supabase
      ?.from('child_memories')
      .select('*')
      .eq('child_id', childId)
      .order('created_at', { ascending: false })
      .limit(5)
      .then(({ data }) => setList((data as Memory[]) || []));
  }, [childId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  if (!list.length) return null;

  return (
    <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-3">
      <div>
        <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
          <Brain className="w-5 h-5 text-violet-600" /> سارة فاكرة إيه عن {childName}
        </h2>
        <p className="text-xs text-gray-500 mt-0.5">ملخص كل مكالمة — سارة بتبدأ منه المرة الجاية. تقدر تمسح أي حاجة.</p>
      </div>
      <div className="space-y-2">
        {list.map((m) => (
          <div key={m.id} className="rounded-2xl bg-violet-50 border border-violet-100 p-3 flex gap-3">
            <div className="flex-1 min-w-0 space-y-1">
              <p className="text-[11px] font-bold text-violet-700">
                {new Date(m.created_at).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'short' })} • {m.kind === 'guided' ? 'جلسة منظمة' : 'مكالمة'}
                {m.minutes ? ` • ${m.minutes.toLocaleString('ar-EG')} د` : ''}
              </p>
              <p className="text-sm text-gray-800 leading-relaxed">{m.summary}</p>
              {m.next_time && <p className="text-xs font-bold text-gray-600">المرة الجاية: {m.next_time}</p>}
            </div>
            <button
              type="button"
              aria-label="امسح"
              onClick={async () => {
                if (!confirm('سارة تنسى المكالمة دي؟')) return;
                await AppStore.supabase?.from('child_memories').delete().eq('id', m.id);
                load();
              }}
              className="p-2 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-white shrink-0 self-start"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
