'use client';

import React, { useEffect, useRef } from 'react';

/**
 * خلفية الموقع: نجوم على 3 أعماق بتتحرك ببطء (كأن الكون ورا الصفحة بيلف)، بتلمع،
 * وكل كام ثانية شهاب بيعدي بسرعة ويختفي. في الفاتح النجوم بتبقى بريق ملوّن هادي بألوان الهوية.
 * بتقف لما التاب مش ظاهر، ولو الجهاز طالب «تقليل الحركة» بتبقى ثابتة من غير شهب.
 */
type Star = { x: number; y: number; r: number; depth: number; tw: number; sp: number; hue: number; sparkle: boolean };
type Meteor = { x: number; y: number; vx: number; vy: number; len: number; life: number; max: number; w: number };

const DARK_COLORS = ['255,255,255', '180,240,232', '255,214,196', '200,225,255'];
const LIGHT_COLORS = ['12,120,110', '232,95,61', '214,150,20', '15,111,143'];

export default function CosmicBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let stars: Star[] = [];
    const meteors: Meteor[] = [];
    let nextMeteor = performance.now() + 1500;
    let raf = 0;
    let last = performance.now();

    const build = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(260, Math.round((w * h) / (w < 640 ? 7000 : 6000)));
      stars = Array.from({ length: count }, () => {
        const depth = Math.random() < 0.55 ? 0 : Math.random() < 0.7 ? 1 : 2;
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r: [0.6, 1.1, 1.8][depth] * (0.7 + Math.random() * 0.6),
          depth,
          tw: Math.random() * Math.PI * 2,
          sp: 0.6 + Math.random() * 1.8,
          hue: Math.floor(Math.random() * 4),
          sparkle: depth >= 1 && Math.random() < 0.45,
        };
      });
    };

    const spawnMeteor = () => {
      // الشهب نازلة من فوق يمين ناحية تحت شمال (مع اتجاه القراءة)
      const speed = 900 + Math.random() * 500;
      const angle = (Math.PI * (0.72 + Math.random() * 0.1));
      meteors.push({
        x: w * (0.35 + Math.random() * 0.75),
        y: -20 + Math.random() * h * 0.35,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        len: 140 + Math.random() * 140,
        life: 0,
        max: 0.7 + Math.random() * 0.5,
        w: 1.2 + Math.random() * 1.2,
      });
    };

    const drawSparkle = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y - r * 3);
      ctx.quadraticCurveTo(x, y, x + r * 3, y);
      ctx.quadraticCurveTo(x, y, x, y + r * 3);
      ctx.quadraticCurveTo(x, y, x - r * 3, y);
      ctx.quadraticCurveTo(x, y, x, y - r * 3);
      ctx.fill();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const dark = document.documentElement.classList.contains('dark');
      const palette = dark ? DARK_COLORS : LIGHT_COLORS;
      ctx.clearRect(0, 0, w, h);

      // النجوم: كل عمق بيتحرك بسرعة مختلفة (إحساس بالعمق)
      const speeds = [5, 11, 20];
      for (const s of stars) {
        if (!reduce) {
          s.x -= speeds[s.depth] * dt * 0.55;
          s.y += speeds[s.depth] * dt * 0.35;
          if (s.x < -10) s.x = w + 10;
          if (s.y > h + 10) s.y = -10;
          s.tw += dt * s.sp;
        }
        const twinkle = 0.55 + 0.45 * Math.sin(s.tw);
        const base = dark ? [0.45, 0.7, 0.95][s.depth] : [0.5, 0.72, 0.92][s.depth];
        ctx.fillStyle = `rgba(${palette[s.hue]},${(base * twinkle).toFixed(3)})`;
        const size = dark ? s.r : s.r * 1.45;
        if (s.sparkle || (!dark && s.depth > 0 && s.hue % 2 === 0)) {
          drawSparkle(s.x, s.y, size * (dark ? 0.9 : 1.2));
        } else {
          ctx.beginPath();
          ctx.arc(s.x, s.y, size, 0, Math.PI * 2);
          ctx.fill();
        }
        // هالة خفيفة للنجوم القريبة في الداكن
        if (s.depth === 2 && twinkle > (dark ? 0.85 : 0.6)) {
          ctx.fillStyle = `rgba(${palette[s.hue]},${dark ? 0.08 : 0.12})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r * 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // الشهب
      if (!reduce && now > nextMeteor) {
        spawnMeteor();
        if (Math.random() < 0.25) spawnMeteor();
        nextMeteor = now + 3500 + Math.random() * 5000;
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.life += dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const p = m.life / m.max;
        if (p >= 1) {
          meteors.splice(i, 1);
          continue;
        }
        const fade = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
        const mag = Math.hypot(m.vx, m.vy);
        const tx = m.x - (m.vx / mag) * m.len;
        const ty = m.y - (m.vy / mag) * m.len;
        const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
        const head = dark ? '255,255,255' : '10,110,100';
        const tail = dark ? '46,196,176' : '232,95,61';
        g.addColorStop(0, `rgba(${head},${0.95 * fade})`);
        g.addColorStop(0.3, `rgba(${tail},${0.55 * fade})`);
        g.addColorStop(1, `rgba(${tail},0)`);
        ctx.strokeStyle = g;
        ctx.lineWidth = dark ? m.w : m.w * 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.fillStyle = `rgba(${head},${fade})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.w * (dark ? 1.3 : 1.9), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    build();
    raf = requestAnimationFrame(frame);
    let resizeT = 0;
    const onResize = () => {
      clearTimeout(resizeT);
      resizeT = window.setTimeout(build, 150);
    };
    const onVis = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(resizeT);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <div className="cosmic-bg" aria-hidden>
      <div className="cosmic-nebula cosmic-nebula-a" />
      <div className="cosmic-nebula cosmic-nebula-b" />
      <div className="cosmic-nebula cosmic-nebula-c" />
      <canvas ref={ref} className="absolute inset-0" />
    </div>
  );
}
