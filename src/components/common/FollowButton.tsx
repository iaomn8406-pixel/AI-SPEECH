'use client';

import React, { useState } from 'react';
import { UserCheck } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';

export default function FollowButton({ specialistId, size = 'md' }: { specialistId: string; size?: 'sm' | 'md' }) {
  useStoreVersion();
  const [busy, setBusy] = useState(false);
  const me = AppStore.getProfile();
  if (!me || me.id === specialistId) return null;
  const following = AppStore.getFollowedSpecialistIds().includes(specialistId);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        try {
          await AppStore.toggleFollowSpecialist(specialistId);
        } finally {
          setBusy(false);
        }
      }}
      className={`${size === 'sm' ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-2 text-xs'} rounded-xl font-black transition-all flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 ${
        following ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-emerald-600 text-white shadow-sm'
      }`}
    >
      <UserCheck className="w-3.5 h-3.5" />
      {following ? 'تتابعه ✓' : 'متابعة'}
    </button>
  );
}
