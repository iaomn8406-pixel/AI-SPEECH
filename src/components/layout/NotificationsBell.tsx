'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bell, Video, MessageSquare, CheckCircle2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'الآن';
  if (diff < 3600) return `منذ ${Math.floor(diff / 60)} د`;
  if (diff < 86400) return `منذ ${Math.floor(diff / 3600)} س`;
  return `منذ ${Math.floor(diff / 86400)} يوم`;
}

export default function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const items = AppStore.getNotifications();
  const unread = items.filter((n) => !n.is_read).length;

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) AppStore.markNotificationsRead();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        aria-label="الإشعارات"
        className="relative p-2 rounded-xl text-gray-600 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer"
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto top-16 sm:top-12 sm:left-0 sm:w-80 bg-white rounded-2xl shadow-2xl border border-gray-100 z-[70] overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 font-black text-sm text-gray-900">الإشعارات</div>
          <div className="max-h-[60vh] overflow-y-auto divide-y divide-gray-50">
            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-500">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-2 text-gray-300" />
                لا توجد إشعارات. تابع أخصائيين ليصلك جديدهم.
              </div>
            ) : (
              items.map((n) => (
                <a key={n.id} href={n.link || '#'} className="flex gap-3 p-3 hover:bg-slate-50 transition-colors">
                  <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    {n.type === 'new_video' ? <Video className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-gray-900">{n.title}</span>
                    {n.body && <span className="block text-[11px] text-gray-500 truncate">{n.body}</span>}
                    <span className="block text-[10px] text-gray-400 mt-0.5">{timeAgo(n.created_at)}</span>
                  </span>
                </a>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
