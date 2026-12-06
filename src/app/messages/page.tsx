'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import MobileNav from '@/components/layout/MobileNav';
import { AppStore } from '@/lib/store/app-store';
import { getContacts, getConversations, getThread, sendMessage } from '@/lib/market';
import type { ChatMessage, Conversation } from '@/types/models';
import { MessageCircle, Send, ArrowRight, Loader2, UserPlus, Stethoscope, User } from 'lucide-react';

/** رسائل مباشرة بين ولي الأمر والأخصائي — بتوصل لحظياً (Supabase Realtime) */
export default function MessagesPage() {
  const me = AppStore.getProfile();
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [contacts, setContacts] = useState<Array<{ id: string; full_name: string; role: string }>>([]);
  const [active, setActive] = useState<{ id: string; name: string } | null>(null);
  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<string | null>(null);

  const loadConvs = useCallback(() => getConversations().then(setConvs).catch(() => setConvs([])), []);

  const open = useCallback(async (id: string, name: string) => {
    setActive({ id, name });
    activeRef.current = id;
    setError('');
    setThread(await getThread(id));
    loadConvs();
    window.dispatchEvent(new Event('messages-read'));
  }, [loadConvs]);

  useEffect(() => {
    loadConvs();
    getContacts().then(setContacts).catch(() => setContacts([]));
    const to = new URLSearchParams(window.location.search).get('to');
    if (to) {
      Promise.all([getContacts(), AppStore.listSpecialists()]).then(([cs, specs]) => {
        const name = cs.find((c) => c.id === to)?.full_name || specs.find((s) => s.id === to)?.full_name || 'محادثة';
        open(to, name);
      });
    }
    // رسائل جديدة لحظياً
    const sb = AppStore.supabase;
    if (!sb || !me) return;
    const ch = sb
      .channel(`inbox-page-${me.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${me.id}` }, (payload) => {
        const m = payload.new as ChatMessage;
        if (m.sender_id === activeRef.current) {
          setThread((t) => [...t, m]);
          sb.rpc('mark_messages_read', { p_other: m.sender_id });
        }
        loadConvs();
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [thread]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !text.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      const m = await sendMessage(active.id, text);
      setThread((t) => [...t, m]);
      setText('');
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الإرسال');
    } finally {
      setSending(false);
    }
  };

  const newContacts = contacts.filter((c) => !(convs || []).some((x) => x.other_id === c.id));
  const roleIcon = (r: string) => (r === 'specialist' ? <Stethoscope className="w-4 h-4" /> : <User className="w-4 h-4" />);

  return (
    <div className="h-[100dvh] flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 min-h-0 max-w-6xl w-full mx-auto p-0 sm:p-4 lg:p-6 pb-16 lg:pb-6">
        <div className="h-full bg-white sm:rounded-3xl sm:border border-gray-200 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-[320px_1fr]">
          {/* قائمة المحادثات */}
          <aside className={`border-l border-gray-100 flex flex-col min-h-0 ${active ? 'hidden md:flex' : 'flex'}`}>
            <h1 className="p-4 font-black text-lg flex items-center gap-2 border-b border-gray-100">
              <MessageCircle className="w-5 h-5 text-indigo-600" /> الرسائل
            </h1>
            <div className="flex-1 overflow-y-auto">
              {convs === null ? (
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto mt-8" />
              ) : (
                <>
                  {convs.map((c) => (
                    <button
                      key={c.other_id}
                      type="button"
                      onClick={() => open(c.other_id, c.other_name)}
                      className={`w-full text-right p-4 flex items-center gap-3 border-b border-gray-50 transition-colors ${active?.id === c.other_id ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                    >
                      <span className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">{roleIcon(c.other_role)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-sm text-gray-900 truncate">{c.other_name}</span>
                        <span className="block text-xs text-gray-500 truncate">{c.last_body}</span>
                      </span>
                      {c.unread > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">{c.unread}</span>}
                    </button>
                  ))}
                  {newContacts.length > 0 && (
                    <div className="p-3">
                      <p className="text-[11px] font-bold text-gray-400 mb-2 flex items-center gap-1">
                        <UserPlus className="w-3.5 h-3.5" /> ابدأ محادثة
                      </p>
                      {newContacts.map((c) => (
                        <button key={c.id} type="button" onClick={() => open(c.id, c.full_name)} className="w-full text-right px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center gap-2 text-sm font-bold text-gray-700">
                          {roleIcon(c.role)} {c.full_name}
                        </button>
                      ))}
                    </div>
                  )}
                  {convs.length === 0 && newContacts.length === 0 && (
                    <p className="p-6 text-sm text-gray-500 text-center leading-relaxed">
                      الرسائل متاحة بينك وبين {me?.role === 'specialist' ? 'أولياء أمور أطفالك' : 'الأخصائي المتابع لطفلك أو اللي حجزت معاه'}.
                    </p>
                  )}
                </>
              )}
            </div>
          </aside>

          {/* المحادثة */}
          <section className={`flex flex-col min-h-0 ${active ? 'flex' : 'hidden md:flex'}`}>
            {!active ? (
              <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-2">
                <MessageCircle className="w-12 h-12" />
                <p className="text-sm">اختار محادثة</p>
              </div>
            ) : (
              <>
                <div className="p-3 sm:p-4 border-b border-gray-100 flex items-center gap-3">
                  <button type="button" onClick={() => setActive(null)} className="md:hidden p-2 rounded-xl hover:bg-gray-100" aria-label="رجوع">
                    <ArrowRight className="w-5 h-5" />
                  </button>
                  <p className="font-black text-gray-900 truncate">{active.name}</p>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-slate-50/60">
                  {thread.length === 0 && <p className="text-center text-xs text-gray-400 mt-6">ابدأ المحادثة 👋</p>}
                  {thread.map((m) => {
                    const mine = m.sender_id === me?.id;
                    return (
                      <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'} animate-fade-in`}>
                        <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${mine ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-white border border-gray-100 text-gray-800 rounded-tl-sm'}`}>
                          <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
                          <p className={`text-[10px] mt-1 ${mine ? 'text-indigo-200' : 'text-gray-400'}`}>
                            {new Date(m.created_at).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })}
                            {mine && m.read_at ? ' • اتقرت' : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={endRef} />
                </div>
                <form onSubmit={send} className="p-3 border-t border-gray-100 flex gap-2">
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) send(e);
                    }}
                    rows={1}
                    maxLength={4000}
                    placeholder="اكتب رسالتك..."
                    className="flex-1 min-w-0 resize-none px-4 py-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm max-h-32"
                  />
                  <button type="submit" disabled={sending || !text.trim()} aria-label="إرسال" className="px-4 rounded-2xl bg-indigo-600 text-white disabled:opacity-50">
                    {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5 rotate-180" />}
                  </button>
                </form>
                {error && <p className="px-4 pb-2 text-xs font-bold text-rose-600">{error}</p>}
              </>
            )}
          </section>
        </div>
      </main>
      <MobileNav />
    </div>
  );
}
