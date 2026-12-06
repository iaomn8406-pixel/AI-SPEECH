'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { unreadCount } from '@/lib/market';

/** أيقونة الرسائل بعدّاد غير المقروء — بيتحدث لحظياً */
export default function MessagesIcon() {
  const me = AppStore.getProfile();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!me) return;
    const refresh = () => unreadCount().then(setCount).catch(() => undefined);
    refresh();
    const sb = AppStore.supabase;
    const ch = sb
      ?.channel(`inbox-badge-${me.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${me.id}` }, refresh)
      .subscribe();
    window.addEventListener('messages-read', refresh);
    return () => {
      if (ch) sb?.removeChannel(ch);
      window.removeEventListener('messages-read', refresh);
    };
  }, [me]);

  if (!me) return null;
  return (
    <Link href="/messages" aria-label="الرسائل" className="relative p-2 rounded-xl text-gray-600 hover:bg-indigo-50 hover:text-indigo-700 transition-colors">
      <MessageCircle className="w-5 h-5" />
      {count > 0 && (
        <span className="absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center animate-pop-in">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
