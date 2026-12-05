'use client';

import React, { useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { NoteView } from '@/components/specialist/SessionNoteRecorder';

/** تقارير الجلسات اللي الأخصائي شاركها مع ولي الأمر */
export default function SharedNotes({ childId }: { childId: string }) {
  const notes = AppStore.getSessionNotes(childId).filter((n) => n.shared_with_parent);
  const [open, setOpen] = useState<string | null>(notes[0]?.id || null);
  if (notes.length === 0) return null;
  return (
    <div className="bg-white rounded-3xl border border-emerald-100 p-5 sm:p-6 space-y-3">
      <h2 className="font-black text-gray-900 flex items-center gap-2">
        <Stethoscope className="w-5 h-5 text-emerald-600" /> تقارير جلسات الأخصائي
      </h2>
      {notes.map((n) => (
        <NoteView key={n.id} note={n} open={open === n.id} onToggle={() => setOpen(open === n.id ? null : n.id)} />
      ))}
    </div>
  );
}
