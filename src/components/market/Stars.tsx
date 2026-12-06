import React from 'react';
import { Star } from 'lucide-react';

export default function Stars({ value, size = 'sm', onChange }: { value: number; size?: 'sm' | 'lg'; onChange?: (v: number) => void }) {
  const cls = size === 'lg' ? 'w-7 h-7' : 'w-4 h-4';
  return (
    <span className="inline-flex items-center gap-0.5" dir="ltr" aria-label={`${value} من 5`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const filled = value >= i - 0.25;
        const star = <Star className={`${cls} ${filled ? 'text-amber-400 fill-amber-400' : 'text-gray-300'} transition-transform`} />;
        return onChange ? (
          <button key={i} type="button" onClick={() => onChange(i)} className="hover:scale-125 transition-transform" aria-label={`${i} نجوم`}>
            {star}
          </button>
        ) : (
          <span key={i}>{star}</span>
        );
      })}
    </span>
  );
}
