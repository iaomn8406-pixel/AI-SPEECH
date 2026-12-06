'use client';

import React, { useEffect, useRef } from 'react';
import type { AvatarSignals } from '@/lib/avatar/signals';

/**
 * «سارة»: شخصية بنت محجبة متحركة (SVG) — بتتكلم بتزامن الشفايف مع صوتها،
 * عينيها بتتبع الطفل من الكاميرا، بترمش، وبتبتسم/تزعل/تفكر/تسقف/تهز راسها.
 * كل الحركة بتتعمل جوه requestAnimationFrame من غير re-render.
 */

const MOODS = {
  neutral: { smile: 0.3, brow: 0, browTilt: 0, eye: 1, blush: 0.3, tilt: 0, extraOpen: 0 },
  listening: { smile: 0.4, brow: 1.5, browTilt: 0, eye: 1.05, blush: 0.35, tilt: 4, extraOpen: 0 },
  happy: { smile: 1, brow: 3, browTilt: 0, eye: 1, blush: 0.7, tilt: 3, extraOpen: 0 },
  encourage: { smile: 0.75, brow: 2.5, browTilt: -3, eye: 1, blush: 0.5, tilt: 5, extraOpen: 0 },
  sad: { smile: -0.75, brow: 1, browTilt: 9, eye: 0.82, blush: 0.15, tilt: 7, extraOpen: 0 },
  thinking: { smile: 0.2, brow: 1.5, browTilt: -2, eye: 1, blush: 0.3, tilt: -6, extraOpen: 0 },
  surprised: { smile: 0.15, brow: 8, browTilt: -2, eye: 1.2, blush: 0.3, tilt: 0, extraOpen: 0.45 },
} as const;
type MoodVals = { -readonly [K in keyof (typeof MOODS)['neutral']]: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function SaraAvatar({ signals, className = '' }: { signals: React.MutableRefObject<AvatarSignals>; className?: string }) {
  const root = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = root.current;
    if (!svg) return;
    const q = <T extends Element>(id: string) => svg.querySelector(`[data-p="${id}"]`) as T;
    const body = q<SVGGElement>('body');
    const head = q<SVGGElement>('head');
    const eyeL = q<SVGGElement>('eyeL');
    const eyeR = q<SVGGElement>('eyeR');
    const irisL = q<SVGGElement>('irisL');
    const irisR = q<SVGGElement>('irisR');
    const happyEyes = q<SVGGElement>('happyEyes');
    const browL = q<SVGPathElement>('browL');
    const browR = q<SVGPathElement>('browR');
    const mouth = q<SVGPathElement>('mouth');
    const mouthClip = q<SVGPathElement>('mouthClip');
    const blushL = q<SVGEllipseElement>('blushL');
    const blushR = q<SVGEllipseElement>('blushR');
    const handL = q<SVGGElement>('handL');
    const handR = q<SVGGElement>('handR');

    const cur: MoodVals & { gx: number; gy: number; open: number; wide: number } = { ...MOODS.neutral, gx: 0, gy: 0, open: 0, wide: 0.5 };
    let nextBlink = performance.now() + 2000;
    let blinkStart = 0;
    let wanderX = 0;
    let wanderY = 0;
    let nextWander = 0;
    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const s = signals.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = 1 - Math.pow(0.001, dt); // تنعيم مستقل عن سرعة الجهاز

      // المزاج الحالي (بيرجع لطبيعته بعد ما الوقت يخلص)
      if (s.moodUntil && now > s.moodUntil) {
        s.mood = 'neutral';
        s.moodUntil = 0;
      }
      const moodKey = s.mood === 'neutral' && s.listening && !s.speaking ? 'listening' : s.mood;
      const target = MOODS[moodKey] || MOODS.neutral;
      for (const key of Object.keys(target) as Array<keyof MoodVals>) cur[key] = lerp(cur[key], target[key], k * 0.6);

      // النظرة: الطفل لو ظاهر بتبصله، لو مش ظاهر عينيها بتلف بهدوء
      if (now > nextWander) {
        wanderX = (Math.random() - 0.5) * 0.8;
        wanderY = (Math.random() - 0.5) * 0.4;
        nextWander = now + 1200 + Math.random() * 2200;
      }
      let gx = s.faceSeen ? s.gazeX : wanderX * 0.5;
      let gy = s.faceSeen ? s.gazeY : wanderY * 0.5;
      if (s.mood === 'thinking') {
        gx = -0.7;
        gy = -0.8;
      }
      cur.gx = lerp(cur.gx, clamp(gx, -1, 1), k * 0.8);
      cur.gy = lerp(cur.gy, clamp(gy, -1, 1), k * 0.8);

      // البق: من مستوى صوتها، أو حركة تلقائية لو الصوت مش متاح
      let open = s.mouth;
      if (s.speaking && open < 0.02) open = 0.2 + 0.55 * Math.abs(Math.sin(now / 75)) * (0.55 + 0.45 * Math.sin(now / 210));
      if (!s.speaking && s.mouth < 0.02) open = 0;
      cur.open = lerp(cur.open, clamp(open + cur.extraOpen, 0, 1), k * 1.6);
      cur.wide = lerp(cur.wide, s.wide, k);

      // الإيماءات
      const gt = (now - s.gestureAt) / 1000;
      const g = s.gesture;
      const gestureOn = (dur: number) => g !== null && gt >= 0 && gt < dur;
      let nodY = 0;
      let shakeX = 0;
      let laughing = false;
      if (g === 'nod' && gestureOn(1.3)) nodY = Math.sin(gt * Math.PI * 3) * 7 * (1 - gt / 1.3);
      if (g === 'shake' && gestureOn(1.2)) shakeX = Math.sin(gt * Math.PI * 4) * 6 * (1 - gt / 1.2);
      if ((g === 'laugh' && gestureOn(1.6)) || (g === 'clap' && gestureOn(2))) laughing = true;
      if (g && gt > 2.2) s.gesture = null;

      // الرمش
      if (now > nextBlink) {
        blinkStart = now;
        nextBlink = now + 2200 + Math.random() * 3200;
      }
      const bt = (now - blinkStart) / 140;
      const blink = bt >= 0 && bt < 1 ? 1 - Math.sin(bt * Math.PI) * 0.92 : 1;

      // تنفس خفيف
      const breathe = Math.sin(now / 900) * 1.6;
      const sway = Math.sin(now / 2300) * 1.2;

      body.setAttribute('transform', `translate(0 ${breathe.toFixed(2)})`);
      const hx = cur.gx * 7 + shakeX;
      const hy = cur.gy * 4 + nodY + (laughing ? Math.abs(Math.sin(gt * 14)) * -3 : 0);
      const rot = cur.gx * 4 + cur.tilt + sway;
      head.setAttribute('transform', `translate(${hx.toFixed(2)} ${(hy + breathe * 0.6).toFixed(2)}) rotate(${rot.toFixed(2)} 200 260)`);

      // العينين
      const eyeScale = clamp(cur.eye * blink, 0.06, 1.25);
      eyeL.setAttribute('transform', `translate(165 196) scale(1 ${eyeScale.toFixed(3)}) translate(-165 -196)`);
      eyeR.setAttribute('transform', `translate(235 196) scale(1 ${eyeScale.toFixed(3)}) translate(-235 -196)`);
      const ix = (cur.gx * 6.5).toFixed(2);
      const iy = (cur.gy * 3.5).toFixed(2);
      irisL.setAttribute('transform', `translate(${ix} ${iy})`);
      irisR.setAttribute('transform', `translate(${ix} ${iy})`);
      const showHappy = laughing || (cur.smile > 0.9 && !s.speaking);
      happyEyes.style.opacity = showHappy ? '1' : '0';
      eyeL.style.opacity = showHappy ? '0' : '1';
      eyeR.style.opacity = showHappy ? '0' : '1';

      // الحواجب
      const by = -cur.brow;
      browL.setAttribute('transform', `translate(0 ${by.toFixed(2)}) rotate(${(-cur.browTilt).toFixed(2)} 184 170)`);
      const browRRaise = s.mood === 'thinking' ? -6 : 0;
      browR.setAttribute('transform', `translate(0 ${(by + browRRaise).toFixed(2)}) rotate(${cur.browTilt.toFixed(2)} 216 170)`);

      // البق
      const smile = laughing ? 1 : cur.smile;
      const w = 22 + cur.wide * 10 + Math.max(0, smile) * 5 - cur.open * 4;
      const cy = 260 - smile * 6;
      const top = 258 - cur.open * 2 + (smile < 0 ? -smile * 2 : 0);
      const bot = 261 + cur.open * 30 + Math.max(0, smile) * 5 + (laughing ? 8 : 0);
      const d = `M${200 - w} ${cy} Q200 ${top} ${200 + w} ${cy} Q200 ${bot} ${200 - w} ${cy}Z`;
      mouth.setAttribute('d', d);
      mouthClip.setAttribute('d', d);

      const blush = clamp(cur.blush + (laughing ? 0.3 : 0), 0, 0.9).toFixed(2);
      blushL.setAttribute('opacity', blush);
      blushR.setAttribute('opacity', blush);

      // الإيدين: تسقيف أو تلويح
      let lx = 0;
      let ly = 200;
      let rx = 0;
      let ry = 200;
      let rRot = 0;
      if (g === 'clap' && gestureOn(2)) {
        const up = Math.min(1, gt / 0.25, (2 - gt) / 0.3);
        const gap = Math.abs(Math.sin(gt * Math.PI * 4.5)) * 22;
        ly = ry = (1 - up) * 200;
        lx = 45 - gap;
        rx = -45 + gap;
      } else if (g === 'wave' && gestureOn(1.8)) {
        const up = Math.min(1, gt / 0.25, (1.8 - gt) / 0.3);
        ry = (1 - up) * 200 - 40;
        rx = 40;
        rRot = Math.sin(gt * Math.PI * 5) * 18;
      }
      handL.setAttribute('transform', `translate(${lx.toFixed(1)} ${ly.toFixed(1)})`);
      handR.setAttribute('transform', `translate(${rx.toFixed(1)} ${ry.toFixed(1)}) rotate(${rRot.toFixed(1)} 262 410)`);

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [signals]);

  return (
    <svg ref={root} viewBox="0 0 400 460" className={className} role="img" aria-label="سارة — أخصائية التخاطب">
      <defs>
        <radialGradient id="sara-skin" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#F8D5B5" />
          <stop offset="100%" stopColor="#EDBB94" />
        </radialGradient>
        <linearGradient id="sara-hijab" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#EFB3C4" />
          <stop offset="100%" stopColor="#D98AA2" />
        </linearGradient>
        <linearGradient id="sara-abaya" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4A5F93" />
          <stop offset="100%" stopColor="#33446F" />
        </linearGradient>
        <clipPath id="sara-mouth-clip">
          <path data-p="mouthClip" d="M178 260 Q200 258 222 260 Q200 261 178 260Z" />
        </clipPath>
        <clipPath id="sara-eyeL-clip">
          <ellipse cx="165" cy="196" rx="19" ry="14.5" />
        </clipPath>
        <clipPath id="sara-eyeR-clip">
          <ellipse cx="235" cy="196" rx="19" ry="14.5" />
        </clipPath>
      </defs>

      <g data-p="body">
        {/* العباية */}
        <path d="M30 460 C40 402 88 372 140 362 L260 362 C312 372 360 402 370 460 Z" fill="url(#sara-abaya)" />

        <g data-p="head">
          {/* الطرحة من ورا ونازلة على الكتاف */}
          <path
            d="M200 58 C292 58 334 128 332 208 C330 282 304 322 318 380 C324 404 334 430 342 460 L58 460 C66 430 76 404 82 380 C96 322 70 282 68 208 C66 128 108 58 200 58 Z"
            fill="url(#sara-hijab)"
          />
          <path d="M120 318 Q200 372 280 318" fill="none" stroke="#C77790" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
          <path d="M104 360 Q200 420 296 360" fill="none" stroke="#C77790" strokeWidth="3" strokeLinecap="round" opacity="0.4" />

          {/* الوش */}
          <ellipse cx="200" cy="206" rx="76" ry="92" fill="url(#sara-skin)" />
          {/* طرف الطرحة حوالين الوش + الطاقية البيضا */}
          <path d="M124 184 C126 126 164 106 200 106 C236 106 274 126 276 184" fill="none" stroke="#FFF4F7" strokeWidth="5" opacity="0.85" />
          <path d="M116 200 C114 120 158 96 200 96 C242 96 286 120 284 200" fill="none" stroke="#E59CB2" strokeWidth="18" strokeLinecap="round" />

          {/* الخدود */}
          <ellipse data-p="blushL" cx="148" cy="238" rx="16" ry="9" fill="#F48FA3" opacity="0.3" />
          <ellipse data-p="blushR" cx="252" cy="238" rx="16" ry="9" fill="#F48FA3" opacity="0.3" />

          {/* العينين */}
          {[
            { id: 'L', cx: 165 },
            { id: 'R', cx: 235 },
          ].map((e) => (
            <g key={e.id} data-p={`eye${e.id}`}>
              <ellipse cx={e.cx} cy="196" rx="19" ry="14.5" fill="#fff" />
              <g clipPath={`url(#sara-eye${e.id}-clip)`}>
                <g data-p={`iris${e.id}`}>
                  <circle cx={e.cx} cy="197" r="11" fill="#7A4B2E" />
                  <circle cx={e.cx} cy="197" r="11" fill="none" stroke="#4A2C1A" strokeWidth="1.5" />
                  <circle cx={e.cx} cy="197" r="5.8" fill="#24140C" />
                  <circle cx={e.cx + 3.5} cy="193" r="3" fill="#fff" />
                  <circle cx={e.cx - 3.5} cy="201" r="1.4" fill="#fff" opacity="0.8" />
                </g>
              </g>
              <path d={`M${e.cx - 21} 195 Q${e.cx} 177 ${e.cx + 21} 195`} fill="none" stroke="#2D1B14" strokeWidth="3.2" strokeLinecap="round" />
              <path d={`M${e.cx + (e.id === 'L' ? -20 : 20)} 194 l${e.id === 'L' ? -6 : 6} -5`} stroke="#2D1B14" strokeWidth="2.6" strokeLinecap="round" />
              <path d={`M${e.cx + (e.id === 'L' ? -14 : 14)} 186 l${e.id === 'L' ? -4 : 4} -5`} stroke="#2D1B14" strokeWidth="2.2" strokeLinecap="round" />
            </g>
          ))}
          <g data-p="happyEyes" style={{ opacity: 0 }}>
            <path d="M149 199 Q165 182 181 199" fill="none" stroke="#2D1B14" strokeWidth="4" strokeLinecap="round" />
            <path d="M219 199 Q235 182 251 199" fill="none" stroke="#2D1B14" strokeWidth="4" strokeLinecap="round" />
          </g>

          {/* الحواجب */}
          <path data-p="browL" d="M146 172 Q165 161 184 169" fill="none" stroke="#4A2F23" strokeWidth="4.5" strokeLinecap="round" />
          <path data-p="browR" d="M216 169 Q235 161 254 172" fill="none" stroke="#4A2F23" strokeWidth="4.5" strokeLinecap="round" />

          {/* المناخير */}
          <path d="M197 216 Q201 232 207 228" fill="none" stroke="#D49A74" strokeWidth="3" strokeLinecap="round" />

          {/* البق */}
          <g clipPath="url(#sara-mouth-clip)">
            <rect x="160" y="240" width="80" height="60" fill="#7A2E3A" />
            <rect x="170" y="250" width="60" height="11" rx="4" fill="#fff" />
            <ellipse cx="200" cy="290" rx="16" ry="10" fill="#E46F86" />
          </g>
          <path data-p="mouth" d="M178 260 Q200 258 222 260 Q200 261 178 260Z" fill="none" stroke="#C4566C" strokeWidth="3.2" strokeLinejoin="round" />
        </g>

        {/* الإيدين (بتطلع وقت التسقيف أو التلويح) */}
        <g data-p="handL" transform="translate(0 200)">
          <path d="M118 470 L148 400" stroke="#3E5285" strokeWidth="34" strokeLinecap="round" />
          <ellipse cx="152" cy="388" rx="17" ry="23" fill="url(#sara-skin)" />
        </g>
        <g data-p="handR" transform="translate(0 200)">
          <path d="M282 470 L252 400" stroke="#3E5285" strokeWidth="34" strokeLinecap="round" />
          <ellipse cx="248" cy="388" rx="17" ry="23" fill="url(#sara-skin)" />
        </g>
      </g>
    </svg>
  );
}
