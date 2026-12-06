'use client';

import React, { useEffect, useRef } from 'react';
import type { AvatarSignals } from '@/lib/avatar/signals';

/**
 * سارة الحقيقية: مقاطع فيديو حقيقية لنفس البنت (كل مقطع بيبدأ وبيخلص على نفس الوضع)
 * وبنبدّل بينها بنعومة حسب اللي بيحصل في المكالمة:
 *  - بتتكلم ← talk  |  ساكتة ← idle
 *  - clap / laugh / wave / nod / shake ← حركات من الذكاء الاصطناعي
 *  - sad / thinking / surprised / happy ← مشاعر
 *  - الطفل اتحرك يمين أو شمال ← look-left / look-right
 * لو مقطع مش موجود بنكمل بالصورة الثابتة مع تنفّس خفيف، من غير ما حاجة تبوظ.
 */
const BASE = '/avatar/clips';
export const SARA_CLIPS = ['idle', 'talk', 'clap', 'laugh', 'happy', 'sad', 'thinking', 'surprised', 'nod', 'wave', 'shake', 'look-left', 'look-right'] as const;
type Clip = (typeof SARA_CLIPS)[number];

const GESTURE_CLIP: Record<string, Clip> = { clap: 'clap', laugh: 'laugh', wave: 'wave', nod: 'nod', shake: 'shake' };
const MOOD_CLIP: Record<string, Clip> = { sad: 'sad', thinking: 'thinking', surprised: 'surprised', happy: 'happy', encourage: 'nod' };
/** مقاطع بديلة بالترتيب لو المقطع المطلوب مش متولّد (idle فيه هزة راس خفيفة وبصّة اهتمام) */
const FALLBACK: Partial<Record<Clip, Clip[]>> = {
  laugh: ['happy'],
  happy: ['laugh'],
  surprised: ['happy', 'laugh'],
  thinking: ['idle'],
  nod: ['idle'],
  shake: ['nod', 'idle'],
  wave: ['happy', 'laugh'],
};

let available: Promise<Set<Clip>> | null = null;
function loadAvailable(): Promise<Set<Clip>> {
  if (!available) {
    available = fetch(`${BASE}/manifest.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : []))
      .then((list: string[]) => new Set(list.filter((c): c is Clip => (SARA_CLIPS as readonly string[]).includes(c))))
      .catch(() => new Set<Clip>());
  }
  return available;
}

export default function RealSaraAvatar({ signals, className = '' }: { signals: React.MutableRefObject<AvatarSignals>; className?: string }) {
  const videoA = useRef<HTMLVideoElement>(null);
  const videoB = useRef<HTMLVideoElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const glow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let dead = false;
    const layers = [videoA, videoB];
    let clips = new Set<Clip>();
    let front = 0;
    let current: Clip | null = null;
    let oneShotUntil = 0;
    let oneShotStart = 0;
    let lastGestureAt = 0;
    let lastMoodUntil = 0;
    let lookSince = 0;
    let lookSide = 0;
    let lastLookAt = 0;
    let raf = 0;
    let lastTick = 0;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const resolve = (c: Clip): Clip | null => {
      if (clips.has(c)) return c;
      return (FALLBACK[c] || []).find((f) => clips.has(f)) || null;
    };

    const play = (want: Clip, loop: boolean) => {
      const c = resolve(want);
      if (!c) return false;
      if (c === current && loop) return true;
      const next = layers[1 - front].current;
      const prev = layers[front].current;
      if (!next || !prev) return false;
      current = c;
      next.loop = loop;
      next.src = `${BASE}/${c}.mp4`;
      next.currentTime = 0;
      const show = () => {
        next.removeEventListener('canplay', show);
        if (dead || current !== c) return;
        next.play().catch(() => {});
        next.style.opacity = '1';
        prev.style.opacity = '0';
        front = 1 - front;
        if (photo.current) photo.current.style.opacity = '0';
        if (!loop) oneShotUntil = performance.now() + Math.max(800, (next.duration || 4) * 1000 - 250);
      };
      next.addEventListener('canplay', show);
      next.load();
      if (!loop) {
        oneShotStart = performance.now();
        oneShotUntil = oneShotStart + 6000; // لحد ما المدة الحقيقية تبان
      }
      return true;
    };

    const base = (s: AvatarSignals) => (s.speaking ? 'talk' : 'idle') as Clip;

    const tick = (now: number) => {
      if (dead) return;
      raf = requestAnimationFrame(tick);
      const s = signals.current;

      // الصورة الثابتة: تنفّس خفيف + توهج مع صوت سارة (لما مفيش مقاطع)
      if (photo.current && !reduce) {
        const breathe = 1 + Math.sin(now / 1400) * 0.006;
        photo.current.style.transform = `scale(${breathe + s.mouth * 0.01}) translate(${s.faceSeen ? s.gazeX * -0.6 : 0}%, 0)`;
      }
      if (glow.current) glow.current.style.opacity = String(s.speaking ? 0.35 + s.mouth * 0.65 : 0);

      if (now - lastTick < 90 || clips.size === 0) return;
      lastTick = now;

      const busy = now < oneShotUntil;
      // ١) حركة جديدة من الذكاء الاصطناعي
      if (s.gesture && s.gestureAt !== lastGestureAt) {
        lastGestureAt = s.gestureAt;
        const c = GESTURE_CLIP[s.gesture];
        if (c && play(c, false)) {
          // الشعور اللي جه مع الحركة (تسقيف ← فرحانة) مايلغيش مقطع الحركة نفسه
          lastMoodUntil = s.moodUntil;
          return;
        }
      }
      // ٢) شعور جديد
      if (s.moodUntil !== lastMoodUntil && s.moodUntil > now) {
        lastMoodUntil = s.moodUntil;
        const c = MOOD_CLIP[s.mood];
        if (c && play(c, false)) return;
      }
      // ٣) الطفل اتحرك لجنب (بس وهي مش بتتكلم ومفيش حركة شغالة)
      if (!busy && !s.speaking && s.faceSeen && Math.abs(s.gazeX) > 0.45) {
        const side = s.gazeX > 0 ? 1 : -1;
        if (side !== lookSide) {
          lookSide = side;
          lookSince = now;
        } else if (now - lookSince > 1200 && now - lastLookAt > 7000) {
          lastLookAt = now;
          // gazeX موجب = الطفل في يمين الشاشة ← سارة تبص ناحية يمين الشاشة (شمالها هي)
          if (play(side > 0 ? 'look-right' : 'look-left', false)) return;
        }
      } else if (Math.abs(s.gazeX) <= 0.45) {
        lookSide = 0;
      }
      // ٤) الحالة الأساسية: بتتكلم ولا بتسمع
      // لو بدأت تتكلم وسط حركة، نسيبها ثانية ونص وبعدين نرجع لمقطع الكلام (التسقيف بيكمل للآخر)
      if (busy && !(s.speaking && current !== 'clap' && now - oneShotStart > 1500)) return;
      play(base(s), true);
    };

    loadAvailable().then((set) => {
      if (dead) return;
      clips = set;
      if (clips.size) play('idle', true);
    });
    raf = requestAnimationFrame(tick);

    const vis = () => {
      for (const l of layers) {
        const v = l.current;
        if (!v || !v.src) continue;
        if (document.hidden) v.pause();
        else if (v.style.opacity === '1') v.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', vis);
      for (const l of layers) {
        const v = l.current;
        if (v) {
          v.pause();
          v.removeAttribute('src');
          v.load();
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signals]);

  return (
    <div className={`overflow-hidden bg-sky-100 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={photo}
        src="/avatar/sara.webp"
        alt="سارة"
        className="absolute inset-0 w-full h-full object-cover object-[50%_30%] transition-opacity duration-300 will-change-transform"
        draggable={false}
      />
      <video
        ref={videoA}
        muted
        playsInline
        preload="auto"
        poster="/avatar/sara.webp"
        aria-hidden
        className="absolute inset-0 w-full h-full object-cover object-[50%_30%] transition-opacity duration-300"
        style={{ opacity: 0 }}
      />
      <video
        ref={videoB}
        muted
        playsInline
        preload="auto"
        poster="/avatar/sara.webp"
        aria-hidden
        className="absolute inset-0 w-full h-full object-cover object-[50%_30%] transition-opacity duration-300"
        style={{ opacity: 0 }}
      />
      <div
        ref={glow}
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-pink-500/40 to-transparent pointer-events-none transition-opacity duration-150"
        style={{ opacity: 0 }}
      />
    </div>
  );
}
