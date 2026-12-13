'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Star, Lock, Check, Loader2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { getStars, onStars } from '@/lib/practice/api';
import { speak } from '@/lib/voice/tts';

export interface Reward {
  id: string;
  title: string;
  emoji: string;
  cost: number;
  kind: 'sticker' | 'accessory';
  sort: number;
  is_active?: boolean;
}

/** النجوم + الإكسسوار اللي الطفل لابسه (بيتعرض فوق في ركن البطل) */
export function useKidStars(childId: string | undefined) {
  const [stars, setStars] = useState<number | null>(null);
  const [owned, setOwned] = useState<Array<{ reward_id: string; equipped: boolean }>>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);

  const reload = useCallback(async () => {
    const sb = AppStore.supabase;
    if (!sb || !childId) return;
    const [s, o, r] = await Promise.all([
      getStars(childId),
      sb.from('child_rewards').select('reward_id, equipped').eq('child_id', childId),
      sb.from('rewards').select('*').eq('is_active', true).order('sort'),
    ]);
    setStars(s);
    setOwned((o.data as typeof owned) || []);
    setRewards((r.data as Reward[]) || []);
  }, [childId]);

  useEffect(() => {
    const t = setTimeout(reload, 0);
    const off = onStars((n) => setStars(n));
    return () => {
      clearTimeout(t);
      off();
    };
  }, [reload]);

  const equipped = rewards.find((r) => owned.some((o) => o.reward_id === r.id && o.equipped));
  return { stars, owned, rewards, equipped, reload };
}

export default function RewardsShop({ childId, stars, owned, rewards, onChange }: { childId: string; stars: number; owned: Array<{ reward_id: string; equipped: boolean }>; rewards: Reward[]; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const has = (id: string) => owned.find((o) => o.reward_id === id);

  const buy = async (r: Reward) => {
    setMsg('');
    setBusy(r.id);
    const { error } = await AppStore.supabase!.rpc('redeem_reward', { p_child: childId, p_reward: r.id });
    setBusy(null);
    if (error) return setMsg(error.message.includes('كفاية') ? `محتاج ${(r.cost - stars).toLocaleString('ar-EG')} نجمة كمان 💪` : 'حصلت مشكلة، جرّب تاني');
    speak(`مبروك! خدت ${r.title}`);
    onChange();
  };

  const equip = async (r: Reward) => {
    setBusy(r.id);
    await AppStore.supabase!.rpc('equip_reward', { p_child: childId, p_reward: r.id });
    setBusy(null);
    onChange();
  };

  return (
    <div className="space-y-3">
      {msg && <p className="text-sm font-bold text-amber-700 bg-amber-50 rounded-2xl px-4 py-2">{msg}</p>}
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
        {rewards.map((r) => {
          const own = has(r.id);
          const afford = stars >= r.cost;
          return (
            <div key={r.id} className={`rounded-2xl border p-3 text-center flex flex-col items-center gap-1.5 transition-all ${own ? 'bg-amber-50 border-amber-200' : 'bg-white border-gray-100'} ${own?.equipped ? 'ring-2 ring-amber-400' : ''}`}>
              <span className={`text-4xl leading-none ${own ? 'nutq-bob' : afford ? '' : 'grayscale opacity-50'}`}>{r.emoji}</span>
              <span className="text-[11px] font-black text-gray-800 leading-tight min-h-[2em] flex items-center">{r.title}</span>
              {own ? (
                r.kind === 'accessory' ? (
                  <button type="button" onClick={() => equip(r)} disabled={busy === r.id} className={`w-full py-1.5 rounded-xl text-[11px] font-black ${own.equipped ? 'bg-amber-400 text-slate-900' : 'bg-white border border-amber-200 text-amber-700'}`}>
                    {busy === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : own.equipped ? 'لابسه ✓' : 'البسه'}
                  </button>
                ) : (
                  <span className="text-[11px] font-black text-emerald-600 flex items-center gap-0.5">
                    <Check className="w-3.5 h-3.5" /> بتاعك
                  </span>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => buy(r)}
                  disabled={!afford || busy === r.id}
                  className={`w-full py-1.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 ${afford ? 'bg-gradient-to-l from-amber-400 to-orange-400 text-slate-900' : 'bg-gray-100 text-gray-500'}`}
                >
                  {busy === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : afford ? <Star className="w-3.5 h-3.5 fill-current" /> : <Lock className="w-3 h-3" />} {r.cost.toLocaleString('ar-EG')}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
