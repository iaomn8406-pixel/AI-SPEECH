'use client';

import React, { useState } from 'react';

/** رسم أعمدة بسيط وخفيف (SVG) — بيتأقلم مع أي عرض */
export default function MiniChart({
  data,
  color = '#6366f1',
  format = (v: number) => v.toLocaleString('ar-EG'),
  height = 160,
}: {
  data: Array<{ label: string; value: number }>;
  color?: string;
  format?: (v: number) => string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const n = Math.max(1, data.length);
  const gap = n > 40 ? 1 : 3;
  const total = data.reduce((a, d) => a + d.value, 0);

  return (
    <div className="space-y-2">
      <div className="relative" dir="ltr" style={{ height }}>
        <svg viewBox={`0 0 ${n * 10} 100`} preserveAspectRatio="none" className="w-full h-full overflow-visible" role="img" aria-label={`الإجمالي ${format(total)}`}>
          {[25, 50, 75].map((y) => (
            <line key={y} x1="0" x2={n * 10} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
          ))}
          {data.map((d, i) => {
            const h = (d.value / max) * 96;
            return (
              <rect
                key={i}
                x={i * 10 + gap / 2}
                y={100 - h}
                width={10 - gap}
                height={Math.max(h, d.value > 0 ? 1.5 : 0)}
                rx="1.5"
                fill={color}
                opacity={hover === null || hover === i ? 1 : 0.45}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onTouchStart={() => setHover(i)}
                style={{ transformOrigin: `${i * 10 + 5}px 100px`, animation: `barGrow 0.6s cubic-bezier(0.22,1,0.36,1) ${Math.min(i * 15, 600)}ms backwards` }}
              />
            );
          })}
        </svg>
        {hover !== null && data[hover] && (
          <div
            className="absolute -top-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold whitespace-nowrap pointer-events-none -translate-x-1/2"
            style={{ left: `${((hover + 0.5) / n) * 100}%` }}
          >
            {data[hover].label}: {format(data[hover].value)}
          </div>
        )}
      </div>
      <div className="flex justify-between text-[10px] text-gray-400" dir="ltr">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}
