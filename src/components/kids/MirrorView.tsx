'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CameraOff, Volume2 } from 'lucide-react';
import { MOUTH_GUIDE } from '@/lib/practice/words';
import { speak } from '@/lib/voice/tts';

/**
 * وضع المراية: كاميرا الطفل كبيرة زي المراية + إزاي ينطق الحرف.
 * لو فيه stream جاهز (من المكالمة) بنستخدمه بدل ما نفتح الكاميرا تاني.
 */
export default function MirrorView({ sound, word, stream, className = '' }: { sound: string; word?: string; stream?: MediaStream | null; className?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const own = useRef<MediaStream | null>(null);
  const [camErr, setCamErr] = useState(false);
  const guide = MOUTH_GUIDE[sound];

  useEffect(() => {
    let cancelled = false;
    const attach = (s: MediaStream) => {
      const v = videoRef.current;
      if (!v) return;
      v.srcObject = s;
      v.play().catch(() => undefined);
    };
    if (stream) attach(stream);
    else if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
        .then((s) => {
          if (cancelled) return s.getTracks().forEach((t) => t.stop());
          own.current = s;
          attach(s);
        })
        .catch(() => setCamErr(true));
    } else setTimeout(() => setCamErr(true), 0);
    return () => {
      cancelled = true;
      own.current?.getTracks().forEach((t) => t.stop());
      own.current = null;
    };
  }, [stream]);

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${className}`}>
      <div className="relative rounded-3xl overflow-hidden bg-slate-900 aspect-[4/3] sm:aspect-auto sm:min-h-56 border-4 border-white shadow-lg">
        {camErr ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80 p-4 text-center">
            <CameraOff className="w-8 h-8" />
            <p className="text-sm font-bold">الكاميرا مقفولة — اسمح بيها عشان تشوف نفسك في المراية</p>
          </div>
        ) : (
          <video ref={videoRef} muted playsInline autoPlay className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
        )}
        <span className="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-black/50 text-white text-[11px] font-black">🪞 المراية</span>
      </div>
      <div className="rounded-3xl bg-gradient-to-br from-amber-50 to-pink-50 border border-amber-100 p-4 flex flex-col justify-center gap-2 text-center">
        <div className="text-6xl sm:text-7xl font-black text-indigo-700 leading-none">{sound}</div>
        {word && <p className="text-lg font-black text-gray-900">{word}</p>}
        {guide ? (
          <>
            <p className="text-sm font-bold text-gray-800 leading-relaxed">👄 {guide.tip}</p>
            <p className="text-sm text-gray-600">{guide.like}</p>
          </>
        ) : (
          <p className="text-sm text-gray-600">بص على بُقك في المراية وقلّد سارة</p>
        )}
        <button
          type="button"
          onClick={() => speak(word || guide?.like.split(' ')[0] || sound)}
          className="mx-auto mt-1 px-4 py-2 rounded-2xl bg-white border border-amber-200 text-amber-800 text-sm font-black flex items-center gap-1.5 hover:bg-amber-50"
        >
          <Volume2 className="w-4 h-4" /> اسمع
        </button>
      </div>
    </div>
  );
}
