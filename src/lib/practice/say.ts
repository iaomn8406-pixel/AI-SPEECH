'use client';

import { blobToBase64, micErrorMessage, recordOneUtterance } from '@/lib/voice/mic';
import { AppStore } from '@/lib/store/app-store';

export interface SayResult {
  /** 'ok' = اتقيّم، 'silent' = مسمعناش، 'no_ai' = مفيش AI للصوت (ولي الأمر يقيّم بنفسه)، 'locked' = الباقة، 'error' */
  status: 'ok' | 'silent' | 'no_ai' | 'locked' | 'error';
  correct: boolean;
  score: number;
  heard: string;
  feedback: string;
  wav: Blob | null;
}

let current: { stop: () => void } | null = null;
export function stopListening() {
  current?.stop();
  current = null;
}

/** بيسجل الطفل وهو بيقول الكلمة وبيبعتها للتقييم */
export async function listenAndJudge(target: string, opts: { onLevel?: (l: number) => void; onSpeechStart?: () => void; timeoutMs?: number } = {}): Promise<SayResult> {
  stopListening();
  const child = AppStore.getActiveChild();
  const rec = recordOneUtterance({ timeoutMs: opts.timeoutMs ?? 6000, onLevel: opts.onLevel, onSpeechStart: opts.onSpeechStart });
  current = rec;
  let wav: Blob | null = null;
  try {
    wav = (await rec.promise).wav;
  } catch (err) {
    current = null;
    return { status: 'error', correct: false, score: 0, heard: '', feedback: micErrorMessage(err), wav: null };
  }
  current = null;
  if (!wav) return { status: 'silent', correct: false, score: 0, heard: '', feedback: 'مسمعتش صوتك يا بطل، قرّب من المايك وقول تاني 🎤', wav: null };
  try {
    const res = await fetch('/api/ai/pronunciation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: await blobToBase64(wav), target, childName: child?.name, childId: child?.id }),
    });
    const v = await res.json().catch(() => ({}));
    if (res.status === 503 || v.error === 'no_audio_ai') return { status: 'no_ai', correct: false, score: 0, heard: '', feedback: '', wav };
    if (res.status === 402 || res.status === 429) return { status: 'locked', correct: false, score: 0, heard: '', feedback: 'خلصت محاولات النهارده في باقتك', wav };
    if (!res.ok) return { status: 'error', correct: false, score: 0, heard: '', feedback: 'حصلت مشكلة صغيرة، جرّب تاني', wav };
    if (!v.spoke) return { status: 'silent', correct: false, score: 0, heard: '', feedback: v.feedback || 'مسمعتش صوتك يا بطل، قول تاني 🎤', wav };
    return { status: 'ok', correct: Boolean(v.correct), score: Number(v.score) || 0, heard: String(v.heard || ''), feedback: String(v.feedback || ''), wav };
  } catch {
    return { status: 'error', correct: false, score: 0, heard: '', feedback: 'النت ضعيف، جرّب تاني', wav };
  }
}
