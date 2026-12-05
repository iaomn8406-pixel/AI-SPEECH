'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Loader2, FileText, Share2, Lock } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { MicListener, blobToBase64, micErrorMessage } from '@/lib/voice/mic';
import type { Child, SessionNote } from '@/types/models';

/**
 * الأخصائي بيحكي الجلسة بصوته (أو يكتب)، والكلام بيتفرّغ أول بأول،
 * وبعدين الذكاء الاصطناعي يعمل تقرير منظم يتحفظ ويتشارك مع ولي الأمر.
 */
export default function SessionNoteRecorder({ child, onLocked }: { child: Child; onLocked: () => void }) {
  const notes = AppStore.getSessionNotes(child.id);
  const [transcript, setTranscript] = useState('');
  const [recording, setRecording] = useState(false);
  const [pending, setPending] = useState(0);
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(notes[0]?.id || null);
  const micRef = useRef<MicListener | null>(null);

  useEffect(() => () => micRef.current?.stop(), []);
  const canListen = AppStore.getAIStatus().audio && typeof window !== 'undefined' && MicListener.isSupported();

  const toggleRecord = async () => {
    if (recording) {
      micRef.current?.flush();
      setTimeout(() => {
        micRef.current?.stop();
        micRef.current = null;
        setRecording(false);
        setLevel(0);
      }, 300);
      return;
    }
    setError('');
    const mic = new MicListener({
      silenceMs: 1400,
      maxUtteranceMs: 25000,
      onLevel: setLevel,
      onUtterance: async (wav) => {
        setPending((p) => p + 1);
        try {
          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audio: await blobToBase64(wav) }),
          });
          const d = await res.json();
          if (d.text) setTranscript((t) => (t ? `${t} ${d.text}` : d.text));
        } finally {
          setPending((p) => p - 1);
        }
      },
    });
    try {
      await mic.start();
      micRef.current = mic;
      setRecording(true);
    } catch (e) {
      setError(micErrorMessage(e));
    }
  };

  const generate = async () => {
    if (!AppStore.canUse('spec_ai_assistant')) return onLocked();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/ai/session-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childId: child.id, transcript, share }),
      });
      const d = await res.json();
      if (!res.ok) {
        if (res.status === 402 || res.status === 429) onLocked();
        throw new Error(d.error || 'فشل');
      }
      AppStore.rememberNote(d.note);
      AppStore.noteServerUsage('spec_ai_assistant');
      setTranscript('');
      setOpen(d.note.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-200 shadow-sm space-y-4">
      <h3 className="font-black text-gray-900 flex items-center gap-2">
        <FileText className="w-5 h-5 text-violet-600" /> تقرير الجلسة بالصوت
      </h3>
      <p className="text-xs text-gray-500">اتكلم عن الجلسة زي ما بتحكي لزميل (عملتوا إيه، لاحظت إيه، الواجب) — هنكتبها ونعملها تقرير منظم.</p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={toggleRecord}
          disabled={!canListen}
          className={`px-5 py-2.5 rounded-xl text-white text-sm font-bold flex items-center gap-2 disabled:opacity-40 ${recording ? 'bg-rose-600' : 'bg-violet-600'}`}
        >
          {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {recording ? 'إيقاف التسجيل' : 'ابدأ الحكي'}
        </button>
        {recording && (
          <span className="flex items-end gap-[3px] h-6" aria-hidden>
            {[0.5, 0.8, 1, 0.8, 0.5].map((m, i) => (
              <span key={i} className="w-1.5 rounded-full bg-violet-500" style={{ height: `${Math.max(15, level * 100 * m)}%` }} />
            ))}
          </span>
        )}
        {pending > 0 && (
          <span className="text-xs text-gray-500 flex items-center gap-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> بنكتب كلامك...
          </span>
        )}
        {!canListen && <span className="text-xs text-gray-400">الإملاء الصوتي غير متاح هنا — اكتب التفاصيل.</span>}
      </div>

      <textarea
        rows={5}
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="الكلام هيظهر هنا وتقدر تعدّله..."
        className="w-full p-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs font-bold text-gray-700">
          <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="w-4 h-4 accent-violet-600" />
          شارك التقرير مع ولي الأمر
        </label>
        <button
          type="button"
          onClick={generate}
          disabled={busy || transcript.trim().length < 20 || recording}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-40 mr-auto"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} اعمل التقرير
        </button>
      </div>
      {error && <p className="text-xs font-bold text-rose-600">{error}</p>}

      {notes.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-gray-100">
          {notes.map((n) => (
            <NoteView key={n.id} note={n} open={open === n.id} onToggle={() => setOpen(open === n.id ? null : n.id)} editable />
          ))}
        </div>
      )}
    </div>
  );
}

export function NoteView({ note, open, onToggle, editable }: { note: SessionNote; open: boolean; onToggle: () => void; editable?: boolean }) {
  const r = note.report || {};
  const list = (title: string, items?: string[]) =>
    items && items.length > 0 ? (
      <div>
        <p className="font-black text-xs text-gray-700 mb-0.5">{title}</p>
        {items.map((x) => (
          <p key={x} className="text-sm">
            • {x}
          </p>
        ))}
      </div>
    ) : null;
  return (
    <div className="rounded-2xl border border-gray-100">
      <button type="button" onClick={onToggle} className="w-full p-3 flex items-center justify-between gap-2 text-right">
        <span className="text-sm font-bold text-gray-900 truncate">{r.summary?.slice(0, 80) || 'تقرير جلسة'}</span>
        <span className="text-[11px] text-gray-400 shrink-0 flex items-center gap-1">
          {note.shared_with_parent ? <Share2 className="w-3.5 h-3.5 text-emerald-600" /> : <Lock className="w-3.5 h-3.5" />}
          {new Date(note.created_at).toLocaleDateString('ar-EG')}
        </span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2 animate-fade-in">
          {r.summary && <p className="text-sm text-gray-800 leading-relaxed">{r.summary}</p>}
          {list('اللي اتعمل', r.activities_done)}
          {list('ملاحظات', r.observations)}
          {r.progress && <p className="text-sm"><b>التقدم:</b> {r.progress}</p>}
          {list('تحديات', r.challenges)}
          {list('واجب البيت', r.home_tasks)}
          {r.next_session && <p className="text-sm"><b>الجلسة الجاية:</b> {r.next_session}</p>}
          {r.parent_message && <p className="text-sm p-2 rounded-xl bg-emerald-50 text-emerald-900">💬 {r.parent_message}</p>}
          {editable && (
            <button
              type="button"
              onClick={() => AppStore.setNoteShared(note.id, !note.shared_with_parent)}
              className="text-xs font-bold text-violet-700"
            >
              {note.shared_with_parent ? 'إخفاء عن ولي الأمر' : 'مشاركة مع ولي الأمر'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
