'use client';

import { speakArabicText } from '@/lib/ai/speech';

/**
 * صوت الأخصائية: بيجرب صوت المزود اللي الأدمن اختاره (من السيرفر)،
 * ولو مش متاح يرجع لصوت المتصفح. بيدعم المقاطعة (cancel) فوراً.
 */

let audioEl: HTMLAudioElement | null = null;
let currentCancel: (() => void) | null = null;
const cache = new Map<string, string>();
let serverVoiceDisabled = false;

function getAudio() {
  if (!audioEl && typeof window !== 'undefined') {
    audioEl = new Audio();
    audioEl.preload = 'auto';
    audioEl.setAttribute('playsinline', 'true');
  }
  return audioEl;
}

/** لازم يتنادي من ضغطة المستخدم (آيفون بيمنع تشغيل الصوت تلقائياً) */
export function unlockAudio() {
  const a = getAudio();
  if (!a) return;
  try {
    a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
    a.play().catch(() => undefined);
  } catch {
    /* ignore */
  }
}

export function stopSpeaking() {
  currentCancel?.();
  currentCancel = null;
}

export function speak(
  text: string,
  opts: { onStart?: () => void; onEnd?: () => void; preferServer?: boolean } = {}
): { cancel: () => void; done: Promise<void> } {
  stopSpeaking();
  let cancelled = false;
  let browserCtl: { cancel: () => void } | null = null;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((r) => (resolveDone = r));
  const end = () => {
    if (currentCancel === cancel) currentCancel = null;
    opts.onEnd?.();
    resolveDone();
  };

  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    const a = getAudio();
    if (a) {
      a.onended = null;
      a.onerror = null;
      a.pause();
    }
    browserCtl?.cancel();
    end();
  };
  currentCancel = cancel;

  const useBrowser = () => {
    if (cancelled) return;
    browserCtl = speakArabicText(text, { pitch: 1.15, rate: 0.9, onStart: opts.onStart, onEnd: () => !cancelled && (cancelled = true, end()) });
  };

  (async () => {
    if (serverVoiceDisabled || opts.preferServer === false) return useBrowser();
    try {
      let url = cache.get(text);
      if (!url) {
        const res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (res.status === 204) {
          serverVoiceDisabled = true; // الأدمن مختار صوت المتصفح
          return useBrowser();
        }
        if (!res.ok) return useBrowser();
        url = URL.createObjectURL(await res.blob());
        if (cache.size > 60) cache.clear();
        cache.set(text, url);
      }
      if (cancelled) return;
      const a = getAudio();
      if (!a) return useBrowser();
      a.onended = () => !cancelled && ((cancelled = true), end());
      a.onerror = () => useBrowser();
      a.src = url;
      await a.play();
      opts.onStart?.();
    } catch {
      useBrowser();
    }
  })();

  return { cancel, done };
}

/** لما الأدمن يغير الصوت، نسمح بالتجربة تاني */
export function resetVoiceCache() {
  serverVoiceDisabled = false;
  cache.clear();
}
