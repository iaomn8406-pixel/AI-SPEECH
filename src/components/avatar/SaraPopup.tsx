'use client';

import React, { useEffect, useRef, useState } from 'react';
import { speak } from '@/lib/voice/tts';

export type SaraPopupKind = 'clap' | 'sad';
export interface SaraPopupData {
  kind: SaraPopupKind;
  text: string;
  /** تنطق الجملة بصوتها (للجمل اللي مش بتتقال في مكان تاني) */
  say?: boolean;
  /** بيتغير مع كل ظهور عشان نفس البوب أب يتعاد */
  id: number;
}

const W = 360;
const H = 640;

/**
 * سارة بتظهر فوق الصفحة من غير أي خلفية أو إطار: الفيديو متخزن (ألوان فوق + قناع شفافية تحت)
 * وبنركّبهم على canvas — بيشتغل على كل المتصفحات حتى سفاري.
 */
export default function SaraPopup({ data, onDone }: { data: SaraPopupData | null; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!data) return;
    const v = video.current;
    const c = canvas.current;
    if (!v || !c) return;
    setPhase('in');
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const work = document.createElement('canvas');
    work.width = W;
    work.height = H * 2;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    let raf = 0;
    let dead = false;
    const out = ctx?.createImageData(W, H);

    const draw = () => {
      if (dead || !ctx || !wctx || !out) return;
      if (v.readyState >= 2) {
        wctx.drawImage(v, 0, 0, W, H * 2);
        const px = wctx.getImageData(0, 0, W, H * 2).data;
        const o = out.data;
        const half = W * H * 4;
        for (let i = 0; i < half; i += 4) {
          o[i] = px[i];
          o[i + 1] = px[i + 1];
          o[i + 2] = px[i + 2];
          o[i + 3] = px[half + i];
        }
        ctx.putImageData(out, 0, 0);
      }
      raf = requestAnimationFrame(draw);
    };

    const finish = () => {
      if (dead) return;
      setPhase('out');
      setTimeout(() => !dead && doneRef.current(), 380);
    };
    v.src = `/avatar/popup/${data.kind}.mp4`;
    v.currentTime = 0;
    v.onended = finish;
    v.onerror = () => setTimeout(finish, 2200);
    v.play().catch(() => setTimeout(finish, 2600));
    raf = requestAnimationFrame(draw);
    // أمان: لو الفيديو علق مايفضلش البوب أب ظاهر
    const guard = setTimeout(finish, 8000);
    let talk: { cancel: () => void } | null = null;
    if (data.say) talk = speak(data.text);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      clearTimeout(guard);
      talk?.cancel();
      v.pause();
      v.onended = null;
      v.onerror = null;
    };
  }, [data]);

  if (!data) return null;
  const happy = data.kind === 'clap';
  return (
    <div className="fixed inset-0 z-[70] pointer-events-none flex items-end sm:items-center justify-center p-4" role="status" aria-live="polite">
      <button
        type="button"
        aria-label="إخفاء"
        onClick={() => {
          setPhase('out');
          setTimeout(() => doneRef.current(), 300);
        }}
        className={`pointer-events-auto relative flex flex-col items-center ${phase === 'in' ? 'sara-pop-in' : 'sara-pop-out'}`}
      >
        <span
          className={`relative z-10 mb-[-1.25rem] max-w-[16rem] px-4 py-2.5 rounded-2xl text-base sm:text-lg font-black shadow-xl text-white ${
            happy ? 'bg-gradient-to-l from-emerald-500 to-teal-500' : 'bg-gradient-to-l from-rose-500 to-pink-500'
          }`}
        >
          {data.text}
          <span
            className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rotate-45 ${happy ? 'bg-teal-500' : 'bg-pink-500'}`}
            aria-hidden
          />
        </span>
        <canvas
          ref={canvas}
          width={W}
          height={H}
          className="w-[min(15rem,58vw)] sm:w-[17rem] h-auto drop-shadow-[0_18px_30px_rgba(30,20,60,0.35)]"
          aria-hidden
        />
        <video ref={video} muted playsInline preload="auto" className="absolute w-px h-px opacity-0 pointer-events-none" aria-hidden />
      </button>
    </div>
  );
}
